// Login, logout e "chi sono" del gestionale.
//
//   POST /accesso/login    { email, password } → imposta il cookie di sessione
//   POST /accesso/logout   chiude la sessione di questo dispositivo
//   GET  /accesso/io       l'utente collegato (401 se non c'è una sessione valida)
//
// Gli account non si creano da qui: si creano dal terminale con il comando "utenti"
// (vedi docs/sicurezza.md). Così nessuno da Internet può crearsi un account.
import type { Db } from "@waintogo/db";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { Limite } from "../limiti.js";
import * as archivio from "./archivio.js";
import { hashPerEmailInesistente, passwordGiusta } from "./password.js";

/** Il nome del cookie. "__Host-" obbliga il browser a rispettare Secure, Path=/ e niente Domain. */
export const COOKIE_SESSIONE = "__Host-wtg_sessione";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().max(200),
});

export async function rotteAccesso(app: FastifyInstance, { db }: { db: Db }) {
  // Al massimo 5 password sbagliate in 15 minuti per la stessa email,
  // e 50 in tutto (per chi prova tante email diverse con password comuni).
  const perEmail = new Limite(5, 15 * 60_000);
  const totale = new Limite(50, 15 * 60_000);

  app.post("/accesso/login", async (req, reply) => {
    const dati = loginSchema.safeParse(req.body);
    if (!dati.success) return reply.code(400).send({ errore: "Scrivi email e password" });
    const { email, password } = dati.data;

    if (perEmail.superato(email) || totale.superato("tutti")) {
      return reply
        .code(429)
        .send({ errore: "Troppi tentativi sbagliati. Aspetta 15 minuti e riprova." });
    }

    const utente = await archivio.trovaPerEmail(db, email);
    // Se l'email non esiste controlliamo comunque una password finta: stessa attesa,
    // così dai tempi di risposta non si capisce quali email hanno un account.
    const giusta = await passwordGiusta(password, utente?.hashPassword ?? (await hashPerEmailInesistente()));
    if (!utente || !giusta) {
      perEmail.segna(email);
      totale.segna("tutti");
      req.log.warn({ email }, "login sbagliato");
      // Stesso messaggio per "email sconosciuta" e "password sbagliata": non diciamo quale dei due.
      return reply.code(401).send({ errore: "Email o password sbagliate" });
    }

    perEmail.azzera(email);
    const token = await archivio.apriSessione(db, utente.id);
    impostaCookie(reply, token, archivio.DURATA_SESSIONE_GIORNI * 86_400);
    return { id: utente.id, email: utente.email, nome: utente.nome } satisfies archivio.Utente;
  });

  app.post("/accesso/logout", async (req, reply) => {
    const token = leggiCookie(req, COOKIE_SESSIONE);
    if (token) await archivio.chiudiSessione(db, token);
    impostaCookie(reply, "", 0);
    return reply.code(204).send();
  });

  // Il controllo della sessione l'ha già fatto il "guardiano" (protezione.ts): qui basta rispondere.
  app.get("/accesso/io", async (req) => req.utente);
}

/**
 * Scrive il cookie di sessione. Le opzioni sono la parte importante:
 *  - HttpOnly: il JavaScript della pagina non lo può leggere (se un giorno ci fosse un bug XSS,
 *    lo script cattivo non potrebbe rubare la sessione);
 *  - Secure: viaggia solo su https (il browser fa un'eccezione per http://localhost in sviluppo);
 *  - SameSite=Strict: il browser non lo manda se la richiesta parte da un altro sito, quindi una
 *    pagina malevola non può far fare azioni al gestionale al posto tuo (attacco "CSRF");
 *  - Max-Age: dopo quanti secondi il browser lo butta (0 = subito, per il logout).
 */
function impostaCookie(reply: FastifyReply, valore: string, secondi: number) {
  reply.header(
    "Set-Cookie",
    `${COOKIE_SESSIONE}=${valore}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${secondi}`,
  );
}

/** Legge un cookie dall'intestazione "Cookie: a=1; b=2". Sono poche righe: niente libreria. */
export function leggiCookie(req: FastifyRequest, nome: string) {
  for (const parte of (req.headers.cookie ?? "").split(";")) {
    const [chiave, ...resto] = parte.trim().split("=");
    if (chiave === nome) return resto.join("=") || null;
  }
  return null;
}

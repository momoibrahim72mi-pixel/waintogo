// Il "guardiano" dell'API: gira PRIMA di ogni rotta e decide se la richiesta può passare.
//
// Regola: tutto è chiuso, tranne una lista corta di rotte aperte. Così una rotta nuova
// del gestionale è protetta da sola, anche se ci si dimentica di pensarci. (Il contrario,
// "tutto aperto tranne...", è il modo classico in cui una rotta resta scoperta per sbaglio.)
//
// Rotte aperte:
//   /health           lo usa Kubernetes per sapere se l'API è viva
//   /pubblico/*       le usa il sito pubblico (solo dati pubblicabili, vedi pubblico/rotte.ts)
//   /accesso/login    per entrare, ovviamente
//   /accesso/logout   per uscire (senza sessione non fa niente)
import type { Db } from "@waintogo/db";
import type { FastifyInstance } from "fastify";
import * as archivio from "./archivio.js";
import { COOKIE_SESSIONE, leggiCookie } from "./rotte.js";

// Diciamo a TypeScript che ogni richiesta ha un campo "utente" (riempito qui sotto).
declare module "fastify" {
  interface FastifyRequest {
    utente: archivio.Utente | null;
  }
}

const APERTE = new Set(["/health", "/accesso/login", "/accesso/logout"]);
const eAperta = (rotta: string | undefined) => !!rotta && (APERTE.has(rotta) || rotta.startsWith("/pubblico/"));

export function proteggi(app: FastifyInstance, { db }: { db: Db }) {
  app.decorateRequest("utente", null);

  app.addHook("onRequest", async (req, reply) => {
    // Difesa contro il CSRF, in aggiunta al cookie SameSite=Strict: i browser moderni dicono da
    // dove parte una richiesta (Sec-Fetch-Site). Un'azione che cambia i dati deve partire dal
    // gestionale stesso, non da un altro sito. "none" = scritta a mano nella barra degli indirizzi.
    const sito = req.headers["sec-fetch-site"];
    if (req.method !== "GET" && req.method !== "HEAD" && sito && sito !== "same-origin" && sito !== "none") {
      return reply.code(403).send({ errore: "Richiesta da un altro sito rifiutata" });
    }

    // routeOptions.url è lo schema della rotta ("/viaggi/:id"); è vuoto se la rotta non esiste.
    // Una rotta che non esiste resta chiusa: chi non ha fatto il login non scopre nemmeno quali esistono.
    if (eAperta(req.routeOptions.url)) return;

    const token = leggiCookie(req, COOKIE_SESSIONE);
    const utente = token ? await archivio.utenteDellaSessione(db, token) : null;
    if (!utente) return reply.code(401).send({ errore: "Devi fare il login" });
    req.utente = utente;
  });
}

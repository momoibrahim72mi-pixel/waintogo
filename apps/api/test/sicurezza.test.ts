// Test della sicurezza: login, sessioni, rotte chiuse, CSRF, errori senza dettagli,
// iscrizioni doppie dal sito e dati che il sito pubblico non deve ricevere.
// Spiegazione di ogni difesa in docs/sicurezza.md.
import { sessioni } from "@waintogo/db";
import { eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as accesso from "../src/accesso/archivio.js";
import { hashPassword, passwordGiusta } from "../src/accesso/password.js";
import { COOKIE_SESSIONE } from "../src/accesso/rotte.js";
import { creaApp } from "../src/app.js";
import { Limite } from "../src/limiti.js";
import {
  app,
  chiedi,
  chiudi,
  cookieProva,
  db,
  EMAIL_PROVA,
  OGGI,
  PASSWORD_PROVA,
  persona,
  svuota,
  viaggioPubblicatoConPartenza,
} from "./aiuti.js";

beforeEach(svuota);
afterAll(async () => {
  await app.close();
  await chiudi();
});

/** Una richiesta SENZA cookie, come quella di uno sconosciuto da Internet. */
const anonima = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, payload });

const login = (email: string, password: string) =>
  app.inject({ method: "POST", url: "/accesso/login", payload: { email, password } });

/** Il valore del cookie di sessione dentro "Set-Cookie". */
const tokenDa = (r: Awaited<ReturnType<typeof login>>) =>
  String(r.headers["set-cookie"]).split(";")[0]!.split("=").slice(1).join("=");

describe("rotte del gestionale", () => {
  it("senza login rispondono 401, comprese le rotte che non esistono", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const prove = [
      ["GET", "/viaggi"],
      ["GET", `/viaggi/${id}`],
      ["POST", "/viaggi"],
      ["PUT", `/viaggi/${id}`],
      ["DELETE", `/viaggi/${id}`],
      ["GET", `/partenze/${id}`],
      ["POST", `/iscrizioni/${id}/pagamenti`],
      ["DELETE", `/pagamenti/${id}`],
      ["GET", "/cruscotto"],
      ["GET", "/spese"],
      ["GET", "/conti"],
      ["GET", "/accesso/io"],
      ["GET", "/non-esiste"],
    ] as const;
    for (const [metodo, url] of prove) {
      const r = await anonima(metodo, url, metodo === "GET" || metodo === "DELETE" ? undefined : {});
      expect(r.statusCode, `${metodo} ${url}`).toBe(401);
    }
  });

  it("le rotte del sito e /health restano aperte", async () => {
    expect((await anonima("GET", "/health")).statusCode).toBe(200);
    expect((await anonima("GET", "/pubblico/viaggi")).statusCode).toBe(200);
    expect((await anonima("GET", "/pubblico/viaggi-passati")).statusCode).toBe(200);
  });

  it("un cookie inventato non apre niente", async () => {
    const r = await app.inject({ method: "GET", url: "/viaggi", cookies: { [COOKIE_SESSIONE]: "inventato" } });
    expect(r.statusCode).toBe(401);
  });
});

describe("login", () => {
  it("con la password giusta apre una sessione con un cookie protetto", async () => {
    const r = await login(EMAIL_PROVA.toUpperCase(), PASSWORD_PROVA);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ email: EMAIL_PROVA, nome: "Organizzatore di prova" });
    expect(r.json()).not.toHaveProperty("hashPassword");
    const cookie = String(r.headers["set-cookie"]);
    for (const opzione of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(cookie).toContain(opzione);

    const io = await app.inject({ method: "GET", url: "/accesso/io", cookies: { [COOKIE_SESSIONE]: tokenDa(r) } });
    expect(io.json().email).toBe(EMAIL_PROVA);
  });

  it("stesso messaggio per email sconosciuta e password sbagliata", async () => {
    const a = await login("nessuno@esempio.it", "qualcosa-di-lungo");
    const b = await login(EMAIL_PROVA, "password-sbagliata");
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
    expect(a.headers["set-cookie"]).toBeUndefined();
  });

  it("dopo 5 password sbagliate blocca quella email, anche con la password giusta", async () => {
    await accesso.salvaUtente(db, "bersaglio@esempio.it", "Bersaglio", "la-password-giusta-lunga");
    for (let i = 0; i < 5; i++) expect((await login("bersaglio@esempio.it", `sbagliata-${i}`)).statusCode).toBe(401);
    expect((await login("bersaglio@esempio.it", "la-password-giusta-lunga")).statusCode).toBe(429);
  });

  it("il logout chiude la sessione", async () => {
    const token = tokenDa(await login(EMAIL_PROVA, PASSWORD_PROVA));
    const cookies = { [COOKIE_SESSIONE]: token };
    expect((await app.inject({ method: "POST", url: "/accesso/logout", cookies })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/accesso/io", cookies })).statusCode).toBe(401);
  });

  it("una sessione scaduta non vale più", async () => {
    const token = tokenDa(await login(EMAIL_PROVA, PASSWORD_PROVA));
    const cookies = { [COOKIE_SESSIONE]: token };
    expect((await app.inject({ method: "GET", url: "/accesso/io", cookies })).statusCode).toBe(200);
    // Mandiamo indietro nel tempo la scadenza di questa sessione (nel database c'è l'hash del token).
    const hash = createHash("sha256").update(token).digest("hex");
    await db.update(sessioni).set({ scadeIl: new Date(Date.now() - 60_000) }).where(eq(sessioni.id, hash));
    expect((await app.inject({ method: "GET", url: "/accesso/io", cookies })).statusCode).toBe(401);
  });

  it("cambiare password scollega tutti i dispositivi", async () => {
    const id = await accesso.salvaUtente(db, "cambio@esempio.it", "Cambio", "prima-password-lunga");
    const token = await accesso.apriSessione(db, id);
    expect(await accesso.utenteDellaSessione(db, token)).not.toBeNull();
    await accesso.salvaUtente(db, "cambio@esempio.it", "Cambio", "seconda-password-lunga");
    expect(await accesso.utenteDellaSessione(db, token)).toBeNull();
  });

  it("nel database c'è l'hash del token, non il token", async () => {
    const id = await accesso.salvaUtente(db, "hash@esempio.it", "Hash", "una-password-lunga");
    const token = await accesso.apriSessione(db, id);
    const righe = await db.execute(sql`select id from sessioni where id = ${token}`);
    expect(righe.length).toBe(0);
  });
});

describe("password", () => {
  it("si salva come hash scrypt con il sale, e si controlla", async () => {
    const a = await hashPassword("segreto-lungo");
    const b = await hashPassword("segreto-lungo");
    expect(a).toMatch(/^scrypt\$65536\$8\$1\$/);
    expect(a).not.toContain("segreto");
    expect(a).not.toBe(b); // sale diverso → hash diverso
    expect(await passwordGiusta("segreto-lungo", a)).toBe(true);
    expect(await passwordGiusta("segreto-lungx", a)).toBe(false);
    expect(await passwordGiusta("segreto-lungo", "spazzatura")).toBe(false);
  });
});

describe("limite dei tentativi", () => {
  it("blocca al massimo e riparte dopo la finestra", () => {
    let ora = 0;
    const limite = new Limite(2, 1000, () => ora);
    limite.segna("x");
    expect(limite.superato("x")).toBe(false);
    limite.segna("x");
    expect(limite.superato("x")).toBe(true);
    expect(limite.superato("y")).toBe(false);
    ora = 1001;
    expect(limite.superato("x")).toBe(false);
  });
});

describe("CSRF", () => {
  it("rifiuta un'azione partita da un altro sito, anche con il cookie", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/viaggi",
      payload: {},
      cookies: cookieProva,
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(r.statusCode).toBe(403);
  });

  it("accetta le azioni partite dal gestionale stesso", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/viaggi",
      payload: { titolo: "Prova", destinazione: "Prova", durataGiorni: 2 },
      cookies: cookieProva,
      headers: { "sec-fetch-site": "same-origin" },
    });
    expect(r.statusCode).toBe(201);
  });
});

describe("errori", () => {
  it("un errore interno non mostra i dettagli", async () => {
    const prova = creaApp({ db, oggi: () => OGGI });
    prova.get("/esplodi", async () => {
      throw new Error('relation "tabella_segreta" does not exist');
    });
    const r = await prova.inject({ method: "GET", url: "/esplodi", cookies: cookieProva });
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain("tabella_segreta");
    await prova.close();
  });

  it("rifiuta un corpo troppo grande", async () => {
    const r = await app.inject({
      method: "POST",
      url: "/pubblico/iscrizioni",
      payload: { note: "x".repeat(200 * 1024) },
    });
    expect(r.statusCode).toBe(413);
  });
});

describe("iscrizioni dal sito", () => {
  const richiesta = (partenzaId: string, n = 1) => ({ ...persona(n), partenzaId, privacy: true });

  it("la stessa email non può chiedere due posti sulla stessa partenza", async () => {
    const { partenza } = await viaggioPubblicatoConPartenza();
    const prima = await chiedi("POST", "/pubblico/iscrizioni", richiesta(partenza.id), 201);
    const doppia = { ...richiesta(partenza.id), email: "PERSONA1@esempio.it" };
    await chiedi("POST", "/pubblico/iscrizioni", doppia, 409);

    // Se la prima richiesta viene annullata, la persona può chiedere di nuovo.
    const dettaglio = await chiedi("GET", `/partenze/${partenza.id}`);
    const iscrizione = dettaglio.iscrizioni.find((i: { codice: string }) => i.codice === prima.codice);
    await chiedi("POST", `/iscrizioni/${iscrizione.id}/stato`, { stato: "annullata" });
    await chiedi("POST", "/pubblico/iscrizioni", richiesta(partenza.id), 201);
  });

  it("il catalogo pubblico non contiene l'IBAN; la ricevuta sì", async () => {
    const { viaggio, partenza } = await viaggioPubblicatoConPartenza();
    const catalogo = await chiedi("GET", "/pubblico/viaggi");
    const pagina = await chiedi("GET", `/pubblico/viaggi/${viaggio.slug}`);
    expect(JSON.stringify(catalogo)).not.toContain("IBAN");
    expect(pagina).not.toHaveProperty("istruzioniPagamento");
    const ricevuta = await chiedi("POST", "/pubblico/iscrizioni", richiesta(partenza.id), 201);
    expect(ricevuta.istruzioniPagamento).toContain("IBAN");
  });
});

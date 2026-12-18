// Costruisce l'applicazione Fastify con tutte le sue rotte, senza avviarla.
// Tenerla separata da server.ts permette ai test di creare l'app e mandarle
// richieste finte (app.inject) senza aprire una porta di rete.
import type { Db } from "@waintogo/db";
import Fastify, { type FastifyError } from "fastify";
import { proteggi } from "./accesso/protezione.js";
import { rotteAccesso } from "./accesso/rotte.js";
import { rotteConti } from "./conti/rotte.js";
import { rotteCruscotto } from "./cruscotto/rotte.js";
import { type Oggi, oggiVero } from "./http.js";
import { rottePartenze } from "./partenze/rotte.js";
import { rottePubbliche } from "./pubblico/rotte.js";
import { rotteSpese } from "./spese/rotte.js";
import { rotteTraduzioni } from "./traduzioni/rotte.js";
import type { Traduttore } from "./traduzioni/traduttore.js";
import { rotteViaggi } from "./viaggi/rotte.js";

type Opzioni = {
  db: Db;
  /** La data di oggi (AAAA-MM-GG). Si può cambiare nei test per avere risultati sempre uguali. */
  oggi?: Oggi;
  log?: boolean;
  /** Il servizio di traduzione automatica, se configurato (vedi traduzioni/traduttore.ts). */
  traduttore?: Traduttore | null;
};

export function creaApp({ db, oggi = oggiVero, log = false, traduttore = null }: Opzioni) {
  const app = Fastify({
    // I log non devono contenere i cookie di sessione: chi legge i log non deve poter entrare.
    logger: log ? { redact: ["req.headers.cookie", 'res.headers["set-cookie"]'] } : false,
    // Il corpo più grande che accettiamo: 100 KB bastano e avanzano per un viaggio con 60 giorni
    // di itinerario. Il valore di Fastify (1 MB) lascerebbe a chi vuole disturbare più margine.
    bodyLimit: 100 * 1024,
  });

  // Errori imprevisti (un bug, il database che non risponde...): la causa vera va nei log,
  // a chi ha fatto la richiesta diciamo solo "errore interno". I messaggi di Postgres o di Node
  // possono contenere nomi di tabelle, colonne o pezzi di dati: informazioni utili a chi attacca.
  app.setErrorHandler<FastifyError>((errore, req, reply) => {
    const codice = errore.statusCode ?? 500;
    if (codice >= 500) {
      req.log.error(errore);
      return reply.code(500).send({ errore: "Errore interno, riprova più tardi" });
    }
    // Errori 4xx di Fastify (JSON scritto male, corpo troppo grande...): il messaggio è innocuo.
    return reply.code(codice).send({ errore: errore.message });
  });

  // Il guardiano: da qui in poi ogni rotta richiede il login, tranne quelle aperte
  // elencate in accesso/protezione.ts. Va messo PRIMA delle rotte.
  proteggi(app, { db });

  app.get("/health", async () => ({ stato: "ok" }));
  app.register(rotteAccesso, { db });

  // Rotte del gestionale: servono il login.
  app.register(rotteViaggi, { db });
  app.register(rottePartenze, { db });
  app.register(rotteCruscotto, { db, oggi });
  app.register(rotteSpese, { db });
  app.register(rotteConti, { db, oggi });
  app.register(rotteTraduzioni, { db, traduttore });

  // Rotte per il sito pubblico.
  app.register(rottePubbliche, { db, oggi });

  return app;
}

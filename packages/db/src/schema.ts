// Le tabelle del database, descritte in TypeScript con Drizzle.
//
// Da questo file:
//  - `pnpm --filter @waintogo/db genera-migrazione` crea i file SQL in drizzle/ (le migrazioni);
//  - l'API ottiene i tipi delle righe, così TypeScript segnala un campo scritto male.
//
// Convenzione: in TypeScript i nomi sono camelCase (dataInizio),
// nel database snake_case (data_inizio), come si usa in SQL.
import {
  CATEGORIE_SPESA,
  LINGUE_TRADUZIONE,
  LIVELLI,
  METODI_PAGAMENTO,
  STATI_ISCRIZIONE,
  STATI_TRADUZIONE_SALVATI,
  STATI_VIAGGIO,
  type TestiTradotti,
} from "@waintogo/shared";
import { relations } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// Gli "enum" di Postgres: il database stesso rifiuta valori diversi da questi.
export const statoViaggio = pgEnum("stato_viaggio", STATI_VIAGGIO);
export const livelloViaggio = pgEnum("livello_viaggio", LIVELLI);
export const statoIscrizione = pgEnum("stato_iscrizione", STATI_ISCRIZIONE);
export const metodoPagamento = pgEnum("metodo_pagamento", METODI_PAGAMENTO);
export const categoriaSpesa = pgEnum("categoria_spesa", CATEGORIE_SPESA);
export const linguaTraduzione = pgEnum("lingua_traduzione", LINGUE_TRADUZIONE);
export const statoTraduzione = pgEnum("stato_traduzione", STATI_TRADUZIONE_SALVATI);

// Colonne che hanno tutte le tabelle.
const colonneComuni = {
  id: uuid("id").primaryKey().defaultRandom(),
  creatoIl: timestamp("creato_il", { withTimezone: true }).notNull().defaultNow(),
  // $onUpdate: Drizzle aggiorna da solo questa data a ogni modifica della riga.
  aggiornatoIl: timestamp("aggiornato_il", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** La scheda del viaggio nel catalogo. Date, prezzi e posti stanno nelle partenze. */
export const viaggi = pgTable("viaggi", {
  ...colonneComuni,
  // Lo slug finisce nell'indirizzo del sito (/viaggi/islanda-on-the-road): deve essere unico.
  slug: text("slug").notNull().unique(),
  titolo: text("titolo").notNull(),
  sottotitolo: text("sottotitolo").notNull().default(""),
  destinazione: text("destinazione").notNull(),
  descrizione: text("descrizione").notNull().default(""),
  durataGiorni: integer("durata_giorni").notNull(),
  // text[] è un "array" di Postgres: una colonna che contiene un elenco di testi.
  stili: text("stili").array().notNull().default([]),
  livello: livelloViaggio("livello").notNull().default("medio"),
  fasciaEta: text("fascia_eta").notNull().default(""),
  puntiForti: text("punti_forti").array().notNull().default([]),
  incluso: text("incluso").array().notNull().default([]),
  nonIncluso: text("non_incluso").array().notNull().default([]),
  infoUtili: text("info_utili").notNull().default(""),
  immagineUrl: text("immagine_url").notNull().default(""),
  stato: statoViaggio("stato").notNull().default("bozza"),
  istruzioniPagamento: text("istruzioni_pagamento").notNull().default(""),
});

export const tappeItinerario = pgTable(
  "tappe_itinerario",
  {
    ...colonneComuni,
    // "references" crea una chiave esterna: ogni tappa appartiene a un viaggio esistente.
    // onDelete cascade: se si cancella il viaggio, si cancellano anche le sue tappe.
    viaggioId: uuid("viaggio_id")
      .notNull()
      .references(() => viaggi.id, { onDelete: "cascade" }),
    giorno: integer("giorno").notNull(),
    titolo: text("titolo").notNull(),
    descrizione: text("descrizione").notNull().default(""),
  },
  // Lo stesso viaggio non può avere due volte il "giorno 3".
  (t) => [unique("tappa_giorno_unico").on(t.viaggioId, t.giorno)],
);

/** Una data in cui il viaggio parte, con il suo prezzo, i suoi posti e il suo coordinatore. */
export const partenze = pgTable(
  "partenze",
  {
    ...colonneComuni,
    // onDelete restrict: non si può cancellare un viaggio che ha delle partenze.
    viaggioId: uuid("viaggio_id")
      .notNull()
      .references(() => viaggi.id, { onDelete: "restrict" }),
    dataInizio: date("data_inizio", { mode: "string" }).notNull(),
    prezzoCentesimi: integer("prezzo_centesimi").notNull(),
    accontoCentesimi: integer("acconto_centesimi").notNull(),
    postiTotali: integer("posti_totali").notNull(),
    minimoPartecipanti: integer("minimo_partecipanti").notNull().default(1),
    coordinatore: text("coordinatore").notNull().default(""),
    annullata: boolean("annullata").notNull().default(false),
  },
  // Un indice rende veloce cercare le partenze per data (il sito lo fa a ogni pagina).
  (t) => [index("partenze_data_inizio_idx").on(t.dataInizio)],
);

/** Una persona iscritta a una partenza. */
export const iscrizioni = pgTable(
  "iscrizioni",
  {
    ...colonneComuni,
    // Il codice da usare come causale del bonifico, per esempio WTG-7KQ3PA.
    codice: text("codice").notNull().unique(),
    partenzaId: uuid("partenza_id")
      .notNull()
      .references(() => partenze.id, { onDelete: "restrict" }),
    stato: statoIscrizione("stato").notNull().default("richiesta"),
    nome: text("nome").notNull(),
    cognome: text("cognome").notNull(),
    email: text("email").notNull(),
    telefono: text("telefono").notNull(),
    dataNascita: date("data_nascita", { mode: "string" }),
    note: text("note").notNull().default(""),
  },
  (t) => [index("iscrizioni_partenza_idx").on(t.partenzaId)],
);

/** Un pagamento ricevuto, registrato a mano dall'organizzatore. */
export const pagamenti = pgTable("pagamenti", {
  ...colonneComuni,
  iscrizioneId: uuid("iscrizione_id")
    .notNull()
    .references(() => iscrizioni.id, { onDelete: "restrict" }),
  importoCentesimi: integer("importo_centesimi").notNull(),
  data: date("data", { mode: "string" }).notNull(),
  metodo: metodoPagamento("metodo").notNull(),
  nota: text("nota").notNull().default(""),
});

/**
 * Una spesa dell'agenzia: un costo di una partenza (partenza_id) o una spesa generale (partenza_id vuoto).
 * Le entrate non stanno qui: sono i pagamenti degli iscritti.
 */
export const spese = pgTable(
  "spese",
  {
    ...colonneComuni,
    // onDelete restrict: una partenza con delle spese non si può cancellare per sbaglio.
    partenzaId: uuid("partenza_id").references(() => partenze.id, { onDelete: "restrict" }),
    descrizione: text("descrizione").notNull(),
    categoria: categoriaSpesa("categoria").notNull(),
    importoCentesimi: integer("importo_centesimi").notNull(),
    // Quando è stata pagata o, se non è ancora pagata, quando va pagata.
    data: date("data", { mode: "string" }).notNull(),
    pagata: boolean("pagata").notNull().default(false),
    fornitore: text("fornitore").notNull().default(""),
    nota: text("nota").notNull().default(""),
  },
  (t) => [index("spese_partenza_idx").on(t.partenzaId), index("spese_data_idx").on(t.data)],
);

/**
 * La traduzione dei testi di un viaggio in una lingua (inglese o arabo). Una riga per
 * viaggio e lingua. Spiegazione completa in packages/shared/src/traduzione.ts e D36.
 */
export const traduzioniViaggi = pgTable(
  "traduzioni_viaggi",
  {
    ...colonneComuni,
    // cascade: se si cancella il viaggio, spariscono anche le sue traduzioni.
    viaggioId: uuid("viaggio_id")
      .notNull()
      .references(() => viaggi.id, { onDelete: "cascade" }),
    lingua: linguaTraduzione("lingua").notNull(),
    // jsonb: tutti i testi tradotti in una colonna sola, nella forma di TestiTradotti.
    // Così, se un domani si traduce un campo in più, non serve cambiare la tabella.
    testi: jsonb("testi").$type<TestiTradotti>().notNull(),
    stato: statoTraduzione("stato").notNull().default("da_rivedere"),
    // L'impronta del testo italiano da cui è stata fatta (o che è stata approvata):
    // se l'italiano cambia, non corrisponde più e la traduzione è "superata".
    improntaOriginale: text("impronta_originale").notNull(),
    approvataIl: timestamp("approvata_il", { withTimezone: true }),
  },
  (t) => [unique("traduzione_viaggio_lingua").on(t.viaggioId, t.lingua)],
);

// Le relazioni non creano niente nel database: servono a Drizzle per caricare
// dati collegati (un viaggio con le sue tappe e partenze) con una sola richiesta.
export const viaggiRelazioni = relations(viaggi, ({ many }) => ({
  tappe: many(tappeItinerario),
  partenze: many(partenze),
  traduzioni: many(traduzioniViaggi),
}));
export const traduzioniRelazioni = relations(traduzioniViaggi, ({ one }) => ({
  viaggio: one(viaggi, { fields: [traduzioniViaggi.viaggioId], references: [viaggi.id] }),
}));
export const tappeRelazioni = relations(tappeItinerario, ({ one }) => ({
  viaggio: one(viaggi, { fields: [tappeItinerario.viaggioId], references: [viaggi.id] }),
}));
export const partenzeRelazioni = relations(partenze, ({ one, many }) => ({
  viaggio: one(viaggi, { fields: [partenze.viaggioId], references: [viaggi.id] }),
  iscrizioni: many(iscrizioni),
  spese: many(spese),
}));
export const iscrizioniRelazioni = relations(iscrizioni, ({ one, many }) => ({
  partenza: one(partenze, { fields: [iscrizioni.partenzaId], references: [partenze.id] }),
  pagamenti: many(pagamenti),
}));
export const pagamentiRelazioni = relations(pagamenti, ({ one }) => ({
  iscrizione: one(iscrizioni, { fields: [pagamenti.iscrizioneId], references: [iscrizioni.id] }),
}));
export const speseRelazioni = relations(spese, ({ one }) => ({
  partenza: one(partenze, { fields: [spese.partenzaId], references: [partenze.id] }),
}));

// --- Accesso al gestionale (vedi docs/sicurezza.md) ---

/**
 * Le persone che possono entrare nel gestionale (gli organizzatori).
 * Chi si iscrive ai viaggi NON è qui: non ha un account (D17).
 * La password non si salva mai: si salva solo il suo "hash" scrypt, da cui non si torna indietro.
 */
export const utenti = pgTable("utenti", {
  ...colonneComuni,
  // Sempre in minuscolo, così "Mario@x.it" e "mario@x.it" sono la stessa persona.
  email: text("email").notNull().unique(),
  nome: text("nome").notNull(),
  hashPassword: text("hash_password").notNull(),
});

/**
 * Le sessioni aperte: una riga per ogni dispositivo che ha fatto il login.
 * Il browser tiene un codice casuale in un cookie; qui salviamo solo l'hash SHA-256 di quel
 * codice (id). Così, anche se qualcuno leggesse questa tabella, non potrebbe usare le sessioni.
 * Cancellare una riga = buttare fuori quel dispositivo.
 */
export const sessioni = pgTable(
  "sessioni",
  {
    id: text("id").primaryKey(),
    utenteId: uuid("utente_id")
      .notNull()
      .references(() => utenti.id, { onDelete: "cascade" }),
    creatoIl: timestamp("creato_il", { withTimezone: true }).notNull().defaultNow(),
    scadeIl: timestamp("scade_il", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessioni_utente_idx").on(t.utenteId)],
);

export const sessioniRelazioni = relations(sessioni, ({ one }) => ({
  utente: one(utenti, { fields: [sessioni.utenteId], references: [utenti.id] }),
}));

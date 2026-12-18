// Archivio degli utenti del gestionale e delle loro sessioni.
//
// Come funziona una sessione:
//  1. al login l'API crea un codice casuale lungo (il "token") e lo manda al browser in un cookie;
//  2. nel database salva solo l'hash SHA-256 del token, con la data di scadenza;
//  3. a ogni richiesta il browser rimanda il cookie: l'API calcola di nuovo l'hash e lo cerca.
// Il token non si può indovinare (32 byte casuali = 2^256 possibilità) e, siccome nel database
// c'è solo l'hash, chi leggesse la tabella non potrebbe comunque usarlo.
import { type Db, sessioni, utenti } from "@waintogo/db";
import { and, eq, gt, lt } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "./password.js";

/** Quanto dura una sessione: 30 giorni, poi bisogna rifare il login. */
export const DURATA_SESSIONE_GIORNI = 30;

export type Utente = { id: string; email: string; nome: string };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function trovaPerEmail(db: Db, email: string) {
  return db.query.utenti.findFirst({ where: eq(utenti.email, email.trim().toLowerCase()) });
}

/** Crea un utente, o gli cambia nome e password se l'email esiste già. */
export async function salvaUtente(db: Db, email: string, nome: string, password: string) {
  const valori = { email: email.trim().toLowerCase(), nome: nome.trim(), hashPassword: await hashPassword(password) };
  const [riga] = await db
    .insert(utenti)
    .values(valori)
    .onConflictDoUpdate({ target: utenti.email, set: { nome: valori.nome, hashPassword: valori.hashPassword } })
    .returning({ id: utenti.id });
  // Password nuova = tutte le sessioni vecchie vanno chiuse (se qualcuno la conosceva, resta fuori).
  await db.delete(sessioni).where(eq(sessioni.utenteId, riga!.id));
  return riga!.id;
}

export async function eliminaUtente(db: Db, email: string) {
  const eliminati = await db.delete(utenti).where(eq(utenti.email, email.trim().toLowerCase())).returning();
  return eliminati.length > 0;
}

export async function elencoUtenti(db: Db): Promise<Utente[]> {
  return db.select({ id: utenti.id, email: utenti.email, nome: utenti.nome }).from(utenti).orderBy(utenti.email);
}

/** Apre una sessione e restituisce il token da mettere nel cookie (l'unica volta che esiste in chiaro). */
export async function apriSessione(db: Db, utenteId: string) {
  const token = randomBytes(32).toString("base64url");
  const scadeIl = new Date(Date.now() + DURATA_SESSIONE_GIORNI * 86_400_000);
  // Già che ci siamo, buttiamo via le sessioni scadute: la tabella resta piccola.
  await db.delete(sessioni).where(lt(sessioni.scadeIl, new Date()));
  await db.insert(sessioni).values({ id: hashToken(token), utenteId, scadeIl });
  return token;
}

/** L'utente di una sessione valida (esiste e non è scaduta), altrimenti null. */
export async function utenteDellaSessione(db: Db, token: string): Promise<Utente | null> {
  const riga = await db.query.sessioni.findFirst({
    where: and(eq(sessioni.id, hashToken(token)), gt(sessioni.scadeIl, new Date())),
    with: { utente: { columns: { id: true, email: true, nome: true } } },
  });
  return riga?.utente ?? null;
}

export async function chiudiSessione(db: Db, token: string) {
  await db.delete(sessioni).where(eq(sessioni.id, hashToken(token)));
}

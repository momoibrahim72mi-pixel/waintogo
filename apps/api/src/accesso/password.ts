// Password: come si salvano e come si controllano.
//
// Una password non si salva mai così com'è. Si salva il suo "hash": un'impronta calcolata
// con scrypt, una funzione fatta apposta per essere LENTA e usare tanta memoria. Per chi la
// controlla al login è un attimo (circa 0,1 secondi); per chi ruba il database e prova
// miliardi di password a caso diventa lentissimo e costoso.
//
// Il "sale" (salt) è un valore casuale diverso per ogni password: due persone con la stessa
// password hanno hash diversi, e non si possono usare tabelle di hash già calcolate.
//
// scrypt è già dentro Node (node:crypto): nessuna libreria in più da installare e aggiornare.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Parametri di scrypt. N = quanto lavoro fare (potenza di 2), r = blocchi di memoria,
// p = parallelismo. Con N=2^16 e r=8 servono 64 MB di memoria per ogni controllo:
// sono i valori consigliati da OWASP (la guida di riferimento sulla sicurezza web).
const N = 2 ** 16;
const R = 8;
const P = 1;
const LUNGHEZZA = 32;
// maxmem deve essere più grande della memoria usata (128 * N * r byte = 64 MB).
const MAXMEM = 256 * 1024 * 1024;

function calcola(password: string, sale: Buffer, n: number, r: number, p: number) {
  return new Promise<Buffer>((risolvi, rifiuta) =>
    scrypt(password, sale, LUNGHEZZA, { N: n, r, p, maxmem: MAXMEM }, (errore, hash) =>
      errore ? rifiuta(errore) : risolvi(hash),
    ),
  );
}

/**
 * Restituisce il testo da salvare nel database, per esempio
 * "scrypt$65536$8$1$<sale>$<hash>". I parametri sono salvati insieme all'hash:
 * se un giorno li aumentiamo, le password vecchie si possono ancora controllare.
 */
export async function hashPassword(password: string) {
  const sale = randomBytes(16);
  const hash = await calcola(password, sale, N, R, P);
  return ["scrypt", N, R, P, sale.toString("base64"), hash.toString("base64")].join("$");
}

/** true se la password corrisponde all'hash salvato. */
export async function passwordGiusta(password: string, salvato: string) {
  const [tipo, n, r, p, sale, hash] = salvato.split("$");
  if (tipo !== "scrypt" || !n || !r || !p || !sale || !hash) return false;
  const atteso = Buffer.from(hash, "base64");
  const calcolato = await calcola(password, Buffer.from(sale, "base64"), Number(n), Number(r), Number(p));
  // timingSafeEqual confronta in un tempo sempre uguale: un confronto normale si ferma al primo
  // byte diverso, e misurando i tempi di risposta si potrebbe indovinare l'hash un pezzo alla volta.
  return calcolato.length === atteso.length && timingSafeEqual(calcolato, atteso);
}

/**
 * Un hash "finto" da controllare quando l'email non esiste. Così il login risponde in un tempo
 * simile che l'email esista o no, e non si può scoprire chi ha un account misurando i tempi.
 */
let hashFinto: Promise<string> | undefined;
export function hashPerEmailInesistente() {
  hashFinto ??= hashPassword(randomBytes(16).toString("hex"));
  return hashFinto;
}

/** Una password casuale robusta (per il primo accesso): 20 caratteri facili da copiare. */
export function passwordCasuale() {
  // base64url usa lettere, cifre, "-" e "_": niente caratteri che danno fastidio nei terminali.
  return randomBytes(15).toString("base64url");
}

/** La regola minima per una password scelta da una persona. */
export const LUNGHEZZA_MINIMA_PASSWORD = 12;

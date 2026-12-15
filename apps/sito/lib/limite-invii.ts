// Limite di invii del modulo di iscrizione per indirizzo IP (in memoria, sul server del sito).
//
// Perché qui e non nell'API: l'API riceve tutte le richieste dal server del sito, quindi
// per lei hanno tutte lo stesso indirizzo. Solo il sito vede l'indirizzo di chi visita.
//
// Da dove arriva l'IP: dall'intestazione X-Forwarded-For, che ogni proxy (in Kubernetes il
// Gateway/Ingress) allunga aggiungendo in fondo l'indirizzo da cui ha ricevuto la richiesta.
// Prendiamo l'ULTIMO valore: è quello scritto dal nostro proxy, l'unico di cui ci fidiamo.
// I valori prima li può scrivere chiunque, quindi un furbo potrebbe inventarli.
// (Se un giorno davanti al cluster ci sarà anche il proxy di Cloudflare, l'ultimo valore
//  sarà l'IP di Cloudflare: andrà letto CF-Connecting-IP. È scritto in docs/sicurezza.md.)
// Se manca (sito avviato senza proxy), Next lo riempie con l'indirizzo della connessione.
import "server-only";

const MASSIMO = 5;
const FINESTRA_MS = 10 * 60_000;
const invii = new Map<string, number[]>();

export function ipDa(xForwardedFor: string | null) {
  return xForwardedFor?.split(",").at(-1)?.trim() || "sconosciuto";
}

/** Segna un invio da questo IP; false se ne ha già fatti 5 negli ultimi 10 minuti. */
export function invioPermesso(ip: string, adesso = Date.now()) {
  const recenti = (invii.get(ip) ?? []).filter((t) => t > adesso - FINESTRA_MS);
  if (recenti.length >= MASSIMO) {
    invii.set(ip, recenti);
    return false;
  }
  recenti.push(adesso);
  invii.set(ip, recenti);
  // Pulizia, così la memoria non cresce all'infinito.
  if (invii.size > 10_000) {
    for (const [chiave, tempi] of invii) if (tempi.every((t) => t <= adesso - FINESTRA_MS)) invii.delete(chiave);
  }
  return true;
}

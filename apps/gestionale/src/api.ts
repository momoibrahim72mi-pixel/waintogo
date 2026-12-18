// Tutte le chiamate del gestionale verso l'API passano da qui.
// Gli indirizzi sono relativi (/api/...): in sviluppo li gira Vite, nei container nginx.
import type {
  Conti,
  Cruscotto,
  IscrizioneInput,
  Iscrizione,
  PagamentoInput,
  Partenza,
  PartenzaInput,
  Spesa,
  SpesaInput,
  StatoIscrizione,
  LinguaTraduzione,
  TestiTradotti,
  Traduzione,
  Viaggio,
  ViaggioInput,
} from "@waintogo/shared";

/** L'evento che segnala "non sei più collegato" (vedi Accesso.tsx). */
export const SESSIONE_SCADUTA = "waintogo:sessione-scaduta";

/** Chi ha fatto il login. */
export type Utente = { id: string; email: string; nome: string };

/** Un errore restituito dall'API, con i dettagli per mostrarlo nella pagina. */
export class ErroreApi extends Error {
  constructor(
    public stato: number,
    messaggio: string,
    /** Campo → messaggio, per gli errori di validazione (400). */
    public campi: Record<string, string> = {},
    /** Cosa manca, per le operazioni rifiutate (409). */
    public problemi: string[] = [],
  ) {
    super(messaggio);
  }
}

async function chiama<T>(metodo: string, percorso: string, corpo?: unknown): Promise<T> {
  let risposta: Response;
  try {
    risposta = await fetch(`/api${percorso}`, {
      method: metodo,
      headers: corpo === undefined ? {} : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroreApi(0, "Non riesco a contattare l'API. È avviata?");
  }
  // 401 = la sessione non c'è o è scaduta: avvisiamo la schermata di accesso (Accesso.tsx),
  // che mostra di nuovo il modulo di login al posto della pagina.
  if (risposta.status === 401 && percorso !== "/accesso/login") {
    window.dispatchEvent(new Event(SESSIONE_SCADUTA));
  }
  if (risposta.status === 204) return undefined as T;
  const dati = await risposta.json().catch(() => ({}));
  if (!risposta.ok) {
    throw new ErroreApi(risposta.status, dati.errore ?? "Errore inatteso", dati.campi, dati.problemi);
  }
  return dati as T;
}

/** Una partenza con viaggio, iscritti e pagamenti: la pagina "Iscritti". */
export type DettaglioPartenza = Partenza & {
  viaggio: { id: string; titolo: string; durataGiorni: number; istruzioniPagamento: string };
  iscrizioni: Iscrizione[];
  incassatoCentesimi: number;
  spese: Spesa[];
  costiCentesimi: number;
};

/** Le traduzioni di un viaggio e il nome del traduttore automatico (null se non configurato). */
export type StatoTraduzioni = { automatica: string | null; traduzioni: Traduzione[] };

export const api = {
  // Il cookie di sessione lo gestisce il browser da solo: il JavaScript non lo vede mai (HttpOnly).
  login: (email: string, password: string) => chiama<Utente>("POST", "/accesso/login", { email, password }),
  logout: () => chiama<void>("POST", "/accesso/logout"),
  io: () => chiama<Utente>("GET", "/accesso/io"),

  cruscotto: () => chiama<Cruscotto>("GET", "/cruscotto"),

  elencoViaggi: () => chiama<Viaggio[]>("GET", "/viaggi"),
  viaggio: (id: string) => chiama<Viaggio>("GET", `/viaggi/${id}`),
  creaViaggio: (dati: ViaggioInput) => chiama<Viaggio>("POST", "/viaggi", dati),
  aggiornaViaggio: (id: string, dati: ViaggioInput) => chiama<Viaggio>("PUT", `/viaggi/${id}`, dati),
  pubblica: (id: string) => chiama<Viaggio>("POST", `/viaggi/${id}/pubblica`),
  ritira: (id: string) => chiama<Viaggio>("POST", `/viaggi/${id}/ritira`),
  eliminaViaggio: (id: string) => chiama<void>("DELETE", `/viaggi/${id}`),

  traduzioni: (id: string) => chiama<StatoTraduzioni>("GET", `/viaggi/${id}/traduzioni`),
  salvaTraduzione: (id: string, lingua: LinguaTraduzione, testi: TestiTradotti) =>
    chiama<StatoTraduzioni>("PUT", `/viaggi/${id}/traduzioni/${lingua}`, testi),
  traduciAutomaticamente: (id: string, lingua: LinguaTraduzione) =>
    chiama<StatoTraduzioni>("POST", `/viaggi/${id}/traduzioni/${lingua}/automatica`),
  approvaTraduzione: (id: string, lingua: LinguaTraduzione) =>
    chiama<StatoTraduzioni>("POST", `/viaggi/${id}/traduzioni/${lingua}/approva`),

  creaPartenza: (viaggioId: string, dati: PartenzaInput) =>
    chiama<DettaglioPartenza>("POST", `/viaggi/${viaggioId}/partenze`, dati),
  partenza: (id: string) => chiama<DettaglioPartenza>("GET", `/partenze/${id}`),
  aggiornaPartenza: (id: string, dati: PartenzaInput) => chiama<DettaglioPartenza>("PUT", `/partenze/${id}`, dati),
  annullaPartenza: (id: string) => chiama<DettaglioPartenza>("POST", `/partenze/${id}/annulla`),
  riattivaPartenza: (id: string) => chiama<DettaglioPartenza>("POST", `/partenze/${id}/riattiva`),
  eliminaPartenza: (id: string) => chiama<void>("DELETE", `/partenze/${id}`),

  aggiungiIscritto: (partenzaId: string, dati: IscrizioneInput) =>
    chiama<DettaglioPartenza>("POST", `/partenze/${partenzaId}/iscrizioni`, dati),
  cambiaStatoIscrizione: (id: string, stato: StatoIscrizione) =>
    chiama<DettaglioPartenza>("POST", `/iscrizioni/${id}/stato`, { stato }),
  registraPagamento: (iscrizioneId: string, dati: PagamentoInput) =>
    chiama<DettaglioPartenza>("POST", `/iscrizioni/${iscrizioneId}/pagamenti`, dati),
  eliminaPagamento: (id: string) => chiama<DettaglioPartenza>("DELETE", `/pagamenti/${id}`),

  /** filtro: nessuno = tutte, "generali" = senza partenza, oppure l'id di una partenza. */
  spese: (filtro?: string) => chiama<Spesa[]>("GET", filtro ? `/spese?partenza=${filtro}` : "/spese"),
  creaSpesa: (dati: SpesaInput) => chiama<Spesa>("POST", "/spese", dati),
  aggiornaSpesa: (id: string, dati: SpesaInput) => chiama<Spesa>("PUT", `/spese/${id}`, dati),
  eliminaSpesa: (id: string) => chiama<void>("DELETE", `/spese/${id}`),
  conti: (anno?: number) => chiama<Conti>("GET", anno ? `/conti?anno=${anno}` : "/conti"),
};

/** I dati di una spesa esistente, pronti da rimandare all'API (senza id e partenza). */
export function datiSpesa(s: Spesa): SpesaInput {
  const { id: _id, partenza: _partenza, ...dati } = s;
  return dati;
}

// La porta del gestionale: se non c'è una sessione valida mostra il modulo di login,
// altrimenti mostra l'app. Vale sia per la versione completa sia per la webapp del telefono.
//
// Attenzione: questa schermata è solo una comodità per chi usa il gestionale. La vera
// protezione è nell'API, che rifiuta con 401 ogni richiesta senza sessione (vedi
// apps/api/src/accesso/protezione.ts). Chi aprisse i file JavaScript del gestionale senza
// login vedrebbe com'è fatta l'app, ma nessun dato: i dati arrivano solo dall'API.
import { createContext, type FormEvent, type ReactNode, useContext, useEffect, useState } from "react";
import { api, ErroreApi, SESSIONE_SCADUTA, type Utente } from "./api";

type StatoAccesso = { utente: Utente; esci: () => Promise<void> };
const ContestoAccesso = createContext<StatoAccesso | null>(null);

/** L'utente collegato e la funzione per uscire, da usare dentro l'app. */
export function useAccesso() {
  const c = useContext(ContestoAccesso);
  if (!c) throw new Error("useAccesso va usato dentro <Accesso>");
  return c;
}

export function Accesso({ children }: { children: ReactNode }) {
  // undefined = stiamo ancora chiedendo all'API; null = non collegato.
  const [utente, setUtente] = useState<Utente | null | undefined>(undefined);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    api
      .io()
      .then(setUtente)
      .catch((e) => {
        setUtente(null);
        // 401 è normale (non collegato); altri errori (API spenta...) li mostriamo.
        if (!(e instanceof ErroreApi && e.stato === 401)) setErrore(e.message);
      });
    // Se una qualunque richiesta riceve 401 (sessione scaduta o chiusa), si torna al login.
    const scaduta = () => setUtente(null);
    window.addEventListener(SESSIONE_SCADUTA, scaduta);
    return () => window.removeEventListener(SESSIONE_SCADUTA, scaduta);
  }, []);

  if (utente === undefined) return <p className="accesso-attesa">Caricamento…</p>;
  if (utente === null) return <ModuloLogin erroreIniziale={errore} entrato={setUtente} />;

  const esci = async () => {
    await api.logout().catch(() => {});
    setUtente(null);
  };
  return <ContestoAccesso.Provider value={{ utente, esci }}>{children}</ContestoAccesso.Provider>;
}

function ModuloLogin(props: { erroreIniziale: string; entrato: (u: Utente) => void }) {
  const [errore, setErrore] = useState(props.erroreIniziale);
  const [occupato, setOccupato] = useState(false);

  async function invia(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dati = new FormData(e.currentTarget);
    setOccupato(true);
    setErrore("");
    try {
      props.entrato(await api.login(String(dati.get("email")), String(dati.get("password"))));
    } catch (err) {
      setErrore((err as Error).message);
    } finally {
      setOccupato(false);
    }
  }

  return (
    <main className="accesso">
      <form className="riquadro accesso-modulo" onSubmit={invia}>
        <h1>
          Waintogo <span>gestionale</span>
        </h1>
        {/* autocomplete: così il telefono e il gestore di password compilano da soli i campi. */}
        <label className="campo">
          <span className="etichetta">Email</span>
          <input name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className="campo">
          <span className="etichetta">Password</span>
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {errore && (
          <p className="messaggio-errore" role="alert">
            {errore}
          </p>
        )}
        <button type="submit" className="pulsante primario" disabled={occupato}>
          {occupato ? "Entro…" : "Entra"}
        </button>
      </form>
    </main>
  );
}

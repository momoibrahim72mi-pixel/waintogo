// Un semplice "contatore di tentativi" in memoria, per fermare chi prova a indovinare.
//
// Esempio: al massimo 5 login sbagliati in 15 minuti per la stessa email. Ogni tentativo
// sbagliato si segna; quando la finestra di tempo passa, il contatore riparte da zero.
//
// Sta in memoria (non nel database) perché è semplice e veloce. Limiti accettati:
//  - se l'API si riavvia, i contatori si azzerano;
//  - se un giorno gireranno più copie dell'API, ognuna avrà i suoi contatori.
// Per un gestionale usato da poche persone va bene così (vedi docs/sicurezza.md).
export class Limite {
  private conteggi = new Map<string, { volte: number; finoA: number }>();

  constructor(
    private massimo: number,
    private finestraMs: number,
    private adesso: () => number = Date.now,
  ) {}

  /** true se questa chiave ha già finito i tentativi. */
  superato(chiave: string) {
    const c = this.conteggi.get(chiave);
    if (!c) return false;
    if (c.finoA <= this.adesso()) {
      this.conteggi.delete(chiave);
      return false;
    }
    return c.volte >= this.massimo;
  }

  /** Segna un tentativo (per esempio una password sbagliata). */
  segna(chiave: string) {
    const ora = this.adesso();
    const c = this.conteggi.get(chiave);
    if (!c || c.finoA <= ora) this.conteggi.set(chiave, { volte: 1, finoA: ora + this.finestraMs });
    else c.volte++;
    // Pulizia: la mappa non deve crescere senza fine se arrivano tante chiavi diverse.
    if (this.conteggi.size > 10_000) {
      for (const [k, v] of this.conteggi) if (v.finoA <= ora) this.conteggi.delete(k);
    }
  }

  azzera(chiave: string) {
    this.conteggi.delete(chiave);
  }
}

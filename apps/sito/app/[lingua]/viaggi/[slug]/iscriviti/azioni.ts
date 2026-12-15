"use server";
// Una "Server Action": una funzione che gira sul server del sito ma si può chiamare
// direttamente da un modulo nel browser. Riceve i campi del modulo (FormData), li manda
// all'API e restituisce l'esito, che il modulo mostra (errori o pagina di conferma).
//
// Due difese contro i programmi che inviano il modulo in automatico (ogni richiesta tiene un posto):
//  - la "trappola": un campo invisibile alle persone (sito_web). Un programma che compila tutti
//    i campi lo riempie, una persona no. Se è pieno, la richiesta non arriva all'API;
//  - al massimo 5 invii ogni 10 minuti dallo stesso indirizzo IP (lib/limite-invii.ts).
// Le Server Action di Next controllano anche che la richiesta parta da questo sito (intestazione
// Origin uguale all'indirizzo del sito): un'altra pagina non può inviare il modulo al posto tuo.
import { headers } from "next/headers";
import { inviaIscrizione, type EsitoIscrizione } from "../../../../../lib/api";
import { invioPermesso, ipDa } from "../../../../../lib/limite-invii";

export type Stato = EsitoIscrizione | null;

export async function richiediPosto(_precedente: Stato, modulo: FormData): Promise<Stato> {
  const testo = (nome: string) => String(modulo.get(nome) ?? "");
  if (testo("sito_web") !== "") {
    return { ok: false, errore: "Qualcosa è andato storto, riprova", campi: {} };
  }
  const ip = ipDa((await headers()).get("x-forwarded-for"));
  if (!invioPermesso(ip)) {
    return { ok: false, errore: "Troppe richieste, riprova tra qualche minuto", campi: {}, motivo: "troppe" };
  }
  return inviaIscrizione({
    partenzaId: testo("partenzaId"),
    nome: testo("nome"),
    cognome: testo("cognome"),
    email: testo("email"),
    telefono: testo("telefono"),
    dataNascita: testo("dataNascita"),
    note: testo("note"),
    // Una casella spuntata arriva come "on"; non spuntata non arriva affatto.
    privacy: modulo.get("privacy") === "on",
  });
}

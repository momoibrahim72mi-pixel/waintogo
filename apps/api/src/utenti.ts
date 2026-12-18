// Gestione degli account del gestionale, dal terminale. Non esiste una pagina per crearli:
// solo chi ha accesso al server (o al cluster) può farlo.
//
//   pnpm --filter @waintogo/api utenti elenco
//   pnpm --filter @waintogo/api utenti crea  mario@esempio.it "Mario Rossi"
//   pnpm --filter @waintogo/api utenti password mario@esempio.it     (nuova password)
//   pnpm --filter @waintogo/api utenti elimina mario@esempio.it
//
// Nel cluster, dentro il container dell'API:
//   kubectl exec -it deploy/api -- node dist/utenti.js crea mario@esempio.it "Mario Rossi"
//
// "crea" e "password" generano una password casuale robusta e la mostrano UNA volta sola.
// Non la scegliamo a mano: così non finisce mai nella cronologia del terminale.
import { applicaMigrazioni, creaDb } from "@waintogo/db";
import { z } from "zod";
import * as archivio from "./accesso/archivio.js";
import { passwordCasuale } from "./accesso/password.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Manca DATABASE_URL (vedi .env.example)");
  process.exit(1);
}

const [comando, email = "", nome = ""] = process.argv.slice(2);
const { db, chiudi } = creaDb(url);
await applicaMigrazioni(db);

const emailValida = (e: string) => z.email().safeParse(e.trim()).success;

try {
  switch (comando) {
    case "elenco": {
      const tutti = await archivio.elencoUtenti(db);
      if (tutti.length === 0) console.log("Nessun utente. Creane uno con: utenti crea <email> <nome>");
      for (const u of tutti) console.log(`${u.email}  (${u.nome})`);
      break;
    }
    case "crea":
    case "password": {
      if (!emailValida(email)) throw new Error("Email non valida");
      const esistente = await archivio.trovaPerEmail(db, email);
      if (comando === "crea" && esistente) throw new Error("Esiste già: per cambiare password usa 'password'");
      if (comando === "password" && !esistente) throw new Error("Utente non trovato");
      const nomeFinale = comando === "crea" ? nome : esistente!.nome;
      if (!nomeFinale.trim()) throw new Error("Scrivi anche il nome, tra virgolette");
      const password = passwordCasuale();
      await archivio.salvaUtente(db, email, nomeFinale, password);
      console.log(`Fatto. Password per ${email.trim().toLowerCase()}:\n\n    ${password}\n`);
      console.log("Salvala in un gestore di password: non verrà mostrata di nuovo.");
      if (comando === "password") console.log("Tutti i dispositivi collegati con la vecchia password sono stati scollegati.");
      break;
    }
    case "elimina": {
      if (!(await archivio.eliminaUtente(db, email))) throw new Error("Utente non trovato");
      console.log("Utente eliminato, e con lui tutte le sue sessioni.");
      break;
    }
    default:
      console.log("Comandi: elenco | crea <email> <nome> | password <email> | elimina <email>");
      process.exitCode = 1;
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await chiudi();
}

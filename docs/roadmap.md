# Roadmap dell'MVP

| # | Tappa | Stato |
|---|---|---|
| 1 | Scheletro del monorepo, Docker, avvio in locale, CI | ✅ PR #1 |
| 2 | Database (Drizzle) e API dei viaggi, gestionale per creare e pubblicare viaggi | ✅ PR #2 |
| 3 | **Concept v1**: partenze, sito pubblico con catalogo e richiesta di iscrizione, gestionale con cruscotto, iscritti e pagamenti manuali | ✅ PR #3 |
| 3b | Webapp del gestionale per telefono, sotto `/webapp`, installabile | ✅ PR #4 |
| 4 | Login nel gestionale (indispensabile prima di metterlo online); i ruoli arriveranno quando servono | ✅ login con il controllo di sicurezza (PR di dicembre) |
| 5 | Email automatiche: conferma della richiesta con i dati per bonifico/Revolut, conferma pagamento, promemoria del saldo | |
| 6 | Conti nel gestionale: spese, saldo e margine per partenza (anticipata su richiesta di Mohamed) | ✅ PR #5 |
| 3c | Sito ripensato per il telefono: una pagina sola sul prossimo viaggio, viaggi passati, cosa facciamo (parere di Mohamed) | ✅ PR #6 |
| 3d | Sito in inglese e arabo (richiesta di Mohamed) | ✅ PR #9 |
| 3e | Traduzioni dei viaggi: le prepara Claude, le approva Mohamed nel gestionale | 🔄 questa PR |
| S1 | Controllo di sicurezza dell'applicazione: login, freni alle iscrizioni, intestazioni di sicurezza (richiesta di Mohamed) | 🔄 questa PR |

La lista completa delle idee per il gestionale, in ordine di utilità, è in [concept.md](concept.md).

Dopo l'MVP: immagini su Object Storage, costruzione delle immagini ARM64 in CI e invio al registry OCI, eventuali pagamenti online.

## Tappa 1 – cosa è stato fatto

- Monorepo pnpm + Turborepo con tre app TypeScript: `sito`, `gestionale`, `api`.
- Un endpoint `/health` sull'API e sul sito, che Kubernetes userà per sapere se i container sono vivi. Sul gestionale c'è `/healthz` in nginx.
- Il gestionale chiama l'API e mostra se risponde, per provare che le due parti si parlano.
- Un Dockerfile per ogni app, in due fasi e senza root, e `docker-compose.yml` con Postgres 17.
- Una CI su GitHub Actions che controlla i tipi e compila tutto a ogni push e PR.
- Verifica: le tre immagini costruite e avviate insieme a Postgres, tutte rispondono.

## Tappa 2 – cosa è stato fatto

- **`packages/db`**: tabelle `viaggi` e `tappe_itinerario` con Drizzle, la prima migrazione (`drizzle/0000_viaggi.sql`) e le funzioni per collegarsi e migrare.
- **`packages/shared`**: le regole di un viaggio valido (Zod), la regola "cosa manca per pubblicare" e le conversioni euro ↔ centesimi.
- **API**: sette rotte per i viaggi (elenco, dettaglio, crea, modifica, pubblica, ritira, elimina), con errori chiari campo per campo.
- **Gestionale**: elenco dei viaggi, modulo con itinerario, pulsanti Pubblica, Riporta in bozza ed Elimina. Il pulsante Pubblica dice cosa manca.
- **Test**: 6 sulle regole condivise e 9 sulle API, su un Postgres vero (`waintogo_test`). La CI ora accende un Postgres e li esegue a ogni PR.
- **Verifica**: flusso completo nel browser (crea, errori, completa, pubblica) e nei container, con le migrazioni applicate all'avvio.

## Tappa 3 (concept v1) – cosa è stato fatto

Il concept completo è in [concept.md](concept.md). In pratica:

- **Modello dati**: il viaggio è la scheda del catalogo; date, prezzi e posti stanno nelle **partenze** (un viaggio può partire più volte). Nuove tabelle `partenze`, `iscrizioni`, `pagamenti`. La migrazione `0001` sposta i viaggi esistenti nelle partenze senza perdere dati.
- **Sito pubblico** (Next.js): home, catalogo con filtri (stile, mese, durata, prezzo), pagina del viaggio (in breve, itinerario, incluso/non incluso, partenze con etichette "garantita", "ultimi posti", "completo"), richiesta di iscrizione con codice di prenotazione e istruzioni di pagamento, pagina "Come funziona" con le domande frequenti.
- **API**: rotte pubbliche `/pubblico/*` per il sito, rotte per partenze, iscrizioni, pagamenti e cruscotto. L'ultimo posto non può essere preso da due persone insieme (blocco `FOR UPDATE`, vedi D16).
- **Gestionale**: cruscotto con le cose da fare, viaggi con tutti i campi nuovi, partenze dentro ogni viaggio, pagina degli iscritti con pagamenti, iscrizione a mano ed esportazione CSV.
- **Dati di esempio**: `pnpm --filter @waintogo/api esempi` crea 4 viaggi e qualche iscritto (vedi [sviluppo.md](sviluppo.md)).
- **Test**: 11 sulle regole condivise, 22 sulle API (compreso il test dell'ultimo posto conteso). Prova completa nel browser di sito e gestionale, da computer e da telefono.

## Tappa 3b (webapp per telefono) – cosa è stato fatto

- Il gestionale ha ora due interfacce: la **versione completa** (`/`) e la **webapp per telefono** (`/webapp`). Stesso codice, stessa API, stessi dati (decisione D22).
- Schermate della webapp: **Oggi** (prossima partenza e cose da fare), **Partenze**, **iscritti di una partenza** con filtri, contatti (chiama, WhatsApp, email), registrazione veloce di un pagamento e cambio di stato.
- **Installabile** (PWA): manifest, icone e un service worker che salva solo i file dell'app, mai i dati (D23). Controllato con gli strumenti di Chrome: nessun errore di installabilità.
- Verifica: prova completa con Playwright su un iPhone simulato, anche senza rete, e immagine Docker con nginx.

## Tappa 6 (spese e conti) – cosa è stato fatto

- Nuova tabella **`spese`** (migrazione `0002_spese.sql`): costi di una partenza o spese generali, pagate o da pagare, con categoria e fornitore. Spiegazione in [modello-dati.md](modello-dati.md).
- **API**: rotte `/spese` e `GET /conti` (saldo, mesi, margini). La pagina di una partenza riceve anche le sue spese e il totale dei costi.
- **Gestionale (computer)**: nuova pagina **Conti** nel menu; nella pagina di una partenza, il **margine** e le **spese della partenza**.
- **Webapp (telefono)**: nuova scheda **Conti** con il saldo, le spese da pagare (un tocco per segnarle pagate) e un modulo per registrare una spesa al volo.
- **Dati di esempio**: 6 spese (5 sul Marocco, 1 generale).
- **Test**: 3 nuovi test condivisi e 3 nuovi test dell'API, con un caso completo (acconti, saldo, annullamento con rimborso, spese pagate e da pagare, spesa generale) controllato al centesimo.

## Tappa 3c (sito per il telefono) – cosa è stato fatto

- **Home in una pagina sola** (D26): "Scopri il nostro prossimo viaggio", la scheda del prossimo viaggio con "Prenota il tuo posto", cosa facciamo (viaggi, weekend trip, day trip, retreat), viaggi passati, chi siamo, FAQ, contatti e il pulsante finale al centro.
- **Menu in alto a destra**: ☰ sul telefono, voci in fila sul computer.
- **Tolti** il catalogo con i filtri (`/viaggi`) e la pagina "Come funziona": i vecchi indirizzi portano alla home. La domanda "Come si prenota?" è entrata nelle FAQ.
- **Stile nuovo** (D27), meno "agenzia": titoli grandi, sezioni scure, riquadri colorati.
- **Pagina del viaggio**: barra "Prenota" fissa in basso sul telefono.
- **API**: nuova rotta `GET /pubblico/viaggi-passati`, con un test. Due viaggi passati nei dati di esempio.
- **Da completare con Mohamed**: testo di "Chi siamo", contatti veri in `apps/sito/lib/contatti.ts`, testi di "Cosa facciamo".

## Tappa 3d (sito in inglese e arabo) – cosa è stato fatto

Tutto spiegato in [lingue.md](lingue.md); decisioni D28, D29, D30.

- **Tre lingue** sul sito pubblico: italiano (`/`), inglese (`/en`), arabo (`/ar`). Il gestionale resta in italiano.
- **Selettore IT · EN · عربي** sempre visibile in alto, anche sul telefono; porta alla stessa pagina nell'altra lingua e ricorda la scelta.
- **Prima visita**: il sito apre la lingua del telefono, se è inglese o arabo.
- **Arabo da destra a sinistra**: tutta l'impaginazione si rovescia (CSS con proprietà logiche), caratteri e interlinea adatti, plurali arabi corretti.
- **Testi fissi** (menu, home, FAQ, pagina del viaggio, modulo, ricevuta, errori) in tre dizionari controllati da TypeScript.
- **Date e prezzi** nel formato di ogni lingua; link `hreflang` per Google.
- **Testi dei viaggi**: per ora restano in italiano con un avviso (D30). Completato nella tappa 3e.
- **Da fare**: rilettura dei testi arabi da una persona di madrelingua.

## Tappa 3e (traduzioni dei viaggi) – cosa è stato fatto

Decisione D36; come si usa in [lingue.md](lingue.md).

- Nuova tabella **`traduzioni_viaggi`** (migrazione `0004_traduzioni.sql`): testi tradotti in jsonb, stato, impronta dell'italiano.
- **API**: quattro rotte `/viaggi/:id/traduzioni...` (leggi, salva bozza, traduci in automatico, approva). Il sito riceve solo le traduzioni approvate e aggiornate.
- **Gestionale**: sezione "Traduzioni per il sito" nella scheda del viaggio, con "Copia il testo per la traduzione", "Incolla la traduzione", il confronto italiano/traduzione campo per campo e "Approva e pubblica sul sito".
- **Sito**: titoli, descrizioni, itinerari, tessere dei viaggi passati e ricevuta nella lingua della pagina quando la traduzione è approvata; altrimenti l'italiano con l'avviso.
- **Traduttore automatico** facoltativo (DeepL o LibreTranslate), spento finché non si mette una chiave.
- **Test**: 7 nuovi sulle API (bozza, approvazione, giorni diversi, traduzione automatica, "superata", cosa vede il sito) e 2 sulle regole condivise.
- **Prova completa** nel browser: Marocco copiato, tradotto da Claude, incollato e approvato; il sito in arabo e in inglese mostra il viaggio tradotto.

- **Unione con il controllo di sicurezza (S1)**: migrazione rinumerata in `0004_traduzioni.sql`, decisione in D36; le istruzioni di pagamento tradotte arrivano solo nella ricevuta, come quelle italiane.

## Controllo di sicurezza (S1) – cosa è stato fatto

Tutto spiegato in [sicurezza.md](sicurezza.md); decisioni D31-D35.

- **Login nel gestionale** (versione completa e webapp): email e password, sessioni nel database, cookie protetti, blocco dopo 5 tentativi sbagliati, pulsante "Esci". L'API è chiusa per default: senza login ogni rotta del gestionale risponde 401.
- **Account dal terminale**: comando `utenti` (crea, elenco, password, elimina) con password generate. Nuove tabelle `utenti` e `sessioni` (migrazione `0003_accesso.sql`).
- **Iscrizioni dal sito**: trappola per i programmi automatici, 5 invii ogni 10 minuti per IP, una richiesta per email e partenza, freno di 30 richieste all'ora; messaggi tradotti in inglese e arabo.
- **Intestazioni di sicurezza** su sito (CSP con nonce) e gestionale (CSP senza script in linea), versioni dei server nascoste.
- **Altro**: errori interni senza dettagli, CSV degli iscritti protetto dalle formule, IBAN solo nella ricevuta, `/api/pubblico` bloccato nel gestionale, porte di docker compose solo su localhost, dipendenza `esbuild` aggiornata, corpo delle richieste limitato a 100 KB, cookie oscurati nei log.
- **Test**: 18 nuovi test dell'API (44 in tutto). Prova nel browser: login sbagliato e giusto, cruscotto, webapp ed "Esci" su nginx con la configurazione vera; sul sito invio, doppione (anche in arabo) e limite per IP, nessun errore di CSP; CSV con un nome "malevolo".

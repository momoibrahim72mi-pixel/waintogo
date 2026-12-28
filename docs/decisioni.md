# Decisioni tecniche

Ogni decisione ha: cosa abbiamo scelto, perché e cosa abbiamo scartato.
Se una decisione cambia, non si cancella: si aggiunge una nuova voce che la sostituisce.

---

### D1 – Un solo linguaggio: TypeScript
*2026-11-09 · confermata da Mohamed*

**Scelta:** TypeScript per sito, gestionale e API.
**Perché:** si impara un linguaggio solo. I tipi (per esempio "com'è fatto un viaggio") si scrivono una volta e si usano ovunque, e TypeScript segnala molti errori prima di eseguire il codice.
**Scartate:** Python/Django o Go per l'API, che avrebbero significato due linguaggi e tipi duplicati.

### D2 – Monorepo con pnpm e Turborepo
*2026-11-09*

**Scelta:** un solo repository (`waintogo`) con tutte le app in `apps/` e il codice condiviso in `packages/`.
**Perché:** una modifica che tocca API e gestionale finisce in una sola pull request. pnpm installa le dipendenze una volta e le condivide, mentre Turborepo lancia build e controlli su tutte le app insieme e non rifà quello che non è cambiato.
**Scartate:** un repo per app, che avrebbe reso più difficile tenere allineati i tipi condivisi.

### D3 – Sito pubblico con Next.js
*2026-11-09*

**Scelta:** Next.js con rendering sul server e `output: "standalone"`.
**Perché:** le pagine dei viaggi devono essere trovate su Google, e con l'SSR il motore di ricerca riceve l'HTML già completo. L'output standalone produce un server minimo, quindi l'immagine Docker resta piccola.

### D4 – Gestionale con React + Vite servito da nginx, separato dal sito
*2026-11-09*

**Scelta:** il gestionale è un'app React a parte, compilata in file statici e servita da nginx.
**Perché:** non ha bisogno di SEO (sta dietro il login). Una volta compilato occupa circa 5 MB di RAM con nginx, il valore più basso possibile, cosa importante perché il cluster è gratuito.
**Scartata:** mettere il gestionale dentro Next.js sotto `/admin`. Sarebbe un container in meno, ma il processo Node del sito diventerebbe più pesante e un problema del gestionale potrebbe far cadere anche il sito pubblico.

### D5 – API con Fastify
*2026-11-09*

**Scelta:** Fastify.
**Perché:** è leggero e veloce, ha una buona integrazione con TypeScript e valida i dati in ingresso.
**Scartate:** NestJS, più pesante e con molti concetti da imparare all'inizio. Express è più vecchio e ha un supporto a TypeScript meno curato.

### D6 – Database PostgreSQL con Drizzle ORM
*2026-11-09 · Drizzle arriva nella tappa 2*

**Scelta:** PostgreSQL, con Drizzle per descrivere le tabelle in TypeScript e generare le migrazioni.
**Perché:** Postgres è affidabile e gratuito, e nel cluster lo gestisce CloudNativePG con i backup su Object Storage. Con Drizzle le query restano vicine all'SQL vero, così si impara anche l'SQL.

### D7 – Container leggeri, multi-architettura e senza root
*2026-11-09*

**Scelta:** Dockerfile in due fasi (compilazione e immagine finale), immagini base `node:22-alpine` e `nginx-unprivileged`, processi che non girano come root.
**Perché:** le immagini restano piccole, funzionano sia sul PC (amd64) sia su OCI (arm64), e se qualcuno sfruttasse un bug avrebbe meno permessi.

### D8 – Pagamenti manuali, niente Stripe per ora
*2026-11-09 · decisa da Mohamed*

**Scelta:** pagamenti con bonifico o Revolut. Chi si iscrive riceve i dati per email, l'organizzatore registra a mano i pagamenti ricevuti nel gestionale, e lo stato (da pagare, acconto, saldato) viene calcolato.
**Perché:** si parte senza costi né burocrazia. I pagamenti online si potranno aggiungere più avanti senza cambiare il modello dati.

### D9 – Regole di validità scritte una volta sola, con Zod
*2026-11-09 · tappa 2*

**Scelta:** le regole di un viaggio valido stanno in `packages/shared`, scritte con Zod. Le usano sia l'API sia il gestionale.
**Perché:** il gestionale mostra gli errori subito, accanto al campo, senza aspettare il server. L'API rifiuta comunque i dati sbagliati, anche se arrivano da altrove: non ci si fida mai di quello che arriva dal browser. Le regole sono identiche nei due posti perché sono lo stesso codice. Zod genera anche i tipi TypeScript, quindi non vanno riscritti.

### D10 – Le migrazioni si applicano all'avvio dell'API
*2026-11-09 · tappa 2*

**Scelta:** quando parte, l'API applica le migrazioni mancanti (`applicaMigrazioni` in `packages/db`).
**Perché:** è il modo più semplice con una sola copia dell'API: non serve un passo separato e il database è sempre allineato al codice.
**Quando cambiarla:** se un giorno gireranno più copie dell'API, partirebbero tutte insieme provando a migrare. A quel punto si sposta il passo in un Job di Kubernetes che gira prima del deploy.

### D11 – Lo slug di un viaggio non cambia
*2026-11-09 · tappa 2*

**Scelta:** l'indirizzo del viaggio (`/viaggi/islanda-agosto-2027`) si genera alla creazione e resta fisso anche se si cambia il titolo.
**Perché:** i link condivisi su WhatsApp o sui social continuano a funzionare, e Google non perde la pagina.

### D12 – API con "sostituisci tutto" (PUT) per i viaggi
*2026-11-09 · tappa 2*

**Scelta:** per modificare un viaggio, il gestionale manda il viaggio intero, itinerario compreso (`PUT /viaggi/:id`), e l'API lo sostituisce in una transazione.
**Perché:** il modulo ha già tutti i dati, quindi è più semplice e senza casi strani di "modifiche parziali".
**Scartata:** `PATCH` con i soli campi cambiati, più efficiente ma con più logica da scrivere e da testare. Nella spiegazione della tappa avevo indicato PATCH: ho cambiato idea scrivendo il codice per questo motivo.

### D13 – Navigazione del gestionale con React Router
*2026-11-09 · tappa 2*

**Scelta:** React Router in modalità semplice (`<BrowserRouter>` + `<Routes>`), con dati caricati dentro le pagine.
**Perché:** è lo standard per le app React, e ogni pagina ha il suo indirizzo, quindi si può aggiornare o condividere. nginx rimanda ogni indirizzo a `index.html` (vedi `nginx.conf`) e poi è React Router a scegliere la pagina.

### D14 – Il viaggio è la scheda, le date sono "partenze"
*2026-11-11 · concept v1*

**Scelta:** un viaggio (titolo, itinerario, incluso...) può avere più **partenze**, ognuna con data, prezzo, acconto, posti, minimo di partecipanti e coordinatore. Sostituisce l'idea della tappa 2, dove date e prezzo stavano nel viaggio.
**Perché:** è come funzionano WeRoad e Sivola. Lo stesso viaggio parte più volte all'anno, magari con prezzi diversi in alta stagione, e così non si copia la scheda per ogni data. Anche lo slug ora non contiene più il mese (`/viaggi/islanda-on-the-road`), perché il viaggio non ha più una data sua.
**Scartata:** tenere un viaggio per ogni data. È più semplice all'inizio, ma con 10 date si avrebbero 10 schede da tenere allineate a mano.

### D15 – Il posto è tenuto dal momento della richiesta
*2026-11-11 · concept v1*

**Scelta:** quando qualcuno chiede di iscriversi, l'iscrizione nasce come `richiesta` e **occupa già un posto**. Se la partenza è piena, nasce in `lista_attesa`.
**Perché:** chi riceve le istruzioni di pagamento deve essere sicuro che il posto ci sia quando fa il bonifico. Se una richiesta non viene pagata, l'organizzatore la annulla e il posto si libera (il cruscotto le mostra in "Richieste da confermare").
**Scartata:** occupare il posto solo al pagamento. Si rischierebbe che due persone paghino per l'ultimo posto.

### D16 – L'ultimo posto: blocco della riga della partenza
*2026-11-11 · concept v1*

**Scelta:** per creare un'iscrizione (o riattivarne una) l'API apre una transazione e legge la partenza con `SELECT ... FOR UPDATE`, poi conta i posti e inserisce.
**Perché:** se due persone premono "Invia" nello stesso istante per l'ultimo posto, senza blocco entrambe vedrebbero "1 posto libero" ed entrambe entrerebbero. `FOR UPDATE` fa aspettare la seconda finché la prima non ha finito: la seconda vede 0 posti e va in lista d'attesa. C'è un test apposta in `apps/api/test/prenotazioni.test.ts`.
**Scartata:** salvare un contatore di posti nella partenza. Andrebbe tenuto allineato a ogni cambio di stato, ed è facile che sbagli; contare le iscrizioni è sempre giusto.

### D17 – Chi si iscrive non crea un account
*2026-11-11 · concept v1*

**Scelta:** per iscriversi basta un modulo (nome, cognome, email, telefono, consenso privacy). La persona riceve un **codice di prenotazione** (`WTG-7KQ3PA`) da usare come causale del bonifico. Il login ci sarà solo per gli organizzatori (tappa 4).
**Perché:** per un viaggio di gruppo, chiedere un account prima della prenotazione fa perdere persone, e un account serve a poco se si viaggia una o due volte all'anno. Con meno dati personali salvati c'è anche meno da proteggere (GDPR).
**Più avanti:** un'area personale con un link via email ("magic link"), senza password, se servirà.

### D18 – Il primo pagamento conferma l'iscrizione
*2026-11-11 · concept v1*

**Scelta:** quando l'organizzatore registra il primo pagamento di una `richiesta`, questa diventa `confermata` da sola. Lo stato del pagamento (da pagare, acconto versato, saldato) non è salvato ma calcolato dalla somma dei pagamenti.
**Perché:** "ha pagato l'acconto" è proprio ciò che vuol dire "confermato": un clic in meno e nessun rischio di dimenticarlo. Lo stato del pagamento calcolato non può essere in disaccordo con i pagamenti.
**Nota:** si può comunque confermare a mano senza pagamento (per esempio un amico che paga in contanti alla partenza).

### D19 – Il sito parla con l'API solo dal server
*2026-11-11 · concept v1*

**Scelta:** le pagine del sito chiamano le rotte `/pubblico/*` dell'API **dal server Next.js** (Server Components per leggere, una Server Action per la richiesta di iscrizione). Il browser di chi visita non chiama mai l'API direttamente.
**Perché:** l'API non deve essere raggiungibile da Internet attraverso il sito, e le pagine arrivano già complete (buone per Google). Le rotte `/pubblico/*` restituiscono solo i dati che si possono mostrare: niente iscritti, niente viaggi in bozza, niente partenze passate o annullate. Il modulo di iscrizione funziona anche con JavaScript disattivato.
**Scartata:** chiamare l'API dal browser. Servirebbe esporla e gestire il CORS.

### D20 – Dati di esempio con un comando
*2026-11-11 · concept v1*

**Scelta:** `pnpm --filter @waintogo/api esempi` crea 4 viaggi pubblicati (Islanda, Marocco, Giappone, Algarve) con partenze e alcuni iscritti, ma **solo se il database non ha ancora viaggi**: non cancella e non tocca mai niente di esistente.
**Perché:** per provare sito e gestionale serve qualcosa da vedere, e così chiunque ha gli stessi dati di partenza. I dati passano dall'API (`app.inject`), quindi rispettano le stesse regole dei dati veri. I testi e l'IBAN sono finti, scritti come "ESEMPIO".

### D21 – Esportazione CSV pensata per Excel in italiano
*2026-11-11 · concept v1*

**Scelta:** il CSV degli iscritti si crea nel browser, usa il **punto e virgola** come separatore, gli importi con la virgola (`890,00`) e inizia con un carattere invisibile chiamato "BOM".
**Perché:** l'Excel italiano si aspetta il punto e virgola (la virgola è il separatore dei decimali), e senza BOM mostra male le lettere accentate. Google Fogli e LibreOffice lo leggono comunque.

### D22 – La webapp per telefono è nella stessa app del gestionale, sotto /webapp
*2026-11-12 · richiesta di Mohamed*

**Scelta:** il gestionale ha due interfacce nella stessa app React: la versione completa per computer (`/`) e una webapp per telefono (`/webapp`), con pagine pensate per il pollice (barra in basso, schede, pulsanti grandi, contatti a un tocco).
**Perché:** Mohamed vuole una versione da usare come app sul telefono, raggiungibile aggiungendo `/webapp` all'indirizzo del gestionale. Tenerla nella stessa app vuol dire un solo container (pochi MB in più, costo zero), un solo login quando arriverà, e codice condiviso (chiamate all'API, regole, stati).
**Scartate:**
- *Una sola interfaccia "responsive"* che si adatta allo schermo: le tabelle del gestionale su un telefono restano scomode, e chi è in giro ha bisogno di altre cose (chiamare, registrare un bonifico) rispetto a chi è alla scrivania.
- *Un'app nativa* (Android/iOS): servirebbero gli store, un altro linguaggio o React Native, e la pubblicazione su App Store costa 99 $ all'anno.
- *Una terza app separata*: un container in più da costruire e pubblicare, per lo stesso risultato.

### D23 – PWA: il service worker salva i file, mai i dati
*2026-11-12*

**Scelta:** la webapp è installabile (manifest e icone) e ha un service worker che tiene in memoria **solo** i file dell'app (HTML, JS, CSS, icone). Le chiamate a `/api` vanno sempre al server.
**Perché:** l'app si apre subito e, senza rete, mostra "Non riesco a contattare il server" invece di una pagina bianca. Non salvare i dati evita due problemi: vedere iscritti o pagamenti vecchi credendoli aggiornati, e lasciare dati personali degli iscritti sul telefono (GDPR).
**Come si aggiorna:** a ogni versione nuova i file JS/CSS hanno nomi nuovi; la pagina si scarica sempre prima dalla rete. Se un giorno si cambia il modo di salvare, basta cambiare il nome `waintogo-webapp-v1` in `webapp-sw.js` e le vecchie copie vengono cancellate.
**In sviluppo** (`pnpm dev`) il service worker non si attiva, per non lavorare su file vecchi.

### D24 – Le spese in una tabella sola, i conti calcolati
*2026-11-12 · richiesta di Mohamed*

**Scelta:** una tabella `spese` per tutti i soldi che escono, con la partenza facoltativa (vuota = spesa generale). Le entrate restano i pagamenti degli iscritti. Saldo, mesi e margini **non si salvano**: si calcolano ogni volta da pagamenti e spese.
**Perché:** come per lo stato dei pagamenti (D18), un numero calcolato non può essere sbagliato o vecchio. Una sola tabella per costi di viaggio e spese generali tiene semplice la pagina Conti e il modulo.
**Saldo di cassa:** è "entrate registrate − spese pagate registrate". Corrisponde al conto in banca solo se si registra tutto; per ora non c'è un "saldo iniziale" (si potrà aggiungere come prima entrata, se servirà).
**Rimborsi:** sono spese di categoria `rimborso`, non pagamenti negativi: così il pagamento originale resta visibile e il conto torna con l'estratto conto della banca.
**Scartate:** una contabilità a partita doppia o un collegamento alla banca: troppo per un'agenzia che parte. Si potrà esportare tutto per il commercialista più avanti.

### D25 – Margine sui ricavi attesi, non solo sull'incassato
*2026-11-12*

**Scelta:** il margine di una partenza è "ricavi attesi − tutti i costi registrati", dove i ricavi attesi contano il prezzo intero per chi occupa un posto e quanto hanno già versato gli altri.
**Perché:** prima della partenza quasi nessuno ha saldato, quindi un margine sull'incassato sarebbe sempre negativo e non direbbe niente. Quello sui ricavi attesi risponde alla domanda vera: "questa partenza, così com'è, ci fa guadagnare?". L'incassato e i costi pagati sono mostrati accanto, per vedere anche la situazione di cassa.

### D26 – Il sito è una pagina sola, centrata sul prossimo viaggio
*2026-11-12 · richiesta di Mohamed*

**Scelta:** niente catalogo con filtri né pagina "Come funziona". La home è una pagina sola: prossimo viaggio prenotabile, cosa facciamo, viaggi passati, chi siamo, FAQ, contatti. Il menu porta alle sezioni (`/#faq`, ...). Resta la pagina di ogni viaggio con il programma completo e la richiesta di iscrizione.
**Perché:** all'inizio si farà un viaggio alla volta. Un catalogo con un solo viaggio, una ricerca e sei "stili" fa sembrare un'agenzia grande e vuota; una pagina che dice "ecco dove andiamo, prenota" è più onesta e si legge bene col pollice.
**Se i viaggi diventano più di uno:** il primo (partenza più vicina) è in grande, gli altri in una lista "Più avanti". Nessuno sparisce, quindi nessun viaggio pubblicato diventa impossibile da prenotare.
**Viaggi passati:** nuova rotta `GET /pubblico/viaggi-passati`, che restituisce solo titolo, destinazione, foto e date (niente prezzi o iscritti). Contano i viaggi pubblicati o chiusi con una partenza già iniziata e non annullata.
**I vecchi indirizzi** `/viaggi` e `/come-funziona` fanno un redirect temporaneo (307) alla home, così un link già condiviso non finisce su "pagina non trovata".
**"Cosa facciamo"** per ora è un testo fisso (viaggi, weekend trip, day trip, retreat). Se diventeranno tipi veri di viaggio si potrà aggiungere un campo "tipo" ai viaggi e mostrare, per ogni tipo, il prossimo in programma.

### D27 – Uno stile da "gruppo di amici", non da agenzia
*2026-11-12*

**Scelta:** titoli grandi e pieni, una apertura che riempie lo schermo del telefono, poche scatole, riquadri a colori decisi, FAQ come semplice elenco con il "+". Il prezzo si vede nella scheda del viaggio, non è il protagonista. Colori di prima (petrolio, corallo, sabbia) più un verde notte per le sezioni scure.
**Perché:** il parere di Mohamed: "sembra proprio agenzia viaggi". Il riferimento indicato (Soloevents) ha il tono di chi organizza eventi per una community.
**Telefono prima di tutto:** il CSS è scritto per lo schermo stretto e si allarga con `@media (min-width: ...)`. Pulsanti alti 52 px, menu ☰ in alto a destra, viaggi passati che scorrono di lato, barra "Prenota" fissa in basso nella pagina del viaggio.
**Scartato:** un carattere scaricato da Google Fonts: servirebbe la rete durante la costruzione dell'immagine Docker e rallenterebbe la pagina sul telefono. Si usano i caratteri del sistema (San Francisco su iPhone, Roboto su Android).


### D28 – Lingue nell'indirizzo, italiano senza prefisso
*2026-11-15 · richiesta di Mohamed*

**Scelta:** il sito pubblico è in italiano, inglese e arabo. La lingua sta nell'indirizzo: `/en/...` e `/ar/...`; l'italiano resta senza prefisso (`/viaggi/x`). Un `proxy.ts` (il "middleware" di Next 16) riscrive di nascosto gli indirizzi italiani in `/it/...`, così tutte le pagine stanno in `app/[lingua]/` e ricevono la lingua come parametro. I testi fissi sono in tre dizionari TypeScript (`lib/dizionari/`), controllati dal compilatore: se una lingua non ha un testo, `pnpm typecheck` fallisce.
**Perché un indirizzo per lingua:** Google indicizza ogni versione (con i link `hreflang` che dicono "questa è la stessa pagina in inglese"), e un link condiviso su WhatsApp si apre nella lingua in cui è stato mandato. Con la lingua solo in un cookie, tutti vedrebbero lo stesso indirizzo con contenuti diversi.
**Perché l'italiano senza prefisso:** i link già in giro restano validi e gli indirizzi principali restano corti.
**Scelta automatica:** alla prima visita conta la lingua del telefono (`Accept-Language`); dopo, la scelta fatta con il selettore (cookie `lingua`, un anno). Google non manda `Accept-Language`, quindi vede l'italiano, e ogni versione resta raggiungibile dal suo indirizzo.
**Selettore fuori dal menu:** "IT · EN · عربي" è sempre visibile in alto, anche sul telefono. Chi non legge l'italiano non deve indovinare che la lingua si cambia dentro un menu in italiano. Ogni lingua è scritta in sé stessa.
**Il layout principale resta in `app/`** e legge la lingua dall'indirizzo (intestazione `x-percorso` messa dal proxy). Con il layout dentro `app/[lingua]/`, Next non riesce a mostrare la pagina "non trovato" con menu e stile (lo dice la sua documentazione: servirebbe `global-not-found`, ancora sperimentale).
**Scartate:** librerie come `next-intl` (una dipendenza in più per tre file di testi); tradurre anche le parole degli indirizzi (`/en/trips/...`: più codice, nessun vantaggio vero per un sito di una pagina).

### D29 – Arabo da destra a sinistra con il CSS "logico"
*2026-11-15*

**Scelta:** in arabo `<html dir="rtl">` e nel CSS solo proprietà logiche (`margin-inline-start`, `inset-inline-start`, `text-align: end`...) al posto di left/right. Così lo stesso foglio di stile va bene per entrambi i versi, senza un secondo CSS per l'arabo.
**Dettagli per l'arabo:** niente `letter-spacing` negativo (stacca le lettere legate), interlinea più alta, caratteri di sistema con buon supporto arabo (Noto, Geeza, Segoe UI, Tahoma: nessun carattere da scaricare, costo zero), frecce girate, numeri occidentali (`ar-u-nu-latn`) perché uguali a quelli del codice di prenotazione e del telefono. Email, telefono, codice, IBAN e logo restano sempre `dir="ltr"`.
**Date e prezzi** si scrivono con le funzioni `Intl` di Node e del browser (`lib/formato.ts`), che conoscono già mesi, ordine e simbolo dell'euro di ogni lingua. I plurali arabi (sei forme) li sceglie `Intl.PluralRules`.

### D30 – Testi dei viaggi: in italiano finché non c'è la traduzione
*2026-11-15 · completata da D36*

**Oggi:** titoli, descrizioni e itinerari arrivano dal database e sono solo in italiano. Nelle pagine in inglese e arabo restano in italiano, marcati `lang="it" dir="ltr"`, con un avviso in cima alla pagina del viaggio. Tutto passa da `lib/contenuti.ts`.
**Proposta (da confermare):** campi in più nel gestionale per scrivere a mano la versione inglese e araba di ogni viaggio; se mancano, il sito mostra l'italiano.
**Scartata:** la traduzione automatica. I servizi buoni costano; quelli gratuiti da ospitare (come LibreTranslate) chiedono 1-2 GB di RAM sul cluster e per l'arabo danno risultati scarsi, e su un viaggio venduto un errore di traduzione è un problema vero.
**Da fare prima di andare online:** far rileggere i testi arabi (e inglesi) dei dizionari a una persona di madrelingua.

### D31 – Login con sessioni salvate nel database
*2026-12-15 · controllo di sicurezza, chiude la tappa 4 (senza ruoli)*

**Scelta:** login con email e password. La password è salvata come hash **scrypt**; al login l'API crea un token casuale e lo manda in un cookie `HttpOnly`, `Secure`, `SameSite=Strict`; nel database (tabella `sessioni`) c'è solo l'hash del token, con la scadenza a 30 giorni. Spiegazione completa in [sicurezza.md](sicurezza.md).
**Perché:** il gestionale contiene dati personali e soldi: senza login, chiunque ne conoscesse l'indirizzo poteva leggerli e cancellarli. Con le sessioni nel database il logout è vero (la riga si cancella) e cambiare password butta fuori tutti i dispositivi.
**Scartate:**
- *JWT* (un token firmato che il server non salva): non si può revocare prima della scadenza, quindi "Esci" e "cambia password" non butterebbero fuori davvero nessuno. Serve anche una chiave segreta in più da custodire.
- *Una libreria di autenticazione* (Lucia, Passport, Auth.js): per email e password bastano poche decine di righe con `node:crypto`, e così ogni passaggio è leggibile.
- *Login con Google*: comodo, ma lega il gestionale a un servizio esterno e richiede di registrare l'app da Google. Si potrà aggiungere.

### D32 – Gli account si creano dal terminale, con password generate
*2026-12-15*

**Scelta:** non c'è una pagina di registrazione. Il comando `utenti` (`apps/api/src/utenti.ts`) crea, elenca ed elimina gli account e genera una password casuale robusta, mostrata una sola volta.
**Perché:** il gestionale lo usano poche persone, scelte da Mohamed: una pagina "registrati" sarebbe solo una porta in più. Una password generata è robusta per forza e non resta nella cronologia del terminale.

### D33 – L'API è chiusa per default
*2026-12-15*

**Scelta:** un "guardiano" (`onRequest` di Fastify, in `apps/api/src/accesso/protezione.ts`) controlla la sessione prima di ogni rotta. Sono aperte solo `/health`, `/pubblico/*`, `/accesso/login` e `/accesso/logout`. Anche una rotta che non esiste risponde 401 a chi non ha fatto il login.
**Perché:** una rotta nuova è protetta senza doverci pensare. Dimenticarsi di proteggerla è l'errore più comune; dimenticarsi di aprirla si nota subito, perché non funziona.

### D34 – Freni alle richieste di iscrizione
*2026-12-15*

**Scelta:** trappola invisibile nel modulo, 5 invii ogni 10 minuti per IP (nel sito), una richiesta attiva per email e partenza e 30 richieste all'ora in tutto (nell'API). Le rotte `/pubblico/*` non sono raggiungibili dal gestionale.
**Perché:** ogni richiesta tiene un posto (D15), quindi chi invia il modulo in automatico può riempire le partenze. Il limite per IP sta nel sito perché solo lui conosce l'IP di chi visita.
**Scartata:** un CAPTCHA (reCAPTCHA, hCaptcha, Turnstile). Rallenta le persone vere, manda dati di chi visita a un'azienda esterna (GDPR) e costa una dipendenza. Si potrà aggiungere se la trappola e i limiti non bastano.

### D35 – Intestazioni di sicurezza e CSP con nonce
*2026-12-15*

**Scelta:** sito e gestionale mandano una Content-Security-Policy e le altre intestazioni di sicurezza (elenco in [sicurezza.md](sicurezza.md)). Sul sito la CSP usa un nonce nuovo a ogni richiesta, scritto da `proxy.ts`; sul gestionale, che non ha script in linea, basta `script-src 'self'`.
**Perché:** se un giorno un bug permettesse di infilare codice in una pagina, il browser si rifiuterebbe di eseguirlo. È la seconda linea di difesa dopo React, che già scrive i testi come testo.
**Scartata:** `script-src 'unsafe-inline'` sul sito, la strada più semplice con Next: permetterebbe proprio gli script infilati che la CSP deve fermare.

### D36 – Traduzioni dei viaggi: le prepara Claude, le approva Mohamed
*2026-11-15 · scelta di Mohamed*

**Scelta:** ogni viaggio ha una traduzione inglese e una araba, salvate nella tabella `traduzioni_viaggi`. Il giro normale:
1. nel gestionale, sezione "Traduzioni per il sito", **"Copia il testo per la traduzione"** copia i testi italiani;
2. Mohamed li incolla a Claude nella chat del progetto, e Claude risponde con un blocco `{"en": {...}, "ar": {...}}`;
3. **"Incolla la traduzione"**: le due lingue diventano bozze "da rivedere";
4. Mohamed le rilegge accanto all'italiano, corregge se serve e preme **"Approva e pubblica sul sito"**.
Il sito mostra solo le traduzioni approvate. Se poi cambia il testo italiano, la traduzione diventa "superata": sparisce dal sito (torna l'italiano con l'avviso) finché non viene riapprovata.
**Perché così:** Mohamed ha chiesto che le traduzioni le faccia Claude, con il suo controllo prima della pubblicazione. Claude **non** scrive nel database: i viaggi sono dati, non codice, e un push non li cambia; e l'API non deve essere raggiungibile da fuori. Quindi il passaggio è copia → chat → incolla, e l'ultima parola resta a Mohamed. Costo zero, e in arabo la qualità è migliore di un traduttore automatico gratuito.
**Traduttore automatico facoltativo:** l'API sa usare DeepL (`DEEPL_API_KEY`) o LibreTranslate (`LIBRETRANSLATE_URL`). Senza variabili il pulsante "Traduci automaticamente" non compare. Se un giorno Mohamed vuole fare da solo, basta creare una chiave DeepL API Free (gratis fino a 500.000 caratteri al mese) e metterla nel Secret dell'API: nessuna modifica al codice. Anche la traduzione automatica resta una bozza da approvare.
**"Superata" senza trigger nel database:** salviamo l'"impronta" (il testo italiano in JSON) al momento della traduzione o dell'approvazione e la confrontiamo con quella di oggi. È più semplice di un trigger e si vede leggendo il codice.
**Le tappe devono corrispondere:** una traduzione con giorni diversi dall'itinerario italiano viene rifiutata, altrimenti sul sito un giorno resterebbe senza testo.
**Cosa si traduce:** titolo, sottotitolo, destinazione, descrizione, fascia d'età, punti forti, incluso, non incluso, info utili, istruzioni di pagamento (l'IBAN va controllato che resti identico) e le tappe. Il nome del viaggio e le istruzioni tradotte compaiono anche nella ricevuta dopo l'iscrizione.
**Le istruzioni di pagamento tradotte non vanno nella pagina del viaggio** (come quelle italiane, D34): l'API le toglie dalle traduzioni pubbliche e le manda solo nella ricevuta di chi ha appena chiesto un posto (`istruzioniPagamentoTradotte`), insieme a quelle italiane; il sito sceglie la sua lingua.

### D37 – Account OCI passato a Pay As You Go
*2026-12-22 · scelta di Mohamed*

**Scelta:** l'account Oracle Cloud passa da "solo gratuito" a **Pay As You Go**, con un budget da 1 € al mese sull'intera tenancy e avvisi su spesa reale (1%) e prevista (100%).
**Perché:** creando il NAT Gateway con Terraform, Oracle ha risposto `400-LimitExceeded, NAT gateway limit per VCN reached`. Sull'account solo gratuito il limite di NAT Gateway (e quasi certamente di Service Gateway) è **0**. Senza NAT i nodi di Kubernetes non potrebbero stare in una subnet privata. È il caso previsto nella strategia "costo zero" di `infra/00-architettura.md`: Pay As You Go solo se bloccati.
**Cosa abbiamo scartato:** restare sul gratuito mettendo i nodi in una subnet pubblica con IP pubblico, protetti solo dalle regole firewall. Sarebbe costato zero senza alcun rischio di spesa, ma i nodi sarebbero raggiungibili da internet: basta una regola sbagliata per esporli.
**Il costo resta zero:** NAT Gateway, Service Gateway, VCN e route table non si pagano. Le risorse Always Free restano gratuite. Il budget avvisa a qualunque spesa, e il codice Terraform resta dentro i limiti Always Free (2 nodi A1 da 2 OCPU e 12 GB). Non si può tornare all'account solo gratuito.

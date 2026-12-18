# Sicurezza dell'applicazione

Questo documento raccoglie il **controllo di sicurezza** del codice (sito, gestionale, API) fatto il 15/12/2026, le falle trovate, come sono state chiuse e cosa resta da fare.
Parla solo del codice dell'applicazione: la sicurezza dell'infrastruttura (rete, cluster, segreti di Kubernetes) è nelle guide di [infra/](infra/README.md).

## In breve

| # | Gravità | Falla | Cosa poteva succedere | Com'è stata chiusa |
|---|---|---|---|---|
| 1 | 🔴 Critica | Gestionale e API **senza login** | Chiunque raggiungesse l'indirizzo del gestionale vedeva nomi, email, telefoni, date di nascita e pagamenti di tutti gli iscritti, e poteva cancellare viaggi, pagamenti e spese | Login con email e password, sessioni nel database, ogni rotta chiusa per default ([Login](#il-login-del-gestionale)) |
| 2 | 🟠 Alta | Modulo di iscrizione **senza freni** | Ogni richiesta tiene un posto (D15): un programma poteva riempire tutte le partenze in pochi secondi con email inventate | Trappola per programmi, 5 invii ogni 10 minuti per IP, una richiesta per email e partenza, freno di 30 richieste all'ora in tutto ([Iscrizioni](#le-iscrizioni-dal-sito)) |
| 3 | 🟠 Alta | Le rotte `/pubblico/*` erano raggiungibili anche passando dal gestionale (`/api/pubblico/...`) | Si potevano mandare iscrizioni saltando i controlli del sito | nginx del gestionale risponde 404 a `/api/pubblico/` |
| 4 | 🟡 Media | Gli errori imprevisti mostravano il messaggio interno | Un errore di Postgres poteva rivelare nomi di tabelle e colonne o pezzi di dati | Gli errori 5xx rispondono solo "Errore interno"; la causa va nei log |
| 5 | 🟡 Media | **CSV injection** nell'esportazione degli iscritti | Un "nome" come `=HYPERLINK(...)` scritto sul sito diventava una formula attiva nell'Excel di chi apre il file | Le celle che iniziano con `= + - @` hanno un apostrofo davanti e restano testo |
| 6 | 🟡 Media | Mancavano le **intestazioni di sicurezza** (CSP, anti-clickjacking...) e le risposte dicevano versione di nginx e "Next.js" | Più facile sfruttare un eventuale bug XSS; il gestionale si poteva mostrare dentro un altro sito per far cliccare cose a tua insaputa | Intestazioni su sito e gestionale ([Intestazioni](#le-intestazioni-di-sicurezza)), `server_tokens off`, `poweredByHeader: false` |
| 7 | 🟢 Bassa | L'IBAN era nel catalogo pubblico (`/pubblico/viaggi`) | Un truffatore poteva copiarlo facilmente in una pagina falsa per sembrare credibile | Le istruzioni di pagamento arrivano solo nella ricevuta, dopo la richiesta |
| 8 | 🟢 Bassa | `docker compose` apriva Postgres e API a **tutta la rete** con la password d'esempio | Sul wifi di un bar, chiunque nella stessa rete poteva provare a entrare nel database di sviluppo | Postgres, API e gestionale ascoltano solo su `127.0.0.1` |
| 9 | 🟢 Bassa | Dipendenza vecchia `esbuild` (attraverso `drizzle-kit`, solo in sviluppo) con un difetto noto ([GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99)) | Una pagina web aperta mentre si sviluppa poteva leggere il server di sviluppo di esbuild | `pnpm.overrides` la porta alla versione corretta; `pnpm audit` ora non trova niente |
| 10 | 🟢 Bassa | L'API accettava richieste fino a 1 MB e scriveva i cookie nei log | Più margine a chi vuole disturbare; chi legge i log poteva rubare una sessione | Limite a 100 KB; i cookie sono oscurati nei log |

### Cosa è stato controllato ed era già a posto

- **SQL injection**: tutte le query passano da Drizzle, che manda i valori separati dal testo della query. Nessuna query è costruita unendo stringhe.
- **XSS** (codice infilato nelle pagine): React scrive i testi come testo, mai come HTML; non c'è nessun `dangerouslySetInnerHTML`. I link `tel:`, `mailto:` e WhatsApp usano email e telefoni già controllati da Zod.
- **Validazione**: ogni dato in ingresso passa dalle regole Zod di `packages/shared` (D9), anche quelli che arrivano dal gestionale.
- **Foto dei viaggi**: solo indirizzi `https://` (niente `javascript:`).
- **Codici di prenotazione**: generati con `crypto.randomInt`, non prevedibili.
- **Server Action del sito**: Next controlla da solo che la richiesta arrivi dal sito stesso (intestazione `Origin`), quindi un'altra pagina non può inviare il modulo.
- **Container**: girano senza root (D7). **Segreti**: `.env` è ignorato da git (vedi [procedure.md](procedure.md)).
- **Service worker** della webapp: non salva mai le risposte dell'API, quindi niente dati personali sul telefono (D23).
- **Dipendenze di produzione**: `pnpm audit --prod` non trova difetti noti.

---

## Il login del gestionale

Senza login non si vede niente: il gestionale mostra solo il modulo "Email / Password". Ma la vera protezione è nell'**API**: è lei che rifiuta con `401` ogni richiesta senza una sessione valida. La schermata di login è solo la porta che usano le persone.

### Come funziona, passo per passo

1. Mohamed apre il gestionale, scrive email e password e preme **Entra**.
2. Il gestionale manda `POST /api/accesso/login`. L'API cerca l'utente e controlla la password con **scrypt** (vedi sotto).
3. Se è giusta, l'API crea un **token**: 32 byte casuali, impossibili da indovinare. Lo manda al browser in un cookie e nel database salva solo il suo **hash SHA-256**, con la scadenza (30 giorni).
4. A ogni richiesta successiva il browser rimanda il cookie da solo. Il "guardiano" dell'API (`apps/api/src/accesso/protezione.ts`) calcola l'hash, cerca la sessione e, se non c'è o è scaduta, risponde `401`. Il gestionale allora torna al modulo di login.
5. **Esci** cancella la sessione dal database e il cookie dal browser.

### Le scelte, una per una

| Scelta | Perché |
|---|---|
| **Tutto chiuso tranne una lista corta** (`/health`, `/pubblico/*`, `/accesso/login`, `/accesso/logout`) | Una rotta nuova del gestionale è protetta da sola, anche se ci si dimentica di pensarci. Il contrario ("tutto aperto tranne...") è il modo classico in cui una rotta resta scoperta |
| **Password salvate con scrypt** (N=2^16, r=8, p=1, sale casuale) | È una funzione lenta apposta: al login costa 0,1 secondi, ma a chi ruba il database costa anni provare le password. Sono i parametri consigliati da OWASP. È già dentro Node: nessuna libreria in più |
| **Nel database c'è l'hash del token, non il token** | Chi leggesse la tabella `sessioni` (per esempio da un backup) non potrebbe usare le sessioni |
| **Cookie `HttpOnly`** | Il JavaScript della pagina non lo può leggere: se un giorno ci fosse un bug XSS, lo script cattivo non potrebbe rubare la sessione |
| **Cookie `Secure`** e prefisso `__Host-` | Viaggia solo su https e solo verso lo stesso indirizzo. Il browser fa un'eccezione per `http://localhost`, quindi in locale funziona |
| **Cookie `SameSite=Strict`** + controllo di `Sec-Fetch-Site` | Una pagina di un altro sito non può far fare azioni al gestionale al posto tuo (attacco CSRF). Doppia difesa: anche il browser dice da dove parte la richiesta, e l'API rifiuta le azioni che non partono dal gestionale |
| **5 password sbagliate in 15 minuti bloccano quell'email** (e 50 in tutto) | Ferma chi prova a indovinare. Il prezzo: chi attacca può bloccare per 15 minuti il tuo account. Per un gestionale di poche persone è accettabile |
| **Stesso messaggio e stesso tempo** per "email sconosciuta" e "password sbagliata" | Non si può scoprire quali email hanno un account |
| **Cambiare password chiude tutte le sessioni** | Se qualcuno conosceva la vecchia password ed era entrato, resta fuori |
| **Gli account si creano solo dal terminale** | Non esiste una pagina "registrati": nessuno da Internet può crearsi un account |

### Creare e gestire gli account

Gli account si gestiscono con un comando. `crea` e `password` **generano** una password casuale robusta e la mostrano una sola volta: salvala in un gestore di password (Bitwarden, 1Password, il portachiavi del telefono). Non si sceglie a mano, così non finisce nella cronologia del terminale.

```bash
# In sviluppo (pnpm dev)
pnpm --filter @waintogo/api utenti crea mohamed@esempio.it "Mohamed"
pnpm --filter @waintogo/api utenti elenco
pnpm --filter @waintogo/api utenti password mohamed@esempio.it   # nuova password, scollega tutti i dispositivi
pnpm --filter @waintogo/api utenti elimina mohamed@esempio.it

# Con docker compose
docker compose exec api node dist/utenti.js crea mohamed@esempio.it "Mohamed"

# Nel cluster (quando ci sarà)
kubectl exec -it deploy/api -- node dist/utenti.js crea mohamed@esempio.it "Mohamed"
```

### Cosa non c'è ancora (di proposito)

- **Ruoli** (admin, organizzatore, coordinatore): oggi chi entra può fare tutto. Con una o due persone basta; quando arriveranno coordinatori esterni andranno aggiunti, e la tabella `utenti` è pronta per una colonna `ruolo`.
- **Seconda verifica** (codice dall'app sul telefono, "2FA"): da valutare quando il gestionale sarà online.
- **Recupero password via email**: arriverà con le email automatiche (tappa 5). Per ora si usa il comando `utenti password`.

---

## Le iscrizioni dal sito

Ogni richiesta di iscrizione **tiene un posto** (D15). È giusto per le persone vere, ma vuol dire che chi invia il modulo mille volte può riempire una partenza. Le difese, dalla più esterna:

1. **La trappola** (`sito_web`): un campo del modulo che le persone non vedono (sta fuori dallo schermo, è saltato dal tasto Tab e nascosto ai lettori di schermo). I programmi che compilano tutti i campi lo riempiono, e la richiesta si ferma nel sito.
2. **5 invii ogni 10 minuti per indirizzo IP**, nel server del sito (`apps/sito/lib/limite-invii.ts`). Sta nel sito perché solo il sito conosce l'IP di chi visita: l'API riceve tutto dal sito.
3. **Una richiesta per email e partenza**, nell'API: una seconda richiesta con la stessa email sulla stessa partenza risponde "C'è già una richiesta con questa email...". Se la prima viene annullata, la persona può chiedere di nuovo. Il controllo avviene dopo il blocco della partenza (D16), quindi due invii nello stesso istante non passano entrambi.
4. **Freno d'emergenza: 30 richieste all'ora in tutto**, nell'API (`LIMITE_ISCRIZIONI_ORA` in `apps/api/src/pubblico/rotte.ts`). Ferma anche chi usa tanti IP diversi. Per un'agenzia piccola sono molte più del normale; se un lancio ne porterà di più, si alza il numero.

I messaggi "troppe richieste" e "c'è già una richiesta" sono tradotti nei tre dizionari del sito (come per il resto, l'arabo va fatto rileggere: D30).

**Da sapere per il cluster:** il sito legge l'IP dall'**ultimo** valore dell'intestazione `X-Forwarded-For`, quello scritto dal proxy davanti al sito (il Gateway/Ingress), l'unico di cui ci si può fidare. Se un giorno davanti al cluster ci sarà anche il proxy di Cloudflare, l'ultimo valore diventerà l'IP di Cloudflare e andrà letto `CF-Connecting-IP`.

---

## Le intestazioni di sicurezza

Sono istruzioni che il server manda al browser insieme a ogni pagina. Sul gestionale le scrive nginx (`apps/gestionale/intestazioni-sicurezza.conf`), sul sito Next (`next.config.ts` e, per la CSP, `proxy.ts`).

| Intestazione | Cosa dice al browser |
|---|---|
| `Content-Security-Policy` | Da dove la pagina può caricare script, immagini, stili. Gli script solo dal nostro indirizzo: se qualcuno riuscisse a infilare codice in un nome o in una nota, il browser si rifiuterebbe di eseguirlo |
| `X-Frame-Options: DENY` e `frame-ancestors 'none'` | Nessun altro sito può mostrarci dentro un riquadro (attacco "clickjacking": ti fanno cliccare "Elimina" pensando di cliccare altro) |
| `X-Content-Type-Options: nosniff` | Il browser non deve "indovinare" il tipo di un file: un testo resta testo, non diventa uno script |
| `Referrer-Policy` | Quanto dell'indirizzo di provenienza si dice ai siti esterni. Il gestionale non dice niente (`no-referrer`): i suoi indirizzi contengono id di partenze |
| `Permissions-Policy` | Fotocamera, microfono, posizione: spenti, non servono |
| `Strict-Transport-Security` | Dopo la prima visita in https, il browser userà sempre https per un anno. Su http (in locale) la ignora |
| `X-Robots-Tag: noindex` (solo gestionale) | Google non deve indicizzare il gestionale |
| `Cache-Control: no-store` (risposte dell'API) | Né il browser né proxy intermedi salvano le risposte con i dati degli iscritti |

**La CSP del sito usa un "nonce".** Next mette nella pagina alcuni script "in linea" suoi. Per permettere quelli e solo quelli, `proxy.ts` inventa a ogni richiesta un numero casuale (il nonce), lo scrive nella CSP e Next lo aggiunge ai suoi script. Uno script infilato da altri non conosce il nonce e viene bloccato. Funziona perché le pagine del sito sono già generate a ogni visita (leggono posti liberi aggiornati).

**Il gestionale non ha script in linea**: lo script che collega il manifest della webapp è stato spostato da `index.html` in un file (`public/webapp-testa.js`), così la CSP può dire semplicemente `script-src 'self'`.

---

## Limiti accettati

- I contatori dei tentativi (login, invii del modulo, freno delle iscrizioni) stanno **in memoria**: se l'API o il sito si riavviano ripartono da zero, e se un giorno gireranno più copie ognuna avrà i suoi. Con una copia per app, come previsto (D10), va bene; con più copie si spostano in Postgres.
- Il login vuole https (cookie `Secure`). In locale funziona su `http://localhost`, ma **non** da un altro dispositivo della rete di casa (`http://192.168...`): il gestionale si proverà dal telefono quando sarà online con https.

## Cosa resta da fare

**Lato applicazione (proposte, da decidere insieme):**
- Ruoli nel gestionale e, più avanti, la seconda verifica (2FA).
- Un **registro delle azioni** ("chi ha cancellato questo pagamento e quando").
- Salvare **data e ora del consenso privacy** di ogni iscrizione e scrivere l'informativa (c'è un TODO nel modulo): è un obbligo GDPR più che una falla.
- Un controllo automatico delle dipendenze (Dependabot o `pnpm audit` nella CI), dentro il piano per approvare le modifiche.

**Lato infrastruttura (le fa Mohamed, le guide arriveranno nel thread infrastruttura):**
- L'API **non** deve essere esposta su Internet: solo il sito (dal server) e nginx del gestionale la chiamano, dentro il cluster. Una NetworkPolicy di Kubernetes può renderlo una regola.
- Https ovunque (cert-manager), password vera per Postgres in un Secret, backup cifrati.
- Il proxy davanti al sito deve scrivere `X-Forwarded-For` (vedi sopra).

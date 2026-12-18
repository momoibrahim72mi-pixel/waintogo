# waintogo

Sito per viaggi di gruppo e gestionale per gli organizzatori.

- **Sito pubblico**, pensato per il telefono: una pagina sola con il prossimo viaggio da prenotare, cosa facciamo, i viaggi passati, chi siamo, FAQ e contatti; pagina di ogni viaggio con itinerario e date, richiesta di iscrizione con codice di prenotazione e istruzioni per bonifico o Revolut. In **italiano, inglese e arabo** (da destra a sinistra), con il selettore della lingua sempre in alto: vedi [docs/lingue.md](docs/lingue.md).
- **Gestionale**: cruscotto con le cose da fare, viaggi e partenze, iscritti, pagamenti registrati a mano, esportazione CSV, **spese e conti** (saldo, da incassare, da pagare, margine di ogni partenza). Le **traduzioni** dei viaggi in inglese e arabo si incollano e si approvano qui prima di andare sul sito.
- **Webapp del gestionale per telefono** su `/webapp`: le cose da fare, gli iscritti con chiamata e WhatsApp a un tocco, i pagamenti in due tocchi. Si installa sulla schermata home come un'app.

L'idea completa, con quello che verrà dopo, è in [docs/concept.md](docs/concept.md).

> ⚠️ Il gestionale non ha ancora il login: non va messo online finché non c'è.

## Com'è fatto il progetto

È un **monorepo**: un solo repository che contiene più applicazioni.
Lo gestiamo con **pnpm** (installa le dipendenze, condividendole tra le app)
e **Turborepo** (lancia build e controlli su tutte le app, in parallelo e con cache).

```
apps/
  sito/         Sito pubblico (Next.js). Pagine generate sul server, buone per Google.
  gestionale/   App per gli organizzatori (React + Vite). Diventa file statici serviti da nginx.
  api/          Backend (Fastify). Parla con il database PostgreSQL.
packages/
  shared/       Regole di validità e tipi condivisi da API, sito e gestionale.
  db/           Tabelle del database e migrazioni.
docker-compose.yml   Avvia tutto in locale, database compreso.
```

Ogni app ha il suo `Dockerfile` e diventa un container separato.
Tutte le immagini base (node, nginx, postgres) esistono anche per ARM64,
quindi girano sui nodi Ampere di Oracle Cloud.

### Quanta memoria usano

Misurato in locale, a riposo, con i dati di esempio (concept v1):

| Container   | RAM     |
|-------------|---------|
| gestionale  | ~6 MB   |
| api         | ~75 MB  |
| sito        | ~55 MB  |
| postgres    | ~40 MB  |

Il gestionale è separato dal sito proprio per questo: una volta compilato è
solo HTML e JavaScript, e nginx lo serve con pochissima memoria.

## Avviare in locale

### Con Docker (il modo più semplice)

```bash
cp .env.example .env        # poi cambia la password
docker compose up --build
# in un altro terminale, la prima volta: crea il tuo account del gestionale
docker compose exec api node dist/utenti.js crea tua@email.it "Il tuo nome"
```

- Sito pubblico: http://localhost:3000
- Gestionale: http://localhost:8080 (webapp per telefono: http://localhost:8080/webapp)
- API: http://localhost:3001/health

### Senza Docker (per sviluppare, con ricarica automatica)

Serve Node.js 22 e pnpm (`corepack enable` lo attiva).

```bash
pnpm install
pnpm dev
```

## Comandi utili

| Comando          | Cosa fa                                 |
|------------------|-----------------------------------------|
| `pnpm dev`       | Avvia tutte le app in modalità sviluppo |
| `pnpm build`     | Compila tutte le app                    |
| `pnpm typecheck` | Controlla gli errori di TypeScript      |
| `pnpm test`      | Esegue i test (serve Postgres acceso)   |
| `pnpm --filter @waintogo/api esempi` | Crea viaggi di esempio (solo se il database è vuoto) |
| `pnpm --filter @waintogo/api utenti crea <email> "<nome>"` | Crea un account del gestionale (la password è generata e mostrata una volta) |

## Documentazione

Tutta la documentazione, in italiano, è nella cartella [`docs/`](docs/README.md): architettura, decisioni tecniche, sviluppo, modello dati, sicurezza, roadmap e procedure.

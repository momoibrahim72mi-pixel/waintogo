# 04e · Le porte della rete: gateway e route table

> Corso "team infrastruttura", lezione 5 (preparata il 2026-12-18, fatta il 2026-12-22). Obiettivo: dare alla VCN le sue **porte verso l'esterno** e i **cartelli** che dicono quale porta usare. Le subnet arrivano nella lezione successiva.

## Cosa

Dentro la VCN creata nella lezione 4 aggiungiamo, nel file `rete.tf`:

| Risorsa | Tipo Terraform | Nel condominio è... |
|---|---|---|
| Internet Gateway | `oci_core_internet_gateway` | Il portone sulla strada, in entrata e in uscita |
| NAT Gateway | `oci_core_nat_gateway` | La porta che si apre solo dall'interno |
| Service Gateway | `oci_core_service_gateway` | Il corridoio interno verso i servizi Oracle (OCIR, Object Storage) |
| Route table pubblica | `oci_core_route_table` | Il cartello per i piani pubblici: "per internet, portone" |
| Route table privata | `oci_core_route_table` | Il cartello per il piano privato: "per internet, porta NAT; per Oracle, corridoio" |

Più un blocco `data` (`oci_core_services`) per **leggere** l'identificativo dei servizi Oracle a Milano.

Costo: **zero**. Gateway e route table non si pagano.

## Perché

- **Un gateway da solo non fa niente.** È una porta montata nel muro. Il traffico la usa solo se una **route table** dice "per andare lì, passa da qui". Per questo gateway e route table si studiano insieme.
- **Due route table e non una:** le subnet pubbliche (endpoint Kubernetes e load balancer) devono parlare con internet in entrambe le direzioni, quindi usano l'Internet Gateway. La subnet privata dei nodi deve solo *uscire* (scaricare immagini e aggiornamenti), quindi usa il NAT. Ogni subnet sceglie la sua route table.
- **Perché il Service Gateway se c'è già il NAT:** i nodi scaricano le immagini da OCIR e i backup vanno su Object Storage. Con il Service Gateway quel traffico resta dentro la rete di Oracle: è più sicuro e non passa da internet. OKE lo consiglia per i nodi privati.
- **Cosa vuol dire `0.0.0.0/0`:** "qualunque indirizzo", cioè tutto internet. Una regola con destinazione `0.0.0.0/0` è la "strada di default".

## Prima di scrivere: controlla i limiti dell'account

Sugli account **solo gratuiti** Oracle a volte imposta a **0** il numero di NAT Gateway o di Service Gateway. Ce ne sono segnalazioni sul forum Oracle, ma la documentazione ufficiale degli Always Free non ne parla. Va quindi controllato sul tuo account prima di scrivere codice.

1. Console → menu ☰ → **Governance & Administration** → **Limits, Quotas and Usage**.
2. Nel filtro *Service* scegli la rete (**Virtual Cloud Network** / VCN). Nel campo di ricerca prova `nat` e poi `service gateway`.
3. Guarda la colonna **Limit** di "NAT Gateway Count" e "Service Gateway Count".

- Se è **1 o più**: si prosegue come sotto.
- Se è **0**: è il caso previsto in `00-architettura.md` ("Pay As You Go solo se bloccati"). Ci fermiamo e decidiamo insieme se passare a Pay As You Go, con l'avviso di budget a 1 €, oppure se cambiare lo schema di rete.

## Come

Lavora su un ramo nuovo, partendo da `main` aggiornato, dopo aver unito la PR della VCN:

```bash
cd ~/waintogo
git switch main && git pull
git switch -c infra/gateway
cd infra/terraform
```

Una risorsa alla volta, ciascuna con il ciclo `fmt` → `validate` → `plan`. Fai l'`apply` quando il plan mostra esattamente quello che ti aspetti.

### 1. Internet Gateway

Nel registry: Providers → `oracle/oci` → Documentation → filtro `internet_gateway` → **Resources** → `oci_core_internet_gateway`.

- Argument Reference: due argomenti sono *(Required)*. Uno lo conosci già. L'altro dice **in quale VCN** montare la porta: il valore è un riferimento alla tua VCN, `TIPO.NOME.attributo`, e l'attributo è `id`.
- Optional: `display_name = "waintogo-igw"`.
- Nome tuo suggerito: `internet`.

Il `plan` deve dire `1 to add`.

### 2. NAT Gateway

Stessa ricerca, con `nat_gateway`. Gli argomenti Required sono gli stessi dell'Internet Gateway. Nome tuo: `nat`. `display_name = "waintogo-nat"`.

> Il NAT Gateway riceve un suo **IP pubblico**: è l'indirizzo con cui i nodi si presentano quando escono su internet. Lo vedrai negli attributi dopo l'apply.

### 3. I servizi Oracle (un blocco `data`)

Il Service Gateway ha bisogno dell'identificativo del "pacchetto" di servizi Oracle della regione. Non si inventa: si **legge** con il data source `oci_core_services` (sezione **Data Sources** del registry).

Questo data source restituisce una **lista** di servizi, e a noi serve quello che si chiama *All <SIGLA> Services In Oracle Services Network*, dove `<SIGLA>` è la sigla di tre lettere della regione. Per sceglierlo si usa un blocco `filter`, che trovi descritto in fondo alla pagina del data source:

```hcl
data "oci_core_services" "oracle" {
  filter {
    name   = "name"
    values = ["All .* Services In Oracle Services Network"]
    regex  = true
  }
}
```

- `regex = true` vuol dire che `values` è un modello e non un testo esatto: `.*` sta per "qualunque cosa", quindi va bene la sigla di qualsiasi regione.
- Il risultato si usa con `data.oci_core_services.oracle.services[0].id`. `[0]` vuol dire "il primo elemento della lista", che dopo il filtro è l'unico.

Per vederlo prima di usarlo, aggiungi un output temporaneo con `data.oci_core_services.oracle.services` e lancia `terraform plan`.

### 4. Service Gateway

Registry → `oci_core_service_gateway`. Oltre ai due Required soliti ce n'è un terzo: un **blocco** `services { ... }` (senza `=`), con dentro `service_id`. Il valore è quello del punto 3. Nome tuo: `oracle`. `display_name = "waintogo-sgw"`.

### 5. Route table pubblica

Registry → `oci_core_route_table`. Si scrive un blocco `route_rules { ... }` per ogni regola. Ogni regola ha tre argomenti:

| Argomento | Significato | Valore per la tabella pubblica |
|---|---|---|
| `destination` | Dove vuoi andare | `"0.0.0.0/0"` |
| `destination_type` | Che tipo di destinazione è | `"CIDR_BLOCK"` |
| `network_entity_id` | Da quale porta passare | l'`id` dell'Internet Gateway |

Nome tuo: `pubblica`. `display_name = "waintogo-rt-pubblica"`.

### 6. Route table privata

Stessa risorsa, nome `privata`, `display_name = "waintogo-rt-privata"`, con **due** blocchi `route_rules`:

1. verso internet: `0.0.0.0/0`, tipo `CIDR_BLOCK`, attraverso il **NAT Gateway**;
2. verso i servizi Oracle: la destinazione è `data.oci_core_services.oracle.services[0].cidr_block`, il tipo è `"SERVICE_CIDR_BLOCK"` e si passa dal **Service Gateway**.

Domanda di controllo: perché nella tabella privata non c'è l'Internet Gateway?

### 7. Output

In `outputs.tf` aggiungi gli `id` delle due route table. Serviranno nella lezione delle subnet, ma intanto ti fanno vedere che esistono.

## Verifica

- Ultimo `plan` dopo tutti gli `apply`: `No changes.`
- `terraform state list` mostra la VCN, i tre gateway, le due route table e i due blocchi `data`.
- In console, **Networking → Virtual cloud networks → waintogo-vcn**: nelle sezioni *Internet Gateways*, *NAT Gateways*, *Service Gateways* e *Route Tables* compaiono le risorse con i nomi `waintogo-...`.
- Nella route table privata si vedono due regole: una verso il NAT e una verso "All ... Services In Oracle Services Network".

## Tornare indietro

- Per una risorsa sola: cancella il suo blocco e fai `plan` (`1 to destroy`) e poi `apply`.
- Attenzione all'ordine: Terraform non distrugge un gateway finché una route table lo usa, e lo capisce da solo grazie ai riferimenti `TIPO.NOME.id`.
- Mai cancellare a mano dalla console.

## Note

- **2026-12-22:** sull'account solo gratuito il NAT Gateway non si crea: `400-LimitExceeded, NAT gateway limit per VCN reached`. La pagina *Limits, Quotas and Usage* non mostrava il limite, quindi la prova è stata un `apply`, che fallendo non crea nulla e non costa nulla. Mentre si decide, il blocco va commentato con `#`, altrimenti ogni `apply` riprova. Decisione: passare a Pay As You Go (D37).
- **Esito (2026-12-22):** dopo il passaggio a Pay As You Go il limite del NAT è salito e l'`apply` è riuscito. Create: `oci_core_internet_gateway.internet`, `oci_core_nat_gateway.nat`, `oci_core_service_gateway.oracle`, `oci_core_route_table.pubblica` e `oci_core_route_table.privata`, più il data source `oci_core_services.oracle`. Il data source ha letto un solo servizio, *All LIN Services In Oracle Services Network*: `LIN` è la sigla di Milano. `plan` finale: `No changes.`
- Dopo l'upgrade Oracle manda un'email che dice che i servizi sono stati *"reinstated"*. È la conferma del passaggio a Pay As You Go, e da quel momento i limiti si aggiornano.
- Errori fatti e cosa insegnano:
  - Copiando l'**Example Usage** si copiano anche i nomi inventati: `var.compartment_id` non esiste. A sinistra dell'uguale c'è il nome dell'argomento del provider (`compartment_id`), a destra la **tua** variabile (`var.compartment_ocid`).
  - Il nome della risorsa (`test_nat_gateway` nell'esempio) si sceglie corto e chiaro (`nat`), perché lo si riusa nei riferimenti, per esempio `oci_core_nat_gateway.nat.id`.
  - `display_name` si scrive direttamente nel blocco: una variabile serve solo per valori che cambiano tra account, segreti o riusati in più punti.
  - `oci_core_service_gateways` (con la *s*) non è `oci_core_services`: il primo elenca i Service Gateway **già creati**, il secondo i **servizi Oracle** a cui collegarsi. Il secondo non ha argomenti Required, quindi niente `compartment_id`.
  - Per un elemento di una lista nel data source il percorso è completo: `data.oci_core_services.oracle.services[0].id`. Prima viene la lista `services`, poi la posizione `[0]` (si conta da zero), poi l'attributo.
  - `compartment_ocid = ...` dentro una risorsa: a sinistra va il nome dell'argomento del provider (`compartment_id`), a destra la tua variabile.
  - Nelle route table, `cidr_block` è **Deprecated**: si usano `destination` + `destination_type`. Un argomento Deprecated non si usa nel codice nuovo.
  - `destination` è **dove** si va (per esempio il servizio Oracle), `network_entity_id` è **da quale porta** si passa (il gateway). Mettere l'id del servizio in `network_entity_id` è sbagliato.
  - I valori che Oracle conosce già si leggono, non si ricopiano: `destination = data.oci_core_services.oracle.services[0].cidr_block` invece del testo scritto a mano.
  - Se `plan` dice `No changes` ma una risorsa nuova non compare in `terraform state list`, Terraform non vede il blocco: il file non è salvato, il blocco è commentato, oppure non è in un file `.tf` della cartella. Controllo veloce: `grep -n "nome" *.tf`.
  - **Virgolette = testo fisso, senza virgolette = riferimento.** Scrivendo `destination = "data.oci_core_services..."` tra virgolette, Terraform usa la scritta così com'è. Si riconosce nel `plan`: un riferimento che funziona mostra il **valore** letto, non il suo nome. Il 28/12 il `plan` lo ha mostrato prima dell'apply (e la modifica era finita per sbaglio nella regola del NAT): leggere il `plan` riga per riga ha evitato di togliere ai nodi la strada verso internet.
  - `plan` e `apply` si lanciano solo dal ramo che contiene **tutto** il codice delle risorse già create. Da un ramo più vecchio, come `main` prima di unire la PR, Terraform proporrebbe di distruggere le risorse che lì "non esistono".


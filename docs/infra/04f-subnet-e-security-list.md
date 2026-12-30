# 04f · I piani del palazzo: subnet e regole firewall

> Corso "team infrastruttura", lezione 6 (preparata il 2026-12-28, fatta il 2026-12-29). Obiettivo: creare le **tre subnet** che ospiteranno il cluster OKE e i loro **portieri** (security list), aprendo solo le porte che Kubernetes usa davvero.

## Cosa

Nel file `rete.tf` (o in un file nuovo, `firewall.tf`, per le security list) aggiungiamo:

| Subnet | CIDR | Tipo | Route table | Chi ci abita |
|---|---|---|---|---|
| `api` | `10.0.0.0/28` | pubblica | `pubblica` | L'endpoint dell'API di Kubernetes: è qui che `kubectl` si collega |
| `nodi` | `10.0.10.0/24` | **privata** | `privata` | Le 2 VM A1 su cui girano le app |
| `lb` | `10.0.20.0/24` | pubblica | `pubblica` | Il load balancer che riceve le visite da internet |

E tre **security list**, una per subnet, con le regole della tabella più sotto.

Nuovi concetti: il blocco `locals` (valori calcolati una volta e riusati), le **regole stateful** e i **numeri di protocollo**.

Costo: **zero**. Subnet e security list non si pagano.

## Perché

- **Perché tre subnet:** ognuna ha un livello di esposizione diverso. Lo schema è quello della lezione 1 (`04a`) e coincide con l'esempio ufficiale di Oracle "Flannel, endpoint API pubblico, nodi privati, load balancer pubblici" ([documentazione OKE](https://docs.oracle.com/en-us/iaas/Content/ContEng/Concepts/contengnetworkconfigexample.htm), Example 1).
- **Perché la subnet dei nodi è privata:** le VM non ricevono un IP pubblico, quindi da internet non si raggiungono nemmeno. Escono dal NAT, ricevono visite solo dal load balancer.
- **Perché una security list per subnet e non quella di default:** la VCN ne crea una automatica che, tra l'altro, apre la porta 22 (SSH) a tutto internet. Indicando le nostre security list nella subnet, quella di default **non** viene usata.
- **Cosa vuol dire "stateful":** se una regola lascia entrare una richiesta, la risposta può uscire da sola, senza una seconda regola. È il comportamento di default delle security list OCI, e ci basta.
- **Perché `/28` per l'API:** l'endpoint usa un solo indirizzo. `/28` sono 16 indirizzi, di cui OCI ne riserva 3: è il minimo ragionevole. Oracle nell'esempio usa `/30`, noi lasciamo un po' di margine.
- **Perché i `locals`:** il CIDR dei nodi compare in molte regole. Scriverlo una volta sola evita errori di battitura e, se un giorno cambia, si cambia in un punto.

## Le regole firewall (da leggere prima di scrivere)

Notazione: **TCP 6443** = protocollo TCP, porta 6443. **ICMP 3,4** = messaggio ICMP di tipo 3, codice 4. Serve alla "path discovery": dice al mittente che un pacchetto era troppo grande. Senza, alcune connessioni si bloccano in modo misterioso.

### Security list `api` (subnet dell'endpoint Kubernetes)

| Verso | Da / verso | Protocollo | Perché |
|---|---|---|---|
| Ingresso | nodi | TCP 6443 | I nodi parlano con l'API di Kubernetes |
| Ingresso | nodi | TCP 12250 | I nodi parlano con il control plane |
| Ingresso | nodi | ICMP 3,4 | Path discovery |
| Ingresso | **il tuo IP** | TCP 6443 | `kubectl` dal tuo PC. **Solo** il tuo IP, non tutto internet |
| Uscita | servizi Oracle | TCP tutte | Il control plane parla con il servizio OKE |
| Uscita | servizi Oracle | ICMP 3,4 | Path discovery |
| Uscita | nodi | TCP tutte | Il control plane parla con i nodi |
| Uscita | nodi | ICMP 3,4 | Path discovery |

### Security list `nodi` (subnet privata delle VM)

| Verso | Da / verso | Protocollo | Perché |
|---|---|---|---|
| Ingresso | nodi | tutti | I pod su un nodo parlano con i pod sull'altro nodo |
| Ingresso | api | TCP tutte | Il control plane parla con i nodi |
| Ingresso | ovunque (`0.0.0.0/0`) | ICMP 3,4 | Path discovery |
| Ingresso | lb | TCP 30000-32767 | Il load balancer porta le visite ai servizi Kubernetes (le NodePort) |
| Ingresso | lb | TCP 10256 | Il load balancer controlla che kube-proxy sia vivo |
| Uscita | nodi | tutti | Pod verso pod |
| Uscita | ovunque | ICMP 3,4 | Path discovery |
| Uscita | servizi Oracle | TCP tutte | I nodi parlano con OKE, OCIR e Object Storage |
| Uscita | api | TCP 6443 | Verso l'API di Kubernetes |
| Uscita | api | TCP 12250 | Verso il control plane |
| Uscita | ovunque | TCP tutte | Scaricare immagini e aggiornamenti (passando dal NAT) |

### Security list `lb` (subnet del load balancer)

| Verso | Da / verso | Protocollo | Perché |
|---|---|---|---|
| Ingresso | ovunque | TCP 80 | Visite in HTTP (poi rimandate a HTTPS) |
| Ingresso | ovunque | TCP 443 | Visite in HTTPS |
| Uscita | nodi | TCP 30000-32767 | Verso le NodePort dei nodi |
| Uscita | nodi | TCP 10256 | Controllo di kube-proxy |

> Le regole del load balancer potrebbero cambiare un po' nella lezione 05 (Ingress), quando sceglieremo come il Network Load Balancer passa le visite ai nodi. Si aggiornano con un `plan` e un `apply`, senza ricreare niente.

## Come

Ramo nuovo, dopo aver unito la PR dei gateway:

```bash
cd ~/waintogo
git switch main && git pull
git switch -c infra/subnet
cd infra/terraform
```

### 1. Il tuo IP, come variabile

Il tuo IP di casa non va su Git: è un dato personale. Quindi:

- in `variables.tf` dichiara la variabile `ip_amministratore`, di tipo `string`, **senza** `default`;
- in `terraform.tfvars` mettine il valore, nella forma `"1.2.3.4/32"`. `/32` vuol dire "esattamente questo indirizzo e nessun altro";
- per sapere il tuo IP pubblico: `curl -4 ifconfig.me`.

> Molti operatori di casa cambiano IP ogni tanto. Se un giorno `kubectl` smette di collegarsi, aggiorna il valore e lancia `apply`: cambia solo una regola.

### 2. I `locals`

Un blocco `locals` è come una variabile interna, che non si imposta da fuori. Si scrive una volta e si usa con `local.nome` (al singolare):

```hcl
locals {
  cidr_api       = "10.0.0.0/28"
  cidr_nodi      = "10.0.10.0/24"
  cidr_lb        = "10.0.20.0/24"
  servizi_oracle = data.oci_core_services.oracle.services[0].cidr_block
}
```

### 3. La forma di una security list

Risorsa `oci_core_security_list`. Required: i due soliti (compartment e VCN). Ogni regola è un blocco `ingress_security_rules { }` oppure `egress_security_rules { }`. Leggi l'Argument Reference e trova:

- in ingresso la provenienza si chiama `source`, in uscita la destinazione si chiama `destination`;
- `protocol` **non** vuole un nome ma un **numero**: `"6"` = TCP, `"17"` = UDP, `"1"` = ICMP, `"all"` = tutti. Sono i numeri ufficiali dei protocolli di internet;
- per le porte TCP c'è un blocco annidato `tcp_options { min = ..., max = ... }`. Per una porta sola, `min` e `max` sono uguali. Senza `tcp_options` vuol dire "tutte le porte";
- per ICMP c'è `icmp_options { type = ..., code = ... }`;
- per i servizi Oracle, come nella route table: `destination_type = "SERVICE_CIDR_BLOCK"`.

Esempio, **una sola** regola, da usare come modello:

```hcl
ingress_security_rules {
  description = "Visite in HTTPS"
  protocol    = "6"
  source      = "0.0.0.0/0"
  tcp_options {
    min = 443
    max = 443
  }
}
```

`description` è facoltativa, ma scrivila sempre: fra sei mesi è l'unico modo per ricordare perché una porta è aperta.

### 4. L'ordine consigliato

1. **Security list `lb`** (4 regole, la più semplice). Nome tuo: `lb`, `display_name = "waintogo-sl-lb"`. `plan` → `1 to add` → `apply`.
2. **Security list `api`** (8 regole). Nome `api`.
3. **Security list `nodi`** (11 regole). Nome `nodi`.
4. **Le tre subnet**, risorsa `oci_core_subnet`. Required: `cidr_block`, `compartment_id`, `vcn_id`. Optional che ci servono:
   - `display_name`: `waintogo-api`, `waintogo-nodi`, `waintogo-lb`;
   - `dns_label`: `api`, `nodi`, `lb`. Come per la VCN **non si può cambiare dopo**;
   - `route_table_id`: l'id della route table giusta;
   - `security_list_ids`: è una **lista**, quindi tra quadre, con l'id della security list giusta;
   - `prohibit_public_ip_on_vnic = true` **solo** sulla subnet `nodi`: è ciò che la rende privata;
   - **non** mettere `availability_domain`: senza, la subnet è *regionale*, come vuole OKE.
5. **Output**: gli `id` delle tre subnet. Serviranno nella lezione del cluster.

## Verifica

- `terraform plan` finale: `No changes.`
- In console, **waintogo-vcn → Subnets**: tre subnet *Available*. `waintogo-nodi` è *Private*, le altre due *Public*.
- Apri una subnet: la route table e la security list sono quelle giuste, e la "Default Security List" **non** compare.

## Tornare indietro

- Una security list collegata a una subnet non si può distruggere finché la subnet la usa: Terraform lo sa e distrugge prima la subnet.
- Per correggere una regola basta cambiarla e fare `apply`: le regole si aggiornano sul posto (`~`).
- Per `dns_label` e `cidr_block` di una subnet il `plan` mostrerà `-/+` (ricreazione). Ora non è grave, con il cluster dentro sì.

## Note

- **Esito (2026-12-29):** create `oci_core_security_list.lb`, `.api` e `.nodi` (4, 8 e 11 regole) e `oci_core_subnet.api`, `.lb` e `.nodi`. La rete dello schema della lezione 1 è completa. Il ramo si chiamava `infra/firewall`; i `locals` e la variabile `ip_amministratore` erano arrivati prima con la PR 16.
- Il codice delle subnet l'ha scritto Claude, commentato riga per riga, su richiesta di Mohamed. Le security list le ha scritte Mohamed: la prima (`lb`) partendo da un esempio completo, le altre da solo.
- Errori fatti e cosa insegnano:
  - **Ramo creato da un `main` vecchio.** `infra/subnet` era partito da prima dell'unione dei gateway, e la PR aveva 2 conflitti in `rete.tf`. Rimedio: sul ramo `git merge origin/main`, poi `git checkout --ours rete.tf` per tenere la propria versione (che conteneva già tutto), commit e push. I conflitti non si risolvono dall'editor di GitHub. Regola: **prima di creare un ramo, sempre `git switch main && git pull`**.
  - **Aprire una PR non è unirla.** *Create pull request* propone, *Merge pull request* → *Confirm merge* porta il codice in `main`. Una PR unita diventa viola con la scritta *Merged*.
  - **Graffe spaiate.** Ogni `{` apre una "scatola" e ogni `}` la chiude. Una `}` di troppo o spostata mette le regole nella scatola sbagliata: per esempio le `egress` finite dentro l'`ingress`, o le `route_rules` rimaste fuori dalla route table. Non si risolve cancellando i blocchi che danno errore: si sposta la graffa. In VS Code, cliccando accanto a una graffa si evidenzia quella che la chiude.
  - **`source_port_range` è una trappola dell'Example Usage.** Indica la porta di *partenza* del pacchetto, che è casuale. La porta di *arrivo* si scrive con `min` e `max` direttamente dentro `tcp_options`.
  - **"Tutte le porte" si scrive togliendo `tcp_options`.** `min = 0` non è valido: le porte vanno da 1 a 65535.
  - **`min` è il numero più piccolo, `max` il più grande.** Invertirli passa `validate`, ma Oracle rifiuta la regola all'apply.
  - **Verso i servizi Oracle servono due righe:** `destination = local.servizi_oracle` **e** `destination_type = "SERVICE_CIDR_BLOCK"`.
  - **Virgolette doppie dentro un testo** chiudono il testo: `"(le "NodePort")"` si rompe. Si tolgono, oppure si scrivono `\"`.
  - **`type = string` senza virgolette:** il tipo è una parola chiave, non un testo.
  - **Niente `default` per i dati personali** (come l'IP di casa): `variables.tf` va su GitHub, il valore va in `terraform.tfvars`.
  - **`terraform fmt` non tocca il testo tra virgolette:** un tab dentro una `description` va tolto a mano.
  - Un `locals` dichiarato ma mai usato non dà errori, quindi un `plan` con `No changes` non dimostra che il blocco esiste. Lo dimostra il primo `local.nome` che lo usa.
  - Abitudine utile: **un commit dopo ogni `apply` riuscito**.

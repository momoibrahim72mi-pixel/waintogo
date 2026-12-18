# 04d · La VCN: la prima risorsa vera e il primo `apply`

> Corso "team infrastruttura", lezione 4 (2026-11-13). Obiettivo: creare la rete privata con Terraform, capire lo **state** e saper tornare indietro.

## Cosa

Creiamo **una sola risorsa**: la VCN, cioè il "recinto" della lezione 1. Dentro non c'è ancora niente: subnet e gateway arrivano nella lezione successiva.

Costo: **zero**. Le VCN su OCI sono gratuite.

## Perché

- **Perché una VCN nostra:** ogni risorsa di rete su OCI deve vivere dentro una VCN. Creandola noi decidiamo gli indirizzi e le regole, invece di usare quelle automatiche della console.
- **Perché `10.0.0.0/16`:** è un intervallo di indirizzi *privati*, cioè non raggiungibili da internet per definizione. `/16` dà circa 65.000 indirizzi, molti più del necessario, ma non costa nulla e lascia spazio per dividere la rete in subnet.
- **Perché un'etichetta DNS:** dà alle macchine dentro la rete un nome interno, oltre all'indirizzo IP. OKE la richiede per alcune funzioni.
- **Perché una risorsa alla volta:** così il `plan` è corto e si legge tutto, e se qualcosa va storto sai esattamente quale riga è stata.

## Come

### 1. Ramo nuovo

```bash
cd ~/waintogo
git switch main && git pull
git switch -c infra/vcn
cd infra/terraform
```

### 2. Trovare la risorsa

1. Nel registry cerca `oci_core_vcn`, nella sezione **Resources** (non Data Sources).
2. Leggi l'**Argument Reference** e rispondi: quale argomento è Required?
3. Tra gli Optional ce ne servono tre:
   - `cidr_blocks`: la **lista** degli intervalli di indirizzi;
   - `display_name`: il nome leggibile in console;
   - `dns_label`: l'etichetta DNS. Solo lettere e numeri, deve iniziare con una lettera, massimo 15 caratteri.

### 3. Scrivere il blocco, nel file nuovo `rete.tf`

Forma di una risorsa:

```hcl
resource "TIPO" "NOME_TUO" {
  argomento = valore
}
```

Indicazioni:

- TIPO: `oci_core_vcn`. NOME_TUO: `principale`.
- L'argomento Required va preso dalla variabile del compartment.
- `cidr_blocks` è una lista, quindi servono le parentesi quadre: `["10.0.0.0/16"]`.
- `display_name`: `"waintogo-vcn"`. `dns_label`: `"waintogo"`.

### 4. Un output utile, in `outputs.tf`

Dall'**Attributes Reference** della risorsa prendi `id` e mostralo:

```hcl
output "vcn_id" {
  value = oci_core_vcn.principale.id
}
```

Il riferimento a una risorsa è `TIPO.NOME.attributo`, **senza** `data.` davanti. Il prefisso `data.` si usa solo per i blocchi `data`.

### 5. Il ciclo, questa volta completo

```bash
terraform fmt
terraform validate
terraform plan
```

Leggi il `plan` riga per riga:

- `+ resource "oci_core_vcn" "principale"`: il `+` vuol dire "verrà creata";
- `(known after apply)`: valori che decide Oracle e che si conoscono solo dopo la creazione, come l'`id`;
- ultima riga: **`Plan: 1 to add, 0 to change, 0 to destroy.`** Deve essere esattamente questa.

Solo se il piano è quello atteso:

```bash
terraform apply
```

Terraform mostra di nuovo il piano e chiede conferma: scrivi `yes`.

## Lo state: la cosa più importante di questa lezione

Dopo `apply` nasce il file **`terraform.tfstate`**. È la **memoria** di Terraform: l'elenco delle risorse che ha creato, con i loro identificativi reali.

- Senza quel file Terraform non sa più che la VCN è sua, e al prossimo `apply` proverebbe a crearne un'altra.
- **Non va cancellato, non va modificato a mano e non va su Git**, perché può contenere segreti. Il `.gitignore` lo esclude già.
- Per ora vive solo sul PC. Più avanti lo sposteremo su Object Storage, così è al sicuro anche se il PC si rompe.

Comandi per guardarci dentro:

```bash
terraform state list                       # cosa gestisce Terraform
terraform state show oci_core_vcn.principale   # tutti i dettagli della VCN
terraform output                           # gli output
```

## Verifica

- `apply` termina con `Apply complete! Resources: 1 added, 0 changed, 0 destroyed.`
- `terraform state list` mostra `oci_core_vcn.principale`, oltre al blocco `data`.
- In console: **Networking → Virtual cloud networks**, con il compartment `waintogo` selezionato a sinistra. Compare `waintogo-vcn` con stato *Available* e CIDR `10.0.0.0/16`.
- Rilanciando `terraform plan` la risposta è **`No changes.`** Vuol dire che codice e realtà coincidono, ed è lo stato in cui l'infrastruttura deve sempre tornare.

## Esperimenti consigliati (sono sicuri)

1. Cambia `display_name` in `"waintogo-rete"` e lancia `plan`. Vedrai `~` (modifica sul posto) e `1 to change`. Applica, poi rimetti il nome di prima.
2. Cambia `dns_label` e lancia **solo** `plan`. Vedrai `-/+` e `must be replaced`: alcune proprietà non si possono modificare, quindi Terraform distruggerebbe e ricreerebbe la risorsa. **Non applicare**, rimetti il valore di prima. Con una VCN vuota non sarebbe un problema, con un database sì: per questo il `plan` va sempre letto.

## Tornare indietro

- Per eliminare solo la VCN: cancella il blocco `resource` e l'output, poi `terraform plan` (mostrerà `1 to destroy`) e `terraform apply`.
- Per eliminare tutto quello che Terraform gestisce: `terraform destroy`.
- Mai cancellare la VCN a mano dalla console: lo state resterebbe disallineato dalla realtà.

## Note

- **Esito (2026-12-18):** VCN `waintogo-vcn` creata nel compartment `waintogo`, CIDR `10.0.0.0/16`, `dns_label = "waintogo"`. Dopo l'`apply`, `terraform state list` mostra `oci_core_vcn.principale` e `terraform plan` risponde `No changes.`
- Scelta di Mohamed: il CIDR sta in una variabile `vcn_cidr_blocks` di tipo `list(string)` con `default = ["10.0.0.0/16"]` in `variables.tf`. Il valore va come `default` e non in `terraform.tfvars`, perché non è un segreto e deve restare leggibile nel repo.
- Errori fatti e cosa insegnano:
  - **Un commit locale con `terraform.tfvars` e il provider (290 MB)**, rimasto dal 13/11 e mai pubblicato. Il `.gitignore` non esclude i file *già* tracciati. Passando a un altro ramo Git li ha cancellati dal disco, da cui l'errore `there is no package for registry.terraform.io/oracle/oci 9.13.0 cached`. Rimedio: `git switch main && git reset origin/main`. Senza `--hard` toglie il commit ma lascia i file sul disco. Lezione: prima di ogni `git push` si guarda `git status`, e con `git log origin/main..main --stat` si controlla cosa si sta per pubblicare.
  - **Modulo invece di risorsa.** Cercando `vcn` nel registry si finisce facilmente su `oracle-terraform-modules/vcn`, un pacchetto già pronto. Noi usiamo le **risorse** del provider: Registry → Providers → `oracle/oci` → Documentation → filtro.
  - `compartment_id = var.tenancy_ocid`: così la VCN finirebbe nella radice dell'account. Le risorse del progetto vanno in `var.compartment_ocid`.
  - In `terraform.tfvars` si scrive `nome = valore`, **senza** `var.`. Il prefisso `var.` si usa solo dove la variabile viene usata.
  - `"["10.0.0.0/16"]"`: le virgolette vanno solo intorno al testo, le quadre restano fuori: `["10.0.0.0/16"]`.
  - `state list` lanciato prima di `apply` risponde `No state file was found!`. È normale: lo state nasce con il primo `apply`, mentre `plan` mostra soltanto.
  - `terraform init` non serve per controllare il codice: si rilancia solo quando cambiano provider, versioni o backend.

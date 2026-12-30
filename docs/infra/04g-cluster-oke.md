# 04g · Il cluster OKE e i due nodi A1

> Corso "team infrastruttura", lezione 7 (preparata il 2026-12-30). Obiettivo: creare con Terraform il **cluster Kubernetes** (OKE *basic*) e il **node pool** con 2 VM ARM, poi collegarsi dal PC con `kubectl`.

## Cosa

| Risorsa | Tipo Terraform | Nel condominio è... |
|---|---|---|
| Cluster | `oci_containerengine_cluster` | L'amministratore del condominio (il *control plane*), gestito da Oracle |
| Node pool | `oci_containerengine_node_pool` | Gli operai: 2 VM `VM.Standard.A1.Flex` da 2 OCPU e 12 GB |

Più due blocchi `data` per **leggere** le versioni di Kubernetes e le immagini disponibili, e alcuni output.

Nuovi file: `oke.tf` per cluster e node pool, come previsto dalla lezione 2 (`04b`).

## Perché

- **Cluster *basic*:** il control plane lo gestisce Oracle ed è **gratuito**. L'*enhanced* costa a ora e offre funzioni che non ci servono.
- **2 nodi da 2 OCPU e 12 GB:** sono esattamente i limiti Always Free di Ampere A1 (4 OCPU e 24 GB in tutto). Due nodi invece di uno: se uno si riavvia, il sito resta su.
- **Disco da 50 GB per nodo:** Always Free comprende 200 GB di dischi in tutto. 2 × 50 = 100 GB, e resta spazio per il database.
- **Flannel** (`FLANNEL_OVERLAY`): i pod prendono indirizzi da una rete "virtuale" interna (`10.244.0.0/16`) e non consumano indirizzi della VCN. È lo schema per cui abbiamo scritto le security list nella lezione 6.
- **Endpoint pubblico:** l'API di Kubernetes ha un IP pubblico, così `kubectl` funziona dal tuo PC. La security list `api` però lo apre **solo al tuo IP**.
- **Versione fissata a mano:** la versione di Kubernetes si sceglie e si scrive nel codice. Se Terraform prendesse da solo "l'ultima", un giorno un `apply` qualsiasi aggiornerebbe il cluster senza che tu l'abbia deciso.

Costo atteso: **zero**. Il cluster basic è gratis, i nodi e i dischi stanno nei limiti Always Free.

## Prima di scrivere: due controlli

1. **Limiti A1.** Console → Governance & Administration → Limits, Quotas and Usage, servizio **Compute**, scope `eu-milan-1`. Cerca `Standard Ampere A1`: servono **4** core e **24 GB** disponibili.
2. **Capacità.** A volte Milano risponde `Out of host capacity` quando si chiedono macchine A1. Non è un errore tuo: si riprova più tardi, oppure con un nodo alla volta (`size = 1`, poi 2). Con Pay As You Go succede più di rado.

## Come

```bash
cd ~/waintogo
git switch main && git pull
git switch -c infra/oke
cd infra/terraform
terraform plan        # No changes
```

### 1. Quali versioni di Kubernetes esistono? (un blocco `data`)

Data source `oci_containerengine_cluster_option`. Ha un solo argomento Required, `cluster_option_id`: con il valore `"all"` restituisce tutte le opzioni.

Aggiungi un output temporaneo con `data.oci_containerengine_cluster_option.<nome>.kubernetes_versions` e lancia `plan`. Scegli **la più recente** della lista e scrivila nei `locals`, per esempio `versione_k8s = "v1.xx.x"`.

### 2. Il cluster

Risorsa `oci_containerengine_cluster`, nome `principale`. Required: `compartment_id`, `kubernetes_version` (dal `local`), `name` (`"waintogo"`), `vcn_id` e il blocco `cluster_pod_network_options { cni_type = "FLANNEL_OVERLAY" }`.

Optional che ci servono:

| Argomento | Valore | Perché |
|---|---|---|
| `type` | `"BASIC_CLUSTER"` | Il control plane gratuito |
| `endpoint_config { subnet_id, is_public_ip_enabled }` | subnet `api`, `true` | Dove sta l'API, e con IP pubblico per `kubectl` |
| `options { service_lb_subnet_ids }` | `[` subnet `lb` `]` | Dove Kubernetes creerà i load balancer. È una lista |

⚠️ `vcn_id`, `endpoint_config`, `cluster_pod_network_options` e `service_lb_subnet_ids` **non si possono cambiare dopo**: un cambio ricrea il cluster. Leggi bene il `plan`.

L'`apply` del cluster richiede **5-10 minuti**: è normale.

### 3. Quale immagine per i nodi? (un altro `data`)

Data source `oci_containerengine_node_pool_option`. Required: `node_pool_option_id`. Qui si passa l'**id del cluster**, così si ottengono le immagini compatibili con lui. Optional utili: `node_pool_os_arch = "AARCH64"` (ARM) e `node_pool_k8s_version = local.versione_k8s`.

Con un output temporaneo guarda la lista `sources`. Ogni elemento ha `source_name` e `image_id`. Scegli l'immagine:

- con `aarch64` nel nome;
- con la **stessa versione** di Kubernetes del cluster in fondo al nome (`...-OKE-1.xx.x-...`);
- **senza** `GPU` nel nome.

Copia il suo `image_id` in un `local`, per esempio `immagine_nodi`. Come la versione, la scegli tu e la cambi tu.

### 4. Il node pool

Risorsa `oci_containerengine_node_pool`, nome `a1`. Required: `cluster_id`, `compartment_id`, `name` (`"waintogo-a1"`) e `node_shape = "VM.Standard.A1.Flex"`.

| Blocco / argomento | Valore |
|---|---|
| `kubernetes_version` | `local.versione_k8s` |
| `node_shape_config { ocpus, memory_in_gbs }` | `2`, `12` |
| `node_source_details { source_type, image_id, boot_volume_size_in_gbs }` | `"IMAGE"`, `local.immagine_nodi`, `50` |
| `node_config_details { size, placement_configs { availability_domain, subnet_id }, node_pool_pod_network_option_details { cni_type } }` | `2`, il primo availability domain, subnet `nodi`, `"FLANNEL_OVERLAY"` |

L'availability domain l'hai già letto nella lezione 3: `data.oci_identity_availability_domains.test_domains.availability_domains[0].name`. Milano ne ha uno solo.

I nodi impiegano altri **5-10 minuti** a diventare *Active*.

### 5. Output

In `outputs.tf`: l'`id` del cluster (`cluster_id`). Togli gli output temporanei.

### 6. `kubectl` dal PC

Serve l'**OCI CLI**: `kubectl` lo usa per farsi dare da Oracle un "biglietto" temporaneo a ogni comando, con la stessa chiave API di Terraform.

```bash
# OCI CLI (installer ufficiale; accetta le risposte proposte)
bash -c "$(curl -L https://raw.githubusercontent.com/oracle/oci-cli/master/scripts/install/install.sh)"
oci --version

# kubectl (metodo ufficiale per Linux x86-64, va bene anche in WSL)
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl && rm kubectl
kubectl version --client

# file di configurazione per il cluster
oci ce cluster create-kubeconfig \
  --cluster-id "$(terraform output -raw cluster_id)" \
  --file ~/.kube/config --region eu-milan-1 \
  --token-version 2.0.0 --kube-endpoint PUBLIC_ENDPOINT
```

`~/.kube/config` non va su Git: dà accesso al cluster. Sta nella tua home, fuori dal repo.

## Verifica

```bash
kubectl get nodes -o wide
```

Due nodi `Ready`, con `ARCH`/immagine `aarch64` e solo IP interni `10.0.10.x` (nessun IP esterno). Poi:

```bash
kubectl get pods -A      # i pod di sistema (kube-system) in stato Running
terraform plan           # No changes.
```

In console: Developer Services → Kubernetes Clusters (OKE) → `waintogo`, *Active*, con il node pool e 2 nodi.

## Tornare indietro

- Il node pool si può distruggere da solo: cancella il blocco, `plan` (`1 to destroy`), `apply`.
- Il cluster si distrugge solo dopo il node pool: Terraform lo sa dai riferimenti.
- Cambiare `ocpus`, `memory_in_gbs` o `size` aggiorna il node pool sul posto (`~`). Oracle sostituisce i nodi uno alla volta.
- **Mai** superare 4 OCPU e 24 GB in totale: si esce dal gratuito.

## Note

- Fonti: [Terraform provider OCI, `oci_containerengine_cluster`](https://docs.oracle.com/en-us/iaas/tools/terraform-provider-oci/latest/docs/r/containerengine_cluster.html), [`oci_containerengine_node_pool`](https://docs.oracle.com/en-us/iaas/tools/terraform-provider-oci/latest/docs/r/containerengine_node_pool.html), [`oci_containerengine_node_pool_option`](https://docs.oracle.com/en-us/iaas/tools/terraform-provider-oci/latest/docs/d/containerengine_node_pool_option.html).
- _(da compilare durante l'esecuzione)_

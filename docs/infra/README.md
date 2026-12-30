# Infrastruttura: guide passo passo

L'infrastruttura la costruisce Mohamed di persona, con Terraform su Oracle Cloud (OCI) e Kubernetes (OKE).
Queste guide spiegano per ogni passo **cosa** si fa, **perché**, **come**, come **verificare** e come **tornare indietro**.
Il codice Terraform è in [`infra/terraform/`](../../infra/terraform/).

| Guida | Di cosa parla | Stato |
|---|---|---|
| [00-architettura.md](00-architettura.md) | Architettura, costi, roadmap, decisioni su dominio, GitHub e backup | Aggiornata a ogni decisione |
| [01-account-oci.md](01-account-oci.md) | MFA, compartment, budget, Pay As You Go | In corso |
| [03-terraform-e-credenziali.md](03-terraform-e-credenziali.md) | Terraform in WSL, chiave API, `~/.oci/config` | Fatta |
| [04a-concetti-rete-e-cluster.md](04a-concetti-rete-e-cluster.md) | Lezione 1: VCN, subnet, gateway, cluster e nodi spiegati semplice | Fatta |
| [04b-terraform-come-si-lavora.md](04b-terraform-come-si-lavora.md) | Lezione 2: linguaggio, registry, ciclo fmt/validate/plan/apply | Fatta |
| [04c-primo-progetto-terraform.md](04c-primo-progetto-terraform.md) | Lezione 3: provider, variabili e lettura di prova | Fatta |
| [04d-vcn-primo-apply.md](04d-vcn-primo-apply.md) | Lezione 4: la VCN, il primo `apply` e lo state | Fatta |
| [04e-gateway-e-route-table.md](04e-gateway-e-route-table.md) | Lezione 5: Internet, NAT e Service Gateway, route table | Fatta |
| [04f-subnet-e-security-list.md](04f-subnet-e-security-list.md) | Lezione 6: le tre subnet e le regole firewall per OKE | Fatta |
| [04g-cluster-oke.md](04g-cluster-oke.md) | Lezione 7: il cluster OKE, i due nodi A1 e `kubectl` | Da fare |

La guida 02 (dominio e DNS) verrà scritta quando si comprerà il dominio, a infrastruttura finita.

**Regola fissa:** in queste guide e nel repo non si scrivono mai chiavi, password, OCID veri o contenuti di `terraform.tfvars`. Il repo è pubblico.

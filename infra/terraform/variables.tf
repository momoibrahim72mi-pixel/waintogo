variable "tenancy_ocid" {
  description = "Oracle Cloud Identifier (OCID) della tenancy, cioè dell’intero account Oracle"
  type        = string
}
variable "region" {
  description = "Regione OCI dove creiamo le risorse"
  type        = string
  default     = "eu-milan-1"
}
variable "compartment_ocid" {
  description = "Compartimento dove si lavora"
  type        = string
}
variable "vcn_cidr_blocks" {
  description = "Lista blocco CIDR"
  type        = list(string)
  default     = ["10.0.0.0/16"]
}
variable "ip_amministratore" {
  description = "Ip pubblico del pc amministratore"
  type        = string
}
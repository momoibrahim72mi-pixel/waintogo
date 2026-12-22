output "vcn_id" {
  value = oci_core_vcn.principale.id
}
output "servizi_oracle" {
  value = data.oci_core_services.oracle.services
}
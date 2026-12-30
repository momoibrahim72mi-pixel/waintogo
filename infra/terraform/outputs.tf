output "vcn_id" {
  value = oci_core_vcn.principale.id
}
output "subnet_api_id" {
  value = oci_core_subnet.api.id
}
output "subnet_lb_id" {
  value = oci_core_subnet.lb.id
}
output "subnet_nodi_id" {
  value = oci_core_subnet.nodi.id
}
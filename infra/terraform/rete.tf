resource "oci_core_vcn" "principale" {

  compartment_id = var.compartment_ocid
  cidr_blocks    = var.vcn_cidr_blocks
  display_name   = "waintogo-vcn"
  dns_label      = "waintogo"

}
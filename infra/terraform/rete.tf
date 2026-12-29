locals {
  cidr_api       = "10.0.0.0/28"
  cidr_nodi      = "10.0.10.0/24"
  cidr_lb        = "10.0.20.0/24"
  servizi_oracle = data.oci_core_services.oracle.services[0].cidr_block
}
resource "oci_core_vcn" "principale" {

  compartment_id = var.compartment_ocid
  cidr_blocks    = var.vcn_cidr_blocks
  display_name   = "waintogo-vcn"
  dns_label      = "waintogo"

}
resource "oci_core_nat_gateway" "nat" {

  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.principale.id
  display_name   = "waintogo-nat"
}
resource "oci_core_internet_gateway" "internet" {

  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.principale.id
  display_name   = "waintogo-igw"
}
data "oci_core_services" "oracle" {

  filter {
    name   = "name"
    values = ["All .* Services In Oracle Services Network"]
    regex  = true
  }
}
resource "oci_core_service_gateway" "oracle" {

  compartment_id = var.compartment_ocid
  services {
    service_id = data.oci_core_services.oracle.services[0].id
  }
  vcn_id       = oci_core_vcn.principale.id
  display_name = "waintogo-sgw"

}
resource "oci_core_route_table" "pubblica" {

  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.principale.id
  display_name   = "waintogo-rt-pubblica"

  route_rules {

    network_entity_id = oci_core_internet_gateway.internet.id
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
  }
}
resource "oci_core_route_table" "privata" {

  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.principale.id
  display_name   = "waintogo-rt-privata"
  route_rules {
    network_entity_id = oci_core_nat_gateway.nat.id
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
  }
  route_rules {
    network_entity_id = oci_core_service_gateway.oracle.id
    destination       = data.oci_core_services.oracle.services[0].cidr_block
    destination_type  = "SERVICE_CIDR_BLOCK"
  }
}
resource "oci_core_security_list" "lb" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.principale.id
  display_name   = "waintogo-sl-lb"

  ingress_security_rules {
    description = "Visite in HTTP"
    protocol    = "6"
    source      = "0.0.0.0/0"
    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    description = "Visite in HTTPS"
    protocol    = "6"
    source      = "0.0.0.0/0"
    tcp_options {
      min = 443
      max = 443
    }
  }

  egress_security_rules {
    description = "Verso le NodePort dei nodi"
    protocol    = "6"
    destination = local.cidr_nodi
    tcp_options {
      min = 30000
      max = 32767
    }
  }

  egress_security_rules {
    description = "Controllo di kube-proxy sui nodi"
    protocol    = "6"
    destination = local.cidr_nodi
    tcp_options {
      min = 10256
      max = 10256
    }
  }
}
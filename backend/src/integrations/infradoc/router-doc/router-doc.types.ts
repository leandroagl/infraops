/** Red tal como la devuelve InfraDoc (`networks/read.php`). */
export interface RawInfradocNetwork {
  network_id: string;
  network_name: string;
  network_type: string | null;
  network: string | null;
  network_vlan: string | null;
  network_subnet: string | null;
  network_gateway: string | null;
  network_dhcp_range: string | null;
  network_primary_dns: string | null;
  network_location_id: string | null;
  network_client_id: string;
  network_archived_at?: string | null;
}

/** Sede tal como la devuelve InfraDoc (`locations/read.php`). */
export interface RawInfradocLocation {
  location_id: string;
  location_name: string;
}

/** Faltante o error, ya etiquetado para mostrar y guardar. */
export interface DocItem {
  key: string;
  label: string;
}

export type NetworkFindingCode =
  | 'MASK_MISMATCH'
  | 'GATEWAY_OUTSIDE'
  | 'DHCP_OUTSIDE'
  | 'CIDR_INVALID'
  | 'NET_OVERLAP'
  | 'IP_DUPLICATE'
  | 'LAN_NO_DHCP'
  | 'RANGE_REPEATED_OTHER_SITE';

export interface NetworkFinding extends DocItem {
  code: NetworkFindingCode;
  locationId: number | null;
  networkIds?: number[];
  /** Solo en vivo: no se persiste (regla 3). */
  ip?: string;
  assetNames?: string[];
}

export interface NetworkRow {
  id: number;
  name: string;
  type: string;
  cidr: string;
  vlan: string | null;
  subnet: string | null;
  gateway: string | null;
  dhcpRange: string | null;
  dns: string | null;
  gatewayIsRouter: boolean;
}

export interface NetworkSiteDoc {
  locationId: number | null;
  locationName: string;
  networks: NetworkRow[];
}

export interface NetworkFindings {
  sites: NetworkSiteDoc[];
  missing: DocItem[];
  errors: NetworkFinding[];
  warnings: NetworkFinding[];
}

/** IP primaria de un asset del cliente, para detectar IPs repetidas. */
export interface AssetIp {
  name: string;
  type: string;
  ip: string | null;
  locationId: number | null;
}

export type RouterKind = 'mikrotik' | 'unifi' | 'other';

export type RouterDocField = 'make' | 'model' | 'firmware' | 'purchase' | 'ip' | 'url' | 'haPeer';

export interface RouterDocEntry {
  assetId: number;
  name: string;
  kind: RouterKind;
  make: string | null;
  model: string | null;
  firmware: string | null;
  purchaseDate: string | null;
  ip: string | null;
  url: string | null;
  haRole?: 'master' | 'backup';
  locationId: number | null;
  missing: RouterDocField[];
  warnings: 'HA_UNTAGGED'[];
  infradocUrl: string;
}

/** Par HA MikroTik de una sede; un lado null = par incompleto. */
export interface HaPairDoc {
  locationId: number | null;
  locationName: string;
  master: RouterDocEntry | null;
  backup: RouterDocEntry | null;
}

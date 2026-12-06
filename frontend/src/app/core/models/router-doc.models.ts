// Espejo de backend/src/integrations/infradoc/router-doc/router-doc.types.ts,
// router-doc.service.ts (RouterDocDto) y access-probe.service.ts (RouterProbeDto).
import { ProbeError } from './server-doc.models';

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

export type RouterKind = 'mikrotik' | 'unifi' | 'other';

export type RouterDocField = 'make' | 'model' | 'firmware' | 'purchase' | 'ip' | 'url' | 'haPeer';

/** Ficha InfraDoc de un router, leída en vivo (no se persiste). */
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

export interface RouterDoc {
  routers: RouterDocEntry[];
  haPairs: HaPairDoc[];
  networks: NetworkSiteDoc[];
  networkMissing: DocItem[];
  networkErrors: NetworkFinding[];
  networkWarnings: NetworkFinding[];
  /** networks/locations fallaron (assets no): la ficha de redes no se pudo evaluar. */
  networkLoadError: boolean;
}

/** Resultado del probe del CNAME de un router HA. */
export interface RouterProbe {
  assetId: number;
  reachable: boolean;
  ms: number | null;
  resolvedIp: string | null;
  error?: ProbeError;
}

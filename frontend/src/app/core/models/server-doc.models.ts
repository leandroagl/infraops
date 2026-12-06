// Espejo de backend/src/integrations/infradoc/server-doc/server-doc.types.ts y access-probe.service.ts
export type DocField =
  | 'make' | 'model' | 'os' | 'serial' | 'cpu' | 'ram' | 'storage' | 'purchaseDate'
  | 'warrantyExpire' | 'primaryIp' | 'bmcIp' | 'vmwareUrl' | 'bmcUrl' | 'linkedVms';

export type DocWarning = 'URL_ORDER' | 'BMC_PORT_CONVENTION' | 'URL_UNCLASSIFIED' | 'VM_NOT_IN_ESXI';

export type HostKind = 'esxi' | 'windows' | 'hyperv';

export interface ClassifiedUrl {
  url: string;
  port: number;
}

/** Ficha InfraDoc de un servidor, leída en vivo (no se persiste). */
export interface ServerDoc {
  assetId: number;
  name: string;
  kind: HostKind;
  make: string | null;
  model: string | null;
  os: string | null;
  serial: string | null;
  cpu: string | null;
  ramGb: string | null;
  storage: string | null;
  purchaseDate: string | null;
  warrantyExpire: string | null;
  primaryIp: string | null;
  primaryIfaceName: string | null;
  bmcIp: string | null;
  bmcType: string | null;
  vmwareUrl: ClassifiedUrl | null;
  bmcUrl: ClassifiedUrl | null;
  linkedVms: string[];
  missing: DocField[];
  warnings: DocWarning[];
  infradocUrl: string;
}

export type ProbeError = 'timeout' | 'refused' | 'dns' | 'tls' | 'other';

export interface AccessProbe {
  kind: 'vmware' | 'bmc';
  port: number;
  reachable: boolean;
  ms: number | null;
  error?: ProbeError;
}

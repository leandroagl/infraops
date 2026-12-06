// Campos del mínimo documentable de un servidor. El orden es el que se muestra y el de `missing`.
export const DOC_FIELDS = [
  'make', 'model', 'os', 'serial', 'cpu', 'ram', 'storage', 'purchaseDate', 'warrantyExpire',
  'primaryIp', 'bmcIp', 'vmwareUrl', 'bmcUrl', 'linkedVms',
] as const;
export type DocField = (typeof DOC_FIELDS)[number];

export type DocWarning = 'URL_ORDER' | 'BMC_PORT_CONVENTION' | 'URL_UNCLASSIFIED' | 'VM_NOT_IN_ESXI';

export type HostKind = 'esxi' | 'windows' | 'hyperv';

export interface ClassifiedUrl {
  url: string;
  port: number;
}

export interface ServerDocDto {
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

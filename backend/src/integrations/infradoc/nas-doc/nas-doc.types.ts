// Campos del mínimo documentable de un NAS. El orden es el que se muestra y el de `missing`.
export const NAS_DOC_FIELDS = [
  'make', 'model', 'serial', 'os', 'purchaseDate',
  'driveBays', 'drives', 'usableTb', 'raid', 'ports',
  'ip', 'mac', 'network', 'url',
] as const;
export type NasDocField = (typeof NAS_DOC_FIELDS)[number];

export type NasDocError = 'DRIVES_EXCEED_BAYS';
export type NasDocWarning = 'URL_PORT_CONVENTION';

// Convención de NAT de ONDRA para el acceso web de los NAS. Va a cambiar: tocar solo acá.
export const NAS_PORTS = { min: 808, max: 809 };

export interface NasDocDto {
  assetId: number;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  os: string | null;
  purchaseDate: string | null;
  driveBays: number | null;
  /** Cantidad de discos, interpretada de `drivesText`. */
  drives: number | null;
  /** Texto libre de InfraDoc (ej. "2 x 1.8 TB"). */
  drivesText: string | null;
  /** Capacidad bruta: solo informativa, no entra en el mínimo documentable. */
  rawTb: number | null;
  usableTb: number | null;
  raid: string | null;
  ports: number | null;
  ip: string | null;
  mac: string | null;
  networkName: string | null;
  url: string | null;
  missing: NasDocField[];
  errors: NasDocError[];
  warnings: NasDocWarning[];
  infradocUrl: string;
}

export type NasDocBase = Omit<NasDocDto, 'missing' | 'errors' | 'warnings' | 'infradocUrl'>;

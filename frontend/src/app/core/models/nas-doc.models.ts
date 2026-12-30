// Espejo de backend/src/integrations/infradoc/nas-doc/nas-doc.types.ts (NasDocDto)
// y access-probe.service.ts (NasProbeDto).
import { ProbeError } from './server-doc.models';

export type NasDocField =
  | 'make' | 'model' | 'serial' | 'os' | 'purchaseDate'
  | 'driveBays' | 'drives' | 'usableTb' | 'raid' | 'ports'
  | 'ip' | 'mac' | 'network' | 'url';

export type NasDocError = 'DRIVES_EXCEED_BAYS';
export type NasDocWarning = 'URL_PORT_CONVENTION';

export interface NasDoc {
  assetId: number;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  os: string | null;
  purchaseDate: string | null;
  driveBays: number | null;
  /** Cantidad de discos, interpretada de drivesText. */
  drives: number | null;
  /** Texto libre de InfraDoc (ej. "2 x 1.8 TB"). */
  drivesText: string | null;
  /** Capacidad bruta: solo informativa. */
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

export interface NasProbe {
  assetId: number;
  port: number | null;
  reachable: boolean;
  ms: number | null;
  error?: ProbeError;
}

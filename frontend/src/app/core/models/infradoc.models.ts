export interface InfraAsset {
  assetId: number;
  name: string;
  ip: string | null;
  bmcIp: string | null;
  bmcType: string | null;
  os: string | null;
  make: string | null;
  model: string | null;
  uri1: string | null;
  uri2: string | null;
}

export interface ClientInfrastructure {
  esxiHosts: InfraAsset[];
  windowsVMs: InfraAsset[];
  domainControllers: InfraAsset[];
  linuxVMs: InfraAsset[];
  nas: InfraAsset[];
  routers: InfraAsset[];
}

// Licencia de seguridad (Security Software) de un cliente en InfraDoc.
// Solo lectura, en vivo, sin cachear — alimenta el control de antivirus (AV_CONTROL).
// Espejo de backend InfradocSoftwareService.SecurityLicense.
export interface SecurityLicense {
  infradocSoftwareId: number;
  productName: string;
  version: string | null;
  licenseType: string | null;
  seats: number | null;
  expiresAt: string | null;
}

// Asset de tipo UPS de un cliente en InfraDoc. Solo lectura, en vivo, sin cachear —
// alimenta el control de UPS (UPS_CONTROL). batteryInstalled/watts/va vienen de
// asset_specs y pueden ser null. Espejo de backend InfrastructureService.UpsAsset.
/** Mínimo documentable de la ficha de UPS (espejo de backend ups-doc.types.ts), en orden de visualización. */
export const UPS_DOC_FIELDS = [
  'make', 'model', 'serial', 'purchaseDate',
  'va', 'watts', 'outlets',
  'batteryInstalled', 'batteryReplace',
  'ip', 'mac',
] as const;
export type UpsDocField = (typeof UPS_DOC_FIELDS)[number];
export type UpsDocWarning = 'BATTERY_REPLACE_DUE';

/** UPS del cliente con su ficha InfraDoc, leída en vivo. */
export interface UpsAsset {
  assetId: number;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  purchaseDate: string | null;
  /** Capacidad (VA). */
  va: number | null;
  /** Output (W). */
  watts: number | null;
  outlets: number | null;
  batteryInstalled: string | null;
  batteryReplace: string | null;
  ip: string | null;
  mac: string | null;
  missing: UpsDocField[];
  warnings: UpsDocWarning[];
  infradocUrl: string;
}

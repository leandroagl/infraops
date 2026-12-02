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
export interface UpsAsset {
  assetId: number;
  name: string;
  batteryInstalled: string | null;
  watts: number | null;
  va: number | null;
}

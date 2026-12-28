// Payload jsonb structures for MaintenanceLogs

// --- Server Maintenance ---

export interface DcHealthSnapshot {
  assetId?: number;   // DC de InfraDoc al que pertenece (los logs viejos no lo tienen)
  is_dc: boolean;
  dc_name: string;
  domain: string | null;
  collected_at: string;
  repl_healthy: boolean | null;
  repl_failures: number | null;
  repl_partners: number | null;
  repl_max_age_hours: number | null;
  dns_test_pass: boolean | null;
  dns_service_ok: boolean | null;
  dns_srv_ok: boolean | null;
  dns_zone_count: number | null;
  sysvol_state_ok: boolean | null;
  sysvol_backlog: number | null;
  sysvol_replication: string | null;
  warnings: string[];
}

export interface WindowsServerEntry {
  serverId: number;
  serverName: string;
  isDc?: boolean;
  updates: 'ok' | 'pending' | 'failed' | null;        // null = sin controlar
  restartScript: 'ok' | 'error' | 'no_task' | null;
  notChecked?: boolean;                               // no se pudo controlar (con motivo)
  notCheckedReason?: string;
  notes?: string;
}

export interface WindowsSection {
  servers: WindowsServerEntry[];
  domainControllers: DcHealthSnapshot[];
}

export interface VMwareHostEntry {
  hostId: number;
  hostName: string;
  cpuUsage: number;
  memUsage: number;
  storageUsage: number;
  highUsageVMs?: string[];
  snapshotsOk: boolean;
}

export interface QNAPSection {
  deviceId: number;
  deviceName: string;
  diskCount: number;
  totalSpaceGB: number;
  totalSpaceUnit?: 'GB' | 'TB';
  usedSpaceGB: number;
  usedSpaceUnit?: 'GB' | 'TB';
  disksWithError: string[];
  raidStatus: 'ok' | 'degraded' | 'failed';
  firmwareVersion: string;
  firmwareUpdated: boolean;
  firmwareNewVersion?: string;
  /** De dónde salieron diskCount y totalSpace. Ausente = log viejo. */
  storageSource?: 'infradoc' | 'manual';
}

/** Espejo de NasDocCheckEntry del backend: solo claves, códigos y resultado del probe. */
export interface NasDocCheckEntry {
  assetId: number;
  hostName: string;
  missing: string[];
  errors: string[];
  warnings: string[];
  probe?: { port: number | null; reachable: boolean };
  checkedAt: string;
}

export interface VeeamJobEntry {
  jobName: string;
  fullsAvailable: number;
  restorePoints: number;
}

export interface VeeamSection {
  jobs: VeeamJobEntry[];
  uncoveredVMs: number[];
}

export interface RouterChecks {
  firmware: 'up_to_date' | 'updated' | 'pending';
  backup: 'yes' | 'no';
  vpnDisabledUsers?: 'none' | 'removed' | 'remaining';     // solo MikroTik
  natOpenNoAddressList?: 'none' | 'found';                 // solo MikroTik
  dualIsp: 'yes' | 'no' | 'single';
}

export interface RouterEntry {
  routerId: number;
  routerName: string;
  /** Legado (logs anteriores al checklist): reemplazados por `checks`. */
  firmwareUpdated?: boolean;
  backupDone?: boolean;
  firmwareVersion?: string;
  kind?: 'mikrotik' | 'unifi' | 'other';
  haRole?: 'master' | 'backup';
  checks?: RouterChecks;
}

export interface HaPairChecks {
  vrrpRoles: 'ok' | 'problem';
  priority: 'ok' | 'problem';
  sameVersion: 'ok' | 'problem';
  syncScript: 'ok' | 'errors' | 'none';
}

export interface HaPairEntry {
  masterId: number;
  backupId: number;
  checks: HaPairChecks;
  /** Resultado del probe de CNAME, sin la IP (regla 3). */
  probes?: { assetId: number; reachable: boolean; sameIp: boolean }[];
}

/** Resultado del control de ficha de routers y redes: claves + etiquetas, nunca valores de InfraDoc. */
export interface RouterDocCheck {
  missing: string[];
  errors: string[];
  warnings: string[];
  labels: Record<string, string>;
  checkedAt: string;
  /** La ficha de redes no se pudo leer al cerrar: sin claves de red, no afirmar "sin faltantes". */
  networkUnavailable?: true;
}

export type BmcAlertCategory = 'fan' | 'psu' | 'temperatura' | 'cpu' | 'memoria' | 'storage' | 'nic' | 'sistema';

export interface BmcEntry {
  hostId:             number;
  hostName:           string;
  firmwareVersion?:   string;
  biosVersion?:       string;
  alertStatus:        'ok' | 'alerta' | null;   // null = sin controlar
  notChecked?:        boolean;                  // no se pudo controlar (con motivo)
  notCheckedReason?:  string;
  alertCategories?:   BmcAlertCategory[];
  alertLogs?:         string;
}

export interface VmwareHealthResult {
  host: {
    name: string;
    esxiVersion: string;
    uptimeHours: number;
    cpuUsagePct: number;
    memUsagePct: number;
overallStatus: 'green' | 'yellow' | 'red';
    hardwareAlerts: string[];
  };
  datastores: Array<{
    name: string;
    type: string;
    capacityGb: number;
    freeGb: number;
    usedPct: number;
    accessible: boolean;
  }>;
  vms: {
    poweredOn: number;
    poweredOff: number;
    suspended: number;
    snapshotTotal: number;
    snapshots: Array<{ vmName: string; count: number; oldestDays: number }>;
    toolsNotOk: number;
    names?: string[];
  };
  network: {
    vswitchErrors: string[];
    nicsFailed: string[];
    nicsOnline: Array<{ device: string; speedMb: number }>;
  };
  collectedAt: string;
}

export interface EsxiHostEntry {
  assetId: number;
  vmwareCheck: VmwareHealthResult | null;
  notes?: string;
}

export interface ServerMaintenancePayload {
  type: 'SERVER_MAINTENANCE';
  windows: WindowsSection;
  vmware?: VMwareHostEntry[];
  qnap?: QNAPSection[];
  veeam?: VeeamSection;
  router?: RouterEntry[];
  bmc?: BmcEntry[];
  notes?: string;
}

/** Resultado del control de documentación de un host (sin valores de InfraDoc, regla 3). */
export interface DocCheckEntry {
  hostId: number;
  hostName: string;
  missing: string[];          // claves DocField + 'vm:<nombre>' por VM de ESXi sin documentar
  warnings: string[];         // códigos DocWarning
  probes?: { kind: 'vmware' | 'bmc'; port: number; reachable: boolean }[];
  checkedAt: string;
}

export interface ServerHostPayload {
  type: 'SERVER_HOST_MAINTENANCE';
  esxiHosts: EsxiHostEntry[];
  windowsHosts?: WindowsServerEntry[];
  bmc?: BmcEntry[];
  docCheck?: DocCheckEntry[];
  notes?: string;
}

export interface WindowsDomainPayload {
  type: 'WINDOWS_DOMAIN_MAINTENANCE';
  windows: WindowsSection;
  notes?: string;
}

export interface RouterMaintenancePayload {
  type: 'ROUTER_MAINTENANCE';
  router: RouterEntry[];
  haPairs?: HaPairEntry[];
  docCheck?: RouterDocCheck;
  notes?: string;
}

// --- Terminal Maintenance ---

export interface TerminalChecks {
  cleanedTemp: boolean;
  windowsUpdates: boolean;
  antivirusOk: boolean;
  diskSpace: boolean;
  licenses: boolean;
}

export interface NetworkChecks {
  connectivity: boolean;
  switches: boolean;
}

export interface TerminalPayload {
  type: 'TERMINAL_MAINTENANCE';
  checks: TerminalChecks;
  network: NetworkChecks;
  observations?: string;
  notes?: string;
}

export interface QnapPayload {
  type: 'QNAP_MAINTENANCE';
  qnap: QNAPSection[];
  docCheck?: NasDocCheckEntry[];
  notes?: string;
}

/** Prueba de restore del mes (opcional); done=false deja marcado que no se hizo. Espejo del backend. */
export type VeeamRestoreTest =
  | { done: false; cycle: number }
  | {
      done: true;
      cycle: number;
      vmName: string;
      type: 'files' | 'instant_recovery';
      what: string | null;
      pointDate: string | null;
      durationMin: number | null;
      result: 'ok' | 'warning' | 'error';
      note: string | null;
      completesCycle: boolean;
    };

export interface VeeamVmEntry {
  vmName: string;
  coverage: 'job' | 'agent' | 'excluded' | 'no_backup';
  fullsInMonth: number | null;
  // Opcionales: los logs anteriores al control automático (2026-12) no los tienen.
  jobName?: string | null;
  lastPointAt?: string | null;
  source?: 'veeam' | 'manual';
  excludedReason?: string | null;
  inInfradoc?: boolean;
  inVmware?: boolean | null;
}

export interface VeeamLogJob {
  name: string;
  kind: 'backup' | 'replica' | 'agent';
  disabled: boolean;
  retention: { type: 'Days' | 'RestorePoints'; quantity: number } | null;
  vmNames: string[];
  /** Servidor del que salió (servers[].key); falta en logs de un solo servidor. */
  serverKey?: string;
}

export interface VeeamBackupPayload {
  type: 'VEEAM_BACKUP';
  vms: VeeamVmEntry[];
  jobs?: VeeamLogJob[];
  /** Logs viejos (un solo servidor). */
  server?: { host: string; version: string | null; reachable: boolean };
  /** Servidores Veeam leídos en el control. */
  servers?: { key: string; host: string; port: number; version: string | null; reachable: boolean }[];
  /** Hosts ESXi con los nombres de sus VMs (de VMware, no de InfraDoc) para la cobertura por host. */
  hosts?: { name: string; source: 'live' | 'log' | 'none'; at: string | null; vms: string[] }[];
  docCheck?: { missing: string[] };
  restoreTest?: VeeamRestoreTest;
  notes: string | null;
}

// --- AV Control ---

// Una entrada por licencia de seguridad (Security Software) del cliente en InfraDoc.
// productName / licenseType / seats son el snapshot que vio el técnico al registrar:
// historial del control, no caché de inventario. Los conteos los carga el técnico desde
// la consola del antivirus; null = no cargado. Espejo de backend log-item.interface.ts.
// quarantineCleaned es solo registro (acción realizada), no genera desvío.
export interface AvLicenseEntry {
  infradocSoftwareId: number;
  productName: string;
  licenseType: string | null;
  seats: number | null;
  devicesInConsole: number | null;
  offlineDevices: number | null;
  offlineHostnames: string | null;
  decommissionedRemoved: number | null;
  outdatedDevices: number | null;
  quarantineCleaned: number | null;
}

export interface AvControlPayload {
  type: 'AV_CONTROL';
  licenses: AvLicenseEntry[];
  notes?: string;
}

// --- UPS Control ---

// Una entrada por asset de tipo UPS del cliente en InfraDoc. name/batteryInstalled
// son el snapshot que vio el técnico al registrar (historial del control, no caché de
// inventario). Los estados los carga el técnico; null = no cargado. commState
// 'not_managed' = UPS sin tarjeta de red (no evaluable como caída de comunicación).
// Espejo de backend log-item.interface.ts.
export interface UpsUnitEntry {
  infradocAssetId: number;
  name: string;
  batteryInstalled: string | null;
  batteryState: 'ok' | 'degraded' | 'replace' | null;
  alarmsPresent: boolean | null;
  alarmsText: string | null;
  loadState: 'ok' | 'overloaded' | null;
  commState: 'ok' | 'down' | 'not_managed' | null;
  notes?: string;
}

/** Espejo de UpsDocCheckEntry del backend: solo claves faltantes y avisos, nunca serie/IP/MAC. */
export interface UpsDocCheckEntry {
  assetId: number;
  name: string;
  missing: string[];
  warnings: string[];
  checkedAt: string;
}

export interface UpsControlPayload {
  type: 'UPS_CONTROL';
  units: UpsUnitEntry[];
  docCheck?: UpsDocCheckEntry[];
  notes?: string;
}

export interface ExpirationControlPayload {
  type: 'EXPIRATION_CONTROL';
  notes?: string;
}

export type MaintenancePayload =
  | ServerMaintenancePayload
  | ServerHostPayload
  | WindowsDomainPayload
  | RouterMaintenancePayload
  | TerminalPayload
  | QnapPayload
  | VeeamBackupPayload
  | AvControlPayload
  | UpsControlPayload
  | ExpirationControlPayload;

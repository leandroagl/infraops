// Espejo de backend/src/veeam-control/veeam-control.types.ts (VeeamControlDto)

export type VeeamControlState = 'ok' | 'warn' | 'crit' | 'off';
export type VeeamCoverage = 'job' | 'agent' | 'excluded' | 'no_backup';
export interface VeeamRetention { type: 'Days' | 'RestorePoints'; quantity: number }

export interface VeeamControlVm {
  vmName: string;
  fullsInMonth: number | null;
  lastPointAt: string | null;
  inInfradoc: boolean;
  inVmware: boolean | null;
  state: VeeamControlState;
  hint: string | null;
}

export interface VeeamControlJob {
  name: string;
  /** agent = backup de Veeam Agent (no figura en /jobs de Veeam). */
  kind: 'backup' | 'replica' | 'agent';
  /** Solo agents: "FQDN · IP" del equipo. */
  host?: string;
  disabled: boolean;
  retention: VeeamRetention | null;
  lastPointAt: string | null;
  vms: VeeamControlVm[];
  state: VeeamControlState;
}

export interface VeeamOutsideVm {
  vmName: string;
  inInfradoc: boolean;
  inVmware: boolean | null;
  previousCoverage: Exclude<VeeamCoverage, 'job'> | null;
  previousExcludedReason: string | null;
}

/** VMs de un host ESXi: en vivo, del último mantenimiento de servidores, o ninguna. */
export interface VeeamControlHost {
  name: string;
  source: 'live' | 'log' | 'none';
  at: string | null;
  vms: string[];
}

/** Ciclo de pruebas de restore del cliente (desde los logs Veeam anteriores). */
export interface VeeamRestoreCycle {
  cycle: number;
  tested: { vmName: string; at: string }[];
  last: { vmName: string; at: string; result: 'ok' | 'warning' | 'error'; type: 'files' | 'instant_recovery' } | null;
}

/** Por qué no se pudo leer el servidor (guía el aviso "Revisar configuración"). disabled = apagado en Admin. */
export type VeeamErrorKind = 'dns' | 'timeout' | 'refused' | 'auth' | 'version' | 'disabled' | 'other';

export interface VeeamControl {
  server: {
    host: string;
    port: number;
    version: string | null;
    reachable: boolean;
    error: string | null;
    errorKind: VeeamErrorKind | null;
  } | null;
  vmwareAvailable: boolean;
  hosts: VeeamControlHost[];
  infradocVms: string[];
  restore: VeeamRestoreCycle;
  jobs: VeeamControlJob[];
  outsideVms: VeeamOutsideVm[];
  docMissing: string[];
}

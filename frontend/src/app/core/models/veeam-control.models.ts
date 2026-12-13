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

export interface VeeamControl {
  server: {
    host: string;
    port: number;
    version: string | null;
    reachable: boolean;
    error: string | null;
  } | null;
  vmwareAvailable: boolean;
  jobs: VeeamControlJob[];
  outsideVms: VeeamOutsideVm[];
  docMissing: string[];
}

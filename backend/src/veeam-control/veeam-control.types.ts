import type { VeeamRetention } from '../integrations/veeam/veeam-coverage';

export type ControlState = 'ok' | 'warn' | 'crit' | 'off';
export type Coverage = 'job' | 'agent' | 'excluded' | 'no_backup';

export interface ControlVm {
  vmName: string;
  fullsInMonth: number | null;
  lastPointAt: string | null;
  inInfradoc: boolean;
  inVmware: boolean | null;
  state: ControlState;
  hint: string | null;
}

export interface ControlJob {
  name: string;
  kind: 'backup' | 'replica' | 'agent';
  /** Solo agents: "FQDN · IP" del equipo (o la IP si no hay FQDN). */
  host?: string;
  disabled: boolean;
  retention: VeeamRetention | null;
  /** Backup: el último punto más viejo de sus VMs (peor caso). Réplica: última corrida. */
  lastPointAt: string | null;
  vms: ControlVm[];
  state: ControlState;
}

export interface OutsideVm {
  vmName: string;
  inInfradoc: boolean;
  inVmware: boolean | null;
  previousCoverage: Exclude<Coverage, 'job'> | null;
  previousExcludedReason: string | null;
}

/** VMs de un host ESXi: en vivo, del último mantenimiento de servidores si no respondió, o ninguna. */
export interface ControlHost {
  name: string;
  source: 'live' | 'log' | 'none';
  /** live: momento de la lectura · log: fecha del mantenimiento de servidores · none: null. */
  at: string | null;
  vms: string[];
}

/** Ciclo de pruebas de restore del cliente, calculado desde los logs Veeam anteriores. */
export interface RestoreCycle {
  cycle: number;
  /** VMs con prueba OK en el ciclo actual, la más reciente primero. */
  tested: { vmName: string; at: string }[];
  last: { vmName: string; at: string; result: 'ok' | 'warning' | 'error'; type: 'files' | 'instant_recovery' } | null;
}

/**
 * Por qué no se pudo leer el servidor: guía el aviso "Revisar configuración" del control.
 * disabled = apagado en Admin → Backups (no se intenta conectar).
 */
export type VeeamErrorKind = 'dns' | 'timeout' | 'refused' | 'auth' | 'version' | 'disabled' | 'other';

export interface VeeamControlDto {
  server: {
    host: string;
    port: number;
    version: string | null;
    reachable: boolean;
    error: string | null;
    errorKind: VeeamErrorKind | null;
  } | null;
  vmwareAvailable: boolean;
  /** Hosts ESXi del cliente en InfraDoc con sus VMs (cobertura por host). */
  hosts: ControlHost[];
  /** VMs documentadas en InfraDoc (Windows, DC, Linux): base de la cobertura. */
  infradocVms: string[];
  restore: RestoreCycle;
  jobs: ControlJob[];
  outsideVms: OutsideVm[];
  docMissing: string[];
}

export interface PreviousVmChoice {
  vmName: string;
  coverage: Coverage;
  excludedReason: string | null;
}

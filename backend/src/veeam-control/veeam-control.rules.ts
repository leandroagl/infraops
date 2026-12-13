import type { VeeamJobCoverage } from '../integrations/veeam/veeam-coverage';
import type { ControlJob, ControlState, ControlVm, OutsideVm, PreviousVmChoice, RestoreCycle, VeeamControlDto, VeeamErrorKind } from './veeam-control.types';
import type { VeeamRestoreTest } from '../maintenance-logs/log-item.interface';

/** Último punto más viejo que esto = el job dejó de correr. */
export const VEEAM_STALE_HOURS = 36;
/** Regla de fulls del mes que ya usaba el form manual: ≥2 OK · 1 verificar cadena · 0 crítico. */
const FULLS_OK = 2;

const RANK: Record<ControlState, number> = { off: 0, ok: 1, warn: 2, crit: 3 };

export function normalizeVmName(name: string): string {
  return name.trim().toUpperCase();
}

function staleHint(lastPointAt: string | null, now: Date): string | null {
  if (lastPointAt === null) return 'sin puntos';
  const hours = (now.getTime() - new Date(lastPointAt).getTime()) / 3600000;
  if (hours <= VEEAM_STALE_HOURS) return null;
  const days = Math.max(1, Math.floor(hours / 24));
  return `último punto hace ${days} ${days === 1 ? 'día' : 'días'}`;
}

export function vmState(fulls: number | null, lastPointAt: string | null, now: Date): { state: ControlState; hint: string | null } {
  const stale = staleHint(lastPointAt, now);
  if (stale) return { state: 'crit', hint: stale };
  if (fulls === null) return { state: 'ok', hint: null };
  if (fulls >= FULLS_OK) return { state: 'ok', hint: null };
  if (fulls === 1) return { state: 'warn', hint: 'verificar cadena' };
  return { state: 'crit', hint: 'sin full en el mes' };
}

export function jobState(job: { disabled: boolean; vms: ControlVm[] }): ControlState {
  if (job.disabled) return 'off';
  if (job.vms.length === 0) return 'crit';
  return job.vms.reduce<ControlState>((worst, vm) => (RANK[vm.state] > RANK[worst] ? vm.state : worst), 'ok');
}

function oldest(dates: (string | null)[]): string | null {
  if (dates.length === 0 || dates.some((d) => d === null)) return null;
  return (dates as string[]).reduce((a, b) => (new Date(a) <= new Date(b) ? a : b));
}

/**
 * Cruza la cobertura de Veeam (B) con InfraDoc (I) y VMware (V, null = sin dato) y calcula estados,
 * VMs fuera de jobs (con el arrastre del último control) y faltantes de documentación.
 */
export function buildControl(input: {
  coverage: VeeamJobCoverage[];
  infradocVms: string[];
  /** Assets de InfraDoc con IP: para reconocer la VM o equipo de cada agent. */
  infradocAssets?: { name: string; ip: string | null }[];
  vmwareVms: string[] | null;
  previous: PreviousVmChoice[];
  replicaLastRun: Map<string, string | null>;
  now: Date;
}): Pick<VeeamControlDto, 'jobs' | 'outsideVms' | 'docMissing' | 'vmwareAvailable'> {
  const { coverage, infradocVms, vmwareVms, previous, replicaLastRun, now } = input;
  const infradocAssets = input.infradocAssets ?? [];
  const inI = new Set(infradocVms.map(normalizeVmName));
  const inV = vmwareVms ? new Set(vmwareVms.map(normalizeVmName)) : null;
  const vmwareOf = (name: string): boolean | null => (inV ? inV.has(normalizeVmName(name)) : null);

  const jobs: ControlJob[] = coverage.map((job) => {
    if (job.kind === 'agent') return agentControl(job, infradocAssets, infradocVms, now);
    const replicaRun = job.kind === 'replica' ? replicaLastRun.get(job.name) ?? null : null;
    const vms: ControlVm[] = job.vms.map((v) => {
      const lastPointAt = job.kind === 'replica' ? replicaRun : v.lastPointAt;
      const st = job.kind === 'replica'
        ? (() => { const hint = staleHint(lastPointAt, now); return { state: (hint ? 'crit' : 'ok') as ControlState, hint }; })()
        : vmState(v.fullsInMonth, lastPointAt, now);
      return {
        vmName: v.name,
        fullsInMonth: job.kind === 'replica' ? null : v.fullsInMonth,
        lastPointAt,
        inInfradoc: inI.has(normalizeVmName(v.name)),
        inVmware: vmwareOf(v.name),
        state: job.disabled ? 'off' : st.state,
        hint: job.disabled ? null : st.hint,
      };
    });
    return {
      name: job.name,
      kind: job.kind,
      disabled: job.disabled,
      retention: job.retention,
      lastPointAt: job.kind === 'replica' ? replicaRun : oldest(vms.map((v) => v.lastPointAt)),
      vms,
      state: jobState({ disabled: job.disabled, vms }),
    };
  });

  const inBackupJob = new Set(
    jobs.filter((j) => j.kind !== 'replica').flatMap((j) => j.vms.map((v) => normalizeVmName(v.vmName))),
  );
  const prevByName = new Map(
    previous.filter((p) => p.coverage !== 'job').map((p) => [normalizeVmName(p.vmName), p]),
  );

  // Lista base (spec) = B ∪ I: fuera de jobs solo entran VMs de InfraDoc. Lo que solo está en VMware
  // (réplicas destino, vCLS, templates) no se lista ni cuenta como doc faltante.
  const outsideVms: OutsideVm[] = [];
  const seen = new Set<string>();
  for (const name of infradocVms) {
    const key = normalizeVmName(name);
    if (inBackupJob.has(key) || seen.has(key)) continue;
    seen.add(key);
    const prev = prevByName.get(key);
    outsideVms.push({
      vmName: name,
      inInfradoc: inI.has(key),
      inVmware: vmwareOf(name),
      previousCoverage: prev ? (prev.coverage as OutsideVm['previousCoverage']) : null,
      previousExcludedReason: prev?.excludedReason ?? null,
    });
  }

  const missing: string[] = [];
  const notInInfradoc = new Set<string>();
  const addNotInInfradoc = (name: string) => {
    const key = normalizeVmName(name);
    if (inI.has(key) || notInInfradoc.has(key)) return;
    notInInfradoc.add(key);
    missing.push(`vm-not-in-infradoc:${name}`);
  };
  jobs.filter((j) => j.kind === 'backup').forEach((j) => j.vms.forEach((v) => addNotInInfradoc(v.vmName)));
  if (inV) {
    const inB = new Set(jobs.flatMap((j) => j.vms.map((v) => normalizeVmName(v.vmName))));
    infradocVms
      .filter((n) => !inV.has(normalizeVmName(n)) && !inB.has(normalizeVmName(n)))
      .forEach((n) => missing.push(`vm-not-in-vmware:${n}`));
  }

  return { jobs, outsideVms, docMissing: missing, vmwareAvailable: inV !== null };
}

/** Nombre corto de un FQDN ("FS.atalaya.local" → "FS"); null si no hay FQDN. */
function shortHost(fqdn: string | null): string | null {
  return fqdn ? fqdn.split('.')[0] : null;
}

/**
 * Un backup de agent como fila de job. El equipo se reconoce en InfraDoc por IP o por el nombre corto
 * del host; si no está, se muestra con su host y no suma a doc (puede ser un físico fuera de las listas de VMs).
 */
function agentControl(
  job: VeeamJobCoverage, assets: { name: string; ip: string | null }[], infradocVms: string[], now: Date,
): ControlJob {
  const ip = job.agentHost?.ip ?? job.vms[0]?.name ?? '';
  const fqdn = job.agentHost?.fqdn ?? null;
  const short = shortHost(fqdn);
  const byIp = assets.find((a) => a.ip === ip)?.name;
  const byName = short ? infradocVms.find((n) => normalizeVmName(n) === normalizeVmName(short)) : undefined;
  const match = byIp ?? byName ?? null;
  const vms: ControlVm[] = job.vms.map((v) => {
    const st = vmState(v.fullsInMonth, v.lastPointAt, now);
    return {
      vmName: match ?? short ?? ip,
      fullsInMonth: v.fullsInMonth,
      lastPointAt: v.lastPointAt,
      inInfradoc: match !== null,
      inVmware: null,
      state: st.state,
      hint: st.hint,
    };
  });
  return {
    name: job.name,
    kind: 'agent',
    host: fqdn ? `${fqdn} · ${ip}` : ip,
    disabled: false,
    retention: null,
    lastPointAt: oldest(vms.map((v) => v.lastPointAt)),
    vms,
    state: jobState({ disabled: false, vms }),
  };
}

/**
 * Ciclo de pruebas de restore. historial: logs Veeam anteriores, el más reciente primero. El ciclo vigente es
 * el de la última prueba registrada (+1 si esa prueba lo completó); probadas = las OK de ese ciclo.
 */
export function restoreCycle(history: { at: string; test: VeeamRestoreTest | undefined }[]): RestoreCycle {
  const latest = history.find((h) => h.test)?.test;
  if (!latest) return { cycle: 1, tested: [], last: null };
  const cycle = latest.cycle + (latest.done && latest.completesCycle ? 1 : 0);
  const tested = history
    .filter((h) => h.test?.done && h.test.cycle === cycle && h.test.result === 'ok')
    .map((h) => ({ vmName: (h.test as Extract<VeeamRestoreTest, { done: true }>).vmName, at: h.at }));
  const lastDone = history.find((h) => h.test?.done);
  const t = lastDone?.test as Extract<VeeamRestoreTest, { done: true }> | undefined;
  return { cycle, tested, last: lastDone && t ? { vmName: t.vmName, at: lastDone.at, result: t.result, type: t.type } : null };
}

const DNS_CODES = ['ENOTFOUND', 'EAI_AGAIN'];
const TIMEOUT_CODES = ['ETIMEDOUT', 'ECONNABORTED', 'EHOSTUNREACH', 'ENETUNREACH'];
const REFUSED_CODES = ['ECONNREFUSED', 'ECONNRESET', 'EPROTO'];

/** Tipo de falla de conexión con el VBR (errores de axios/Node y los propios de VeeamService). */
export function classifyVeeamError(err: unknown): Exclude<VeeamErrorKind, 'disabled'> {
  const e = (err ?? {}) as { code?: string; message?: string; response?: { status?: number } };
  const status = e.response?.status;
  if (status === 401 || status === 403) return 'auth';
  const code = e.code ?? '';
  if (DNS_CODES.includes(code)) return 'dns';
  if (TIMEOUT_CODES.includes(code)) return 'timeout';
  if (REFUSED_CODES.includes(code)) return 'refused';
  const msg = (e.message ?? '').toLowerCase();
  if (/timeout|timed out/.test(msg)) return 'timeout';
  if (msg.includes('versión de api')) return 'version';
  if (msg.includes('authentication failed')) return 'auth';
  return 'other';
}

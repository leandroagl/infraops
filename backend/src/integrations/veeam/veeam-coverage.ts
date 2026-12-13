import type { VeeamJobDetail } from './dto/veeam-api.dto';

export interface VeeamRetention { type: 'Days' | 'RestorePoints'; quantity: number }
/** fullsInMonth null = la API no informa el tipo de punto (anterior a 1.2): no se sabe, no es 0. */
export interface VeeamVmCoverage { name: string; fullsInMonth: number | null; lastPointAt: string | null }
export interface VeeamJobCoverage {
  id: string;
  name: string;
  /** agent = un backup de Veeam Agent (equipo físico o VM con agente): no figura en /jobs. */
  kind: 'backup' | 'replica' | 'agent';
  disabled: boolean;
  retention: VeeamRetention | null;
  vms: VeeamVmCoverage[];
  /** Solo agents: FQDN del equipo (del restore point) e IP (nombre del backupObject). */
  agentHost?: { fqdn: string | null; ip: string };
  /** Servidor del que salió (VEEAM:<configId>), cuando el cliente tiene más de uno. Lo pone el control. */
  serverKey?: string;
}
export interface VeeamBackupRef { id: string; jobId: string; name?: string; platformName?: string }
export interface VeeamCoverage { version: string | null; jobs: VeeamJobCoverage[] }
export interface RawObjectPoints {
  objectName: string;
  points: { type?: string; creationTime: string; backupId: string; name?: string }[];
}

// Backups de jobs borrados o VMs movidas: Veeam los devuelve con jobId en ceros.
const ORPHAN_JOB_ID = '00000000-0000-0000-0000-000000000000';

function kindOf(type: string): 'backup' | 'replica' | null {
  if (type === 'Backup') return 'backup';
  if (/replica/i.test(type)) return 'replica';
  return null;
}

function retentionOf(job: VeeamJobDetail): VeeamRetention | null {
  const r = job.storage?.retentionPolicy;
  if (!r || (r.type !== 'Days' && r.type !== 'RestorePoints')) return null;
  return { type: r.type, quantity: r.quantity };
}

/**
 * Arma la cobertura por job: fulls del mes y último punto de cada VM, vinculando cada punto
 * con su job por backupId → backup.jobId. No interpreta el schedule (ver spec 2026-12-10).
 */
export function buildCoverage(
  jobs: VeeamJobDetail[],
  backups: VeeamBackupRef[],
  objects: RawObjectPoints[],
  monthStart: Date,
): VeeamJobCoverage[] {
  const jobByBackup = new Map(
    backups.filter((b) => b.jobId && b.jobId !== ORPHAN_JOB_ID).map((b) => [b.id, b.jobId]),
  );
  const vmsByJob = new Map<string, Map<string, VeeamVmCoverage>>();
  const monthMs = monthStart.getTime();

  for (const obj of objects) {
    for (const p of obj.points) {
      const jobId = jobByBackup.get(p.backupId);
      if (!jobId) continue;
      const vms = vmsByJob.get(jobId) ?? new Map<string, VeeamVmCoverage>();
      vmsByJob.set(jobId, vms);
      const vm = vms.get(obj.objectName) ?? { name: obj.objectName, fullsInMonth: 0, lastPointAt: null };
      vms.set(obj.objectName, vm);
      const t = new Date(p.creationTime).getTime();
      if (p.type === undefined) vm.fullsInMonth = null;
      else if (p.type === 'Full' && t >= monthMs && vm.fullsInMonth !== null) vm.fullsInMonth++;
      if (vm.lastPointAt === null || t > new Date(vm.lastPointAt).getTime()) vm.lastPointAt = p.creationTime;
    }
  }

  const result: VeeamJobCoverage[] = [];
  for (const job of jobs) {
    const kind = kindOf(job.type);
    if (!kind) continue;
    const vms = vmsByJob.get(job.id) ?? new Map<string, VeeamVmCoverage>();
    for (const inc of job.virtualMachines?.includes ?? []) {
      if (inc.name && !vms.has(inc.name)) vms.set(inc.name, { name: inc.name, fullsInMonth: 0, lastPointAt: null });
    }
    result.push({
      id: job.id,
      name: job.name,
      kind,
      disabled: job.isDisabled,
      retention: retentionOf(job),
      vms: [...vms.values()],
    });
  }
  return [...result, ...buildAgents(backups, objects, monthStart)];
}

// jobId en ceros = sin job ("Disk (Imported)" en la consola): igual que los huérfanos de VMware, no cuenta.
const isAgentBackup = (b: VeeamBackupRef) =>
  /physical/i.test(b.platformName ?? '') && !!b.jobId && b.jobId !== ORPHAN_JOB_ID;

/**
 * Agents: Veeam no los expone en /jobs (verificado en API 1.2), pero sus backups sí están en /backups con
 * plataforma física y un jobId real (aunque ese job no se liste), y sus puntos en /backupObjects (objeto = IP).
 * Un job por backup.
 */
function buildAgents(backups: VeeamBackupRef[], objects: RawObjectPoints[], monthStart: Date): VeeamJobCoverage[] {
  const monthMs = monthStart.getTime();
  return backups.filter(isAgentBackup).flatMap((b) => {
    const obj = objects.find((o) => o.points.some((p) => p.backupId === b.id));
    if (!obj) return [];
    const points = obj.points.filter((p) => p.backupId === b.id);
    const typed = points.every((p) => p.type !== undefined);
    const latest = points.reduce((a, p) => (new Date(p.creationTime) > new Date(a.creationTime) ? p : a));
    const suffix = ` - ${obj.objectName}`;
    const name = b.name && b.name.endsWith(suffix) ? b.name.slice(0, -suffix.length) : (b.name ?? obj.objectName);
    return [{
      id: b.id,
      name,
      kind: 'agent' as const,
      disabled: false,
      retention: null,
      agentHost: { fqdn: latest.name ?? null, ip: obj.objectName },
      vms: [{
        name: obj.objectName,
        fullsInMonth: typed
          ? points.filter((p) => p.type === 'Full' && new Date(p.creationTime).getTime() >= monthMs).length
          : null,
        lastPointAt: latest.creationTime,
      }],
    }];
  });
}

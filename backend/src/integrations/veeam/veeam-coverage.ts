import type { VeeamJobDetail } from './dto/veeam-api.dto';

export interface VeeamRetention { type: 'Days' | 'RestorePoints'; quantity: number }
/** fullsInMonth null = la API no informa el tipo de punto (anterior a 1.2): no se sabe, no es 0. */
export interface VeeamVmCoverage { name: string; fullsInMonth: number | null; lastPointAt: string | null }
export interface VeeamJobCoverage {
  id: string;
  name: string;
  kind: 'backup' | 'replica';
  disabled: boolean;
  retention: VeeamRetention | null;
  vms: VeeamVmCoverage[];
}
export interface VeeamCoverage { version: string | null; jobs: VeeamJobCoverage[] }
export interface RawObjectPoints {
  objectName: string;
  points: { type?: string; creationTime: string; backupId: string }[];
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
  backups: { id: string; jobId: string }[],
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
  return result;
}

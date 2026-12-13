import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup } from '@angular/forms';
import { VeeamBackupPayload, VeeamVmEntry } from '../../../../core/models/maintenance-log.models';
import {
  VeeamControl,
  VeeamControlJob,
  VeeamControlState,
  VeeamControlVm,
  VeeamCoverage,
  VeeamRetention,
} from '../../../../core/models/veeam-control.models';

/** Fulls en la botonera: 0 · 1 · 2+ (2 = dos o más). */
type FullsChoice = 0 | 1 | 2 | null;

interface OutsideMeta {
  vmName: string;
  inInfradoc: boolean | null;
  inVmware: boolean | null;
}

interface DocGroup { label: string; names: string[] }

const RANK: Record<VeeamControlState, number> = { off: 0, ok: 1, warn: 2, crit: 3 };

const norm = (name: string) => name.trim().toUpperCase();

/**
 * Control mensual VEEAM_BACKUP. Con Veeam conectado, los jobs y fulls vienen del backend
 * (solo lectura); el técnico elige la cobertura de las VMs fuera de jobs. Sin Veeam, todo a mano como antes.
 */
@Component({
  selector: 'app-veeam-form',
  templateUrl: './veeam-form.component.html',
  styleUrl: './veeam-form.component.scss',
})
export class VeeamFormComponent implements OnChanges {
  /** null = cargando o sin respuesta del endpoint (modo manual con `vms`). */
  @Input() control: VeeamControl | null = null;
  @Input() controlLoading = false;
  /** VMs de InfraDoc: lista base cuando no hay control. */
  @Input() vms: { name: string; os: string }[] = [];
  @Input() existingPayload?: VeeamBackupPayload;
  @Input() readOnly = false;

  @Output() saved       = new EventEmitter<VeeamBackupPayload>();
  @Output() requestSave = new EventEmitter<VeeamBackupPayload>();
  @Output() cancelled   = new EventEmitter<void>();

  form!: FormGroup;
  jobs: VeeamControlJob[] = [];
  outsideMeta: OutsideMeta[] = [];
  docMissing: string[] = [];
  manual = true;
  private expandedJobs = new Set<string>();

  constructor(private fb: FormBuilder) {}

  ngOnChanges(): void {
    this.build();
  }

  // ── Vista ────────────────────────────────────────────

  get outsideRows(): FormArray {
    return this.form.get('outside') as FormArray;
  }

  get backupJobs(): VeeamControlJob[] {
    return this.jobs.filter((j) => j.kind === 'backup');
  }

  get agentJobs(): VeeamControlJob[] {
    return this.jobs.filter((j) => j.kind === 'agent');
  }

  get replicaJobs(): VeeamControlJob[] {
    return this.jobs.filter((j) => j.kind === 'replica');
  }

  get serverReachable(): boolean {
    return !!this.control?.server?.reachable;
  }

  /** Pills: jobs de backup y agents (las réplicas no suman). */
  countJobs(state: VeeamControlState): number {
    return this.jobs.filter((j) => j.kind !== 'replica' && j.state === state).length;
  }

  isMulti(job: VeeamControlJob): boolean {
    return job.vms.length > 1;
  }

  isExpanded(job: VeeamControlJob): boolean {
    return this.expandedJobs.has(job.name);
  }

  toggleJob(job: VeeamControlJob): void {
    if (this.expandedJobs.has(job.name)) this.expandedJobs.delete(job.name);
    else this.expandedJobs.add(job.name);
  }

  /** Fulls que muestra la fila del job: el menor de sus VMs (peor caso). */
  jobFulls(job: VeeamControlJob): number | null {
    const values = job.vms.map((v) => v.fullsInMonth).filter((n): n is number => n !== null);
    return values.length ? Math.min(...values) : null;
  }

  jobSubtitle(job: VeeamControlJob): string | null {
    if (job.disabled) return 'deshabilitado en Veeam · no cuenta';
    const withHint = job.vms.find((v) => v.hint);
    if (withHint) return this.isMulti(job) ? `${withHint.vmName}: ${withHint.hint}` : withHint.hint;
    if (job.host) return job.host;
    if (!this.isMulti(job) && job.vms[0] && norm(job.vms[0].vmName) !== norm(job.name)) return job.vms[0].vmName;
    return null;
  }

  inInfradocAll(job: VeeamControlJob): boolean {
    return job.vms.every((v) => v.inInfradoc);
  }

  inVmwareAll(job: VeeamControlJob): boolean | null {
    if (job.vms.some((v) => v.inVmware === null)) return null;
    return job.vms.every((v) => v.inVmware);
  }

  retentionLabel(r: VeeamRetention | null): string {
    if (!r) return '–';
    return `${r.quantity} ${r.type === 'Days' ? 'días' : 'puntos'}`;
  }

  ago(iso: string | null): string {
    if (!iso) return '–';
    const date = new Date(iso);
    if (this.readOnly) {
      return date.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    }
    const hours = (Date.now() - date.getTime()) / 3600000;
    if (hours < 48) return `hace ${Math.max(0, Math.round(hours))} h`;
    const days = Math.floor(hours / 24);
    return `hace ${days} días`;
  }

  isStale(iso: string | null): boolean {
    return !this.readOnly && !!iso && (Date.now() - new Date(iso).getTime()) / 3600000 > 36;
  }

  fullsClass(state: VeeamControlState): string {
    return `f-${state}`;
  }

  get docGroups(): DocGroup[] {
    const inI: string[] = [];
    const inV: string[] = [];
    for (const key of this.docMissing) {
      if (key.startsWith('vm-not-in-infradoc:')) inI.push(key.slice('vm-not-in-infradoc:'.length));
      else if (key.startsWith('vm-not-in-vmware:')) inV.push(key.slice('vm-not-in-vmware:'.length));
    }
    const groups: DocGroup[] = [];
    if (inI.length) groups.push({ label: 'No está en InfraDoc', names: inI });
    if (inV.length) groups.push({ label: 'No está en VMware (¿baja o renombre?)', names: inV });
    return groups;
  }

  // ── VMs fuera de jobs (form) ─────────────────────────

  coverageOf(i: number): VeeamCoverage {
    return this.outsideRows.at(i).get('coverage')?.value;
  }

  showFulls(i: number): boolean {
    const cov = this.coverageOf(i);
    return cov === 'agent' || (this.manual && cov === 'job');
  }

  needsReason(i: number): boolean {
    return this.coverageOf(i) === 'excluded';
  }

  rowState(i: number): VeeamControlState {
    const cov = this.coverageOf(i);
    if (cov === 'excluded') return 'off';
    if (cov === 'no_backup') return 'crit';
    const fulls = this.outsideRows.at(i).get('fulls')?.value as FullsChoice;
    if (fulls === 2) return 'ok';
    if (fulls === 1) return 'warn';
    return 'crit';
  }

  get canSubmit(): boolean {
    return this.outsideRows.controls.every((c) =>
      c.get('coverage')?.value !== 'excluded' || !!(c.get('excludedReason')?.value ?? '').trim());
  }

  onCoverageChange(i: number): void {
    if (!this.showFulls(i)) this.outsideRows.at(i).patchValue({ fulls: null }, { emitEvent: false });
    if (!this.needsReason(i)) this.outsideRows.at(i).patchValue({ excludedReason: '' }, { emitEvent: false });
  }

  // ── Payload ──────────────────────────────────────────

  buildPayload(): VeeamBackupPayload {
    const raw = this.form.getRawValue() as {
      outside: { coverage: VeeamCoverage; fulls: FullsChoice; excludedReason: string }[];
      notes: string;
    };
    const auto = !this.manual;
    const jobVms: VeeamVmEntry[] = auto
      ? this.jobs.filter((j) => j.kind !== 'replica').flatMap((j) => j.vms.map((v) => ({
          vmName: v.vmName,
          coverage: j.kind === 'agent' ? 'agent' as const : 'job' as const,
          fullsInMonth: v.fullsInMonth,
          jobName: j.name,
          lastPointAt: v.lastPointAt,
          source: 'veeam' as const,
          inInfradoc: v.inInfradoc,
          inVmware: v.inVmware,
        })))
      : [];
    const outside: VeeamVmEntry[] = this.outsideMeta.map((m, i) => {
      const r = raw.outside[i];
      const withFulls = r.coverage === 'agent' || (!auto && r.coverage === 'job');
      return {
        vmName: m.vmName,
        coverage: r.coverage,
        fullsInMonth: withFulls ? r.fulls : null,
        excludedReason: r.coverage === 'excluded' ? r.excludedReason.trim() : null,
        source: 'manual' as const,
        ...(m.inInfradoc !== null ? { inInfradoc: m.inInfradoc } : {}),
        inVmware: m.inVmware,
      };
    });

    const payload: VeeamBackupPayload = {
      type: 'VEEAM_BACKUP',
      vms: [...jobVms, ...outside],
      notes: raw.notes?.trim() || null,
    };
    const server = this.control?.server;
    if (server) {
      payload.server = { host: server.host, version: server.version, reachable: server.reachable };
    }
    if (auto) {
      payload.jobs = this.jobs.map((j) => ({
        name: j.name, kind: j.kind, disabled: j.disabled, retention: j.retention, vmNames: j.vms.map((v) => v.vmName),
      }));
      payload.docCheck = { missing: [...this.docMissing] };
    }
    return payload;
  }

  submit(): void {
    if (!this.canSubmit) {
      this.markMissingReasons();
      return;
    }
    this.saved.emit(this.buildPayload());
  }

  private markMissingReasons(): void {
    this.outsideRows.controls.forEach((c) => {
      const reason = c.get('excludedReason');
      if (c.get('coverage')?.value === 'excluded' && !(reason?.value ?? '').trim()) {
        reason?.setErrors({ required: true });
        reason?.markAsTouched();
      }
    });
  }

  save(): void {
    this.requestSave.emit(this.buildPayload());
  }

  // ── Armado ───────────────────────────────────────────

  private build(): void {
    const saved = this.readOnly ? this.existingPayload : undefined;
    if (saved) {
      this.buildFromPayload(saved);
    } else if (this.control?.server?.reachable) {
      this.manual = false;
      this.jobs = this.control.jobs;
      this.docMissing = this.control.docMissing;
      this.setRows(this.control.outsideVms.map((o) => ({
        meta: { vmName: o.vmName, inInfradoc: o.inInfradoc, inVmware: o.inVmware },
        coverage: o.previousCoverage ?? 'no_backup',
        reason: o.previousExcludedReason,
      })));
    } else {
      this.manual = true;
      this.jobs = [];
      this.docMissing = [];
      const base = this.control
        ? this.control.outsideVms.map((o) => ({
            meta: { vmName: o.vmName, inInfradoc: o.inInfradoc, inVmware: o.inVmware },
            coverage: (o.previousCoverage ?? 'job') as VeeamCoverage,
            reason: o.previousExcludedReason,
          }))
        : this.vms.map((v) => ({
            meta: { vmName: v.name, inInfradoc: true, inVmware: null },
            coverage: 'job' as VeeamCoverage,
            reason: null,
          }));
      this.setRows(base);
    }

    if (this.existingPayload && !saved) this.patchFromPayload(this.existingPayload);
    this.expandedJobs = new Set(this.jobs.filter((j) => this.isMulti(j) && j.state !== 'ok' && j.state !== 'off').map((j) => j.name));
    if (this.readOnly) this.form.disable({ emitEvent: false });
  }

  private setRows(rows: { meta: OutsideMeta; coverage: VeeamCoverage; reason: string | null; fulls?: FullsChoice }[]): void {
    this.outsideMeta = rows.map((r) => r.meta);
    this.form = this.fb.group({
      outside: this.fb.array(rows.map((r) => this.fb.group({
        coverage: [r.coverage],
        fulls: [r.fulls ?? null as FullsChoice],
        excludedReason: [r.reason ?? ''],
      }))),
      notes: [this.existingPayload?.notes ?? ''],
    });
  }

  private patchFromPayload(payload: VeeamBackupPayload): void {
    const byName = new Map(payload.vms.map((v) => [norm(v.vmName), v]));
    this.outsideMeta.forEach((m, i) => {
      const entry = byName.get(norm(m.vmName));
      if (!entry) return;
      if (!this.manual && entry.coverage === 'job') return; // en automático "Job" lo decide Veeam
      this.outsideRows.at(i).patchValue({
        coverage: entry.coverage,
        fulls: toChoice(entry.fullsInMonth),
        excludedReason: entry.excludedReason ?? '',
      }, { emitEvent: false });
    });
    this.form.patchValue({ notes: payload.notes ?? '' }, { emitEvent: false });
  }

  /** Solo lectura: reconstruye la vista desde lo guardado (logs viejos: todo como filas manuales). */
  private buildFromPayload(p: VeeamBackupPayload): void {
    const hasJobs = !!p.jobs?.length;
    this.manual = !hasJobs;
    this.docMissing = p.docCheck?.missing ?? [];
    this.jobs = (p.jobs ?? []).map((j) => {
      const vms: VeeamControlVm[] = j.kind === 'replica'
        ? j.vmNames.map((n) => ({ vmName: n, fullsInMonth: null, lastPointAt: null, inInfradoc: true, inVmware: null, state: j.disabled ? 'off' : 'ok', hint: null }))
        : p.vms.filter((v) => v.jobName === j.name).map((v) => {
            const state: VeeamControlState = j.disabled ? 'off' : fullsState(v.fullsInMonth);
            return { vmName: v.vmName, fullsInMonth: v.fullsInMonth, lastPointAt: v.lastPointAt ?? null,
              inInfradoc: v.inInfradoc ?? true, inVmware: v.inVmware ?? null, state, hint: null };
          });
      const lastPoints = vms.map((v) => v.lastPointAt);
      return {
        name: j.name, kind: j.kind, disabled: j.disabled, retention: j.retention, vms,
        lastPointAt: lastPoints.length && lastPoints.every((d) => d) ? lastPoints.sort()[0] : null,
        state: j.disabled ? 'off' : vms.reduce<VeeamControlState>((w, v) => (RANK[v.state] > RANK[w] ? v.state : w), vms.length ? 'ok' : 'crit'),
      };
    });
    const rows = p.vms.filter((v) => !hasJobs || !v.jobName);
    this.setRows(rows.map((v) => ({
      meta: { vmName: v.vmName, inInfradoc: v.inInfradoc ?? null, inVmware: v.inVmware ?? null },
      coverage: v.coverage,
      reason: v.excludedReason ?? null,
      fulls: toChoice(v.fullsInMonth),
    })));
  }
}

function toChoice(fulls: number | null | undefined): FullsChoice {
  if (fulls === null || fulls === undefined) return null;
  return Math.min(Math.max(0, fulls), 2) as FullsChoice;
}

function fullsState(fulls: number | null): VeeamControlState {
  if (fulls === null) return 'ok';
  if (fulls >= 2) return 'ok';
  return fulls === 1 ? 'warn' : 'crit';
}

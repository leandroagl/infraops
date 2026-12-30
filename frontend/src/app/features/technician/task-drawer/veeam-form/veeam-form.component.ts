import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup } from '@angular/forms';
import { catchError, map, Observable, of } from 'rxjs';
import { VeeamBackupPayload, VeeamRestoreTest, VeeamVmEntry } from '../../../../core/models/maintenance-log.models';
import { VeeamTroubleshoot, veeamTroubleshoot } from '../../../../shared/utils/veeam-troubleshoot';
import {
  VeeamControl,
  VeeamControlHost,
  VeeamControlJob,
  VeeamControlServer,
  VeeamControlState,
  VeeamControlVm,
  VeeamCoverage,
  VeeamRestoreCycle,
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

/** Jobs de un servidor Veeam, con lo que necesita el header del grupo. */
interface ServerGroup {
  key: string;
  subtitle: string;
  state: 'ok' | 'warn' | 'crit';
  badge: string;
  troubleshoot: VeeamTroubleshoot | null;
  error: string | null;
  backup: VeeamControlJob[];
  agents: VeeamControlJob[];
  replicas: VeeamControlJob[];
}

interface CoverageLine { coverage: VeeamCoverage; label: string; names: string[] }
interface CoverageHost { name: string; note: string | null; lines: CoverageLine[] }

const COVERAGE_LABEL: Record<VeeamCoverage, string> = { job: 'Job', agent: 'Agent', excluded: 'Excluida', no_backup: 'Sin backup' };
const COVERAGE_ORDER: VeeamCoverage[] = ['job', 'agent', 'excluded', 'no_backup'];
const NO_HOST = 'Sin host VMware';

type RestoreResult = 'ok' | 'warning' | 'error';
const RESULT_LABEL: Record<RestoreResult, string> = { ok: 'OK', warning: 'Warning', error: 'Error' };
const EMPTY_CYCLE: VeeamRestoreCycle = { cycle: 1, tested: [], last: null };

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
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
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
  /** Primera lectura completa de la ficha: lo que faltaba al empezar. */
  @Output() docLoaded = new EventEmitter<{ missing: string[] }>();

  form!: FormGroup;
  jobs: VeeamControlJob[] = [];
  outsideMeta: OutsideMeta[] = [];
  docMissing: string[] = [];
  hosts: VeeamControlHost[] = [];
  infradocVms: string[] = [];
  servers: VeeamControlServer[] = [];
  restore: VeeamRestoreCycle = EMPTY_CYCLE;
  /** true = se está registrando (o se registró) la prueba de restore del mes. */
  restoring = false;
  manual = true;
  private expandedJobs = new Set<string>();
  private docEmittedFor: VeeamControl | null = null;

  constructor(private fb: FormBuilder) {}

  ngOnChanges(): void {
    this.build();
    if (!this.readOnly && !this.controlLoading && !this.manual && this.docEmittedFor !== this.control) {
      this.docEmittedFor = this.control;
      this.docLoaded.emit({ missing: [...this.docMissing] });
    }
  }

  /**
   * Relee Veeam al completar y actualiza solo los faltantes. null = no se pudo: vale la primera lectura.
   * Con un servidor menos la cuenta no es comparable, así que tampoco se usa.
   */
  refreshDocCheck(control$: Observable<VeeamControl>): Observable<{ missing: string[] } | null> {
    if (this.manual) return of(null);
    return control$.pipe(
      map((fresh) => {
        const stillUp = this.servers.every((s) => !s.reachable || fresh.servers.some((f) => f.key === s.key && f.reachable));
        if (!stillUp) return null;
        this.docMissing = [...fresh.docMissing];
        return { missing: [...this.docMissing] };
      }),
      catchError(() => of(null)),
    );
  }

  // ── Vista ────────────────────────────────────────────

  get outsideRows(): FormArray {
    return this.form.get('outside') as FormArray;
  }

  /**
   * Un grupo por servidor Veeam con sus backups, agents y réplicas. Los jobs sin servidor (logs de un solo
   * servidor) van al primero.
   */
  get serverGroups(): ServerGroup[] {
    return this.servers.map((s, i) => {
      const jobs = this.jobs.filter((j) => j.serverKey === s.key || (!j.serverKey && i === 0));
      const disabled = s.errorKind === 'disabled';
      const live = !this.readOnly;
      return {
        key: s.key,
        subtitle: [s.port ? `${s.host}:${s.port}` : s.host, s.version ? `VBR ${s.version}` : null].filter(Boolean).join(' · '),
        state: s.reachable ? 'ok' : disabled ? 'warn' : 'crit',
        badge: s.reachable ? 'conectado' : disabled ? 'deshabilitado' : live ? 'no responde' : 'no respondió',
        troubleshoot: !s.reachable && live ? veeamTroubleshoot(s.errorKind ?? 'other', s.host, s.port) : null,
        error: s.reachable ? null : s.error,
        backup: jobs.filter((j) => j.kind === 'backup'),
        agents: jobs.filter((j) => j.kind === 'agent'),
        replicas: jobs.filter((j) => j.kind === 'replica'),
      };
    });
  }

  trackGroup = (_: number, g: ServerGroup): string => g.key;

  /** El control respondió pero el cliente no tiene ningún servidor Veeam en Admin → Backups. */
  get notConfigured(): boolean {
    return !!this.control && !this.controlLoading && !this.readOnly && this.servers.length === 0;
  }

  get unreachableCount(): number {
    return this.servers.filter((s) => !s.reachable).length;
  }

  /**
   * "Job" se elige a mano fuera de jobs cuando falta algún servidor (modo manual, o uno caído: sus VMs
   * quedan fuera de jobs y el técnico carga los fulls).
   */
  get jobAllowed(): boolean {
    return this.manual || this.unreachableCount > 0;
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

  // ── Cobertura (VMs de InfraDoc por host) ─────────────

  /** Cobertura de cada VM: jobs y agents de Veeam, y para las de fuera de jobs lo que elige el técnico. */
  private coverageByVm(): Map<string, VeeamCoverage> {
    const map = new Map<string, VeeamCoverage>();
    this.jobs.forEach((j) => {
      if (j.kind === 'replica') return;
      const cov: VeeamCoverage = j.kind === 'agent' ? 'agent' : j.disabled ? 'no_backup' : 'job';
      j.vms.forEach((v) => { if (!map.has(norm(v.vmName)) || cov !== 'no_backup') map.set(norm(v.vmName), cov); });
    });
    this.outsideMeta.forEach((m, i) => map.set(norm(m.vmName), this.coverageOf(i)));
    return map;
  }

  get coverageHosts(): CoverageHost[] {
    const map = this.coverageByVm();
    const groups = [...this.hosts.map((h) => ({ name: h.name, note: hostNote(h), names: [] as string[] })),
      { name: NO_HOST, note: null, names: [] as string[] }];
    for (const vm of this.infradocVms) {
      const idx = this.hosts.findIndex((h) => h.vms.some((n) => norm(n) === norm(vm)));
      groups[idx >= 0 ? idx : groups.length - 1].names.push(vm);
    }
    return groups.filter((g) => g.names.length).map((g) => ({
      name: g.name,
      note: g.note,
      lines: COVERAGE_ORDER
        .map((c) => ({ coverage: c, label: COVERAGE_LABEL[c], names: g.names.filter((n) => (map.get(norm(n)) ?? 'no_backup') === c) }))
        .filter((l) => l.names.length),
    }));
  }

  get coverageCounts(): { total: number; backed: number; noBackup: number; excluded: number } {
    const map = this.coverageByVm();
    const of = (n: string) => map.get(norm(n)) ?? 'no_backup';
    const covs = this.infradocVms.map(of);
    return {
      total: covs.length,
      backed: covs.filter((c) => c === 'job' || c === 'agent').length,
      noBackup: covs.filter((c) => c === 'no_backup').length,
      excluded: covs.filter((c) => c === 'excluded').length,
    };
  }

  get coverageTitle(): string {
    const c = this.coverageCounts;
    return `${c.total} VMs · ${c.backed} respaldadas · ${c.noBackup} sin backup · ${c.excluded} ${c.excluded === 1 ? 'excluida' : 'excluidas'}`;
  }

  get coverageState(): 'ok' | 'crit' {
    return this.coverageCounts.noBackup > 0 ? 'crit' : 'ok';
  }

  coverageTagClass(c: VeeamCoverage): string {
    return c === 'no_backup' ? 'st-crit' : c === 'excluded' ? 'st-off' : 'st-ok';
  }

  // ── Prueba de restore ────────────────────────────────

  get restoreForm(): FormGroup {
    return this.form.get('restore') as FormGroup;
  }

  /** Entran al ciclo las VMs respaldadas: por job habilitado, por agent, o Agent elegido fuera de jobs. */
  get restoreEligible(): string[] {
    const names = [
      ...this.jobs.filter((j) => j.kind !== 'replica' && !j.disabled).flatMap((j) => j.vms.map((v) => v.vmName)),
      ...this.outsideMeta.filter((_, i) => {
        const cov = this.coverageOf(i);
        return cov === 'agent' || (this.jobAllowed && cov === 'job');
      }).map((m) => m.vmName),
    ];
    const seen = new Set<string>();
    return names.filter((n) => !seen.has(norm(n)) && !!seen.add(norm(n)));
  }

  get restorePending(): string[] {
    const tested = new Set(this.restore.tested.map((t) => norm(t.vmName)));
    return this.restoreEligible.filter((n) => !tested.has(norm(n)));
  }

  get restoreSuggested(): string | null {
    return this.restorePending[0] ?? this.restoreEligible[0] ?? null;
  }

  get restoreProgress(): string {
    const total = this.restoreEligible.length;
    return `Ciclo ${this.restore.cycle} · ${total - this.restorePending.length} de ${total} VMs probadas`;
  }

  get restoreTitle(): string {
    if (!this.restoring) return 'Sin prueba este mes';
    const result = this.restoreForm.get('result')?.value as RestoreResult | null;
    if (this.readOnly && result) return `Prueba registrada · ${RESULT_LABEL[result]}`;
    return 'Registrando prueba';
  }

  get restoreState(): 'info' | 'ok' | 'warn' | 'crit' {
    const result = this.restoreForm.get('result')?.value as RestoreResult | null;
    if (!this.readOnly || !this.restoring || !result) return 'info';
    return result === 'ok' ? 'ok' : result === 'warning' ? 'warn' : 'crit';
  }

  /** Solo lectura: la prueba guardada en una línea. */
  get restoreSummary(): string {
    const v = this.restoreForm.getRawValue() as { vmName: string; type: string; durationMin: number | null; pointDate: Date | null; what: string };
    const parts = [v.vmName, v.type === 'instant_recovery' ? 'Instant Recovery' : 'Archivos'];
    if (v.durationMin !== null) parts.push(`${v.durationMin} min`);
    if (v.pointDate) parts.push(`punto del ${isoDate(v.pointDate).slice(8, 10)}/${isoDate(v.pointDate).slice(5, 7)}`);
    if (v.what) parts.push(v.what);
    return parts.join(' · ');
  }

  isTested(name: string): boolean {
    return this.restore.tested.some((t) => norm(t.vmName) === norm(name));
  }

  testedAt(name: string): string {
    const t = this.restore.tested.find((x) => norm(x.vmName) === norm(name));
    return t ? `${t.at.slice(5, 7)}/${t.at.slice(2, 4)}` : '';
  }

  get needsRestoreNote(): boolean {
    const r = this.restoreForm.get('result')?.value as RestoreResult | null;
    return r === 'warning' || r === 'error';
  }

  private get restoreValid(): boolean {
    if (!this.restoring) return true;
    const v = this.restoreForm.getRawValue() as { vmName: string | null; result: RestoreResult | null; note: string };
    return !!v.vmName && !!v.result && (!this.needsRestoreNote || !!(v.note ?? '').trim());
  }

  startRestore(): void {
    this.restoring = true;
    this.restoreForm.reset({ vmName: this.restoreSuggested, type: 'files', what: '', pointDate: null, durationMin: null, result: null, note: '' });
  }

  cancelRestore(): void {
    this.restoring = false;
  }

  private restorePayload(): VeeamRestoreTest {
    if (!this.restoring) return { done: false, cycle: this.restore.cycle };
    const v = this.restoreForm.getRawValue() as {
      vmName: string; type: 'files' | 'instant_recovery'; what: string; pointDate: Date | null;
      durationMin: number | null; result: RestoreResult; note: string;
    };
    const othersPending = this.restorePending.filter((n) => norm(n) !== norm(v.vmName));
    return {
      done: true,
      cycle: this.restore.cycle,
      vmName: v.vmName,
      type: v.type,
      what: (v.what ?? '').trim() || null,
      pointDate: v.pointDate ? isoDate(v.pointDate) : null,
      durationMin: v.durationMin ?? null,
      result: v.result,
      note: (v.note ?? '').trim() || null,
      completesCycle: v.result === 'ok' && othersPending.length === 0,
    };
  }

  // ── VMs fuera de jobs (form) ─────────────────────────

  coverageOf(i: number): VeeamCoverage {
    return this.outsideRows.at(i).get('coverage')?.value;
  }

  showFulls(i: number): boolean {
    const cov = this.coverageOf(i);
    return cov === 'agent' || (this.jobAllowed && cov === 'job');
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
    return this.restoreValid && this.outsideRows.controls.every((c) =>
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
      // Fuera de jobs, "Job" solo existe cargado a mano (manual o servidor caído): lleva fulls.
      const withFulls = r.coverage === 'agent' || r.coverage === 'job';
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
      restoreTest: this.restorePayload(),
      notes: raw.notes?.trim() || null,
    };
    if (this.servers.length) {
      payload.servers = this.servers.map((s) => ({ key: s.key, host: s.host, port: s.port, version: s.version, reachable: s.reachable }));
    }
    if (auto) {
      payload.jobs = this.jobs.map((j) => ({
        name: j.name, kind: j.kind, disabled: j.disabled, retention: j.retention, vmNames: j.vms.map((v) => v.vmName),
        ...(j.serverKey ? { serverKey: j.serverKey } : {}),
      }));
      payload.docCheck = { missing: [...this.docMissing] };
      payload.hosts = this.hosts.map((h) => ({ name: h.name, source: h.source, at: h.at, vms: [...h.vms] }));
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
    if (this.restoring) {
      ['result', 'note'].forEach((k) => this.restoreForm.get(k)?.markAsTouched());
      if (this.needsRestoreNote && !(this.restoreForm.get('note')?.value ?? '').trim()) {
        this.restoreForm.get('note')?.setErrors({ required: true });
      }
    }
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
    this.servers = this.control?.servers ?? [];
    if (saved) {
      this.buildFromPayload(saved);
    } else if (this.control && this.servers.some((s) => s.reachable)) {
      this.manual = false;
      this.jobs = this.control.jobs;
      this.docMissing = this.control.docMissing;
      this.hosts = this.control.hosts ?? [];
      this.infradocVms = this.control.infradocVms ?? [];
      this.restore = this.control.restore ?? EMPTY_CYCLE;
      this.setRows(this.control.outsideVms.map((o) => ({
        meta: { vmName: o.vmName, inInfradoc: o.inInfradoc, inVmware: o.inVmware },
        coverage: o.previousCoverage ?? 'no_backup',
        reason: o.previousExcludedReason,
      })));
    } else {
      this.manual = true;
      this.jobs = [];
      this.docMissing = [];
      this.hosts = [];
      this.infradocVms = [];
      this.restore = this.control?.restore ?? EMPTY_CYCLE;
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

    this.restoring = false;
    const savedTest = (saved ?? this.existingPayload)?.restoreTest;
    if (savedTest?.done) {
      this.restoring = true;
      this.restoreForm.reset({
        vmName: savedTest.vmName, type: savedTest.type, what: savedTest.what ?? '',
        pointDate: savedTest.pointDate ? new Date(`${savedTest.pointDate}T00:00:00`) : null,
        durationMin: savedTest.durationMin, result: savedTest.result, note: savedTest.note ?? '',
      });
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
      restore: this.fb.group({
        vmName: [null as string | null],
        type: ['files' as 'files' | 'instant_recovery'],
        what: [''],
        pointDate: [null as Date | null],
        durationMin: [null as number | null],
        result: [null as RestoreResult | null],
        note: [''],
      }),
      notes: [this.existingPayload?.notes ?? ''],
    });
  }

  private patchFromPayload(payload: VeeamBackupPayload): void {
    const byName = new Map(payload.vms.map((v) => [norm(v.vmName), v]));
    this.outsideMeta.forEach((m, i) => {
      const entry = byName.get(norm(m.vmName));
      if (!entry) return;
      if (!this.jobAllowed && entry.coverage === 'job') return; // con todos los servidores, "Job" lo decide Veeam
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
    // Logs de un solo servidor (server) o sin servidor guardado: un grupo para que los jobs se vean igual.
    const legacy = p.server ?? (hasJobs ? { host: '', version: null, reachable: true } : null);
    this.servers = (p.servers ?? (legacy ? [{ key: 'VEEAM', port: 0, ...legacy }] : []))
      .map((s) => ({ ...s, error: null, errorKind: null }));
    this.docMissing = p.docCheck?.missing ?? [];
    this.hosts = p.hosts ?? [];
    this.infradocVms = p.vms.filter((v) => v.inInfradoc === true).map((v) => v.vmName);
    this.restore = { cycle: p.restoreTest?.cycle ?? 1, tested: [], last: null };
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
        name: j.name, kind: j.kind, disabled: j.disabled, retention: j.retention, vms, serverKey: j.serverKey,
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

function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function hostNote(h: VeeamControlHost): string | null {
  if (h.source === 'live') return 'en vivo';
  if (h.source === 'log' && h.at) {
    const d = new Date(h.at);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `del mantenimiento del ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  }
  return 'sin datos';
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

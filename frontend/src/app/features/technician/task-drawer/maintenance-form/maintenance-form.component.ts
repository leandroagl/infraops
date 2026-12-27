import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup } from '@angular/forms';
import { Task } from '../../../../core/models/task.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import {
  ExpirationControlPayload,
  MaintenancePayload,
  TerminalPayload,
  WindowsDomainPayload,
  WindowsServerEntry,
} from '../../../../core/models/maintenance-log.models';
import {
  controlState,
  findDcSnapshot,
  isControlComplete,
  parseDcSnapshot,
  WindowsControlValue,
} from './windows-control.util';

type ServerRowState = 'na' | 'ok' | 'warn' | 'crit';
type DcControlValue = WindowsControlValue & { rawJson: string };

@Component({
    selector: 'app-maintenance-form',
    templateUrl: './maintenance-form.component.html',
    styleUrl: './maintenance-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MaintenanceFormComponent implements OnChanges {
  @Input() task!: Task;
  @Input() infrastructure!: ClientInfrastructure;
  @Input() savedPayload: MaintenancePayload | null = null;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<WindowsDomainPayload | TerminalPayload | ExpirationControlPayload>();
  @Output() requestSave     = new EventEmitter<WindowsDomainPayload | TerminalPayload | ExpirationControlPayload>();
  @Output() requestNotDone  = new EventEmitter<void>();

  form!: FormGroup;
  /** Se intentó completar: marca los equipos sin controlar. */
  submitAttempted = false;

  constructor(private fb: FormBuilder, private toast: ToastService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['infrastructure'] && this.infrastructure) {
      this.buildForm();
      if (this.savedPayload) {
        this.patchFormFromPayload(this.savedPayload);
      }
      this.applyReadOnlyState();
    } else if (changes['savedPayload'] && this.savedPayload && this.form) {
      this.patchFormFromPayload(this.savedPayload);
      this.applyReadOnlyState();
    } else if (changes['readOnly'] && this.form) {
      this.applyReadOnlyState();
    }
  }

  // ── Getters condicionales ────────────────────────────────────────────────────

  get hasServers(): boolean { return this.infrastructure?.windowsVMs?.length > 0; }

  get allVMs() {
    return [
      ...(this.infrastructure?.windowsVMs ?? []),
      ...(this.infrastructure?.domainControllers ?? []),
      ...(this.infrastructure?.linuxVMs ?? []),
    ];
  }

  get serverControls(): FormArray {
    return this.form.get('servers') as FormArray;
  }

  get dcControls(): FormArray {
    return this.form.get('domainControllers') as FormArray;
  }

  get hasDomainControllers(): boolean {
    return (this.infrastructure?.domainControllers?.length ?? 0) > 0;
  }

  get isTerminalType(): boolean {
    return this.task?.type === 'TERMINAL_MAINTENANCE' || this.task?.type === 'SITE_VISIT';
  }

  get isServerType(): boolean {
    return this.task?.type === 'WINDOWS_DOMAIN_MAINTENANCE';
  }

  get isUnsupported(): boolean {
    return this.task?.type === 'ENDPOINT_INVENTORY';
  }

  get isNotesOnlyType(): boolean {
    return this.task?.type === 'EXPIRATION_CONTROL';
  }

  // ── Summary getters ──────────────────────────────────────────────────────────

  get summaryOk(): number { return this.countRows('ok'); }
  get summaryWarn(): number { return this.countRows('warn'); }
  get summaryCrit(): number { return this.countRows('crit'); }
  get summaryUnchecked(): number { return this.countRows('na'); }

  /** Equipos que falta controlar para poder completar (servidores y después DC). */
  get missingNames(): string[] {
    const servers = this.infrastructure.windowsVMs.filter((_, i) => !isControlComplete(this.serverValue(i)));
    const dcs = (this.infrastructure.domainControllers ?? []).filter((_, i) => {
      const value = this.dcValue(i);
      return !isControlComplete(value) || (!value.notChecked && !parseDcSnapshot(value.rawJson).snapshot);
    });
    return [...servers, ...dcs].map((asset) => asset.name);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  serverRowState(i: number): ServerRowState {
    return controlState(this.serverValue(i));
  }

  private countRows(state: ServerRowState): number {
    return this.serverControls.controls.filter((_, i) => this.serverRowState(i) === state).length;
  }

  // getRawValue: en solo lectura los controles están deshabilitados y .value no los incluye.
  private serverValue(i: number): WindowsControlValue {
    return this.getServerGroup(i).getRawValue() as WindowsControlValue;
  }

  private dcValue(i: number): DcControlValue {
    return (this.dcControls.at(i) as FormGroup).getRawValue() as DcControlValue;
  }

  getServerGroup(index: number): FormGroup {
    return this.serverControls.at(index) as FormGroup;
  }

  // ── Read-only state ─────────────────────────────────────────────────────────

  private applyReadOnlyState(): void {
    if (!this.form) return;
    if (this.readOnly) {
      this.form.disable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }
  }

  // ── Form construction ───────────────────────────────────────────────────────

  private controlFields() {
    return { updates: [null], restartScript: [null], notChecked: [false], notCheckedReason: [''] };
  }

  private buildForm(): void {
    this.form = this.fb.group({
      servers: this.fb.array(
        this.infrastructure.windowsVMs.map(() => this.fb.group(this.controlFields()))
      ),
      domainControllers: this.fb.array(
        (this.infrastructure.domainControllers ?? []).map(() =>
          this.fb.group({ ...this.controlFields(), rawJson: [''] })
        )
      ),
      cleanedTemp:    [false],
      windowsUpdates: [false],
      antivirusOk:    [false],
      diskSpace:      [false],
      licenses:       [false],
      connectivity: [false],
      switches:     [false],
      observations: [''],
      notes: [''],
    });
  }

  // ── Payload construction ────────────────────────────────────────────────────

  buildPayload(): WindowsDomainPayload | TerminalPayload | ExpirationControlPayload {
    const v = this.form.value;

    if (this.isNotesOnlyType) {
      const payload: ExpirationControlPayload = {
        type: 'EXPIRATION_CONTROL',
        notes: v.notes || undefined,
      };
      return payload;
    }

    if (this.isTerminalType) {
      const payload: TerminalPayload = {
        type: 'TERMINAL_MAINTENANCE',
        checks: {
          cleanedTemp:    v.cleanedTemp,
          windowsUpdates: v.windowsUpdates,
          antivirusOk:    v.antivirusOk,
          diskSpace:      v.diskSpace,
          licenses:       v.licenses,
        },
        network: {
          connectivity: v.connectivity,
          switches:     v.switches,
        },
        observations: v.observations || undefined,
        notes:        v.notes || undefined,
      };
      return payload;
    }

    const dcs = this.infrastructure.domainControllers ?? [];
    const payload: WindowsDomainPayload = {
      type: 'WINDOWS_DOMAIN_MAINTENANCE',
      windows: {
        servers: [
          ...this.infrastructure.windowsVMs.map((vm, i) => this.toServerEntry(vm, this.serverValue(i))),
          ...dcs.map((dc, i) => this.toServerEntry(dc, this.dcValue(i), true)),
        ],
        domainControllers: dcs.flatMap((dc, i) => {
          const value = this.dcValue(i);
          const { snapshot } = parseDcSnapshot(value.rawJson);
          return snapshot && !value.notChecked ? [{ ...snapshot, assetId: dc.assetId }] : [];
        }),
      },
      notes: v.notes || undefined,
    };

    return payload;
  }

  private toServerEntry(asset: InfraAsset, value: WindowsControlValue, isDc = false): WindowsServerEntry {
    return {
      serverId: asset.assetId,
      serverName: asset.name,
      ...(isDc ? { isDc: true } : {}),
      updates: value.notChecked ? null : value.updates,
      restartScript: value.notChecked ? null : value.restartScript,
      ...(value.notChecked ? { notChecked: true, notCheckedReason: (value.notCheckedReason ?? '').trim() } : {}),
    };
  }

  private patchControl(group: FormGroup, asset: InfraAsset, saved: WindowsServerEntry[]): void {
    const entry = saved.find(s => s.serverId === asset.assetId);
    if (!entry) return;
    group.patchValue({
      updates:          entry.updates ?? null,
      restartScript:    entry.restartScript ?? null,
      notChecked:       entry.notChecked ?? false,
      notCheckedReason: entry.notCheckedReason ?? '',
    });
  }

  private patchFormFromPayload(payload: MaintenancePayload): void {
    if (payload.type === 'WINDOWS_DOMAIN_MAINTENANCE') {
      const srv = payload as WindowsDomainPayload;

      this.form.patchValue({ notes: srv.notes ?? '' });

      const servers = srv.windows.servers ?? [];
      const snapshots = srv.windows.domainControllers ?? [];
      const dcs = this.infrastructure.domainControllers ?? [];
      this.infrastructure.windowsVMs.forEach((vm, i) => this.patchControl(this.getServerGroup(i), vm, servers));
      dcs.forEach((dc, i) => {
        const group = this.dcControls.at(i) as FormGroup;
        this.patchControl(group, dc, servers);
        const snapshot = findDcSnapshot(snapshots, dcs, i);
        if (snapshot) {
          const { assetId: _assetId, ...json } = snapshot;
          group.patchValue({ rawJson: JSON.stringify(json, null, 2) });
        }
      });
    } else if (payload.type === 'TERMINAL_MAINTENANCE') {
      const t = payload as TerminalPayload;
      this.form.patchValue({
        cleanedTemp:    t.checks?.cleanedTemp    ?? false,
        windowsUpdates: t.checks?.windowsUpdates ?? false,
        antivirusOk:    t.checks?.antivirusOk    ?? false,
        diskSpace:      t.checks?.diskSpace      ?? false,
        licenses:       t.checks?.licenses       ?? false,
        connectivity:   t.network?.connectivity  ?? false,
        switches:       t.network?.switches      ?? false,
        observations:   t.observations ?? '',
        notes:          t.notes ?? '',
      });
    } else if (payload.type === 'EXPIRATION_CONTROL') {
      const e = payload as ExpirationControlPayload;
      this.form.patchValue({ notes: e.notes ?? '' });
    }
  }

  // ── Actions ──────────────────────────────────────────────────────────────────

  submit(): void {
    this.submitAttempted = true;
    if (this.isServerType) {
      if (!this.hasServers && !this.hasDomainControllers) {
        this.toast.warn('InfraDoc no devolvió servidores Windows para este cliente');
        return;
      }
      const missing = this.missingNames;
      if (missing.length > 0) {
        this.toast.warn(`Falta controlar: ${missing.join(', ')}`);
        return;
      }
    }
    this.requestComplete.emit(this.buildPayload());
  }

  save(): void {
    if (this.isServerType) this.warnInvalidJson();
    this.requestSave.emit(this.buildPayload());
  }

  private warnInvalidJson(): void {
    const names = (this.infrastructure.domainControllers ?? [])
      .filter((_, i) => !this.dcValue(i).notChecked && parseDcSnapshot(this.dcValue(i).rawJson).error)
      .map((dc) => dc.name);
    if (names.length > 0) this.toast.warn(`El JSON de ${names.join(', ')} no es válido y no se guardó`);
  }

  submitNotDone(): void {
    this.requestNotDone.emit();
  }
}

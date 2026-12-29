import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { catchError, map, Observable, of } from 'rxjs';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import {
  BmcEntry,
  DocCheckEntry,
  EsxiHostEntry,
  MaintenancePayload,
  ServerHostPayload,
  VmwareHealthResult,
} from '../../../../core/models/maintenance-log.models';
import { VmwareApiService } from '../../services/vmware-api.service';
import { InfradocService } from '../../../../core/services/infradoc.service';
import { AccessProbe, ServerDoc } from '../../../../core/models/server-doc.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { CardState } from '../../../../shared/components/card-shell/card-shell.component';
import {
  controlState,
  emptyControlValue,
  isControlComplete,
  toControlValue,
  toWindowsEntry,
  WindowsControlValue,
} from '../maintenance-form/windows-control.util';
import { isBmcComplete } from './bmc-host-card/bmc-host-card.component';
import { buildDocCheckEntry } from './server-doc-card/server-doc-card.component';

@Component({
    selector: 'app-server-host-form',
    templateUrl: './server-host-form.component.html',
    styleUrl: './server-host-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ServerHostFormComponent implements OnChanges {
  @Input() task!: Task;
  @Input() infrastructure!: ClientInfrastructure;
  @Input() savedPayload: MaintenancePayload | null = null;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<ServerHostPayload>();
  @Output() requestSave     = new EventEmitter<ServerHostPayload>();
  @Output() requestNotDone  = new EventEmitter<void>();
  /** Lo que falta en la ficha: al cargarla y cuando el control ESXi detecta VMs. */
  @Output() docLoaded = new EventEmitter<DocCheckEntry[]>();

  vmwareResults   = new Map<number, VmwareHealthResult>();
  loadingHosts    = new Set<number>();
  hostErrors      = new Map<number, string>();
  bmcData         = new Map<number, BmcEntry>();
  windowsControls = new Map<number, FormGroup>();
  notesControl    = new FormControl('');
  /** Se intentó completar: marca lo que falta controlar. */
  submitAttempted = false;
  private currentTaskId: string | null = null;

  // Ficha InfraDoc (en vivo) y lo guardado en el log (solo lectura)
  serverDocs      = new Map<number, ServerDoc>();
  docLoadError    = false;
  docLoading      = false;
  docProbes       = new Map<number, AccessProbe[]>();
  probingHosts    = new Set<number>();
  savedDocCheck   = new Map<number, DocCheckEntry>();
  private docLoadedForTask: string | null = null;

  constructor(
    private readonly vmwareApiService: VmwareApiService,
    private readonly infradocService: InfradocService,
    private readonly toast: ToastService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['task'] && this.task && this.task.id !== this.currentTaskId) {
      this.currentTaskId = this.task.id;
      this.submitAttempted = false;
    }
    if (changes['infrastructure'] && this.infrastructure) {
      this.initWindowsControls();
    }
    if (changes['savedPayload'] && this.savedPayload) {
      this.restoreFromPayload(this.savedPayload);
    }
    if (changes['readOnly']) {
      if (this.readOnly) {
        this.notesControl.disable({ emitEvent: false });
        this.windowsControls.forEach(group => group.disable({ emitEvent: false }));
      } else {
        this.notesControl.enable({ emitEvent: false });
        this.windowsControls.forEach(group => group.enable({ emitEvent: false }));
      }
    }
    if ((changes['task'] || changes['readOnly']) && this.task && !this.readOnly
        && this.docLoadedForTask !== this.task.id) {
      this.loadServerDoc();
    }
  }

  isWindowsHost(host: InfraAsset): boolean {
    return (host.os ?? '').toLowerCase().startsWith('windows');
  }

  windowsCardState(assetId: number): CardState {
    const state = controlState(this.windowsValue(assetId));
    return state === 'na' ? 'info' : state;
  }

  /** Lo que falta controlar para completar, por host: Windows y después BMC. */
  get missingNames(): string[] {
    return this.infrastructure.esxiHosts.flatMap((host) => [
      ...(this.isWindowsHost(host) && !isControlComplete(this.windowsValue(host.assetId)) ? [host.name] : []),
      ...(isBmcComplete(this.bmcData.get(host.assetId)) ? [] : [`${host.name} (BMC)`]),
    ]);
  }

  onRunCheck(assetId: number): void {
    this.loadingHosts.add(assetId);
    this.hostErrors.delete(assetId);
    const taskId = this.task.id;
    this.vmwareApiService.healthCheck(assetId).subscribe({
      next: (result) => {
        this.vmwareResults.set(assetId, result);
        this.loadingHosts.delete(assetId);
        if (this.task.id === taskId) this.emitDocCheck();
      },
      error: (err) => {
        this.hostErrors.set(assetId, err?.error?.message ?? 'Error al ejecutar el control');
        this.loadingHosts.delete(assetId);
      },
    });
  }

  private loadServerDoc(): void {
    this.docLoadedForTask = this.task.id;
    this.docLoadError = false;
    this.docLoading = true;
    this.infradocService.getServerDoc(this.task.clientId).subscribe({
      next: (docs) => {
        this.serverDocs = new Map(docs.map(d => [d.assetId, d]));
        this.docLoading = false;
        this.emitDocCheck();
      },
      error: () => { this.docLoadError = true; this.docLoading = false; },
    });
  }

  private emitDocCheck(): void {
    const docCheck = this.buildDocCheck();
    if (docCheck.length > 0) this.docLoaded.emit(docCheck);
  }

  /** Relee la ficha al completar, sin tocar lo cargado. null = no se pudo: vale la primera lectura. */
  refreshDocCheck(): Observable<DocCheckEntry[] | null> {
    return this.infradocService.getServerDoc(this.task.clientId).pipe(
      map((docs) => {
        this.serverDocs = new Map(docs.map(d => [d.assetId, d]));
        this.docLoadError = false;
        const docCheck = this.buildDocCheck();
        return docCheck.length > 0 ? docCheck : null;
      }),
      catchError(() => of(null)),
    );
  }

  private buildDocCheck(): DocCheckEntry[] {
    const checkedAt = new Date().toISOString();
    return this.infrastructure.esxiHosts
      .filter(h => this.serverDocs.has(h.assetId))
      .map(h => buildDocCheckEntry(
        this.serverDocs.get(h.assetId)!, this.esxiVmNames(h.assetId), this.docProbes.get(h.assetId) ?? null, checkedAt,
      ));
  }

  /** Card visible: cargando, con error o con ficha (en vivo); solo con docCheck guardado (lectura). */
  showDocCard(assetId: number): boolean {
    if (this.readOnly) return this.savedDocCheck.has(assetId);
    return this.docLoading || this.docLoadError || this.serverDocs.has(assetId);
  }

  onProbe(assetId: number): void {
    this.probingHosts.add(assetId);
    this.infradocService.probeAccess(assetId).subscribe({
      next: (probes) => {
        this.docProbes.set(assetId, probes);
        this.probingHosts.delete(assetId);
      },
      error: () => { this.probingHosts.delete(assetId); },
    });
  }

  esxiVmNames(assetId: number): string[] | null {
    return this.vmwareResults.get(assetId)?.vms.names ?? null;
  }

  submit(): void {
    this.submitAttempted = true;
    const missing = this.missingNames;
    if (missing.length > 0) {
      this.toast.warn(`Falta controlar: ${missing.join(', ')}`);
      return;
    }
    this.requestComplete.emit(this.buildPayload());
  }

  save(): void {
    this.requestSave.emit(this.buildPayload());
  }

  submitNotDone(): void {
    this.requestNotDone.emit();
  }

  onBmcChange(entry: BmcEntry): void {
    this.bmcData.set(entry.hostId, entry);
  }

  buildPayload(): ServerHostPayload {
    const vmwareHosts  = this.infrastructure.esxiHosts.filter(h => !this.isWindowsHost(h));
    const windowsHosts = this.infrastructure.esxiHosts.filter(h =>  this.isWindowsHost(h));

    const payload: ServerHostPayload = {
      type: 'SERVER_HOST_MAINTENANCE',
      esxiHosts: vmwareHosts.map((host): EsxiHostEntry => ({
        assetId:     host.assetId,
        vmwareCheck: this.vmwareResults.get(host.assetId) ?? null,
      })),
      bmc: this.infrastructure.esxiHosts.map((host) => this.toBmcEntry(host)),
      notes: this.notesControl.value || undefined,
    };

    const docCheck = this.docLoadError ? [] : this.buildDocCheck();
    if (docCheck.length > 0) payload.docCheck = docCheck;

    if (windowsHosts.length > 0) {
      payload.windowsHosts = windowsHosts.map((host) => toWindowsEntry(host, this.windowsValue(host.assetId)));
    }

    return payload;
  }

  private toBmcEntry(host: InfraAsset): BmcEntry {
    const entry = this.bmcData.get(host.assetId);
    if (!entry) return { hostId: host.assetId, hostName: host.name, alertStatus: null };
    return entry.notChecked ? { ...entry, notCheckedReason: (entry.notCheckedReason ?? '').trim() } : entry;
  }

  // getRawValue: en solo lectura los controles están deshabilitados y .value no los incluye.
  private windowsValue(assetId: number): WindowsControlValue {
    return (this.windowsControls.get(assetId)?.getRawValue() ?? emptyControlValue()) as WindowsControlValue;
  }

  private initWindowsControls(): void {
    this.windowsControls.clear();
    for (const host of this.infrastructure.esxiHosts) {
      if (this.isWindowsHost(host)) {
        const { updates, restartScript, notChecked, notCheckedReason } = emptyControlValue();
        const group = new FormGroup({
          updates:          new FormControl(updates),
          restartScript:    new FormControl(restartScript),
          notChecked:       new FormControl(notChecked),
          notCheckedReason: new FormControl(notCheckedReason),
        });
        if (this.readOnly) group.disable({ emitEvent: false });
        this.windowsControls.set(host.assetId, group);
      }
    }
  }

  private restoreFromPayload(payload: MaintenancePayload): void {
    if (payload.type !== 'SERVER_HOST_MAINTENANCE') return;
    const srv = payload as ServerHostPayload;
    this.notesControl.setValue(srv.notes ?? '', { emitEvent: false });
    for (const entry of (srv.esxiHosts ?? [])) {
      if (entry.vmwareCheck) {
        this.vmwareResults.set(entry.assetId, entry.vmwareCheck);
      }
    }
    for (const bmc of (srv.bmc ?? [])) {
      this.bmcData.set(bmc.hostId, bmc);
    }
    this.savedDocCheck = new Map((srv.docCheck ?? []).map(d => [d.hostId, d]));
    for (const win of (srv.windowsHosts ?? [])) {
      this.windowsControls.get(win.serverId)?.patchValue(toControlValue(win), { emitEvent: false });
    }
  }
}

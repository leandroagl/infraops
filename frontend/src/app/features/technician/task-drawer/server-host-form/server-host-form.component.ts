import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import {
  BmcEntry,
  DocCheckEntry,
  EsxiHostEntry,
  MaintenancePayload,
  ServerHostPayload,
  VmwareHealthResult,
  WindowsServerEntry,
} from '../../../../core/models/maintenance-log.models';
import { VmwareApiService } from '../../services/vmware-api.service';
import { InfradocService } from '../../../../core/services/infradoc.service';
import { AccessProbe, ServerDoc } from '../../../../core/models/server-doc.models';
import { buildDocCheckEntry } from './server-doc-card/server-doc-card.component';

type RowState = 'ok' | 'warn' | 'crit';

interface WindowsHostControls {
  updates: FormControl<string | null>;
  restartScript: FormControl<string | null>;
}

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

  vmwareResults   = new Map<number, VmwareHealthResult>();
  loadingHosts    = new Set<number>();
  hostErrors      = new Map<number, string>();
  bmcData         = new Map<number, BmcEntry>();
  windowsControls = new Map<number, WindowsHostControls>();
  notesControl    = new FormControl('');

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
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['infrastructure'] && this.infrastructure) {
      this.initWindowsControls();
    }
    if (changes['savedPayload'] && this.savedPayload) {
      this.restoreFromPayload(this.savedPayload);
    }
    if (changes['readOnly']) {
      if (this.readOnly) {
        this.notesControl.disable({ emitEvent: false });
        this.windowsControls.forEach(c => {
          c.updates.disable({ emitEvent: false });
          c.restartScript.disable({ emitEvent: false });
        });
      } else {
        this.notesControl.enable({ emitEvent: false });
        this.windowsControls.forEach(c => {
          c.updates.enable({ emitEvent: false });
          c.restartScript.enable({ emitEvent: false });
        });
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

  getWindowsCtrl(assetId: number): WindowsHostControls {
    return this.windowsControls.get(assetId)!;
  }

  selectClass(value: string | null): string {
    if (!value) return '';
    if (value === 'ok') return 'shf-sel--ok';
    if (value === 'pending' || value === 'no_task') return 'shf-sel--warn';
    if (value === 'failed' || value === 'error') return 'shf-sel--crit';
    return '';
  }

  windowsRowState(assetId: number): RowState {
    const ctrl = this.windowsControls.get(assetId);
    if (!ctrl) return 'ok';
    const updates       = ctrl.updates.value;
    const restartScript = ctrl.restartScript.value;
    if (updates === 'failed' || restartScript === 'error') return 'crit';
    if (updates === 'pending' || restartScript === 'no_task') return 'warn';
    return 'ok';
  }

  onRunCheck(assetId: number): void {
    this.loadingHosts.add(assetId);
    this.hostErrors.delete(assetId);
    this.vmwareApiService.healthCheck(assetId).subscribe({
      next: (result) => {
        this.vmwareResults.set(assetId, result);
        this.loadingHosts.delete(assetId);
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
      },
      error: () => { this.docLoadError = true; this.docLoading = false; },
    });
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
      bmc: this.infrastructure.esxiHosts.map((host): BmcEntry =>
        this.bmcData.get(host.assetId) ?? {
          hostId:      host.assetId,
          hostName:    host.name,
          alertStatus: 'ok',
        }
      ),
      notes: this.notesControl.value || undefined,
    };

    const checkedAt = new Date().toISOString();
    const docCheck = this.docLoadError ? [] : this.infrastructure.esxiHosts
      .filter(h => this.serverDocs.has(h.assetId))
      .map(h => buildDocCheckEntry(
        this.serverDocs.get(h.assetId)!, this.esxiVmNames(h.assetId), this.docProbes.get(h.assetId) ?? null, checkedAt,
      ));
    if (docCheck.length > 0) payload.docCheck = docCheck;

    if (windowsHosts.length > 0) {
      payload.windowsHosts = windowsHosts.map((host): WindowsServerEntry => {
        const ctrl = this.windowsControls.get(host.assetId);
        return {
          serverId:      host.assetId,
          serverName:    host.name,
          updates:       (ctrl?.updates.value ?? 'ok') as WindowsServerEntry['updates'],
          restartScript: (ctrl?.restartScript.value ?? 'ok') as WindowsServerEntry['restartScript'],
        };
      });
    }

    return payload;
  }

  private initWindowsControls(): void {
    this.windowsControls.clear();
    for (const host of this.infrastructure.esxiHosts) {
      if (this.isWindowsHost(host)) {
        this.windowsControls.set(host.assetId, {
          updates:       new FormControl('ok'),
          restartScript: new FormControl('ok'),
        });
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
      const ctrl = this.windowsControls.get(win.serverId);
      if (ctrl) {
        ctrl.updates.setValue(win.updates, { emitEvent: false });
        ctrl.restartScript.setValue(win.restartScript, { emitEvent: false });
      }
    }
  }
}

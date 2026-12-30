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
import { catchError, map, Observable, of } from 'rxjs';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure } from '../../../../core/models/infradoc.models';
import {
  MaintenancePayload,
  NasDocCheckEntry,
  QNAPSection,
  QnapPayload,
} from '../../../../core/models/maintenance-log.models';
import { NasDoc, NasProbe } from '../../../../core/models/nas-doc.models';
import { InfradocService } from '../../../../core/services/infradoc.service';
import { FixedStorage } from './qnap-device-card/qnap-device-card.component';
import { buildNasDocCheckEntry } from './nas-doc-card/nas-doc-card.component';

@Component({
    selector: 'app-qnap-form',
    templateUrl: './qnap-form.component.html',
    styleUrl: './qnap-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class QnapFormComponent implements OnChanges {
  @Input() task!: Task;
  @Input() infrastructure!: ClientInfrastructure;
  @Input() savedPayload: MaintenancePayload | null = null;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<QnapPayload>();
  @Output() requestSave     = new EventEmitter<QnapPayload>();
  @Output() requestNotDone  = new EventEmitter<void>();
  /** Primera lectura completa de la ficha: lo que faltaba al empezar. */
  @Output() docLoaded = new EventEmitter<NasDocCheckEntry[]>();

  form!: FormGroup;
  nasDocs = new Map<number, NasDoc>();
  docLoading = false;
  docLoadError = false;
  probes = new Map<number, NasProbe>();
  probingIds = new Set<number>();
  submitAttempted = false;
  private savedDocCheck = new Map<number, NasDocCheckEntry>();
  private docLoadedForTask: string | null = null;

  constructor(private fb: FormBuilder, private infradocService: InfradocService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['infrastructure'] && this.infrastructure) {
      this.buildForm();
      if (this.savedPayload) {
        this.patchFormFromPayload(this.savedPayload);
      }
      this.applyReadOnlyState();
    } else if (changes['savedPayload'] && this.savedPayload && this.form) {
      this.patchFormFromPayload(this.savedPayload);
    } else if (changes['readOnly'] && this.form) {
      this.applyReadOnlyState();
    }

    if ((changes['task'] || changes['readOnly'] || changes['infrastructure']) && this.task && this.form
        && !this.readOnly && this.docLoadedForTask !== this.task.id) {
      this.loadNasDoc();
    }
  }

  /** Storage que muestra la card: ficha en vivo, o lo guardado si se cerró con datos de InfraDoc. */
  fixedStorageFor(index: number): FixedStorage | null {
    const nas = this.infrastructure.nas[index];
    if (this.readOnly) {
      const saved = this.savedQnap?.qnap?.find(d => d.deviceId === nas.assetId);
      if (saved?.storageSource !== 'infradoc') return null;
      return { driveBays: null, drives: saved.diskCount, drivesText: null, rawTb: null, usableTb: saved.totalSpaceGB, raid: null };
    }
    const doc = this.nasDocs.get(nas.assetId);
    if (!doc || doc.drives === null || doc.usableTb === null) return null;
    return {
      driveBays: doc.driveBays, drives: doc.drives, drivesText: doc.drivesText, rawTb: doc.rawTb,
      usableTb: doc.usableTb, raid: doc.raid,
    };
  }

  savedDocFor(assetId: number): NasDocCheckEntry | null {
    return this.savedDocCheck.get(assetId) ?? null;
  }

  /** Ficha visible: en vivo siempre (cargando / error / dato); en lectura solo con docCheck guardado. */
  showDocCard(assetId: number): boolean {
    if (this.readOnly) return this.savedDocCheck.has(assetId);
    return this.docLoading || this.docLoadError || this.nasDocs.has(assetId);
  }

  onProbe(assetId: number): void {
    this.probingIds.add(assetId);
    this.infradocService.probeNasAccess(assetId).subscribe({
      next: (probe) => {
        this.probes.set(assetId, probe);
        this.probingIds.delete(assetId);
      },
      error: () => { this.probingIds.delete(assetId); },
    });
  }

  get qnapDeviceControls(): FormArray {
    return this.form.get('qnapDevices') as FormArray;
  }

  getQnapGroup(index: number): FormGroup {
    return this.qnapDeviceControls.at(index) as FormGroup;
  }

  submit(): void {
    this.submitAttempted = true;
    // Sin esperar la ficha se cerraría sin docCheck y con el storage manual.
    if (this.docLoading) return;
    this.requestComplete.emit(this.buildPayload());
  }

  save(): void {
    this.requestSave.emit(this.buildPayload());
  }

  submitNotDone(): void {
    this.requestNotDone.emit();
  }

  buildPayload(): QnapPayload {
    const v = this.form.value;
    const payload: QnapPayload = {
      type: 'QNAP_MAINTENANCE',
      qnap: this.infrastructure.nas.map((nas, i) => {
        const ctrl = this.qnapDeviceControls.at(i).value;
        const fixed = this.readOnly ? null : this.fixedStorageFor(i);
        const result: QNAPSection = {
          deviceId:        nas.assetId,
          deviceName:      nas.name,
          diskCount:       fixed ? fixed.drives : Number(ctrl.diskCount),
          totalSpaceGB:    fixed ? fixed.usableTb : Number(ctrl.totalSpaceGB),
          totalSpaceUnit:  fixed ? 'TB' : (ctrl.totalSpaceUnit ?? 'GB'),
          usedSpaceGB:     Number(ctrl.usedSpaceGB),
          usedSpaceUnit:   ctrl.usedSpaceUnit ?? 'GB',
          disksWithError:  ctrl.disksWithError ?? [],
          raidStatus:      ctrl.raidStatus,
          firmwareVersion: ctrl.firmwareVersion ?? '',
          firmwareUpdated: ctrl.firmwareUpdated,
          storageSource:   fixed ? 'infradoc' : 'manual',
        };
        if (ctrl.firmwareUpdated && ctrl.firmwareNewVersion) {
          result.firmwareNewVersion = ctrl.firmwareNewVersion;
        }
        return result;
      }),
      notes: v.notes || undefined,
    };

    if (!this.docLoadError && this.nasDocs.size > 0) {
      payload.docCheck = this.buildDocCheck();
    }
    return payload;
  }

  /** Relee la ficha al completar, sin tocar lo cargado. null = no se pudo: vale la primera lectura. */
  refreshDocCheck(): Observable<NasDocCheckEntry[] | null> {
    return this.infradocService.getNasDoc(this.task.clientId).pipe(
      map((docs) => {
        if (docs.length === 0) return null;
        this.nasDocs = new Map(docs.map(d => [d.assetId, d]));
        this.docLoadError = false;
        return this.buildDocCheck();
      }),
      catchError(() => of(null)),
    );
  }

  private buildDocCheck(): NasDocCheckEntry[] {
    const checkedAt = new Date().toISOString();
    return this.infrastructure.nas
      .filter(nas => this.nasDocs.has(nas.assetId))
      .map(nas => buildNasDocCheckEntry(this.nasDocs.get(nas.assetId)!, this.probes.get(nas.assetId) ?? null, checkedAt));
  }

  private get savedQnap(): QnapPayload | null {
    return this.savedPayload?.type === 'QNAP_MAINTENANCE' ? this.savedPayload as QnapPayload : null;
  }

  private loadNasDoc(): void {
    this.docLoadedForTask = this.task.id;
    this.docLoadError = false;
    this.docLoading = true;
    this.infradocService.getNasDoc(this.task.clientId).subscribe({
      next: (docs) => {
        this.nasDocs = new Map(docs.map(d => [d.assetId, d]));
        this.prefillFirmwareFromDoc();
        this.docLoading = false;
        if (this.nasDocs.size > 0) this.docLoaded.emit(this.buildDocCheck());
      },
      error: () => { this.docLoadError = true; this.docLoading = false; },
    });
  }

  /** Versión instalada = SO de la ficha InfraDoc. Editable, y no pisa lo ya cargado en el borrador. */
  private prefillFirmwareFromDoc(): void {
    this.infrastructure.nas.forEach((nas, i) => {
      const os = this.nasDocs.get(nas.assetId)?.os;
      const ctrl = this.qnapDeviceControls.at(i).get('firmwareVersion');
      if (os && ctrl && !ctrl.value) ctrl.setValue(os);
    });
  }

  private applyReadOnlyState(): void {
    if (!this.form) return;
    if (this.readOnly) {
      this.form.disable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }
  }

  private buildForm(): void {
    this.form = this.fb.group({
      qnapDevices: this.fb.array(
        this.infrastructure.nas.map(() => this.fb.group({
          diskCount:          [null as number | null],
          totalSpaceGB:       [null as number | null],
          totalSpaceUnit:     ['GB' as 'GB' | 'TB'],
          usedSpaceGB:        [null as number | null],
          usedSpaceUnit:      ['GB' as 'GB' | 'TB'],
          disksWithError:     [[] as string[]],
          raidStatus:         ['ok'],
          firmwareVersion:    [''],
          firmwareUpdated:    [false],
          firmwareNewVersion: [''],
        }))
      ),
      notes: [''],
    });
  }

  private patchFormFromPayload(payload: MaintenancePayload): void {
    if (payload.type !== 'QNAP_MAINTENANCE') return;
    const qnap = payload as QnapPayload;
    this.form.patchValue({ notes: qnap.notes ?? '' });
    this.savedDocCheck = new Map((qnap.docCheck ?? []).map(d => [d.assetId, d]));
    if (qnap.qnap?.length) {
      this.infrastructure.nas.forEach((nas, i) => {
        const saved = qnap.qnap.find(d => d.deviceId === nas.assetId);
        if (saved) {
          this.qnapDeviceControls.at(i).patchValue({
            diskCount:          saved.diskCount,
            totalSpaceGB:       saved.totalSpaceGB,
            totalSpaceUnit:     saved.totalSpaceUnit ?? 'GB',
            usedSpaceGB:        saved.usedSpaceGB,
            usedSpaceUnit:      saved.usedSpaceUnit ?? 'GB',
            disksWithError:     saved.disksWithError,
            raidStatus:         saved.raidStatus,
            firmwareVersion:    saved.firmwareVersion,
            firmwareUpdated:    saved.firmwareUpdated,
            firmwareNewVersion: saved.firmwareNewVersion ?? '',
          });
        }
      });
    }
  }
}

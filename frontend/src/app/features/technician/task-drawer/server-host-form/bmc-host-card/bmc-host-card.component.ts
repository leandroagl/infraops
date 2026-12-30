import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { merge, Observable, Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { BmcAlertCategory, BmcEntry } from '../../../../../core/models/maintenance-log.models';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';

/** Con estado cargado, o "No se pudo controlar" con motivo. */
export function isBmcComplete(entry: BmcEntry | undefined): boolean {
  if (!entry) return false;
  if (entry.notChecked) return (entry.notCheckedReason ?? '').trim() !== '';
  return entry.alertStatus != null;
}

@Component({
    selector: 'app-bmc-host-card',
    templateUrl: './bmc-host-card.component.html',
    styleUrl: './bmc-host-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class BmcHostCardComponent implements OnInit, OnChanges, OnDestroy {
  @Input() host!: InfraAsset;
  @Input() savedEntry: BmcEntry | null = null;
  @Input() readOnly = false;
  /** Marca los campos si falta cargar algo (después de intentar completar). */
  @Input() showMissing = false;
  @Output() bmcChange = new EventEmitter<BmcEntry>();

  readonly allCategories: BmcAlertCategory[] = [
    'fan', 'psu', 'temperatura', 'cpu', 'memoria', 'storage', 'nic', 'sistema',
  ];

  notCheckedCtrl       = new FormControl(false, { nonNullable: true });
  notCheckedReasonCtrl = new FormControl('', { nonNullable: true });
  alertStatusCtrl     = new FormControl<BmcEntry['alertStatus']>(null);
  categoriesCtrl      = new FormControl<BmcAlertCategory[]>([], { nonNullable: true });
  alertLogsCtrl       = new FormControl('', { nonNullable: true });
  firmwareUpdatedCtrl = new FormControl(false, { nonNullable: true });
  firmwareVersionCtrl = new FormControl('', { nonNullable: true });
  biosUpdatedCtrl     = new FormControl(false, { nonNullable: true });
  biosVersionCtrl     = new FormControl('', { nonNullable: true });

  private readonly controls: FormControl[] = [
    this.notCheckedCtrl, this.notCheckedReasonCtrl, this.alertStatusCtrl, this.categoriesCtrl, this.alertLogsCtrl,
    this.firmwareUpdatedCtrl, this.firmwareVersionCtrl, this.biosUpdatedCtrl, this.biosVersionCtrl,
  ];
  private lastEmitted: BmcEntry | null = null;
  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    merge(...this.controls.map((ctrl): Observable<unknown> => ctrl.valueChanges))
      .pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.lastEmitted = this.buildEntry();
      this.bmcChange.emit(this.lastEmitted);
    });

    this.applyReadOnly();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Lo emitido vuelve del padre como savedEntry: reaplicarlo borraría los campos ocultos.
    if (changes['savedEntry'] && this.savedEntry && this.savedEntry !== this.lastEmitted) {
      this.setValue(this.savedEntry);
    }
    if (changes['readOnly']) this.applyReadOnly();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  buildEntry(): BmcEntry {
    if (this.notCheckedCtrl.value) {
      // Motivo sin recortar: lo recorta el form al armar el payload.
      return {
        hostId:           this.host.assetId,
        hostName:         this.host.name,
        alertStatus:      null,
        notChecked:       true,
        notCheckedReason: this.notCheckedReasonCtrl.value,
      };
    }
    const status = this.alertStatusCtrl.value;
    const entry: BmcEntry = {
      hostId:      this.host.assetId,
      hostName:    this.host.name,
      alertStatus: status,
    };
    if (status === 'alerta') {
      if (this.categoriesCtrl.value.length) entry.alertCategories = this.categoriesCtrl.value;
      if (this.alertLogsCtrl.value)         entry.alertLogs       = this.alertLogsCtrl.value;
    }
    if (this.firmwareUpdatedCtrl.value && this.firmwareVersionCtrl.value) {
      entry.firmwareVersion = this.firmwareVersionCtrl.value;
    }
    if (this.biosUpdatedCtrl.value && this.biosVersionCtrl.value) {
      entry.biosVersion = this.biosVersionCtrl.value;
    }
    return entry;
  }

  setValue(entry: BmcEntry): void {
    this.notCheckedCtrl.setValue(entry.notChecked ?? false,          { emitEvent: false });
    this.notCheckedReasonCtrl.setValue(entry.notCheckedReason ?? '', { emitEvent: false });
    this.alertStatusCtrl.setValue(entry.alertStatus,         { emitEvent: false });
    this.categoriesCtrl.setValue(entry.alertCategories ?? [], { emitEvent: false });
    this.alertLogsCtrl.setValue(entry.alertLogs ?? '',        { emitEvent: false });
    if (entry.firmwareVersion) {
      this.firmwareUpdatedCtrl.setValue(true,                 { emitEvent: false });
      this.firmwareVersionCtrl.setValue(entry.firmwareVersion,{ emitEvent: false });
    }
    if (entry.biosVersion) {
      this.biosUpdatedCtrl.setValue(true,                     { emitEvent: false });
      this.biosVersionCtrl.setValue(entry.biosVersion,        { emitEvent: false });
    }
  }

  get showAlertDetails(): boolean {
    return this.alertStatusCtrl.value === 'alerta';
  }

  get cardState(): CardState {
    if (this.notCheckedCtrl.value) return 'warn';
    if (this.alertStatusCtrl.value === null) return 'info';
    return this.alertStatusCtrl.value === 'alerta' ? 'crit' : 'ok';
  }

  get missing(): boolean {
    return this.showMissing && !isBmcComplete(this.buildEntry());
  }

  get bmcTypeLabel(): string | null {
    const raw = this.host.bmcType;
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (lower.includes('idrac'))    return 'iDRAC';
    if (lower.includes('ilo'))      return 'iLO';
    if (lower.includes('xclarity')) return 'xClarity';
    return raw;
  }

  private applyReadOnly(): void {
    for (const ctrl of this.controls) {
      if (this.readOnly) ctrl.disable({ emitEvent: false });
      else ctrl.enable({ emitEvent: false });
    }
  }
}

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
import { merge, Subject } from 'rxjs';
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

  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    merge(
      this.notCheckedCtrl.valueChanges,
      this.notCheckedReasonCtrl.valueChanges,
      this.alertStatusCtrl.valueChanges,
      this.categoriesCtrl.valueChanges,
      this.alertLogsCtrl.valueChanges,
      this.firmwareUpdatedCtrl.valueChanges,
      this.firmwareVersionCtrl.valueChanges,
      this.biosUpdatedCtrl.valueChanges,
      this.biosVersionCtrl.valueChanges,
    ).pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.bmcChange.emit(this.buildEntry());
    });

    if (this.readOnly) this.disableAll();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['savedEntry'] && this.savedEntry) {
      this.setValue(this.savedEntry);
    }
    if (changes['readOnly'] && this.readOnly) {
      this.disableAll();
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  buildEntry(): BmcEntry {
    if (this.notCheckedCtrl.value) {
      // Motivo sin recortar: el entry vuelve como savedEntry y se comería el espacio al tipear.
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

  private disableAll(): void {
    this.notCheckedCtrl.disable(      { emitEvent: false });
    this.notCheckedReasonCtrl.disable({ emitEvent: false });
    this.alertStatusCtrl.disable(    { emitEvent: false });
    this.categoriesCtrl.disable(     { emitEvent: false });
    this.alertLogsCtrl.disable(      { emitEvent: false });
    this.firmwareUpdatedCtrl.disable( { emitEvent: false });
    this.firmwareVersionCtrl.disable( { emitEvent: false });
    this.biosUpdatedCtrl.disable(     { emitEvent: false });
    this.biosVersionCtrl.disable(     { emitEvent: false });
  }
}

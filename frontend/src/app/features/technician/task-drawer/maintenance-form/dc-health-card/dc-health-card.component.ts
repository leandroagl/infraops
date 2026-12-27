import { Component, Input, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { DcHealthSnapshot } from '../../../../../core/models/maintenance-log.models';
import { controlState, parseDcSnapshot, sameHostName, WindowsControlValue } from '../windows-control.util';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';

@Component({
    selector: 'app-dc-health-card',
    templateUrl: './dc-health-card.component.html',
    styleUrl: './dc-health-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DcHealthCardComponent implements OnInit, OnDestroy {
  @Input() dc!: InfraAsset;
  @Input() formGroup!: FormGroup;
  @Input() readOnly = false;
  /** Se intentó completar: avisa si falta el JSON. */
  @Input() showMissing = false;

  parsed: DcHealthSnapshot | null = null;
  parseError: string | null = null;

  private destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.formGroup.get('rawJson')!.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(raw => this.tryParse(raw));

    const initial = this.formGroup.get('rawJson')!.value;
    if (initial) this.tryParse(initial);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  tryParse(raw: string): void {
    const { snapshot, error } = parseDcSnapshot(raw);
    this.parsed = snapshot;
    this.parseError = error;
  }

  get notChecked(): boolean {
    return this.formGroup.get('notChecked')?.value === true;
  }

  /** Hay un JSON válido cargado, aunque se lo esté editando. */
  get hasJson(): boolean {
    return parseDcSnapshot(this.formGroup.get('rawJson')?.value ?? '').snapshot !== null;
  }

  /** El JSON pegado parece ser de otro DC (no bloquea: InfraDoc puede usar otro nombre). */
  get otherHost(): string | null {
    const name = this.parsed?.dc_name;
    return name && !sameHostName(name, this.dc.name) ? name : null;
  }

  /** info falta controlar · crit con un chequeo o campo en error · warn con advertencias o sin poder controlar. */
  get cardState(): CardState {
    if (this.notChecked) return 'warn';
    const fields = controlState(this.formGroup.getRawValue() as WindowsControlValue);
    const p = this.parsed;
    const checks = p ? [p.repl_healthy, p.dns_test_pass, p.dns_service_ok, p.dns_srv_ok, p.sysvol_state_ok] : [];
    if (fields === 'crit' || checks.includes(false) || (p?.repl_failures ?? 0) > 0) return 'crit';
    if (!p || fields === 'na') return 'info';
    // Replicación en null es normal en un DC único; DNS y SYSVOL sin resultado no.
    const unmeasured = p.dns_test_pass == null || p.sysvol_state_ok == null;
    return fields === 'warn' || unmeasured || p.warnings.length ? 'warn' : 'ok';
  }

  edit(): void {
    this.parsed = null;
  }

  statusClass(value: boolean | null): string {
    if (value === true) return 'dc-badge--ok';
    if (value === false) return 'dc-badge--crit';
    return 'dc-badge--na';
  }

  statusLabel(value: boolean | null): string {
    if (value === true) return 'OK';
    if (value === false) return 'ERROR';
    return 'N/A';
  }
}

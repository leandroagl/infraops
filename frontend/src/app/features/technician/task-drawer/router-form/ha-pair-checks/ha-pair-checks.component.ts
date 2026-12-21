import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { ChecklistItem, HA_CHECK_ITEMS, NEGATIVE_VALUES, TICKET_REMINDER } from '../router-checklist.constants';

/** Controles del par HA MikroTik (una vez por par): VRRP, prioridad, versión y script de sync. */
@Component({
    selector: 'app-ha-pair-checks',
    templateUrl: './ha-pair-checks.component.html',
    styleUrl: './ha-pair-checks.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class HaPairChecksComponent {
  @Input({ required: true }) group!: FormGroup;
  @Input() readOnly = false;

  readonly items = HA_CHECK_ITEMS;
  readonly ticketReminder = TICKET_REMINDER;

  valueOf(item: ChecklistItem): string | null {
    return this.group.get(item.control)?.value ?? null;
  }

  isNegative(item: ChecklistItem): boolean {
    const v = this.valueOf(item);
    return v !== null && NEGATIVE_VALUES.includes(v);
  }

  /** Color del toggle elegido: "Sin script" es aviso suave (se está migrando de a poco). */
  tone(item: ChecklistItem, value: string): string {
    if (NEGATIVE_VALUES.includes(value)) return 'tg-crit';
    if (item.control === 'syncScript' && value === 'none') return 'tg-warn';
    return 'tg-ok';
  }
}

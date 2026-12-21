import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { InfraAsset } from '../../../../../core/models/infradoc.models';
import { RouterKind } from '../../../../../core/models/router-doc.models';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';
import {
  ChecklistItem, NEGATIVE_VALUES, ROUTER_CHECK_ITEMS, TICKET_REMINDER, UNIFI_NOT_APPLICABLE,
} from '../router-checklist.constants';

/** Checklist de red de un router: firmware, backup, VPN/NAT (MikroTik) y proveedores. */
@Component({
    selector: 'app-router-device-card',
    templateUrl: './router-device-card.component.html',
    styleUrl: './router-device-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RouterDeviceCardComponent {
  @Input() device!: InfraAsset;
  @Input() group!: FormGroup;
  @Input() kind: RouterKind = 'other';
  @Input() readOnly = false;

  readonly ticketReminder = TICKET_REMINDER;
  readonly unifiNotApplicable = UNIFI_NOT_APPLICABLE;

  get items(): ChecklistItem[] {
    return ROUTER_CHECK_ITEMS.filter(i => i.kinds.includes(this.kind));
  }

  get deviceLabel(): string {
    return this.device.name || [this.device.make, this.device.model].filter(Boolean).join(' ');
  }

  get deviceModel(): string {
    return [this.device.make, this.device.model].filter(Boolean).join(' ');
  }

  /** crit si hay algún negativo · ok con todo respondido · info mientras falten respuestas. */
  get cardState(): CardState {
    if (this.items.some(i => this.isNegative(i))) return 'crit';
    return this.items.every(i => this.group.get(i.control)?.value != null) ? 'ok' : 'info';
  }

  get subtitle(): string {
    return `${this.deviceModel ? this.deviceModel + ' · ' : ''}${this.device.ip ?? '—'}`;
  }

  get firmwareUpdated(): boolean {
    return this.group.get('firmware')?.value === 'updated';
  }

  /** "Dónde mirar" está escrito para Winbox: solo en MikroTik y con el form editable. */
  showHelp(item: ChecklistItem): boolean {
    return !!item.help && this.kind === 'mikrotik' && !this.readOnly;
  }

  isNegative(item: ChecklistItem): boolean {
    const v = this.group.get(item.control)?.value;
    return typeof v === 'string' && NEGATIVE_VALUES.includes(v);
  }

  tone(value: string): string {
    if (NEGATIVE_VALUES.includes(value)) return 'tg-crit';
    return value === 'single' ? 'tg-neutral' : 'tg-ok';
  }
}

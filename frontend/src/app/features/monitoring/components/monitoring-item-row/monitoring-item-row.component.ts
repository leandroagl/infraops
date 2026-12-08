import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MonitoringItem, MonitoringSeverity } from '../../../../core/models/monitoring.models';
import { formatOdooTicketId } from '../../../../shared/utils/odoo';

const SEVERITY_LABEL: Record<MonitoringSeverity, string> = {
  CRIT: 'Crítico', WARN: 'Adv.', UPCOMING: 'Próximo', OK: 'OK',
};
const SEVERITY_CLASS: Record<MonitoringSeverity, string> = {
  CRIT: 'badge--crit', WARN: 'badge--warn', UPCOMING: 'badge--info', OK: 'badge--ok',
};

@Component({
  selector: 'app-monitoring-item-row',
  templateUrl: './monitoring-item-row.component.html',
  styleUrl: './monitoring-item-row.component.scss',
})
export class MonitoringItemRowComponent {
  @Input({ required: true }) item!: MonitoringItem;
  @Input() showClient = false;
  @Input() selected = false;
  @Output() itemSelected = new EventEmitter<MonitoringItem>();

  get isActive(): boolean {
    return this.item.severity === 'CRIT' || this.item.severity === 'WARN';
  }

  get severityLabel(): string { return SEVERITY_LABEL[this.item.severity]; }
  get severityClass(): string { return SEVERITY_CLASS[this.item.severity]; }

  get sourceClass(): string {
    return { BACKUP: 'src--bkp', NETWORK: 'src--net', EXPIRATION: 'src--exp' }[this.item.source];
  }

  get ticketLabel(): string | null {
    return this.item.odooTicketId === null ? null : formatOdooTicketId(this.item.odooTicketId);
  }

  get sinceLabel(): string {
    const d = this.item.detail;
    if (d.kind === 'EXPIRATION' && d.daysUntil >= 0) {
      const [, month, day] = d.expireDate.slice(0, 10).split('-');
      return `vence ${day}/${month}`;
    }
    if (!this.item.since) return '—';
    const minutes = Math.max(0, Math.round((Date.now() - new Date(this.item.since).getTime()) / 60_000));
    if (minutes >= 1440) return `hace ${Math.round(minutes / 1440)}d`;
    if (minutes >= 60) return `hace ${Math.round(minutes / 60)}h`;
    return `hace ${minutes}m`;
  }
}

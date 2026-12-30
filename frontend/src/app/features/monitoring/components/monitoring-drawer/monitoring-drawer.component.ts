import { Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MonitoringItem, MonitoringSeverity, MonitoringSource } from '../../../../core/models/monitoring.models';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { OdooUrlService } from '../../../../core/services/odoo-url.service';
import { MonitoringStore } from '../../../../core/services/monitoring-store.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { formatOdooTicketId } from '../../../../shared/utils/odoo';
import { formatAge, isRecovered, sourceClass } from '../../monitoring-view.utils';
import { CardState } from '../../../../shared/components/card-shell/card-shell.component';

const SEVERITY_LABEL: Record<MonitoringSeverity, string> = {
  CRIT: 'Crítico', WARN: 'Adv.', UPCOMING: 'Próximo', OK: 'OK',
};
const SEVERITY_CLASS: Record<MonitoringSeverity, string> = {
  CRIT: 'badge--crit', WARN: 'badge--warn', UPCOMING: 'badge--info', OK: 'badge--ok',
};
const CARD_STATE: Record<MonitoringSeverity, CardState> = {
  CRIT: 'crit', WARN: 'warn', UPCOMING: 'info', OK: 'ok',
};
const RESOLVES_WHEN: Record<MonitoringSource, string> = {
  BACKUP: 'la próxima ejecución termine OK',
  NETWORK: 'el equipo vuelva a estar online',
  EXPIRATION: 'InfraDoc registre la renovación o la revisión',
  PRTG: 'el sensor vuelva a estar OK en PRTG',
};
const ICON_TOKEN: Record<MonitoringSource, string> = {
  BACKUP: 'bkp', NETWORK: 'net', EXPIRATION: 'purple', PRTG: 'srv',
};

@Component({
    selector: 'app-monitoring-drawer',
    templateUrl: './monitoring-drawer.component.html',
    styleUrl: './monitoring-drawer.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MonitoringDrawerComponent implements OnChanges {
  @Input({ required: true }) item!: MonitoringItem;
  /** Otras señales del mismo cliente. */
  @Input() related: MonitoringItem[] = [];
  @Output() relatedSelected = new EventEmitter<MonitoringItem>();
  /** El ticket ya existía (409): el padre debe releer la fuente para reflejarlo. */
  @Output() sourceStale = new EventEmitter<MonitoringSource>();
  @Output() drawerClosed = new EventEmitter<void>();

  creating = false;

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly odooUrl: OdooUrlService,
    private readonly store: MonitoringStore,
    private readonly toast: ToastService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    const item = changes['item'];
    if (item && item.previousValue?.id !== item.currentValue?.id) {
      this.creating = false;
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    this.drawerClosed.emit();
  }

  get isActive(): boolean { return this.item.severity === 'CRIT' || this.item.severity === 'WARN'; }
  get iconStyle(): Record<string, string> {
    const t = ICON_TOKEN[this.item.source];
    return { background: `var(--${t}-bg)`, borderColor: `var(--${t}-bd)`, color: `var(--${t})` };
  }
  get cardState(): CardState { return CARD_STATE[this.item.severity]; }
  /** Recuperado en PRTG pero con el ticket todavía abierto: sigue mostrando su ticket. */
  get canOpenTicket(): boolean { return this.isActive && !this.ticketLabel; }
  get showTicket(): boolean { return this.isActive || isRecovered(this.item); }
  get resolvesWhen(): string { return RESOLVES_WHEN[this.item.source]; }
  get sinceLabel(): string { return this.item.since ? `hace ${formatAge(this.item.since)}` : '—'; }
  get ticketLabel(): string | null {
    return this.item.odooTicketId === null ? null : formatOdooTicketId(this.item.odooTicketId);
  }
  /** Red: ticket cerrado en Odoo con la alerta todavía activa (no se reabre solo). */
  get closedTicketId(): number | null {
    return this.item.detail.kind === 'NETWORK' ? this.item.detail.closedTicketId : null;
  }
  get closedTicketLabel(): string {
    return this.closedTicketId === null ? '' : `Ticket ${formatOdooTicketId(this.closedTicketId)} cerrado · sigue offline`;
  }
  get closedTicketUrl(): string {
    return this.closedTicketId === null ? '' : this.odooUrl.ticketUrl(this.closedTicketId);
  }

  get ticketUrl(): string {
    return this.item.odooTicketId === null ? '' : this.odooUrl.ticketUrl(this.item.odooTicketId);
  }

  severityLabel(i: MonitoringItem): string { return isRecovered(i) ? 'Recuperado' : SEVERITY_LABEL[i.severity]; }
  severityClass(i: MonitoringItem): string { return SEVERITY_CLASS[i.severity]; }
  sourceClass(i: MonitoringItem): string { return sourceClass(i.source); }

  /**
   * El resultado va al store (no a un @Output): si el drawer se cierra mientras Odoo responde, la
   * tabla igual refleja el ticket y el toast avisa.
   */
  openTicket(): void {
    if (this.creating) return;
    this.creating = true;
    const { id: itemId, source, clientName } = this.item;
    this.monitoring.createTicket(itemId).subscribe({
      next: ({ odooTicketId, itemIds, joined }) => {
        this.creating = false;
        this.store.setTicket(itemIds, odooTicketId);
        const label = formatOdooTicketId(odooTicketId);
        const message = joined
          ? `Sumado al ticket ${label}`
          : `Ticket creado · ${clientName}${itemIds.length > 1 ? ` (${itemIds.length} alertas)` : ''}`;
        this.toast.ok(message, { label, url: this.odooUrl.ticketUrl(odooTicketId) });
      },
      error: (err: HttpErrorResponse) => {
        this.creating = false;
        const message = (err.error as { message?: string } | null)?.message ?? 'No se pudo abrir el ticket';
        this.toast.error(message);
        if (err.status === 409) this.sourceStale.emit(source);
      },
    });
  }
}

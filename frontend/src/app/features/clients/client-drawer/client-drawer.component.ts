import {
  ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of, Subject, switchMap } from 'rxjs';
import {
  ClientTicket, ClientTickets, ClientWithHoursAndServices, HoursZone,
} from '../../../core/models/client.models';
import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { ClientsService } from '../../../core/services/clients.service';
import { OdooUrlService } from '../../../core/services/odoo-url.service';
import { CardState } from '../../../shared/components/card-shell/card-shell.component';
import { formatOdooTicketId } from '../../../shared/utils/odoo';
import { statusBadge, statusLabel, typeColor, typeLabelLong } from '../../../shared/utils/task-labels';
import { formatMinutes } from '../../../shared/utils/time-format';
import { formatAge } from '../../monitoring/monitoring-view.utils';
import { cycleTasks } from '../clients-list/client-attention.util';

const CLOSED_PREVIEW = 4;
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const ZONE: Record<HoursZone, { label: string; badge: string }> = {
  crit: { label: 'Sin actividad', badge: 'badge--crit' },
  low: { label: 'Uso bajo', badge: 'badge--accent' },
  ok: { label: 'Normal', badge: 'badge--ok' },
  warn: { label: 'Excedente', badge: 'badge--warn' },
};

/**
 * Detalle del cliente: tickets de Odoo (los pide este componente, en vivo) + alertas de Monitoreo y
 * mantenimientos del mes (los recibe de la lista, que ya los cargó). Cada sección falla por separado.
 */
@Component({
    selector: 'app-client-drawer',
    templateUrl: './client-drawer.component.html',
    styleUrl: './client-drawer.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ClientDrawerComponent implements OnChanges {
  @Input({ required: true }) client!: ClientWithHoursAndServices;
  /** null = sin badge (sin abono, cargando u Odoo caído). */
  @Input() zone: HoursZone | null = null;
  /** Tareas del cliente en el mes elegido; null = cargando o falló (ver tasksError). */
  @Input() tasks: Task[] | null = null;
  @Input() tasksError = false;
  /** Alertas activas del cliente, ordenadas. */
  @Input() alerts: MonitoringItem[] = [];
  /** Todas las fuentes de Monitoreo leídas: sin esto no se afirma "sin alertas". */
  @Input() alertsReady = false;
  @Input() alertsFailed = false;
  @Input({ required: true }) period!: { year: number; month: number };
  @Output() drawerClosed = new EventEmitter<void>();

  tickets: ClientTickets | null = null;
  ticketsError = false;
  showAllClosed = false;
  maintenance: Task[] = [];

  readonly iconStyle = { background: 'var(--accent-bg)', borderColor: 'var(--accent-bd)', color: 'var(--accent)' };
  readonly closedPreview = CLOSED_PREVIEW;
  readonly ticketLabel = formatOdooTicketId;
  readonly age = formatAge;
  readonly statusLabel = statusLabel;
  readonly statusBadge = statusBadge;
  readonly typeLabel = typeLabelLong;
  readonly typeColor = typeColor;

  private readonly load$ = new Subject<string>();
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly clientsService: ClientsService,
    private readonly odooUrl: OdooUrlService,
  ) {
    // switchMap: al cambiar rápido de cliente, la respuesta tardía del anterior se descarta.
    this.load$.pipe(
      switchMap(id => this.clientsService.getOdooTickets(id).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(tickets => {
      this.tickets = tickets;
      this.ticketsError = tickets === null;
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const change = changes['client'];
    if (change && change.previousValue?.id !== change.currentValue?.id) {
      this.showAllClosed = false;
      this.loadTickets();
    }
    if (changes['tasks']) this.maintenance = cycleTasks(this.tasks ?? []);
  }

  loadTickets(): void {
    this.tickets = null;
    this.ticketsError = false;
    this.load$.next(this.client.id);
  }

  get zoneBadge(): { label: string; badge: string } | null { return this.zone && ZONE[this.zone]; }
  get services(): string {
    return (this.client.activeServices?.services ?? []).filter(s => s.active).map(s => s.name).join(' · ');
  }
  get visibleClosed(): ClientTicket[] {
    const closed = this.tickets?.closed ?? [];
    return this.showAllClosed ? closed : closed.slice(0, CLOSED_PREVIEW);
  }
  get monthName(): string { return MONTHS[this.period.month - 1]; }
  /** Los tickets son siempre los actuales: los cerrados son del mes en curso, no del mes elegido en la lista. */
  get closedMonthName(): string { return MONTHS[new Date().getMonth()]; }
  get doneCount(): number { return this.maintenance.filter(t => t.status === 'DONE').length; }
  get taskParams(): { client: string; year: number; month: number } { return { client: this.client.id, ...this.period }; }

  ticketUrl(id: number): string { return this.odooUrl.ticketUrl(id); }
  hours(ticket: ClientTicket): string { return formatMinutes(Math.round(ticket.hoursSpent * 60)); }
  alertState(item: MonitoringItem): CardState {
    if (item.severity === 'CRIT') return 'crit';
    return item.severity === 'WARN' ? 'warn' : 'ok';
  }
}

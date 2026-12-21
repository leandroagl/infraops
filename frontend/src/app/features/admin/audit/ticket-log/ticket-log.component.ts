import { Component, DestroyRef, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Client } from '../../../../core/models/client.models';
import {
  TICKET_LOG_SOURCES,
  TicketLogFilters,
  TicketLogItem,
  TicketLogOpener,
  TicketLogSource,
  TicketLogSummary,
  TicketLogTrigger,
} from '../../../../core/models/ticket-log.models';
import { ClientsService } from '../../../../core/services/clients.service';
import { OdooUrlService } from '../../../../core/services/odoo-url.service';
import { TicketLogService } from '../../../../core/services/ticket-log.service';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { formatOdooTicketId } from '../../../../shared/utils/odoo';
import {
  TicketDayGroup,
  groupTicketsByDay,
  ticketOpenerLabel,
  ticketSourceLabel,
} from '../../../../shared/utils/ticket-log-labels';

const PAGE_SIZE = 50;

/** Admin → Auditoría → Tickets Odoo: registro de los tickets que InfraOps abrió en Odoo. */
@Component({
    selector: 'app-ticket-log',
    templateUrl: './ticket-log.component.html',
    styleUrl: './ticket-log.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TicketLogComponent implements OnInit {
  private readonly ticketLog = inject(TicketLogService);
  private readonly clientsService = inject(ClientsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly odooUrl = inject(OdooUrlService);

  readonly sources = TICKET_LOG_SOURCES;
  readonly triggers: { value: TicketLogTrigger; label: string }[] = [
    { value: 'AUTO', label: 'Automática' },
    { value: 'MANUAL', label: 'Manual' },
  ];
  readonly sourceLabel = ticketSourceLabel;
  readonly openerLabel = ticketOpenerLabel;
  readonly ticketId = formatOdooTicketId;

  days: TicketDayGroup[] = [];
  total = 0;
  summary: TicketLogSummary | null = null;
  openers: TicketLogOpener[] = [];
  clients: Client[] = [];
  loading = false;

  filters: Pick<TicketLogFilters, 'source' | 'clientId' | 'trigger' | 'userId'> = {};
  fromDate: Date | null = null;
  toDate: Date | null = null;
  page = 1;

  ngOnInit(): void {
    this.resetDates();
    this.load();
    this.ticketLog
      .openers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: o => (this.openers = o), error: () => (this.openers = []) });
    this.clientsService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: c => (this.clients = [...c].sort((a, b) => a.name.localeCompare(b.name))),
        error: () => (this.clients = []),
      });
  }

  get canPrev(): boolean { return this.page > 1; }
  get canNext(): boolean { return this.page * PAGE_SIZE < this.total; }
  get rangeLabel(): string {
    if (!this.total) return '0';
    const from = (this.page - 1) * PAGE_SIZE + 1;
    return `${from}–${Math.min(this.page * PAGE_SIZE, this.total)} de ${this.total}`;
  }

  load(): void {
    this.loading = true;
    this.ticketLog
      .list(this.currentFilters(), this.page, PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.days = groupTicketsByDay(res.items);
          this.total = res.total;
          this.summary = res.summary;
          this.loading = false;
        },
        error: err => {
          this.loading = false;
          this.toast.error(err.error?.message ?? 'No se pudo cargar el registro de tickets.');
        },
      });
  }

  /** Chip de origen de la banda: filtra por ese origen; si ya estaba, lo quita. */
  toggleSource(source: TicketLogSource): void {
    this.filters.source = this.filters.source === source ? undefined : source;
    this.applyFilters();
  }

  applyFilters(): void {
    this.page = 1;
    this.load();
  }

  clearFilters(): void {
    this.filters = {};
    this.resetDates();
    this.applyFilters();
  }

  nextPage(): void {
    if (!this.canNext) return;
    this.page++;
    this.load();
  }

  prevPage(): void {
    if (!this.canPrev) return;
    this.page--;
    this.load();
  }

  exportCsv(): void {
    this.ticketLog
      .exportCsv(this.currentFilters())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a') as HTMLAnchorElement;
          a.href = url;
          a.download = `tickets-odoo-${toIsoDate(new Date())}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: err => this.toast.error(err.error?.message ?? 'No se pudo exportar el registro de tickets.'),
      });
  }

  trackDay(_: number, day: TicketDayGroup): string {
    return day.label;
  }

  trackItem(_: number, item: TicketLogItem): string {
    return item.id;
  }

  /** Por defecto: del 1 del mes actual a hoy (acota la lista a ~1 mes). */
  private resetDates(): void {
    const now = new Date();
    this.fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    this.toDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  private currentFilters(): TicketLogFilters {
    const f: TicketLogFilters = {};
    if (this.filters.source) f.source = this.filters.source;
    if (this.filters.clientId) f.clientId = this.filters.clientId;
    if (this.filters.trigger) f.trigger = this.filters.trigger;
    if (this.filters.userId) f.userId = this.filters.userId;
    if (this.fromDate) f.from = toIsoDate(this.fromDate);
    if (this.toDate) f.to = toIsoDate(this.toDate);
    return f;
  }
}

/** YYYY-MM-DD en hora local (lo que el usuario eligió en el calendario). */
function toIsoDate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

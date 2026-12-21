import { Component, DestroyRef, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import {
  AUDIT_ACTIONS,
  AUDIT_RESULTS,
  AuditFilters,
  AuditLogItem,
  AuditSummary,
  SuspiciousIp,
} from '../../../../core/models/audit.models';
import { User } from '../../../../core/models/user.models';
import { AuditLogsService } from '../../../../core/services/audit-logs.service';
import { UsersService } from '../../../../core/services/users.service';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { ToastService } from '../../../../shared/components/toast/toast.service';
import { auditActionLabel, auditResultLabel, auditResultState } from '../../../../shared/utils/audit-labels';

const PAGE_SIZE = 50;

@Component({
    selector: 'app-audit-access',
    templateUrl: './audit-access.component.html',
    styleUrl: './audit-access.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AuditAccessComponent implements OnInit {
  private readonly auditLogs = inject(AuditLogsService);
  private readonly usersService = inject(UsersService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly actions = AUDIT_ACTIONS;
  readonly results = AUDIT_RESULTS;
  readonly actionLabel = auditActionLabel;
  readonly resultLabel = auditResultLabel;
  readonly resultState = auditResultState;
  readonly purgeOptions = [3, 6, 12];

  items: AuditLogItem[] = [];
  total = 0;
  summary: AuditSummary | null = null;
  suspicious: SuspiciousIp[] = [];
  users: User[] = [];
  loading = false;

  filters: Pick<AuditFilters, 'userId' | 'action' | 'result'> = {};
  fromDate: Date | null = null;
  toDate: Date | null = null;
  page = 1;
  purgeMonths = 6;

  ngOnInit(): void {
    this.load();
    this.loadSuspicious();
    this.usersService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: u => (this.users = u), error: () => (this.users = []) });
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
    this.auditLogs
      .list(this.currentFilters(), this.page, PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => {
          this.items = res.items;
          this.total = res.total;
          this.summary = res.summary;
          this.loading = false;
        },
        error: err => {
          this.loading = false;
          this.toast.error(err.error?.message ?? 'No se pudo cargar la auditoría.');
        },
      });
  }

  loadSuspicious(): void {
    this.auditLogs
      .suspiciousIps()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: ips => (this.suspicious = ips), error: () => (this.suspicious = []) });
  }

  applyFilters(): void {
    this.page = 1;
    this.load();
  }

  clearFilters(): void {
    this.filters = {};
    this.fromDate = null;
    this.toDate = null;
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
    this.auditLogs
      .exportCsv(this.currentFilters())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a') as HTMLAnchorElement;
          a.href = url;
          a.download = `auditoria-${toIsoDate(new Date())}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: err => this.toast.error(err.error?.message ?? 'No se pudo exportar la auditoría.'),
      });
  }

  purge(): void {
    const before = new Date();
    before.setMonth(before.getMonth() - this.purgeMonths);
    const beforeIso = toIsoDate(before);

    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Purgar auditoría',
          message: `Se eliminan todos los registros anteriores al ${before.toLocaleDateString('es-AR')} (más de ${this.purgeMonths} meses). La purga queda registrada.`,
          confirmLabel: 'Purgar',
          intent: 'crit',
        },
        panelClass: 'dlg-sm',
        maxWidth: '92vw',
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(confirmed => {
        if (!confirmed) return;
        this.auditLogs
          .purge(beforeIso)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: res => {
              this.toast.ok(`${res.deleted} registros eliminados`);
              this.applyFilters();
            },
            error: err => this.toast.error(err.error?.message ?? 'No se pudo purgar la auditoría.'),
          });
      });
  }

  trackItem(_: number, item: AuditLogItem): string {
    return item.id;
  }

  private currentFilters(): AuditFilters {
    const f: AuditFilters = {};
    if (this.filters.userId) f.userId = this.filters.userId;
    if (this.filters.action) f.action = this.filters.action;
    if (this.filters.result) f.result = this.filters.result;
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

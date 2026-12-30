import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { filter, finalize, Observable, switchMap, tap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SchedulesService } from '../../../core/services/schedules.service';
import { ConfirmDialogComponent, ConfirmDialogData } from '../confirm-dialog/confirm-dialog.component';
import { ToastService } from '../toast/toast.service';

/**
 * Repetir pruebas del ciclo del mes en curso. Solo desarrollo: no aparece en el build de producción
 * ni si el backend no lo habilita (NODE_ENV=development y ALLOW_TASK_RESET=true; si no, responde 404).
 */
@Component({
    selector: 'app-cycle-dev-tools',
    templateUrl: './cycle-dev-tools.component.html',
    styleUrl: './cycle-dev-tools.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CycleDevToolsComponent implements OnInit {
  @Input() disabled = false;
  @Output() changed = new EventEmitter<void>();

  readonly monthName = new Date().toLocaleDateString('es-AR', { month: 'long' });
  devBuild = !environment.production;
  available = false;
  busy = false;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly schedulesService: SchedulesService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    if (!this.devBuild) return;
    this.schedulesService.getDevToolsAvailable()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: r => { this.available = r.available; }, error: () => { /* no habilitado */ } });
  }

  reset(): void {
    this.run(
      {
        title: 'Limpiar ciclo', confirmLabel: 'Limpiar', intent: 'crit',
        message: 'Se borran las tareas de mantenimiento del mes en curso y del anterior con sus controles, desvíos e historial. '
          + 'Los vencimientos quedan. Los tickets de Odoo no se tocan.',
      },
      () => this.schedulesService.devResetCycle(),
      n => `Ciclo limpio · ${n} tareas borradas`,
    );
  }

  moveToPreviousMonth(): void {
    this.run(
      {
        title: 'Simular cambio de mes', confirmLabel: 'Simular', intent: 'warn',
        message: 'Las tareas de mantenimiento del mes en curso pasan al mes anterior. '
          + 'Al generar, las que estén abiertas se cierran como No realizado, también en Odoo.',
      },
      () => this.schedulesService.devMoveCycleToPreviousMonth(),
      n => `${n} tareas pasadas al mes anterior. Tocá Generar ${this.monthName} para cerrarlas`,
    );
  }

  private run(data: ConfirmDialogData, action: () => Observable<{ tasks: number }>, okMessage: (tasks: number) => string): void {
    this.dialog.open(ConfirmDialogComponent, { data, panelClass: 'dlg-sm', maxWidth: '92vw' }).afterClosed().pipe(
      filter(confirmed => !!confirmed),
      tap(() => { this.busy = true; }),
      switchMap(action),
      finalize(() => { this.busy = false; }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ tasks }) => {
        this.toast.ok(okMessage(tasks));
        this.changed.emit();
      },
      error: (err: { error?: { message?: string } }) => this.toast.error(err?.error?.message ?? 'No se pudo completar la acción'),
    });
  }
}

import { Component, DestroyRef, EventEmitter, inject, Input, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SchedulesService } from '../../../core/services/schedules.service';
import {
  ClientSchedule, GenerationResult, MonthlyPreview, MonthlyPreviewClient,
} from '../../../core/models/schedule.models';
import { typeLabelLong } from '../../utils/task-labels';
import { ToastService } from '../toast/toast.service';

const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                     'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/**
 * Ciclo de mantenimientos del mes en curso: estado, bloqueos y botón Generar.
 * `card` (Admin → Mantenimientos → Planificación) siempre visible; `banner` (/tasks) solo si falta generar.
 */
@Component({
    selector: 'app-cycle-generation',
    templateUrl: './cycle-generation.component.html',
    styleUrl: './cycle-generation.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CycleGenerationComponent implements OnInit {
  @Input() variant: 'card' | 'banner' = 'card';
  /** ADMIN: links a Admin → Mantenimientos (tipos de tarea / planificación). */
  @Input() canConfigure = false;
  @Output() generated = new EventEmitter<GenerationResult>();

  readonly year = new Date().getFullYear();
  readonly month = new Date().getMonth() + 1;
  preview: MonthlyPreview | null = null;
  generating = false;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly schedulesService: SchedulesService,
    private readonly toast: ToastService,
  ) {}

  get monthName(): string { return MONTH_NAMES[this.month - 1]; }
  get prevMonthName(): string { return MONTH_NAMES[(this.month + 10) % 12]; }
  get isEvenGroup(): boolean { return this.preview?.group === 'BIMONTHLY_EVEN'; }
  get groupLabel(): string { return this.isEvenGroup ? 'Grupo A · Par' : 'Grupo B · Impar'; }

  get taskTypesWithoutTagsLabels(): string[] {
    return (this.preview?.taskTypesWithoutTags ?? []).map(typeLabelLong);
  }

  get canGenerate(): boolean {
    const p = this.preview;
    return !!p && !p.wasGenerated && !this.generating
      && p.clients.length > 0
      && p.clientsWithoutTechnician === 0
      && p.taskTypesWithoutTags.length === 0;
  }

  get visible(): boolean {
    return !!this.preview && (this.variant === 'card' || !this.preview.wasGenerated);
  }

  ngOnInit(): void {
    this.loadPreview();
    this.schedulesService.scheduleUpdated$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(updated => this.applyScheduleUpdate(updated));
  }

  generate(): void {
    this.generating = true;
    this.schedulesService.generateMonth(this.year, this.month).subscribe({
      next: result => {
        this.generating = false;
        this.toast.ok(`${this.monthName} generado · ${result.tasksCreated} tareas creadas`);
        this.generated.emit(result);
        this.loadPreview();
      },
      error: (err: { error?: { message?: string } }) => {
        this.generating = false;
        this.toast.error(err?.error?.message ?? 'Error al generar las tareas del mes');
      },
    });
  }

  private loadPreview(): void {
    this.schedulesService.getMonthlyPreview(this.year, this.month)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: p => { this.preview = p; } });
  }

  /** Refleja un cambio de grupo/técnico guardado en la planificación, sin recargar desde la API. */
  private applyScheduleUpdate(updated: ClientSchedule): void {
    if (!this.preview) return;
    const idx = this.preview.clients.findIndex(c => c.clientId === updated.clientId);
    const inGroup = updated.isActive && updated.scheduleGroup === this.preview.group;

    let clients: MonthlyPreviewClient[];
    if (!inGroup) {
      if (idx === -1) return;
      clients = this.preview.clients.filter(c => c.clientId !== updated.clientId);
    } else {
      const entry: MonthlyPreviewClient = {
        clientId: updated.clientId,
        clientName: updated.client.name,
        technicianId: updated.technicianId,
        technicianName: updated.technician?.user?.name ?? null,
      };
      clients = idx !== -1
        ? this.preview.clients.map((c, i) => (i === idx ? entry : c))
        : [...this.preview.clients, entry];
    }
    this.preview = { ...this.preview, clients, clientsWithoutTechnician: clients.filter(c => !c.technicianId).length };
  }
}

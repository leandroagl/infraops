import { Component, DestroyRef, EventEmitter, inject, Input, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, exhaustMap, takeWhile, timer } from 'rxjs';
import { SchedulesService } from '../../../core/services/schedules.service';
import {
  ClientSchedule, GenerationIssue, GenerationStatus, MonthlyPreview, MonthlyPreviewClient, VeeamGaps,
} from '../../../core/models/schedule.models';
import { typeLabelLong } from '../../utils/task-labels';
import { ToastService } from '../toast/toast.service';

const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                     'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const POLL_MS = 2000;

/**
 * Ciclo de mantenimientos del mes en curso: estado, bloqueos y botón Generar / Completar.
 * La generación corre en segundo plano en el backend: acá se consulta el avance, aunque se recargue la página.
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
  @Output() generated = new EventEmitter<GenerationStatus>();
  /** Solo desarrollo: se limpió el ciclo o se simuló el cambio de mes. */
  @Output() cycleReset = new EventEmitter<void>();

  readonly year = new Date().getFullYear();
  readonly month = new Date().getMonth() + 1;
  preview: MonthlyPreview | null = null;
  status: GenerationStatus | null = null;
  veeamGaps: VeeamGaps | null = null;
  private starting = false;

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
    return !!p && !this.generating
      && p.clients.length > 0
      && p.clientsWithoutTechnician === 0
      && p.taskTypesWithoutTags.length === 0;
  }

  get visible(): boolean {
    return !!this.preview
      && (this.variant === 'card' || !this.preview.wasGenerated || this.generating || this.issues.length > 0);
  }

  get generating(): boolean { return this.starting || !!this.status?.running; }

  get issues(): GenerationIssue[] { return this.generating ? [] : this.status?.issues ?? []; }

  get progressLabel(): string {
    const s = this.status;
    if (!s || s.total === 0) return `Cerrando ${this.prevMonthName.toLowerCase()}…`;
    return `${s.processed} de ${s.total}`;
  }

  get buttonLabel(): string {
    if (this.generating) return 'Generando…';
    return this.preview?.wasGenerated ? 'Completar ciclo' : `Generar ${this.monthName.toLowerCase()}`;
  }

  issueLabel(issue: GenerationIssue): string {
    return issue.taskType ? `${issue.clientName} · ${typeLabelLong(issue.taskType)}` : issue.clientName;
  }

  get veeamGapNames(): string { return (this.veeamGaps?.clients ?? []).map(c => c.clientName).join(', '); }

  ngOnInit(): void {
    this.loadPreview();
    this.loadStatus();
    this.loadVeeamGaps();
    this.schedulesService.scheduleUpdated$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(updated => this.applyScheduleUpdate(updated));
  }

  generate(): void {
    this.starting = true;
    this.schedulesService.startGeneration(this.year, this.month).subscribe({
      next: status => {
        this.starting = false;
        this.status = status;
        if (status.running) this.pollStatus();
        else this.onFinished(status);
      },
      error: (err: { error?: { message?: string } }) => {
        this.starting = false;
        this.toast.error(err?.error?.message ?? 'Error al generar las tareas del mes');
      },
    });
  }

  onCycleReset(): void {
    this.status = null;
    this.loadPreview();
    this.cycleReset.emit();
  }

  /** Retoma el seguimiento si ya había una generación de este mes en curso. */
  private loadStatus(): void {
    this.schedulesService.getGenerationStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: status => {
          if (status?.year !== this.year || status.month !== this.month) return;
          this.status = status;
          if (status.running) this.pollStatus();
        },
        error: () => { /* sin estado: se puede generar igual */ },
      });
  }

  private pollStatus(): void {
    timer(POLL_MS, POLL_MS).pipe(
      // Un corte puntual no detiene el seguimiento: se reintenta en la próxima vuelta.
      exhaustMap(() => this.schedulesService.getGenerationStatus().pipe(catchError(() => EMPTY))),
      takeWhile(status => !!status?.running, true),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(status => {
      this.status = status;
      if (!status) {
        this.toast.error('El servidor se reinició durante la generación. Usá "Completar ciclo" para crear lo que falta.');
        this.loadPreview();
      } else if (!status.running) {
        this.onFinished(status);
      }
    });
  }

  private onFinished(status: GenerationStatus): void {
    const created = `${status.tasksCreated} ${status.tasksCreated === 1 ? 'tarea creada' : 'tareas creadas'}`;
    if (status.error) {
      this.toast.error(`La generación se cortó (${created}): ${status.error}`);
    } else if (status.issues.length > 0) {
      this.toast.warn(`${this.monthName}: ${created}, ${status.issues.length} con problemas`);
    } else {
      this.toast.ok(`${this.monthName} generado · ${created}`);
    }
    this.generated.emit(status);
    this.loadPreview();
  }

  private loadVeeamGaps(): void {
    this.schedulesService.getVeeamGaps(this.month)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: gaps => { this.veeamGaps = gaps; }, error: () => { /* aviso opcional */ } });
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

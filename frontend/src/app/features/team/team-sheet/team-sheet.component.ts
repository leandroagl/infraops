import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { Observable, Subscription, of, switchMap } from 'rxjs';
import { SheetDoc, SheetTask, TeamSheet, TeamSheetSummary, TeamTechnician } from '../../../core/models/team.models';
import { TeamService } from '../../../core/services/team.service';
import { expandCollapse } from '../../../shared/animations/motion';
import { DocGapGroup, docGapGroups } from '../../../shared/utils/doc-gaps';
import { MONTH_NAMES } from '../../../shared/utils/month-names';
import { expirationTypeLabel, typeBadge, typeLabel } from '../../../shared/utils/task-labels';

/** La ficha empieza en enero de 2027 (mismo límite que el backend): antes no se guardaba lo que faltaba al empezar. */
const FIRST_MONTH = { year: 2027, month: 1 };

type SectionId = 'notDocumented' | 'unchecked' | 'notDone' | 'documented';

interface EvidenceCard {
  key: string;
  task: SheetTask;
  /** Resumen visible con la card cerrada: "3 datos · Sin motivo cargado". */
  summary: string;
  gaps: DocGapGroup[];
  progress: string | null;
  reason: string | null;
}

interface EvidenceSection { id: SectionId; title: string; cards: EvidenceCard[] }

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const monthIndex = (p: { year: number; month: number }): number => p.year * 12 + p.month;

@Component({
    selector: 'app-team-sheet',
    templateUrl: './team-sheet.component.html',
    styleUrl: './team-sheet.component.scss',
    animations: [expandCollapse],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TeamSheetComponent implements OnInit, OnDestroy {
  private readonly lastMonth = TeamSheetComponent.currentMonth();
  period = { ...this.lastMonth };

  technicians: TeamTechnician[] = [];
  selectedId: string | null = null;
  sheet: TeamSheet | null = null;
  sections: EvidenceSection[] = [];
  open: Record<SectionId, boolean> = { notDocumented: true, unchecked: true, notDone: true, documented: false };
  loading = false;
  error = false;

  readonly typeBadge = typeBadge;
  private request?: Subscription;

  constructor(private readonly team: TeamService) {}

  ngOnInit(): void { this.load(); }

  ngOnDestroy(): void { this.request?.unsubscribe(); }

  get monthLabel(): string { return `${MONTH_NAMES[this.period.month - 1]} ${this.period.year}`; }
  get canGoBack(): boolean { return monthIndex(this.period) > monthIndex(FIRST_MONTH); }
  get canGoForward(): boolean { return monthIndex(this.period) < monthIndex(this.lastMonth); }

  navigateMonth(delta: 1 | -1): void {
    if (delta === 1 ? !this.canGoForward : !this.canGoBack) return;
    const date = new Date(this.period.year, this.period.month - 1 + delta, 1);
    this.period = { year: date.getFullYear(), month: date.getMonth() + 1 };
    this.load();
  }

  /** Técnicos del mes y ficha del elegido: lo conserva si sigue en la lista; si no, el primero. */
  load(): void {
    const { year, month } = this.period;
    this.run(this.team.technicians(year, month).pipe(
      switchMap((technicians) => {
        this.technicians = technicians;
        this.selectedId = (technicians.find(t => t.id === this.selectedId) ?? technicians[0])?.id ?? null;
        return this.selectedId ? this.team.sheet(this.selectedId, year, month) : of(null);
      }),
    ));
  }

  select(id: string): void {
    if (id === this.selectedId && !this.error) return;
    this.selectedId = id;
    this.run(this.team.sheet(id, this.period.year, this.period.month));
  }

  // Un solo pedido vivo: la respuesta de otro mes u otro técnico no pisa a la actual.
  private run(source: Observable<TeamSheet | null>): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = false;
    this.sheet = null;
    this.sections = [];
    this.request = source.subscribe({
      next: (sheet) => {
        this.sheet = sheet;
        this.sections = sheet ? this.buildSections(sheet) : [];
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.error = true;
      },
    });
  }

  // ── Resumen: pregunta → respuesta ──────────────────────────

  hadAnswer(s: TeamSheetSummary): string {
    if (s.docControls === 0) return 'Sin controles con ficha';
    if (s.had > 0) return `Sí, en ${s.had} de ${s.docControls} controles`;
    // Sin saber qué faltaba al empezar no se puede afirmar que no había.
    return s.unknownStart === s.docControls ? 'Sin dato' : 'No';
  }

  hadNotes(s: TeamSheetSummary): string {
    return [
      s.unknownStart > 0 ? `${plural(s.unknownStart, 'control', 'controles')} sin dato de inicio` : '',
      s.unverified > 0 ? `${s.unverified} sin verificar` : '',
    ].filter(Boolean).join(' · ');
  }

  documentedAnswer(s: TeamSheetSummary): string {
    if (s.notDocumented === 0) return 'Sí, todo';
    return s.documented > 0 ? `En ${s.documented} sí, en ${s.notDocumented} no` : 'No';
  }

  pendingNote(s: TeamSheetSummary): string {
    return s.pendingItems > 0 ? plural(s.pendingItems, 'dato pendiente', 'datos pendientes') : '';
  }

  closedNotes(s: TeamSheetSummary): string {
    return [
      s.notDone > 0 ? plural(s.notDone, 'no realizada', 'no realizadas') : '',
      s.open > 0 ? `${s.open} sin cerrar` : '',
    ].filter(Boolean).join(' · ');
  }

  uncheckedAnswer(s: TeamSheetSummary): string {
    return s.unchecked > 0 ? plural(s.unchecked, 'equipo', 'equipos') : 'No';
  }

  isOpen(id: SectionId): boolean { return this.open[id]; }
  toggle(id: SectionId): void { this.open[id] = !this.open[id]; }

  // ── Evidencia ──────────────────────────────────────────────

  taskLabel(task: SheetTask): string {
    return task.type === 'EXPIRATION_CONTROL' ? expirationTypeLabel(task.expirationType) : typeLabel(task.type);
  }

  completedLabel(doc: SheetDoc): string {
    return plural(doc.completed ?? 0, 'dato completado', 'datos completados');
  }

  private buildSections(sheet: TeamSheet): EvidenceSection[] {
    const card = (task: SheetTask, reason: string | null, detail: string, extra: Partial<EvidenceCard> = {}): EvidenceCard => ({
      key: task.taskId,
      task,
      summary: [detail, reason ? '' : 'Sin motivo cargado'].filter(Boolean).join(' · '),
      gaps: [],
      progress: null,
      reason,
      ...extra,
    });
    const sections: EvidenceSection[] = [
      {
        id: 'notDocumented',
        title: `Había y no se documentó (${sheet.notDocumented.length})`,
        cards: sheet.notDocumented.map(d => card(d, d.reason, plural(d.pending, 'dato', 'datos'), {
          gaps: docGapGroups(d),
          progress: d.completed ? `Completó ${d.completed} de ${d.completed + d.pending} datos` : null,
        })),
      },
      {
        id: 'unchecked',
        title: `No se pudo controlar (${sheet.unchecked.length})`,
        cards: sheet.unchecked.map((u, i) => card(u, u.reason, u.equipment, { key: `${u.taskId}:${i}` })),
      },
      {
        id: 'notDone',
        title: `Tareas no realizadas (${sheet.notDone.length})`,
        cards: sheet.notDone.map(n => card(n, n.reason, '')),
      },
    ];
    return sections.filter(s => s.cards.length > 0);
  }

  /** Mes actual, o enero de 2027 si todavía no llegó. */
  private static currentMonth(): { year: number; month: number } {
    const now = new Date();
    const current = { year: now.getFullYear(), month: now.getMonth() + 1 };
    return monthIndex(current) < monthIndex(FIRST_MONTH) ? { ...FIRST_MONTH } : current;
  }
}

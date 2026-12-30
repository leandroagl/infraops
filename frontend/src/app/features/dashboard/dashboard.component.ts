import { Component, OnInit, OnDestroy, ElementRef, ViewChild, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from './dashboard.service';
import { DashboardStats, DashboardHoursClient } from './dashboard.models';
import { hoursZone, HoursZone } from '../../core/models/client.models';

@Component({
    selector: 'app-dashboard',
    templateUrl: './dashboard.component.html',
    styleUrls: ['./dashboard.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class DashboardComponent implements OnInit, OnDestroy {
  stats: DashboardStats | null = null;
  error = false;
  // 401 en modo pantalla: el interceptor no expulsa al login, avisamos sobre los últimos datos
  sessionExpired = false;
  clockTime = '';
  clockDate = '';
  isFullscreen = false;

  @ViewChild('dashboardShell') private readonly dashboardShell?: ElementRef<HTMLElement>;

  private refreshIntervalId?: ReturnType<typeof setInterval>;
  private clockIntervalId?: ReturnType<typeof setInterval>;
  private loadSubscription?: Subscription;

  constructor(
    private readonly dashboardService: DashboardService,
    private readonly auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.loadStats();
    this.updateClock();
    this.refreshIntervalId = setInterval(() => this.loadStats(), 60_000);
    this.clockIntervalId = setInterval(() => this.updateClock(), 1_000);
  }

  ngOnDestroy(): void {
    this.loadSubscription?.unsubscribe();
    clearInterval(this.refreshIntervalId);
    clearInterval(this.clockIntervalId);
  }

  loadStats(): void {
    this.loadSubscription?.unsubscribe();
    this.loadSubscription = this.dashboardService.getStats().subscribe({
      next: data => { this.stats = data; this.error = false; this.sessionExpired = false; },
      // TV siempre encendida: ante un error transitorio mantenemos el último dato en pantalla.
      error: (err: unknown) => {
        this.error = true;
        this.sessionExpired = err instanceof HttpErrorResponse && err.status === 401;
      },
    });
  }

  reLogin(): void {
    this.auth.logout();
  }

  // Pantalla completa "kiosco": al pedir fullscreen sobre el contenedor del dashboard,
  // el browser lo muestra ocupando toda la pantalla y tapa el sidebar y el navbar del shell,
  // sin necesidad de coordinar estado con el ShellComponent. ESC sale de forma nativa.
  toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      this.dashboardShell?.nativeElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen = !!document.fullscreenElement;
  }

  updateClock(): void {
    const now = new Date();
    this.clockTime = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    this.clockDate = now.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  // % de consumo real, sin tope — igual que el módulo de clientes: puede superar 100% (excedente).
  getHoursPct(consumed: number, contracted: number): number {
    return contracted > 0 ? Math.round((consumed / contracted) * 100) : 0;
  }

  // Ancho de barra: el % topado a 100 para no desbordar el track (el color/% sí reflejan el excedente).
  getHoursWidth(consumed: number, contracted: number): number {
    return Math.min(100, this.getHoursPct(consumed, contracted));
  }

  // Misma regla que Clientes: lo usado contra lo esperado al día del mes (el dashboard siempre muestra el mes en curso).
  getHoursState(consumed: number, contracted: number): HoursZone {
    const today = new Date();
    return hoursZone({ delivered: consumed, contracted }, { year: today.getFullYear(), month: today.getMonth() + 1 }, today);
  }

  getHoursColor(consumed: number, contracted: number): string {
    const state = this.getHoursState(consumed, contracted);
    return `var(--${state === 'low' ? 'accent' : state})`;
  }

  getClientPct(c: DashboardHoursClient): number {
    return this.getHoursPct(c.consumed, c.contracted);
  }

  getClientWidth(c: DashboardHoursClient): number {
    return Math.min(100, this.getClientPct(c));
  }

  // Barras de consumo por cliente ordenadas de mayor a menor % de abono consumido.
  sortedTopClients(): DashboardHoursClient[] {
    return [...(this.stats?.hours.topClients ?? [])].sort(
      (a, b) => this.getClientPct(b) - this.getClientPct(a),
    );
  }

  // La card muestra ~8 clientes; el resto queda en el scroll y se indica con "+N más".
  readonly visibleClientsLimit = 8;

  hiddenClientsCount(): number {
    return Math.max(0, (this.stats?.hours.topClients.length ?? 0) - this.visibleClientsLimit);
  }

  getSlaColor(pct: number): string {
    if (pct >= 90) return 'ok';
    if (pct >= 75) return 'warn';
    return 'crit';
  }

  getOverdueCountColor(count: number): string {
    if (count === 0) return 'ok';
    if (count <= 2) return 'warn';
    return 'crit';
  }

  getLastRefreshedLabel(iso: string): string {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 1) return 'justo ahora';
    if (mins === 1) return 'hace 1 min';
    return `hace ${mins} min`;
  }

  readonly maxVisibleTickets = 5;

  getMaxOverdueCount(): number {
    const counts = (this.stats?.overdueByTechnician ?? [])
      .flatMap(t => [t.firstResponseTickets.length, t.resolutionTickets.length]);
    return Math.max(1, ...counts);
  }

  visibleTickets(ids: number[]): number[] {
    return ids.slice(0, this.maxVisibleTickets);
  }

  hiddenTicketsCount(ids: number[]): number {
    return Math.max(0, ids.length - this.maxVisibleTickets);
  }

  getCurrentMonthLabel(): string {
    return new Date().toLocaleDateString('es-AR', { month: 'long' });
  }

  private readonly waitingStageRe = /espera|wait/i;

  activeStages(): Array<{ name: string; count: number }> {
    return (this.stats?.openByStage.stages ?? []).filter(s => !this.waitingStageRe.test(s.name));
  }

  waitingStages(): Array<{ name: string; count: number }> {
    return (this.stats?.openByStage.stages ?? []).filter(s => this.waitingStageRe.test(s.name));
  }

  getMaxStageCount(): number {
    const counts = (this.stats?.openByStage.stages ?? []).map(s => s.count);
    return Math.max(1, ...counts);
  }

  getStageBarPct(count: number): number {
    return Math.round((count / this.getMaxStageCount()) * 100);
  }

  getSatColor(pct: number | null): string {
    if (pct === null) return '';
    if (pct >= 75) return 'ok';
    if (pct >= 50) return 'warn';
    return 'crit';
  }

  private readonly waitingPalette = ['var(--purple)', 'var(--warn)', 'var(--srv)', 'var(--neutral)'];

  waitingColor(index: number): string {
    return this.waitingPalette[index % this.waitingPalette.length];
  }
}

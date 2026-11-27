import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { DashboardService } from './dashboard.service';
import { DashboardStats, DashboardHoursClient } from './dashboard.models';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit, OnDestroy {
  stats: DashboardStats | null = null;
  error = false;
  clockTime = '';
  clockDate = '';

  private refreshIntervalId?: ReturnType<typeof setInterval>;
  private clockIntervalId?: ReturnType<typeof setInterval>;
  private loadSubscription?: Subscription;

  constructor(private readonly dashboardService: DashboardService) {}

  ngOnInit(): void {
    this.loadStats();
    this.updateClock();
    this.refreshIntervalId = setInterval(() => this.loadStats(), 120_000);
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
      next: data => { this.stats = data; this.error = false; },
      error: () => { this.error = true; this.stats = null; },
    });
  }

  updateClock(): void {
    const now = new Date();
    this.clockTime = now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    this.clockDate = now.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  getHoursPct(consumed: number, contracted: number): number {
    return contracted > 0 ? Math.min(100, Math.round((consumed / contracted) * 100)) : 0;
  }

  getHoursBarColor(pct: number): string {
    if (pct < 70) return 'var(--accent)';
    if (pct < 90) return 'var(--warn)';
    return 'var(--crit)';
  }

  getClientPct(c: DashboardHoursClient): number {
    return c.contracted > 0 ? Math.min(100, Math.round((c.consumed / c.contracted) * 100)) : 0;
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
}

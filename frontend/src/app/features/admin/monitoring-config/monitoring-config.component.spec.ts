import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { formatDate } from '@angular/common';
import { of, throwError } from 'rxjs';
import { MonitoringConfigComponent } from './monitoring-config.component';
import { MonitoringService } from '../../../core/services/monitoring.service';
import type { AutoTicketSchedule } from '../../../core/models/monitoring.models';

const SCHEDULES: AutoTicketSchedule[] = [
  { source: 'BACKUP', label: 'diario 07:30', lastSyncedAt: null },
  { source: 'NETWORK', label: 'cada 10 min L–V 9–18', lastSyncedAt: '2026-12-23T13:10:00.000Z' },
  { source: 'EXPIRATION', label: 'diario 08:00', lastSyncedAt: null },
];

describe('Admin MonitoringConfigComponent', () => {
  let fixture: ComponentFixture<MonitoringConfigComponent>;
  let router: jasmine.SpyObj<Router>;
  const el = (): HTMLElement => fixture.nativeElement;

  let monitoring: jasmine.SpyObj<MonitoringService>;

  async function setup(tab: string | null, schedules$ = of(SCHEDULES)): Promise<void> {
    router = jasmine.createSpyObj('Router', ['navigate']);
    monitoring = jasmine.createSpyObj('MonitoringService', ['getAutoTicketSchedules']);
    monitoring.getAutoTicketSchedules.and.returnValue(schedules$);
    await TestBed.configureTestingModule({
      declarations: [MonitoringConfigComponent],
      imports: [NoopAnimationsModule, MatTabsModule],
      providers: [
        { provide: Router, useValue: router },
        { provide: MonitoringService, useValue: monitoring },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(tab ? { tab } : {}) } } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(MonitoringConfigComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const labels = (): string[] =>
    Array.from(el().querySelectorAll('.mdc-tab__text-label')).map(l => l.textContent!.trim());

  it('muestra cuándo corren los tickets automáticos y la última corrida de cada fuente', async () => {
    await setup(null);
    const line = el().querySelector('[data-testid="auto-schedules"]')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(line).toBe('Tickets automáticos · Backups diario 07:30 · Red cada 10 min L–V 9–18 · Vencimientos diario 08:00');
    const last = el().querySelector('[data-testid="auto-last-runs"]')?.textContent?.replace(/\s+/g, ' ').trim();
    const red = formatDate('2026-12-23T13:10:00.000Z', 'dd/MM HH:mm', 'en-US');
    expect(last).toBe(`Última corrida · Backups — · Red ${red} · Vencimientos —`);
  });

  it('si no se pueden leer los horarios no muestra la línea y las tabs siguen', async () => {
    await setup(null, throwError(() => new Error('500')));
    expect(el().querySelector('[data-testid="auto-schedules"]')).toBeNull();
    expect(labels().length).toBe(4);
  });

  it('muestra los tabs Backups, Red, PRTG y Vencimientos', async () => {
    await setup(null);
    expect(labels()).toEqual(['Backups', 'Red', 'PRTG', 'Vencimientos']);
    expect(fixture.componentInstance.selectedIndex).toBe(0);
  });

  it('?tab=red abre Red con las reglas de la fuente', async () => {
    await setup('red');
    expect(fixture.componentInstance.selectedIndex).toBe(1);
    expect(el().querySelector('app-source-rules[source="network"]')).not.toBeNull();
    expect(el().querySelector('app-alerts-config')).toBeNull();
  });

  it('?tab=prtg abre PRTG con las reglas de la fuente', async () => {
    await setup('prtg');
    expect(fixture.componentInstance.selectedIndex).toBe(2);
    expect(el().querySelector('app-source-rules[source="prtg"]')).not.toBeNull();
  });

  it('?tab=vencimientos abre Vencimientos', async () => {
    await setup('vencimientos');
    expect(fixture.componentInstance.selectedIndex).toBe(3);
    expect(el().querySelector('app-notifications-config')).not.toBeNull();
  });

  it('Backups muestra las reglas de la fuente', async () => {
    await setup('backups');
    expect(el().querySelector('app-source-rules[source="backup"]')).not.toBeNull();
    expect(el().querySelector('app-backup-ticket-route')).toBeNull();
  });

  it('cambiar de tab actualiza el query param', async () => {
    await setup(null);
    fixture.componentInstance.onTabChange(3);
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { tab: 'vencimientos' } }));
  });
});

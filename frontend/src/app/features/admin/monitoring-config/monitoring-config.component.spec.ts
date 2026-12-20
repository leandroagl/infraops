import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MonitoringConfigComponent } from './monitoring-config.component';

describe('Admin MonitoringConfigComponent', () => {
  let fixture: ComponentFixture<MonitoringConfigComponent>;
  let router: jasmine.SpyObj<Router>;
  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(tab: string | null): Promise<void> {
    router = jasmine.createSpyObj('Router', ['navigate']);
    await TestBed.configureTestingModule({
      declarations: [MonitoringConfigComponent],
      imports: [NoopAnimationsModule, MatTabsModule],
      providers: [
        { provide: Router, useValue: router },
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

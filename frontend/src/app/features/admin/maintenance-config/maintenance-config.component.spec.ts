import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { MatTabsModule } from '@angular/material/tabs';
import { MaintenanceConfigComponent } from './maintenance-config.component';

describe('Admin MaintenanceConfigComponent', () => {
  let fixture: ComponentFixture<MaintenanceConfigComponent>;
  let router: jasmine.SpyObj<Router>;
  let queryParamMap$: BehaviorSubject<ParamMap>;
  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(tab: string | null): Promise<void> {
    router = jasmine.createSpyObj('Router', ['navigate']);
    queryParamMap$ = new BehaviorSubject(convertToParamMap(tab ? { tab } : {}));
    await TestBed.configureTestingModule({
      declarations: [MaintenanceConfigComponent],
      imports: [NoopAnimationsModule, MatTabsModule],
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: queryParamMap$.value }, queryParamMap: queryParamMap$ } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(MaintenanceConfigComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const labels = (): string[] =>
    Array.from(el().querySelectorAll('.mdc-tab__text-label')).map(l => l.textContent!.trim());

  it('muestra los tabs Planificación, Tipos de tarea y Reglas de desvío; abre en Planificación', async () => {
    await setup(null);
    expect(labels()).toEqual(['Planificación', 'Tipos de tarea', 'Reglas de desvío']);
    expect(fixture.componentInstance.selectedIndex).toBe(0);
    expect(el().querySelector('app-maintenance-planning')).not.toBeNull();
  });

  it('?tab=tipos abre Tipos de tarea', async () => {
    await setup('tipos');
    expect(fixture.componentInstance.selectedIndex).toBe(1);
    expect(el().querySelector('app-task-config')).not.toBeNull();
  });

  it('un cambio de ?tab= estando en la página cambia de tab (links internos)', async () => {
    await setup(null);
    queryParamMap$.next(convertToParamMap({ tab: 'tipos' }));
    expect(fixture.componentInstance.selectedIndex).toBe(1);
  });

  it('?tab=desvio abre Reglas de desvío', async () => {
    await setup('desvio');
    expect(fixture.componentInstance.selectedIndex).toBe(2);
    expect(el().querySelector('app-deviation-rules')).not.toBeNull();
    expect(el().querySelector('app-task-config')).toBeNull();
  });

  it('cambiar de tab actualiza el query param', async () => {
    await setup(null);
    fixture.componentInstance.onTabChange(2);
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { tab: 'desvio' } }));
  });
});

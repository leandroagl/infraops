import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MaintenanceConfigComponent } from './maintenance-config.component';

describe('Admin MaintenanceConfigComponent', () => {
  let fixture: ComponentFixture<MaintenanceConfigComponent>;
  let router: jasmine.SpyObj<Router>;
  const el = (): HTMLElement => fixture.nativeElement;

  async function setup(tab: string | null): Promise<void> {
    router = jasmine.createSpyObj('Router', ['navigate']);
    await TestBed.configureTestingModule({
      declarations: [MaintenanceConfigComponent],
      imports: [NoopAnimationsModule, MatTabsModule],
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(tab ? { tab } : {}) } } },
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

  it('muestra los tabs Tipos de tarea y Reglas de desvío', async () => {
    await setup(null);
    expect(labels()).toEqual(['Tipos de tarea', 'Reglas de desvío']);
    expect(fixture.componentInstance.selectedIndex).toBe(0);
    expect(el().querySelector('app-task-config')).not.toBeNull();
  });

  it('?tab=desvio abre Reglas de desvío', async () => {
    await setup('desvio');
    expect(fixture.componentInstance.selectedIndex).toBe(1);
    expect(el().querySelector('app-deviation-rules')).not.toBeNull();
    expect(el().querySelector('app-task-config')).toBeNull();
  });

  it('cambiar de tab actualiza el query param', async () => {
    await setup(null);
    fixture.componentInstance.onTabChange(1);
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { tab: 'desvio' } }));
  });
});

import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { AuditComponent } from './audit.component';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth.models';

@Component({
    selector: 'app-audit-access', template: 'accesos',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class StubAccessComponent {}

@Component({
    selector: 'app-ticket-log', template: 'tickets',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class StubTicketLogComponent {}

describe('AuditComponent (Admin → Auditoría)', () => {
  let fixture: ComponentFixture<AuditComponent>;
  let router: jasmine.SpyObj<Router>;

  const setup = async (role: UserRole, tab: string | null = null): Promise<void> => {
    router = jasmine.createSpyObj('Router', ['navigate']);
    await TestBed.configureTestingModule({
      declarations: [AuditComponent, StubAccessComponent, StubTicketLogComponent],
      imports: [NoopAnimationsModule, MatTabsModule],
      providers: [
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role }) } },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(tab ? { tab } : {}) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AuditComponent);
    fixture.detectChanges();
  };

  const tabLabels = (): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll('.mat-mdc-tab .mdc-tab__text-label'))
      .map(e => (e as HTMLElement).textContent!.trim());

  it('ADMIN ve las tabs Accesos y Tickets Odoo, y abre en Accesos', async () => {
    await setup('ADMIN');
    expect(tabLabels()).toEqual(['Accesos', 'Tickets Odoo']);
    expect(fixture.nativeElement.textContent).toContain('accesos');
  });

  it('ADMIN con ?tab=tickets abre en Tickets Odoo', async () => {
    await setup('ADMIN', 'tickets');
    expect(fixture.componentInstance.selectedIndex).toBe(1);
  });

  it('cambiar de tab escribe ?tab=', async () => {
    await setup('ADMIN');
    fixture.componentInstance.onTabChange(1);
    expect(router.navigate).toHaveBeenCalledWith(
      [], jasmine.objectContaining({ queryParams: { tab: 'tickets' }, replaceUrl: true }),
    );
  });

  for (const role of ['TL', 'COORDINATOR'] as UserRole[]) {
    it(`${role} solo ve Tickets Odoo (sin Accesos)`, async () => {
      await setup(role);
      expect(tabLabels()).toEqual(['Tickets Odoo']);
      expect(fixture.nativeElement.textContent).toContain('tickets');
      expect(fixture.nativeElement.textContent).not.toContain('accesos');
    });
  }
});

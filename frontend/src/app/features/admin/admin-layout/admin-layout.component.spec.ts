import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Router, Routes } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { AdminLayoutComponent } from './admin-layout.component';
import { adminRoutes } from '../admin-routing.module';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth.models';

@Component({
    template: '',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class StubPageComponent {}

/** Rutas reales del admin, con cada página reemplazada por un stub. */
function testRoutes(): Routes {
  const children = (adminRoutes[0].children ?? []).map(r =>
    r.component ? { ...r, component: StubPageComponent } : r,
  );
  return [{ path: 'admin', component: AdminLayoutComponent, children }];
}

describe('AdminLayoutComponent', () => {
  let fixture: ComponentFixture<AdminLayoutComponent>;
  let router: Router;
  let location: Location;
  let role: UserRole;

  beforeEach(async () => {
    role = 'ADMIN';
    await TestBed.configureTestingModule({
      declarations: [AdminLayoutComponent, StubPageComponent],
      imports: [RouterTestingModule.withRoutes(testRoutes()), NoopAnimationsModule],
      providers: [{ provide: AuthService, useValue: { getCurrentUser: () => ({ role }) } }],
    }).compileComponents();
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
  });

  it('expone 4 grupos en orden', () => {
    expect(fixture.componentInstance.groups.map(g => g.label))
      .toEqual(['Plataforma', 'Automatización', 'Por cliente', 'Acceso']);
  });

  it('cada ítem tiene la ruta esperada', () => {
    expect(fixture.componentInstance.groups.flatMap(g => g.items.map(i => i.path))).toEqual([
      '/admin/integraciones',
      '/admin/mantenimientos',
      '/admin/monitoreo',
      '/admin/resumen-sla',
      '/admin/backups',
      '/admin/sites-unifi',
      '/admin/prtg',
      '/admin/users',
      '/admin/auditoria',
    ]);
  });

  it('renderiza un label de sección por grupo', () => {
    expect(fixture.nativeElement.querySelectorAll('.admin-nav__group-label').length).toBe(4);
  });

  it('/admin redirige a /admin/integraciones', fakeAsync(() => {
    router.navigateByUrl('/admin');
    tick();
    expect(location.path()).toBe('/admin/integraciones');
  }));

  for (const [old, tab] of [['alertas', 'red'], ['red', 'red'], ['vencimientos', 'vencimientos']]) {
    it(`/admin/${old} redirige a /admin/monitoreo?tab=${tab}`, fakeAsync(() => {
      router.navigateByUrl(`/admin/${old}`);
      tick();
      expect(location.path()).toBe(`/admin/monitoreo?tab=${tab}`);
    }));
  }

  it('/admin/reglas-desvio redirige al tab de Mantenimientos', fakeAsync(() => {
    router.navigateByUrl('/admin/reglas-desvio');
    tick();
    expect(location.path()).toBe('/admin/mantenimientos?tab=desvio');
  }));

  it('Automatización lista Mantenimientos, Monitoreo y Resumen SLA (Reglas de desvío vive como tab)', () => {
    const auto = fixture.componentInstance.groups.find(g => g.label === 'Automatización')!;
    expect(auto.items.map(i => i.label)).toEqual(['Mantenimientos', 'Monitoreo', 'Resumen SLA']);
  });

  for (const r of ['TL', 'COORDINATOR'] as UserRole[]) {
    it(`${r} solo ve Auditoría en el sub-nav`, () => {
      role = r;
      const f = TestBed.createComponent(AdminLayoutComponent);
      f.detectChanges();
      expect(f.componentInstance.groups.map(g => g.label)).toEqual(['Acceso']);
      expect(f.componentInstance.groups[0].items.map(i => i.path)).toEqual(['/admin/auditoria']);
    });
  }

  it('marca activo el ítem de la ruta actual', fakeAsync(() => {
    router.navigateByUrl('/admin/sites-unifi');
    tick();
    fixture.detectChanges();
    const active = fixture.nativeElement.querySelectorAll('.admin-nav__item--active');
    expect(active.length).toBe(1);
    expect(active[0].textContent.trim()).toBe('Sites UniFi');
  }));
});

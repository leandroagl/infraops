import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Router, Routes } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { AdminLayoutComponent } from './admin-layout.component';
import { adminRoutes } from '../admin-routing.module';

@Component({ template: '' })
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AdminLayoutComponent, StubPageComponent],
      imports: [RouterTestingModule.withRoutes(testRoutes())],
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
      '/admin/reglas-desvio',
      '/admin/vencimientos',
      '/admin/alertas',
      '/admin/backups',
      '/admin/sites-unifi',
      '/admin/users',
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

  it('/admin/red redirige a /admin/alertas', fakeAsync(() => {
    router.navigateByUrl('/admin/red');
    tick();
    expect(location.path()).toBe('/admin/alertas');
  }));

  it('marca activo el ítem de la ruta actual', fakeAsync(() => {
    router.navigateByUrl('/admin/sites-unifi');
    tick();
    fixture.detectChanges();
    const active = fixture.nativeElement.querySelectorAll('.admin-nav__item--active');
    expect(active.length).toBe(1);
    expect(active[0].textContent.trim()).toBe('Sites UniFi');
  }));
});

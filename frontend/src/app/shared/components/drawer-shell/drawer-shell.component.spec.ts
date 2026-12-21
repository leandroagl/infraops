import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { DrawerShellComponent } from './drawer-shell.component';

@Component({
    template: `
    <app-drawer-shell [title]="title" [iconStyle]="iconStyle" (closed)="closed = closed + 1">
      <svg drawer-icon class="projected-icon"></svg>
      <ng-container ngProjectAs="[drawer-meta]"><span class="projected-meta">meta</span></ng-container>
      <div drawer-header class="projected-header">técnico</div>
      <div class="projected-body">cuerpo</div>
      <ng-container ngProjectAs="[drawer-footer]"><span class="projected-footer">acciones</span></ng-container>
    </app-drawer-shell>
  `,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  title = 'Acme';
  iconStyle: Record<string, string> = { color: 'red' };
  closed = 0;
}

describe('DrawerShellComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HostComponent, DrawerShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renderiza el header con ícono, cliente y cerrar en la fila superior', () => {
    const top = el().querySelector('.d-hdr .d-hdr__top') as HTMLElement;
    expect(top.querySelector('.d-icon .projected-icon')).not.toBeNull();
    expect(top.querySelector('.d-client')?.textContent?.trim()).toBe('Acme');
    expect(top.querySelector('.d-close')?.hasAttribute('mat-icon-button')).toBeTrue();
  });

  it('aplica el estilo del ícono', () => {
    expect((el().querySelector('.d-icon') as HTMLElement).style.color).toBe('red');
  });

  it('proyecta meta, header extra, body y footer en sus zonas', () => {
    expect(el().querySelector('.d-hdr .d-meta .projected-meta')).not.toBeNull();
    expect(el().querySelector('.d-hdr .projected-header')).not.toBeNull();
    expect(el().querySelector('.d-body .projected-body')).not.toBeNull();
    expect(el().querySelector('.d-footer .projected-footer')).not.toBeNull();
  });

  it('emite closed al click en cerrar', () => {
    (el().querySelector('[data-testid="close"]') as HTMLElement).click();
    expect(host.closed).toBe(1);
  });
});

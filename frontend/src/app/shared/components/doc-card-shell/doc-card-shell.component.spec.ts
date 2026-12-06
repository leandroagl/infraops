import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { DocCardShellComponent } from './doc-card-shell.component';

@Component({
  template: `
    <app-doc-card-shell
      [title]="title" [subtitle]="subtitle" [state]="state" [gapCount]="gapCount"
      [readOnlyBadge]="readOnlyBadge" [expanded]="expanded" [collapsible]="collapsible"
      (expandedChange)="changes.push($event)">
      <span badges class="extra-badge">Hyper-V</span>
      <div class="projected-body">cuerpo</div>
    </app-doc-card-shell>
  `,
})
class HostComponent {
  title = 'RT-01';
  subtitle: string | null = 'Mikrotik RB4011';
  state: 'ok' | 'warn' | 'err' | 'ha' = 'warn';
  gapCount: number | null = 3;
  readOnlyBadge = false;
  expanded = false;
  collapsible = true;
  changes: boolean[] = [];
}

describe('DocCardShellComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  const render = (o: Partial<HostComponent> = {}) => {
    Object.assign(host, o);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DocCardShellComponent, HostComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  it('muestra título, subtítulo y badges proyectados', () => {
    render();
    expect(text()).toContain('RT-01');
    expect(text()).toContain('Mikrotik RB4011');
    expect(el().querySelector('.extra-badge')).not.toBeNull();
  });

  it('gapCount 3 → "doc incompleta · 3"', () => {
    render({ gapCount: 3 });
    expect(text()).toContain('doc incompleta · 3');
    expect(text()).not.toContain('doc completa');
  });

  it('gapCount 0 → "doc completa"', () => {
    render({ gapCount: 0 });
    expect(text()).toContain('doc completa');
    expect(text()).not.toContain('doc incompleta');
  });

  it('gapCount null → sin chip', () => {
    render({ gapCount: null });
    expect(text()).not.toContain('doc completa');
    expect(text()).not.toContain('doc incompleta');
  });

  it('click en el botón emite expandedChange(true)', () => {
    render({ expanded: false });
    (el().querySelector('button.fi-toggle') as HTMLButtonElement).click();
    expect(host.changes).toEqual([true]);
  });

  it('expanded=false no renderiza el cuerpo; true sí', () => {
    render({ expanded: false });
    expect(el().querySelector('.projected-body')).toBeNull();
    render({ expanded: true });
    expect(el().querySelector('.projected-body')).not.toBeNull();
  });

  it('collapsible=false oculta el botón', () => {
    render({ collapsible: false });
    expect(el().querySelector('button.fi-toggle')).toBeNull();
  });

  it('readOnlyBadge muestra "Solo lectura"', () => {
    render({ readOnlyBadge: true });
    expect(text()).toContain('Solo lectura');
  });

  it('state aplica la clase de la card', () => {
    render({ state: 'ha' });
    expect(el().querySelector('.fi')!.classList).toContain('fi--ha');
    render({ state: 'ok' });
    expect(el().querySelector('.fi')!.classList).toContain('fi--ok');
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { HaPairChecksComponent } from './ha-pair-checks.component';

describe('HaPairChecksComponent', () => {
  let fixture: ComponentFixture<HaPairChecksComponent>;
  let component: HaPairChecksComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';

  const makeGroup = () => new FormGroup({
    vrrpRoles: new FormControl<string | null>(null),
    priority: new FormControl<string | null>(null),
    sameVersion: new FormControl<string | null>(null),
    syncScript: new FormControl<string | null>(null),
  });

  const clickOption = (itemIdx: number, label: string) => {
    const item = el().querySelectorAll('.ck-item')[itemIdx];
    const toggle = Array.from(item.querySelectorAll('mat-button-toggle'))
      .find(t => t.textContent?.trim() === label)!;
    (toggle.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HaPairChecksComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatButtonToggleModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HaPairChecksComponent);
    component = fixture.componentInstance;
    component.group = makeGroup();
    fixture.detectChanges();
  });

  it('muestra los cuatro controles con su "dónde mirar"', () => {
    expect(el().querySelectorAll('.ck-item').length).toBe(4);
    expect(text()).toContain('Roles VRRP correctos');
    expect(text()).toContain('Interfaces → VRRP');
  });

  it('elegir Problema en misma versión → recordatorio de ticket y valor en el form', () => {
    clickOption(2, 'Problema');
    expect(component.group.get('sameVersion')!.value).toBe('problem');
    expect(el().querySelectorAll('.ck-item')[2].textContent).toContain('ticket en Odoo');
  });

  it('OK no muestra recordatorio', () => {
    clickOption(0, 'OK');
    expect(text()).not.toContain('ticket en Odoo');
  });

  it('Sin script → aviso suave, sin recordatorio de ticket', () => {
    clickOption(3, 'Sin script');
    expect(text()).toContain('Sin script de sync todavía');
    expect(text()).not.toContain('ticket en Odoo');
  });

  it('solo lectura oculta las ayudas', () => {
    component.readOnly = true;
    fixture.detectChanges();
    expect(text()).not.toContain('Interfaces → VRRP');
  });
});

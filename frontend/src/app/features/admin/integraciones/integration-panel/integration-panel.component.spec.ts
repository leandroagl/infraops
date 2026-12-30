import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatExpansionPanelHarness } from '@angular/material/expansion/testing';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { IntegrationPanelComponent } from './integration-panel.component';
import { CardState, initCard } from '../integration-card-state';

@Component({
    template: `
    <app-integration-panel
      code="OD" iconClass="odoo" heading="Odoo" description="Gestión de tickets"
      [state]="state" [okLabel]="okLabel"
      (test)="tested = tested + 1" (save)="saved = saved + 1">
      <span class="projected">x</span>
      <span panelActions class="projected-action">accion</span>
    </app-integration-panel>
  `,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  state: CardState = initCard();
  okLabel = 'Conectado';
  tested = 0;
  saved = 0;
}

describe('IntegrationPanelComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let loader: HarnessLoader;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HostComponent, IntegrationPanelComponent],
      imports: [NoopAnimationsModule, MatExpansionModule, MatButtonModule, MatProgressSpinnerModule],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    loader = TestbedHarnessEnvironment.loader(fixture);
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  const badge = (): HTMLElement => el.querySelector('.status-badge') as HTMLElement;
  const setState = (patch: Partial<CardState>): void => {
    host.state = { ...host.state, ...patch };
    fixture.detectChanges();
  };

  it('muestra código, título y descripción en el header', () => {
    expect(el.querySelector('.card-icon')?.textContent?.trim()).toBe('OD');
    expect(el.querySelector('.card-icon')?.classList.contains('odoo')).toBe(true);
    expect(el.querySelector('.card-title')?.textContent?.trim()).toBe('Odoo');
    expect(el.querySelector('.card-desc')?.textContent?.trim()).toBe('Gestión de tickets');
  });

  it("badge: 'Sin probar' + .unk cuando connectionStatus es unknown", () => {
    expect(badge().textContent?.trim()).toBe('Sin probar');
    expect(badge().classList.contains('unk')).toBe(true);
  });

  it('badge: okLabel + .ok cuando es ok', () => {
    host.okLabel = 'Guardado';
    setState({ connectionStatus: 'ok' });
    expect(badge().textContent?.trim()).toBe('Guardado');
    expect(badge().classList.contains('ok')).toBe(true);
  });

  it("badge: 'Error' + .err cuando es error", () => {
    setState({ connectionStatus: 'error' });
    expect(badge().textContent?.trim()).toBe('Error');
    expect(badge().classList.contains('err')).toBe(true);
  });

  it('emite test y save al clickear los botones', async () => {
    await (await loader.getHarness(MatExpansionPanelHarness)).expand();
    await (await loader.getHarness(MatButtonHarness.with({ text: 'Probar conexión' }))).click();
    await (await loader.getHarness(MatButtonHarness.with({ text: 'Guardar' }))).click();
    expect(host.tested).toBe(1);
    expect(host.saved).toBe(1);
  });

  it('deshabilita ambos botones cuando testing o saving es true', async () => {
    setState({ testing: true });
    let buttons = await loader.getAllHarnesses(MatButtonHarness);
    for (const b of buttons) expect(await b.isDisabled()).toBe(true);
    setState({ testing: false, saving: true });
    buttons = await loader.getAllHarnesses(MatButtonHarness);
    for (const b of buttons) expect(await b.isDisabled()).toBe(true);
  });

  it('muestra última modificación con usuario cuando updatedAt existe', () => {
    setState({ updatedAt: new Date(2026, 8, 1, 10, 30), updatedBy: 'admin@ondra.com.ar' });
    expect(el.querySelector('.last-updated')?.textContent?.trim()).toBe('01/09/2026 10:30 · admin@ondra.com.ar');
  });

  it('proyecta el contenido dentro del panel', () => {
    expect(el.querySelector('.card-body .projected')).not.toBeNull();
  });

  it('proyecta las acciones extra [panelActions] en la barra de acciones, no en el body', () => {
    expect(el.querySelector('mat-action-row .projected-action')).not.toBeNull();
    expect(el.querySelector('.card-body .projected-action')).toBeNull();
  });

  it('título y descripción usan la misma fuente que los encabezados de tabla (font-ui, título 600)', () => {
    const title = getComputedStyle(el.querySelector('.card-title') as HTMLElement);
    const desc  = getComputedStyle(el.querySelector('.card-desc') as HTMLElement);
    expect(title.fontFamily).toContain('DM Sans');
    expect(title.fontFamily).toBe(desc.fontFamily);
    expect(title.fontWeight).toBe('600');
  });

  it('arranca colapsado', async () => {
    expect(await (await loader.getHarness(MatExpansionPanelHarness)).isExpanded()).toBe(false);
  });
});

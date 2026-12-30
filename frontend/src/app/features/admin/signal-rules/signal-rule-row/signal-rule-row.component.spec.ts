import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { of, throwError } from 'rxjs';
import { SignalRuleRowComponent } from './signal-rule-row.component';
import { SignalRuleView, SignalRulesApi } from '../signal-rules.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

function signal(overrides: Partial<SignalRuleView> = {}): SignalRuleView {
  return {
    key: 'maxUsedSpacePct', label: '% de espacio usado', valueType: 'number',
    phrase: { before: 'Espacio usado llega a', after: '% o más' }, enabled: true, thresholdNumber: 90,
    ticketTitle: null, ticketDescription: null, defaultTicketTitle: 't', defaultTicketDescription: 'd',
    overrides: [], ...overrides,
  };
}

describe('SignalRuleRowComponent', () => {
  let fixture: ComponentFixture<SignalRuleRowComponent>;
  let component: SignalRuleRowComponent;
  let api: jasmine.SpyObj<SignalRulesApi>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let toast: ToastService;
  let emitted: SignalRuleView[];

  async function setup(s = signal(), showAutoTicket = false): Promise<void> {
    api = jasmine.createSpyObj('SignalRulesApi', ['upsertRule', 'createOverride', 'updateOverride', 'removeOverride']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    await TestBed.configureTestingModule({
      declarations: [SignalRuleRowComponent],
      imports: [NoopAnimationsModule, MatDialogModule, MatSnackBarModule, MatSlideToggleModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule],
      providers: [{ provide: MatDialog, useValue: dialog }],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(SignalRuleRowComponent);
    component = fixture.componentInstance;
    component.signal = s;
    component.api = api;
    component.groupLabel = 'QNAP/NAS';
    component.showAutoTicket = showAutoTicket;
    emitted = [];
    component.signalChange.subscribe(v => emitted.push(v));
    toast = TestBed.inject(ToastService);
    spyOn(toast, 'error');
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;

  it('toggle llama upsertRule({enabled}) y emite el resultado', async () => {
    await setup();
    const res = signal({ enabled: false });
    api.upsertRule.and.returnValue(of(res));
    component.toggleEnabled(false);
    expect(api.upsertRule).toHaveBeenCalledWith('maxUsedSpacePct', { enabled: false });
    expect(emitted).toEqual([res]);
  });

  it('error en toggle revierte enabled, no emite y abre toast de error', async () => {
    await setup();
    api.upsertRule.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    component.toggleEnabled(false);
    expect(component.signal.enabled).toBe(true);
    expect(emitted.length).toBe(0);
    expect(toast.error).toHaveBeenCalled();
  });

  it('umbral "170" llama upsertRule({thresholdNumber: 170})', async () => {
    await setup();
    api.upsertRule.and.returnValue(of(signal({ thresholdNumber: 170 })));
    component.onThresholdChange({ value: '170' });
    expect(api.upsertRule).toHaveBeenCalledWith('maxUsedSpacePct', { thresholdNumber: 170 });
    expect(emitted[0].thresholdNumber).toBe(170);
  });

  it('umbral vacío no llama y restaura el input', async () => {
    await setup();
    const input = { value: '' };
    component.onThresholdChange(input);
    expect(api.upsertRule).not.toHaveBeenCalled();
    expect(input.value).toBe('90');
  });

  it('umbral igual al actual no llama', async () => {
    await setup();
    component.onThresholdChange({ value: '90' });
    expect(api.upsertRule).not.toHaveBeenCalled();
  });

  it('error al guardar umbral restaura el input y abre toast de error', async () => {
    await setup();
    const input = { value: '70' };
    api.upsertRule.and.returnValue(throwError(() => ({})));
    component.onThresholdChange(input);
    expect(input.value).toBe('90');
    expect(component.signal.thresholdNumber).toBe(90);
    expect(toast.error).toHaveBeenCalled();
  });

  it('showAutoTicket=false no muestra el toggle "Ticket automático"', async () => {
    await setup(signal(), false);
    expect(el().textContent).not.toContain('Ticket automático');
  });

  it('showAutoTicket=true muestra el toggle y guardarlo llama upsertRule({autoTicket})', async () => {
    await setup(signal({ autoTicket: false }), true);
    expect(el().textContent).toContain('Ticket automático');
    api.upsertRule.and.returnValue(of(signal({ autoTicket: true })));
    component.toggleAutoTicket(true);
    expect(api.upsertRule).toHaveBeenCalledWith('maxUsedSpacePct', { autoTicket: true });
    expect(emitted[0].autoTicket).toBe(true);
  });

  it('error en autoTicket revierte', async () => {
    await setup(signal({ autoTicket: false }), true);
    api.upsertRule.and.returnValue(throwError(() => ({})));
    component.toggleAutoTicket(true);
    expect(component.signal.autoTicket).toBe(false);
    expect(emitted.length).toBe(0);
  });

  it('toggleOverrides expande y colapsa', async () => {
    await setup();
    component.toggleOverrides();
    expect(component.overridesExpanded).toBe(true);
    component.toggleOverrides();
    expect(component.overridesExpanded).toBe(false);
  });

  it('onOverridesChange emite la señal con las nuevas excepciones', async () => {
    await setup();
    const list = [{ id: 'ov-1', clientId: 'c1', clientName: 'ACME', enabled: false, thresholdNumber: null }];
    component.onOverridesChange(list);
    expect(emitted[0].overrides).toEqual(list);
  });

  it('openTexts abre el diálogo con { signal, groupLabel, api, variables } y emite al guardar', async () => {
    await setup();
    const updated = signal({ ticketTitle: 'Nuevo' });
    dialog.open.and.returnValue({ afterClosed: () => of(updated) } as any);
    const before = component.signal;
    component.textVariables = ['{cliente}', '{señal}'];
    component.openTexts();
    const cfg = dialog.open.calls.mostRecent().args[1] as any;
    expect(cfg.data).toEqual({ signal: before, groupLabel: 'QNAP/NAS', api, variables: ['{cliente}', '{señal}'] });
    expect(emitted).toEqual([updated]);
  });

  it('openTexts cancelado no emite', async () => {
    await setup();
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
    component.openTexts();
    expect(emitted.length).toBe(0);
  });

  it('showOverrides=false oculta el botón de excepciones', async () => {
    await setup();
    expect(el().querySelector('.dr-exc-btn')).not.toBeNull();
    component.showOverrides = false;
    fixture.detectChanges();
    expect(el().querySelector('.dr-exc-btn')).toBeNull();
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { DeviationOverridesPanelComponent } from './deviation-overrides-panel.component';
import { DeviationRulesService } from '../../../../core/services/deviation-rules.service';
import { DeviationCatalogSignal, DeviationOverrideView } from '../../../../core/models/deviation-rule.models';
import { Client } from '../../../../core/models/client.models';

const OV: DeviationOverrideView = { id: 'ov-1', clientId: 'c1', clientName: 'ACME', enabled: true, thresholdNumber: 92 };

function signal(overrides: Partial<DeviationCatalogSignal> = {}): DeviationCatalogSignal {
  return {
    key: 'maxUsedSpacePct', label: '% de espacio usado', valueType: 'number', operator: 'gte',
    phrase: { before: 'Espacio usado llega a', after: '% o más' }, enabled: true, thresholdNumber: 90,
    ticketTitle: null, ticketDescription: null, defaultTicketTitle: 't', defaultTicketDescription: 'd',
    overrides: [OV], ...overrides,
  };
}

const CLIENTS = [
  { id: 'c1', name: 'ACME', isActive: true },
  { id: 'c2', name: 'Beta', isActive: true },
  { id: 'c3', name: 'Inactivo', isActive: false },
] as Client[];

describe('DeviationOverridesPanelComponent', () => {
  let fixture: ComponentFixture<DeviationOverridesPanelComponent>;
  let component: DeviationOverridesPanelComponent;
  let svc: jasmine.SpyObj<DeviationRulesService>;
  let emitted: DeviationOverrideView[][];

  async function setup(s = signal()): Promise<void> {
    svc = jasmine.createSpyObj('DeviationRulesService', ['createOverride', 'updateOverride', 'removeOverride']);
    await TestBed.configureTestingModule({
      declarations: [DeviationOverridesPanelComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatFormFieldModule, MatInputModule, MatSelectModule,
        MatSlideToggleModule, MatButtonModule, MatIconModule, MatSnackBarModule,
      ],
      providers: [{ provide: DeviationRulesService, useValue: svc }],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(DeviationOverridesPanelComponent);
    component = fixture.componentInstance;
    component.taskType = 'QNAP_MAINTENANCE';
    component.signal = s;
    component.clients = CLIENTS;
    emitted = [];
    component.overridesChange.subscribe(list => emitted.push(list));
    spyOn(TestBed.inject(MatSnackBar), 'open');
    fixture.detectChanges();
  }

  it('lista excepciones con clientName y umbral', async () => {
    await setup();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('ACME');
    expect(fixture.nativeElement.querySelectorAll('.ov-row').length).toBe(1);
  });

  it('muestra "no aplica" si enabled=false', async () => {
    await setup(signal({ overrides: [{ ...OV, enabled: false }] }));
    expect(fixture.nativeElement.textContent).toContain('no aplica');
  });

  it('el select de agregar excluye clientes que ya tienen excepción e inactivos', async () => {
    await setup();
    expect(component.availableClients.map(c => c.id)).toEqual(['c2']);
  });

  it('agregar llama createOverride y emite la lista con la nueva', async () => {
    await setup();
    const created = { id: 'ov-2', clientId: 'c2', clientName: 'Beta', enabled: true, thresholdNumber: 95 };
    svc.createOverride.and.returnValue(of(created));
    component.newClientId = 'c2';
    component.newThreshold = 95;
    component.add();
    expect(svc.createOverride).toHaveBeenCalledWith('QNAP_MAINTENANCE', 'maxUsedSpacePct', {
      clientId: 'c2', enabled: true, thresholdNumber: 95,
    });
    expect(emitted[0]).toEqual([OV, created]);
    expect(component.newClientId).toBeNull();
  });

  it('agregar con "no aplicar" envía enabled=false sin umbral', async () => {
    await setup();
    svc.createOverride.and.returnValue(of({ ...OV, id: 'ov-2', clientId: 'c2', enabled: false }));
    component.newClientId = 'c2';
    component.newThreshold = 95;
    component.newSkip = true;
    component.add();
    expect(svc.createOverride).toHaveBeenCalledWith('QNAP_MAINTENANCE', 'maxUsedSpacePct', { clientId: 'c2', enabled: false });
  });

  it('agregar sin cliente no llama', async () => {
    await setup();
    component.add();
    expect(svc.createOverride).not.toHaveBeenCalled();
  });

  it('cambiar umbral llama updateOverride y emite la lista actualizada', async () => {
    await setup();
    svc.updateOverride.and.returnValue(of({ ...OV, thresholdNumber: 96 }));
    component.onThresholdChange(OV, { value: '96' });
    expect(svc.updateOverride).toHaveBeenCalledWith('ov-1', { thresholdNumber: 96 });
    expect(emitted[0][0].thresholdNumber).toBe(96);
  });

  it('umbral vacío restaura el input sin llamar', async () => {
    await setup();
    const input = { value: '' };
    component.onThresholdChange(OV, input);
    expect(svc.updateOverride).not.toHaveBeenCalled();
    expect(input.value).toBe('92');
  });

  it('toggle "no aplicar" llama updateOverride({enabled:false})', async () => {
    await setup();
    svc.updateOverride.and.returnValue(of({ ...OV, enabled: false }));
    component.setSkip(OV, true);
    expect(svc.updateOverride).toHaveBeenCalledWith('ov-1', { enabled: false });
    expect(emitted[0][0].enabled).toBe(false);
  });

  it('quitar llama removeOverride y emite sin ella', async () => {
    await setup();
    svc.removeOverride.and.returnValue(of(undefined));
    component.remove(OV);
    expect(svc.removeOverride).toHaveBeenCalledWith('ov-1');
    expect(emitted[0]).toEqual([]);
  });

  it('error al agregar abre snackbar y no emite', async () => {
    await setup();
    svc.createOverride.and.returnValue(throwError(() => ({ error: { message: 'dup' } })));
    component.newClientId = 'c2';
    component.newThreshold = 95;
    component.add();
    expect(emitted.length).toBe(0);
    expect(TestBed.inject(MatSnackBar).open).toHaveBeenCalled();
  });

  it('en señal booleana no muestra campo de umbral', async () => {
    await setup(signal({ valueType: 'boolean', operator: null, phrase: null, thresholdNumber: null, overrides: [{ ...OV, thresholdNumber: null }] }));
    expect(fixture.nativeElement.querySelector('.ov-threshold')).toBeNull();
  });

  it('error en "no aplicar" revierte el toggle', async () => {
    await setup();
    svc.updateOverride.and.returnValue(throwError(() => ({})));
    const source = { checked: true };
    component.setSkip(OV, true, source);
    expect(source.checked).toBe(false);
    expect(emitted.length).toBe(0);
  });

  it('canAdd exige cliente y que la excepción cambie algo', async () => {
    await setup();
    component.newClientId = 'c2';
    expect(component.canAdd).toBe(false);
    component.newThreshold = 95;
    expect(component.canAdd).toBe(true);
    component.newThreshold = null;
    component.newSkip = true;
    expect(component.canAdd).toBe(true);
  });

  it('agregar sin umbral ni "no aplicar" no llama', async () => {
    await setup();
    component.newClientId = 'c2';
    component.add();
    expect(svc.createOverride).not.toHaveBeenCalled();
  });

  it('en señal booleana una excepción nueva siempre es "no aplicar"', async () => {
    await setup(signal({ valueType: 'boolean', operator: null, phrase: null, thresholdNumber: null, overrides: [] }));
    component.newClientId = 'c2';
    expect(component.canAdd).toBe(true);
    svc.createOverride.and.returnValue(of({ ...OV, id: 'ov-2', clientId: 'c2', enabled: false, thresholdNumber: null }));
    component.add();
    expect(svc.createOverride).toHaveBeenCalledWith('QNAP_MAINTENANCE', 'maxUsedSpacePct', { clientId: 'c2', enabled: false });
  });
});

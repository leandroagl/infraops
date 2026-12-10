import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { of, throwError } from 'rxjs';
import { By } from '@angular/platform-browser';
import { DeviationRulesComponent } from './deviation-rules.component';
import { SignalRuleRowComponent } from '../signal-rules/signal-rule-row/signal-rule-row.component';
import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { IntegrationConfigService } from '../../../core/services/integration-config.service';
import { ClientsService } from '../../../core/services/clients.service';
import { DeviationCatalogGroup, DeviationCatalogSignal } from '../../../core/models/deviation-rule.models';
import { ToastService } from '../../../shared/components/toast/toast.service';

function signal(overrides: Partial<DeviationCatalogSignal> = {}): DeviationCatalogSignal {
  return {
    key: 'maxUsedSpacePct',
    label: '% de espacio usado',
    valueType: 'number',
    operator: 'gte',
    phrase: { before: 'Espacio usado llega a', after: '% o más' },
    enabled: true,
    thresholdNumber: 90,
    ticketTitle: null,
    ticketDescription: null,
    defaultTicketTitle: '[{tipo}] {cliente}: {señal} ({valor})',
    defaultTicketDescription: 'Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).',
    overrides: [],
    ...overrides,
  };
}

function catalog(): DeviationCatalogGroup[] {
  return [
    {
      taskType: 'QNAP_MAINTENANCE',
      tagIds: [16],
      signals: [
        signal({ key: 'anyDiskWithError', label: 'Algún disco con error', valueType: 'boolean', operator: null, phrase: null, thresholdNumber: null }),
        signal(),
      ],
    },
    {
      taskType: 'UPS_CONTROL',
      tagIds: [],
      signals: [signal({ key: 'anyAlarmPresent', label: 'Alguna UPS con alarma activa', valueType: 'boolean', operator: null, phrase: null, thresholdNumber: null, enabled: false })],
    },
  ];
}

describe('DeviationRulesComponent', () => {
  let component: DeviationRulesComponent;
  let fixture: ComponentFixture<DeviationRulesComponent>;
  let svc: jasmine.SpyObj<DeviationRulesService>;
  let integration: jasmine.SpyObj<IntegrationConfigService>;
  let toast: ToastService;
  let dialog: jasmine.SpyObj<MatDialog>;

  async function setup(supportTeamId: number | null = 2): Promise<void> {
    svc = jasmine.createSpyObj('DeviationRulesService', ['getCatalog', 'upsertRule', 'updateTypeTags']);
    svc.getCatalog.and.returnValue(of(catalog()));
    integration = jasmine.createSpyObj('IntegrationConfigService', ['getOdoo', 'getHelpdeskTeams', 'getHelpdeskTags']);
    integration.getOdoo.and.returnValue(of({ supportHelpdeskTeamId: supportTeamId } as any));
    integration.getHelpdeskTeams.and.returnValue(of([{ id: 2, name: 'Soporte' }]));
    integration.getHelpdeskTags.and.returnValue(of([{ id: 16, name: 'QNAP' }]));
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    const clients = jasmine.createSpyObj('ClientsService', ['getAll']);
    clients.getAll.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      declarations: [DeviationRulesComponent, SignalRuleRowComponent],
      imports: [
        NoopAnimationsModule, RouterTestingModule, MatDialogModule, MatSnackBarModule, MatSlideToggleModule,
        MatFormFieldModule, MatInputModule, MatSelectModule, MatIconModule, MatButtonModule,
      ],
      providers: [
        { provide: DeviationRulesService, useValue: svc },
        { provide: IntegrationConfigService, useValue: integration },
        { provide: ClientsService, useValue: clients },
        { provide: MatDialog, useValue: dialog },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(DeviationRulesComponent);
    component = fixture.componentInstance;
    toast = TestBed.inject(ToastService);
    spyOn(toast, 'error');
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;

  it('renderiza un card por grupo y una fila por señal, incluidas las apagadas', async () => {
    await setup();
    expect(el().querySelectorAll('.dr-group').length).toBe(2);
    expect(el().querySelectorAll('.dr-row').length).toBe(3);
    expect(el().textContent).toContain('Alguna UPS con alarma activa');
    expect(el().textContent).toContain('Espacio usado llega a');
  });

  it('pasa las variables de Desvíos a las filas', async () => {
    await setup();
    expect(fixture.debugElement.query(By.directive(SignalRuleRowComponent)).componentInstance.textVariables)
      .toEqual(['{cliente}', '{tipo}', '{señal}', '{valor}', '{umbral}']);
  });

  it('muestra el nombre del equipo de Soporte', async () => {
    await setup(2);
    expect(el().querySelector('.dr-route')?.textContent).toContain('Soporte');
    expect(el().querySelector('.dr-route--warn')).toBeNull();
  });

  it('sin equipo de Soporte muestra el aviso', async () => {
    await setup(null);
    expect(el().querySelector('.dr-route--warn')?.textContent).toContain('Configurá el equipo de Soporte en Integraciones');
  });

  it('contador "N de M activas" refleja enabled', async () => {
    await setup();
    expect(component.activeCount(component.groups[0])).toBe(2);
    expect(el().querySelectorAll('.dr-group-count')[1].textContent).toContain('0 de 1 activas');
  });

  it('una fila guarda vía upsertRule del tipo correcto y el padre reemplaza la señal sin recargar', async () => {
    await setup();
    svc.upsertRule.and.returnValue(of(signal({ key: 'anyAlarmPresent', label: 'Alguna UPS con alarma activa', valueType: 'boolean', phrase: null, thresholdNumber: null, enabled: true })));
    const rows = fixture.debugElement.queryAll(By.directive(SignalRuleRowComponent));
    rows[2].componentInstance.toggleEnabled(true);
    expect(svc.upsertRule).toHaveBeenCalledWith('UPS_CONTROL', 'anyAlarmPresent', { enabled: true });
    expect(component.groups[1].signals[0].enabled).toBe(true);
    expect(svc.getCatalog).toHaveBeenCalledTimes(1);
    expect(component.saved).toBe(true);
  });

  it('error al guardar desde la fila no marca guardado y abre toast de error', async () => {
    await setup();
    svc.upsertRule.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    fixture.debugElement.queryAll(By.directive(SignalRuleRowComponent))[2].componentInstance.toggleEnabled(true);
    expect(component.groups[1].signals[0].enabled).toBe(false);
    expect(component.saved).toBe(false);
    expect(toast.error).toHaveBeenCalled();
  });

  it('cambio de tags llama updateTypeTags y actualiza el grupo', async () => {
    await setup();
    svc.updateTypeTags.and.returnValue(of({ taskType: 'QNAP_MAINTENANCE', tagIds: [16, 17] }));
    component.saveTags(component.groups[0], [16, 17]);
    expect(svc.updateTypeTags).toHaveBeenCalledWith('QNAP_MAINTENANCE', [16, 17]);
    expect(component.groups[0].tagIds).toEqual([16, 17]);
  });

  it('error en tags revierte y abre toast de error', async () => {
    await setup();
    svc.updateTypeTags.and.returnValue(throwError(() => ({})));
    component.saveTags(component.groups[0], [99]);
    expect(component.groups[0].tagIds).toEqual([16]);
    expect(toast.error).toHaveBeenCalled();
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { of, throwError } from 'rxjs';
import { SourceRulesComponent } from './source-rules.component';
import { SignalRuleRowComponent } from '../../signal-rules/signal-rule-row/signal-rule-row.component';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { MonitoringSignalRulesService } from '../../../../core/services/monitoring-signal-rules.service';
import { IntegrationConfigService, OdooConfigDto } from '../../../../core/services/integration-config.service';
import { ClientsService } from '../../../../core/services/clients.service';
import { MonitoringCatalogSignal } from '../../../../core/models/monitoring-signal-rules.models';
import { MonitoringSettings } from '../../../../core/models/monitoring.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

function sig(over: Partial<MonitoringCatalogSignal> = {}): MonitoringCatalogSignal {
  return {
    key: 'network.wan_down', label: 'WAN caída', valueType: 'boolean', phrase: null,
    enabled: true, autoTicket: false, thresholdNumber: null, ticketTitle: null, ticketDescription: null,
    defaultTicketTitle: '[UniFi] {cliente}: {señal}', defaultTicketDescription: '{detalle}', overrides: [],
    ...over,
  };
}

describe('SourceRulesComponent', () => {
  let fixture: ComponentFixture<SourceRulesComponent>;
  let component: SourceRulesComponent;
  let monitoring: jasmine.SpyObj<MonitoringService>;
  let rules: jasmine.SpyObj<MonitoringSignalRulesService>;
  let toast: jasmine.SpyObj<ToastService>;
  let integration: jasmine.SpyObj<IntegrationConfigService>;
  const el = (): HTMLElement => fixture.nativeElement;
  let settings: MonitoringSettings = { source: 'NETWORK', helpdeskTeamId: 3, tagIds: [10] };
  const teamTrigger = (): string => {
    fixture.detectChanges(); // el trigger toma el label cuando las opciones ya están renderizadas
    return el().querySelector('.route__team .mat-mdc-select-value')?.textContent?.trim() ?? '';
  };

  afterEach(() => { settings = { source: 'NETWORK', helpdeskTeamId: 3, tagIds: [10] }; });

  async function setup(source: 'backup' | 'network' | 'prtg' = 'network'): Promise<void> {
    monitoring = jasmine.createSpyObj('MonitoringService', ['getSettings', 'patchSettings']);
    monitoring.getSettings.and.returnValue(of(settings));
    rules = jasmine.createSpyObj('MonitoringSignalRulesService', ['getCatalog', 'asApi']);
    rules.getCatalog.and.returnValue(of([sig(), sig({ key: 'network.device_offline', label: 'Equipo offline', enabled: false })]));
    rules.asApi.and.returnValue({} as any);
    integration = jasmine.createSpyObj('IntegrationConfigService', ['getHelpdeskTeams', 'getHelpdeskTags', 'getOdoo']);
    integration.getHelpdeskTeams.and.returnValue(of([{ id: 3, name: 'Infra' }, { id: 5, name: 'Mesa de ayuda' }]));
    integration.getOdoo.and.returnValue(of({ supportHelpdeskTeamId: 5 } as OdooConfigDto));
    integration.getHelpdeskTags.and.returnValue(of([{ id: 10, name: 'Red' }]));
    const clients = jasmine.createSpyObj('ClientsService', ['getAll']);
    clients.getAll.and.returnValue(of([]));
    toast = jasmine.createSpyObj('ToastService', ['ok', 'error']);
    await TestBed.configureTestingModule({
      declarations: [SourceRulesComponent, SignalRuleRowComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatFormFieldModule, MatSelectModule, MatInputModule, MatButtonModule, MatSnackBarModule],
      providers: [
        { provide: MonitoringService, useValue: monitoring },
        { provide: MonitoringSignalRulesService, useValue: rules },
        { provide: IntegrationConfigService, useValue: integration },
        { provide: ClientsService, useValue: clients },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideProvider(ToastService, { useValue: toast }).compileComponents();
    fixture = TestBed.createComponent(SourceRulesComponent);
    component = fixture.componentInstance;
    component.source = source;
    fixture.detectChanges();
  }

  it('network: carga catálogo y settings de network y renderiza una fila por señal con auto-ticket', async () => {
    await setup('network');
    expect(rules.getCatalog).toHaveBeenCalledOnceWith('network');
    expect(monitoring.getSettings).toHaveBeenCalledOnceWith('network');
    const rows = fixture.debugElement.queryAll(By.directive(SignalRuleRowComponent));
    expect(rows.length).toBe(2);
    expect(rows.every(r => r.componentInstance.showAutoTicket === true)).toBeTrue();
    expect(rows[0].componentInstance.groupLabel).toBe('Red');
    expect(el().querySelector('.dr-group-count')?.textContent).toContain('1 de 2 activas');
    expect(el().querySelector('.dr-group-title')?.textContent).toContain('UniFi');
  });

  it('backup: título del card y groupLabel de Backups', async () => {
    await setup('backup');
    expect(rules.getCatalog).toHaveBeenCalledOnceWith('backup');
    expect(el().querySelector('.dr-group-title')?.textContent).toContain('Veeam · JetBackup · Acronis');
    expect(fixture.debugElement.query(By.directive(SignalRuleRowComponent)).componentInstance.groupLabel).toBe('Backups');
  });

  it('prtg: lista las 5 señales con su frase y sin excepciones por cliente', async () => {
    await setup('prtg');
    const five = ['a', 'b', 'c', 'd', 'e'].map(k => sig({
      key: 'prtg.' + k, label: 'S' + k, valueType: 'number', thresholdNumber: 10,
      phrase: { before: 'Antes ' + k, after: 'min' },
    }));
    rules.getCatalog.and.returnValue(of(five));
    component.ngOnInit();
    fixture.detectChanges();
    expect(rules.getCatalog).toHaveBeenCalledWith('prtg');
    expect(monitoring.getSettings).toHaveBeenCalledWith('prtg');
    const rows = fixture.debugElement.queryAll(By.directive(SignalRuleRowComponent));
    expect(rows.length).toBe(5);
    expect(rows.every(r => r.componentInstance.showOverrides === false)).toBe(true);
    expect(el().querySelector('.dr-phrase')?.textContent).toContain('Antes a');
    expect(el().querySelector('.dr-exc-btn')).toBeNull();
    expect(el().querySelector('.dr-group-title')?.textContent).toContain('PRTG');
  });

  it('network y backup mantienen showOverrides', async () => {
    await setup('network');
    expect(fixture.debugElement.query(By.directive(SignalRuleRowComponent)).componentInstance.showOverrides).toBe(true);
  });

  it('pasa las variables {cliente} {señal} {detalle} a las filas', async () => {
    await setup('backup');
    expect(fixture.debugElement.query(By.directive(SignalRuleRowComponent)).componentInstance.textVariables)
      .toEqual(['{cliente}', '{señal}', '{detalle}']);
  });

  it('cambiar equipo llama patchSettings(network) y muestra "Cambios guardados"', async () => {
    await setup('network');
    monitoring.patchSettings.and.returnValue(of({ ...settings, helpdeskTeamId: 5 }));
    component.onTeamChange(5);
    fixture.detectChanges();
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('network', { helpdeskTeamId: 5 });
    expect(component.teamCtrl.value).toBe(5);
    expect(el().querySelector('.dr-saved')?.textContent).toContain('Cambios guardados');
  });

  it('equipo elegido: el select muestra su nombre', async () => {
    await setup('network');
    expect(teamTrigger()).toBe('Infra');
  });

  it('sin equipo elegido: el select muestra el de soporte por defecto con su nombre', async () => {
    settings = { ...settings, helpdeskTeamId: null };
    await setup('prtg');
    expect(teamTrigger()).toBe('Soporte por defecto · Mesa de ayuda');
  });

  it('sin equipo elegido y sin config de Odoo: muestra "Soporte por defecto"', async () => {
    settings = { ...settings, helpdeskTeamId: null };
    await setup('network');
    integration.getOdoo.and.returnValue(throwError(() => new Error('403')));
    component.ngOnInit();
    fixture.detectChanges();
    expect(teamTrigger()).toBe('Soporte por defecto');
  });

  it('volver al equipo por defecto guarda helpdeskTeamId null', async () => {
    await setup('network');
    monitoring.patchSettings.and.returnValue(of({ ...settings, helpdeskTeamId: null }));
    component.onTeamChange(component.DEFAULT_TEAM);
    fixture.detectChanges();
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('network', { helpdeskTeamId: null });
    expect(teamTrigger()).toBe('Soporte por defecto · Mesa de ayuda');
  });

  it('error al guardar: toast de error, revierte y no muestra guardado', async () => {
    await setup('network');
    monitoring.patchSettings.and.returnValue(throwError(() => new Error('500')));
    component.teamCtrl.setValue(5);
    component.onTeamChange(5);
    fixture.detectChanges();
    expect(toast.error).toHaveBeenCalled();
    expect(component.teamCtrl.value).toBe(3);
    expect(el().querySelector('.dr-saved')).toBeNull();
  });

  it('cambiar tags llama patchSettings con tagIds', async () => {
    await setup('network');
    monitoring.patchSettings.and.returnValue(of({ ...settings, tagIds: [10, 11] }));
    component.onTagsChange([10, 11]);
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('network', { tagIds: [10, 11] });
  });

  it('error de carga muestra bloque con Reintentar', async () => {
    await setup('network');
    rules.getCatalog.and.returnValue(throwError(() => new Error('500')));
    component.ngOnInit();
    fixture.detectChanges();
    expect(el().textContent).toContain('No se pudo cargar');
    expect(el().querySelector('.cfg-error button')?.textContent).toContain('Reintentar');
  });

  it('signalChange reemplaza la señal localmente sin recargar', async () => {
    await setup('network');
    const updated = { ...sig({ key: 'network.device_offline', label: 'Equipo offline' }), enabled: true, autoTicket: true };
    fixture.debugElement.queryAll(By.directive(SignalRuleRowComponent))[1].componentInstance.signalChange.emit(updated);
    fixture.detectChanges();
    expect(component.signals[1].autoTicket).toBeTrue();
    expect(el().querySelector('.dr-group-count')?.textContent).toContain('2 de 2 activas');
    expect(rules.getCatalog).toHaveBeenCalledTimes(1);
    expect(el().querySelector('.dr-saved')).not.toBeNull();
  });
});

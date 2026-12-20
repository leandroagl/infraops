import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { of, throwError } from 'rxjs';
import { SlaDigestConfigComponent } from './sla-digest-config.component';
import { SlaDigestConfigDto, SlaDigestService } from '../../../core/services/sla-digest.service';
import { IntegrationConfigService } from '../../../core/services/integration-config.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

const TEAMS = [{ id: 1, name: 'Soporte Técnico' }, { id: 2, name: 'Mantenimientos' }, { id: 3, name: 'Laboratorio' }];

const cfg = (over: Partial<SlaDigestConfigDto> = {}): SlaDigestConfigDto => ({
  enabled: true, sendTime: '09:00', weekdays: [1, 2, 3, 4, 5], teamIds: [1, 2, 3],
  lastSentOn: '2026-12-18', sendNowAvailable: false, ...over,
});

describe('SlaDigestConfigComponent', () => {
  let fixture: ComponentFixture<SlaDigestConfigComponent>;
  let comp: SlaDigestConfigComponent;
  let svc: jasmine.SpyObj<SlaDigestService>;
  let toast: jasmine.SpyObj<ToastService>;
  const el = () => fixture.nativeElement as HTMLElement;

  async function setup(config: SlaDigestConfigDto, teamsError = false): Promise<void> {
    svc = jasmine.createSpyObj('SlaDigestService', ['getConfig', 'updateConfig', 'sendNow']);
    svc.getConfig.and.returnValue(of(config));
    svc.updateConfig.and.callFake(patch => of({ ...config, ...patch }));
    const integ = jasmine.createSpyObj('IntegrationConfigService', ['getHelpdeskTeams']);
    integ.getHelpdeskTeams.and.returnValue(teamsError ? throwError(() => new Error('odoo')) : of(TEAMS));
    toast = jasmine.createSpyObj('ToastService', ['ok', 'warn', 'error', 'info']);

    await TestBed.configureTestingModule({
      declarations: [SlaDigestConfigComponent],
      imports: [
        NoopAnimationsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatProgressBarModule,
        MatProgressSpinnerModule, MatSelectModule, MatSlideToggleModule,
      ],
      providers: [
        { provide: SlaDigestService, useValue: svc },
        { provide: IntegrationConfigService, useValue: integ },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SlaDigestConfigComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('carga hora, días y equipos de la config', async () => {
    await setup(cfg());
    expect(comp.sendTime).toBe('09:00');
    expect(comp.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(comp.teamIds).toEqual([1, 2, 3]);
    expect(el().textContent).toContain('18/12/2026');
  });

  it('si Odoo no devuelve equipos, la pantalla carga igual y se puede apagar', async () => {
    await setup(cfg(), true);
    expect(comp.loadError).toBe(false);
    expect(comp.config).not.toBeNull();
    expect(comp.teams).toEqual([]);
    comp.onToggle(false);
    expect(svc.updateConfig).toHaveBeenCalledWith({ enabled: false });
  });

  it('sin envíos previos lo dice explícitamente', async () => {
    await setup(cfg({ lastSentOn: null }));
    expect(el().querySelector('.dr-route')?.textContent).toContain('Último envío: todavía ninguno');
  });

  it('ofrece las 48 horas en punto y media', async () => {
    await setup(cfg());
    expect(comp.timeOptions.length).toBe(48);
    expect(comp.timeOptions[0]).toBe('00:00');
    expect(comp.timeOptions[47]).toBe('23:30');
  });

  it('el toggle guarda enabled al instante', async () => {
    await setup(cfg());
    comp.onToggle(false);
    expect(svc.updateConfig).toHaveBeenCalledWith({ enabled: false });
    expect(comp.config!.enabled).toBe(false);
  });

  it('si falla el toggle vuelve al valor anterior y avisa', async () => {
    await setup(cfg());
    svc.updateConfig.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
    comp.onToggle(false);
    expect(comp.config!.enabled).toBe(true);
    expect(toast.error).toHaveBeenCalledWith('boom');
  });

  it('Guardar manda hora, días y equipos', async () => {
    await setup(cfg());
    comp.sendTime = '10:30';
    comp.teamIds = [1, 3];
    comp.save();
    expect(svc.updateConfig).toHaveBeenCalledWith({ sendTime: '10:30', weekdays: [1, 2, 3, 4, 5], teamIds: [1, 3] });
    expect(toast.ok).toHaveBeenCalled();
  });

  it('sin cambios Guardar queda deshabilitado', async () => {
    await setup(cfg());
    expect(comp.canSave).toBe(false);
    comp.sendTime = '10:00';
    expect(comp.canSave).toBe(true);
  });

  it('sin equipos avisa y no deja guardar', async () => {
    await setup(cfg({ teamIds: [] }));
    expect(el().querySelector('.dr-route--warn')?.textContent).toContain('Elegí al menos un equipo');
    comp.sendTime = '10:00';
    expect(comp.canSave).toBe(false);
  });

  it('sin días no deja guardar', async () => {
    await setup(cfg());
    comp.weekdays = [];
    expect(comp.canSave).toBe(false);
  });

  it('"Enviar ahora" no aparece si el backend no lo habilita', async () => {
    await setup(cfg({ sendNowAvailable: false }));
    expect(el().querySelector('.sd-send-now')).toBeNull();
  });

  it('"Enviar ahora" no aparece en un build de producción aunque el backend lo habilite', async () => {
    await setup(cfg({ sendNowAvailable: true }));
    comp.devBuild = false;
    fixture.detectChanges();
    expect(el().querySelector('.sd-send-now')).toBeNull();
  });

  it('"Enviar ahora" en desarrollo envía y muestra los conteos', async () => {
    await setup(cfg({ sendNowAvailable: true }));
    comp.devBuild = true;
    fixture.detectChanges();
    expect(el().querySelector('.sd-send-now')).not.toBeNull();
    svc.sendNow.and.returnValue(of({ sent: 2, failed: 0, mailed: 1 }));
    comp.sendNow();
    expect(toast.ok).toHaveBeenCalledWith('Resumen enviado · 2 chats · 1 mail');
  });

  it('"Enviar ahora" con fallidos avisa en warn', async () => {
    await setup(cfg({ sendNowAvailable: true }));
    svc.sendNow.and.returnValue(of({ sent: 1, failed: 1, mailed: 0 }));
    comp.sendNow();
    expect(toast.warn).toHaveBeenCalledWith('Resumen enviado con errores · 1 chat · 1 fallido');
  });
});

import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatExpansionPanelHarness } from '@angular/material/expansion/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { of, throwError } from 'rxjs';
import { IntegracionesComponent } from './integraciones.component';
import { IntegrationPanelComponent } from './integration-panel/integration-panel.component';
import { IntegrationConfigService } from '../../../core/services/integration-config.service';
import { SyncService } from '../../../core/services/sync.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

const MASK = '••••••••';

const odooBase     = { url: 'https://odoo.test', db: 'db', username: 'bot@test.com', apiKey: MASK, helpdeskTeamId: 7, supportHelpdeskTeamId: null, stageInProgressName: 'En curso', stageNotDoneName: 'No realizadas', stageDoneName: 'Hecho', updatedAt: null, updatedBy: null };
const infradocBase = { url: 'https://id.test', apiKey: MASK, rejectUnauthorized: false, updatedAt: null, updatedBy: null };
const vmwareBase   = { username: 'ondra-read', password: MASK, updatedAt: null, updatedBy: null };
const veeamBase    = { username: 'ondra-veeam', password: MASK, updatedAt: null, updatedBy: null };
const jetbackupBase = { url: 'https://whm.test:2087', username: 'root', apiKey: MASK, rejectUnauthorized: true, updatedAt: null, updatedBy: null };
const acronisBase = { baseUrl: 'https://eu2-cloud.acronis.com', clientId: MASK, clientSecret: MASK, updatedAt: null, updatedBy: null };
const unifiBase = { apiKey: MASK, updatedAt: null, updatedBy: null };
const prtgBase = { url: 'https://prtg.test', apiToken: MASK, rejectUnauthorized: true, updatedAt: null, updatedBy: null };
const unifiLocalBase = { url: 'https://unifi.test', apiKey: MASK, updatedAt: null, updatedBy: null };

describe('IntegracionesComponent', () => {
  let fixture: ComponentFixture<IntegracionesComponent>;
  let comp: IntegracionesComponent;
  let mockSvc: jasmine.SpyObj<IntegrationConfigService>;
  let mockSync: jasmine.SpyObj<SyncService>;

  beforeEach(async () => {
    mockSvc = jasmine.createSpyObj('IntegrationConfigService', [
      'getOdoo', 'patchOdoo', 'testOdoo',
      'getInfraDoc', 'patchInfraDoc', 'testInfraDoc',
      'getVmware', 'patchVmware', 'testVmware',
      'getVeeam', 'patchVeeam', 'testVeeam',
      'getJetbackup', 'patchJetbackup', 'testJetbackup',
      'getAcronis', 'patchAcronis', 'testAcronis',
      'getUnifi', 'patchUnifi', 'testUnifi',
      'getUnifiLocal', 'patchUnifiLocal', 'testUnifiLocal',
      'getPrtg', 'patchPrtg', 'testPrtg',
    ]);
    mockSvc.getOdoo.and.returnValue(of(odooBase));
    mockSvc.patchOdoo.and.returnValue(of(odooBase));
    mockSvc.testOdoo.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getInfraDoc.and.returnValue(of(infradocBase));
    mockSvc.patchInfraDoc.and.returnValue(of(infradocBase));
    mockSvc.testInfraDoc.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getVmware.and.returnValue(of(vmwareBase));
    mockSvc.patchVmware.and.returnValue(of(vmwareBase));
    mockSvc.testVmware.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getVeeam.and.returnValue(of(veeamBase));
    mockSvc.patchVeeam.and.returnValue(of(veeamBase));
    mockSvc.testVeeam.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getJetbackup.and.returnValue(of(jetbackupBase));
    mockSvc.patchJetbackup.and.returnValue(of(jetbackupBase));
    mockSvc.testJetbackup.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getAcronis.and.returnValue(of(acronisBase));
    mockSvc.patchAcronis.and.returnValue(of(acronisBase));
    mockSvc.testAcronis.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getUnifi.and.returnValue(of(unifiBase));
    mockSvc.patchUnifi.and.returnValue(of(unifiBase));
    mockSvc.testUnifi.and.returnValue(of({ ok: true, message: 'OK' }));
    mockSvc.getUnifiLocal.and.returnValue(of(unifiLocalBase));
    mockSvc.patchUnifiLocal.and.returnValue(of(unifiLocalBase));
    mockSvc.testUnifiLocal.and.returnValue(of({ ok: true, message: 'OK' }));

    mockSvc.getPrtg.and.returnValue(of(prtgBase));
    mockSvc.patchPrtg.and.returnValue(of(prtgBase));
    mockSvc.testPrtg.and.returnValue(of({ ok: true, message: 'PRTG OK' }));

    mockSync = jasmine.createSpyObj('SyncService', ['syncClients', 'syncOdooPartners']);
    mockSync.syncClients.and.returnValue(of({ created: 2, updated: 1, archived: 0, unchanged: 30, syncedAt: '2026-12-02T10:00:00Z' }));
    mockSync.syncOdooPartners.and.returnValue(of({ matched: 32, unmatched: ['X'], total: 33 }));

    await TestBed.configureTestingModule({
      declarations: [IntegracionesComponent, IntegrationPanelComponent],
      imports: [NoopAnimationsModule, CommonModule, ReactiveFormsModule, MatSnackBarModule, MatProgressSpinnerModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatExpansionModule, MatCheckboxModule],
      providers: [
        { provide: IntegrationConfigService, useValue: mockSvc },
        { provide: SyncService, useValue: mockSync },
        // Sin render real del toast (ToastComponent no está declarado en este TestBed)
        { provide: ToastService, useValue: { ok: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(IntegracionesComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  });

  const panels = () => TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(MatExpansionPanelHarness);
  const badgeOf = (i: number): HTMLElement =>
    fixture.nativeElement.querySelectorAll('app-integration-panel')[i].querySelector('.status-badge');

  it('renderiza las 9 integraciones como paneles de acordeón', async () => {
    expect((await panels()).length).toBe(9);
  });

  it('todos los paneles arrancan colapsados', async () => {
    for (const p of await panels()) expect(await p.isExpanded()).toBe(false);
  });

  it('abrir un panel cierra el que estaba abierto', async () => {
    const ps = await panels();
    await ps[0].expand();
    await ps[1].expand();
    expect(await ps[0].isExpanded()).toBe(false);
    expect(await ps[1].isExpanded()).toBe(true);
  });

  it('el panel expandido no suma margen de espaciado (queda alineado con su hermano de fila)', async () => {
    const ps = await panels();
    await ps[1].expand();
    const panelEl: HTMLElement = fixture.nativeElement.querySelectorAll('mat-expansion-panel')[1];
    expect(panelEl.classList.contains('mat-expansion-panel-spacing')).toBe(false);
  });

  it('los paneles no tienen atributo title en el host (evita tooltip nativo en todo el panel)', () => {
    const hosts: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('app-integration-panel');
    hosts.forEach(h => expect(h.getAttribute('title')).toBeNull());
  });

  it("VMware muestra 'Guardado' cuando la prueba da ok", () => {
    comp.testVmware();
    fixture.detectChanges();
    expect(badgeOf(2).textContent?.trim()).toBe('Guardado');
  });

  it('el badge de Odoo refleja el test aunque el panel esté colapsado', () => {
    comp.testOdoo();
    fixture.detectChanges();
    expect(badgeOf(0).classList.contains('ok')).toBe(true);
    expect(badgeOf(0).textContent?.trim()).toBe('Conectado');
  });

  describe('verificación TLS de InfraDoc y JetBackup', () => {
    it('el check "Aceptar certificado autofirmado" es el inverso de rejectUnauthorized al cargar', () => {
      expect(comp.infradocForm.get('acceptSelfSigned')?.value).toBe(true);
      expect(comp.jetbackupForm.get('acceptSelfSigned')?.value).toBe(false);
    });

    it('guardar envía rejectUnauthorized según el check', () => {
      comp.infradocForm.patchValue({ acceptSelfSigned: false });
      comp.jetbackupForm.patchValue({ acceptSelfSigned: true });
      expect(comp.buildInfraDocPatchDto()).toEqual({ url: 'https://id.test', rejectUnauthorized: true });
      expect(comp.buildJetbackupPatchDto()).toEqual({ url: 'https://whm.test:2087', username: 'root', rejectUnauthorized: false });
    });

    it('muestra el check en los paneles de InfraDoc y JetBackup', () => {
      const checks = fixture.nativeElement.querySelectorAll('mat-checkbox[formcontrolname="acceptSelfSigned"]');
      expect(checks.length).toBe(3);
    });
  });

  describe('PRTG', () => {
    it('guardar sin tocar el token no lo envía', () => {
      comp.savePrtg();
      expect(mockSvc.patchPrtg).toHaveBeenCalledWith({ url: 'https://prtg.test', rejectUnauthorized: true });
    });

    it('guardar con token nuevo lo envía junto al flag', () => {
      comp.prtgForm.patchValue({ apiToken: 'nuevo', acceptSelfSigned: true });
      comp.savePrtg();
      expect(mockSvc.patchPrtg).toHaveBeenCalledWith({ url: 'https://prtg.test', apiToken: 'nuevo', rejectUnauthorized: false });
    });

    it('probar conexión ok muestra toast ok', () => {
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'ok');
      comp.testPrtg();
      expect(toast.ok).toHaveBeenCalledWith('PRTG OK');
    });

    it('probar conexión con ok:false muestra toast error', () => {
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'error');
      mockSvc.testPrtg.and.returnValue(of({ ok: false, message: 'Token inválido' }));
      comp.testPrtg();
      expect(toast.error).toHaveBeenCalledWith('Token inválido');
    });
  });

  describe('sincronizar ahora (InfraDoc → clientes, luego partners Odoo)', () => {
    it('el botón está en la barra de acciones del panel InfraDoc', () => {
      const infradocPanel: HTMLElement = fixture.nativeElement.querySelectorAll('app-integration-panel')[1];
      const btn = infradocPanel.querySelector('mat-action-row .sync-now-btn');
      expect(btn).not.toBeNull();
      expect(btn?.textContent).toContain('Sincronizar ahora');
    });

    it('corre clientes y después partners, y resume el resultado en un toast ok', () => {
      const openSpy = spyOn(TestBed.inject(ToastService), 'ok');

      comp.syncNow();

      expect(mockSync.syncClients).toHaveBeenCalled();
      expect(mockSync.syncOdooPartners).toHaveBeenCalled();
      expect(comp.syncing).toBe(false);
      expect(openSpy).toHaveBeenCalledWith(
        'Clientes: 2 creados · 1 actualizados · 0 archivados — Odoo: 32/33 emparejados',
      );
    });

    it('si falla el sync de clientes no llama a Odoo y muestra el error', () => {
      const openSpy = spyOn(TestBed.inject(ToastService), 'error');
      mockSync.syncClients.and.returnValue(throwError(() => ({ error: { message: 'Sync ejecutado recientemente.' } })));

      comp.syncNow();

      expect(mockSync.syncOdooPartners).not.toHaveBeenCalled();
      expect(comp.syncing).toBe(false);
      expect(openSpy).toHaveBeenCalledWith('Sync ejecutado recientemente.');
    });

    it('si falla Odoo muestra un mensaje por defecto', () => {
      const openSpy = spyOn(TestBed.inject(ToastService), 'error');
      mockSync.syncOdooPartners.and.returnValue(throwError(() => ({})));

      comp.syncNow();

      expect(comp.syncing).toBe(false);
      expect(openSpy).toHaveBeenCalledWith('Error al sincronizar partners de Odoo');
    });
  });

  it('tiene mecanismo de cleanup de subscripciones (DestroyRef)', () => {
    expect((comp as any).destroyRef).toBeDefined();
  });

  it('carga config de las cuatro integraciones al iniciar', () => {
    expect(mockSvc.getOdoo).toHaveBeenCalled();
    expect(mockSvc.getInfraDoc).toHaveBeenCalled();
    expect(mockSvc.getVmware).toHaveBeenCalled();
    expect(mockSvc.getVeeam).toHaveBeenCalled();
    expect(mockSvc.getJetbackup).toHaveBeenCalled();
    expect(mockSvc.getAcronis).toHaveBeenCalled();
  });

  it('popula el form de Odoo con los datos recibidos', () => {
    expect(comp.odooForm.get('url')?.value).toBe('https://odoo.test');
    expect(comp.odooForm.get('apiKey')?.value).toBe(MASK);
  });

  it('buildOdooPatchDto omite apiKey cuando es MASK', () => {
    comp.odooForm.patchValue({ apiKey: MASK });
    expect(comp.buildOdooPatchDto().apiKey).toBeUndefined();
  });

  it('buildOdooPatchDto incluye apiKey cuando es un valor nuevo', () => {
    comp.odooForm.patchValue({ apiKey: 'nueva-key' });
    expect(comp.buildOdooPatchDto().apiKey).toBe('nueva-key');
  });

  it('no marca connectionStatus como "ok" solo porque la config tiene updatedAt', () => {
    mockSvc.getOdoo.and.returnValue(of({ ...odooBase, updatedAt: new Date('2026-09-01'), updatedBy: 'admin@ondra.com.ar' }));
    mockSvc.getInfraDoc.and.returnValue(of({ ...infradocBase, updatedAt: new Date('2026-09-01'), updatedBy: 'admin@ondra.com.ar' }));
    mockSvc.getVmware.and.returnValue(of({ ...vmwareBase, updatedAt: new Date('2026-09-01'), updatedBy: 'admin@ondra.com.ar' }));
    mockSvc.getVeeam.and.returnValue(of({ ...veeamBase, updatedAt: new Date('2026-09-01'), updatedBy: 'admin@ondra.com.ar' }));
    mockSvc.getJetbackup.and.returnValue(of({ ...jetbackupBase, updatedAt: new Date('2026-09-01'), updatedBy: 'admin@ondra.com.ar' }));

    const freshFixture = TestBed.createComponent(IntegracionesComponent);
    const freshComp = freshFixture.componentInstance;
    freshFixture.detectChanges();

    expect(freshComp.odoo.connectionStatus).toBe('unknown');
    expect(freshComp.infradoc.connectionStatus).toBe('unknown');
    expect(freshComp.vmware.connectionStatus).toBe('unknown');
    expect(freshComp.veeam.connectionStatus).toBe('unknown');
    expect(freshComp.jetbackup.connectionStatus).toBe('unknown');
  });

  it('guardar la config de Odoo no marca connectionStatus como "ok"', () => {
    comp.saveOdoo();
    expect(comp.odoo.connectionStatus).not.toBe('ok');
  });

  it('probar la conexión de Odoo sí marca connectionStatus según el resultado', () => {
    mockSvc.testOdoo.and.returnValue(of({ ok: true, message: 'Conexión exitosa' }));
    comp.testOdoo();
    expect(comp.odoo.connectionStatus).toBe('ok');
  });

  it('muestra el mensaje de error del backend al fallar el guardado de Odoo', () => {
    const openSpy = spyOn(TestBed.inject(ToastService), 'error');
    mockSvc.patchOdoo.and.returnValue(throwError(() => ({ error: { message: 'INTEGRATIONS_ENCRYPT_KEY no está configurada' } })));

    comp.saveOdoo();

    expect(comp.odoo.saving).toBe(false);
    expect(openSpy).toHaveBeenCalledWith('INTEGRATIONS_ENCRYPT_KEY no está configurada');
  });

  it('buildVeeamPatchDto omite password cuando es MASK', () => {
    comp.veeamForm.patchValue({ password: MASK });
    expect(comp.buildVeeamPatchDto().password).toBeUndefined();
  });

  it('buildVeeamPatchDto incluye password cuando es un valor nuevo', () => {
    comp.veeamForm.patchValue({ password: 'nueva-pass' });
    expect(comp.buildVeeamPatchDto().password).toBe('nueva-pass');
  });

  it('popula el form de JetBackup con url y usuario recibidos', () => {
    expect(comp.jetbackupForm.get('url')?.value).toBe('https://whm.test:2087');
    expect(comp.jetbackupForm.get('username')?.value).toBe('root');
    expect(comp.jetbackupForm.get('apiKey')?.value).toBe(MASK);
  });

  it('buildJetbackupPatchDto omite apiKey cuando es MASK', () => {
    comp.jetbackupForm.patchValue({ apiKey: MASK });
    expect(comp.buildJetbackupPatchDto().apiKey).toBeUndefined();
  });

  it('buildJetbackupPatchDto incluye apiKey cuando es un valor nuevo', () => {
    comp.jetbackupForm.patchValue({ apiKey: 'nuevo-token' });
    expect(comp.buildJetbackupPatchDto().apiKey).toBe('nuevo-token');
  });

  it('guardar la config de JetBackup llama a patchJetbackup y no marca connectionStatus como "ok"', () => {
    comp.saveJetbackup();
    expect(mockSvc.patchJetbackup).toHaveBeenCalled();
    expect(comp.jetbackup.saving).toBe(false);
    expect(comp.jetbackup.connectionStatus).not.toBe('ok');
  });

  it('probar la conexión de JetBackup marca connectionStatus según el resultado', () => {
    mockSvc.testJetbackup.and.returnValue(of({ ok: false, message: 'Invalid token' }));
    comp.testJetbackup();
    expect(comp.jetbackup.connectionStatus).toBe('error');
    expect(comp.jetbackup.connectionMessage).toBe('Invalid token');
  });

  it('muestra el mensaje de error del backend al fallar el guardado de JetBackup', () => {
    const openSpy = spyOn(TestBed.inject(ToastService), 'error');
    mockSvc.patchJetbackup.and.returnValue(throwError(() => ({ error: { message: 'INTEGRATIONS_ENCRYPT_KEY no está configurada' } })));

    comp.saveJetbackup();

    expect(comp.jetbackup.saving).toBe(false);
    expect(openSpy).toHaveBeenCalledWith('INTEGRATIONS_ENCRYPT_KEY no está configurada');
  });

  it('popula el form de Acronis con la URL recibida y secretos enmascarados', () => {
    expect(comp.acronisForm.get('baseUrl')?.value).toBe('https://eu2-cloud.acronis.com');
    expect(comp.acronisForm.get('clientId')?.value).toBe(MASK);
    expect(comp.acronisForm.get('clientSecret')?.value).toBe(MASK);
  });

  it('buildAcronisPatchDto omite clientId y clientSecret cuando son MASK', () => {
    const dto = comp.buildAcronisPatchDto();
    expect(dto.clientId).toBeUndefined();
    expect(dto.clientSecret).toBeUndefined();
    expect(dto.baseUrl).toBe('https://eu2-cloud.acronis.com');
  });

  it('buildAcronisPatchDto incluye clientId y clientSecret cuando son valores nuevos', () => {
    comp.acronisForm.patchValue({ clientId: 'nuevo-id', clientSecret: 'nuevo-secret' });
    const dto = comp.buildAcronisPatchDto();
    expect(dto.clientId).toBe('nuevo-id');
    expect(dto.clientSecret).toBe('nuevo-secret');
  });

  it('guardar la config de Acronis llama a patchAcronis y no marca connectionStatus como "ok"', () => {
    comp.saveAcronis();
    expect(mockSvc.patchAcronis).toHaveBeenCalled();
    expect(comp.acronis.saving).toBe(false);
    expect(comp.acronis.connectionStatus).not.toBe('ok');
  });

  it('probar la conexión de Acronis marca connectionStatus según el resultado', () => {
    mockSvc.testAcronis.and.returnValue(of({ ok: false, message: 'Auth (HTTP 401)' }));
    comp.testAcronis();
    expect(comp.acronis.connectionStatus).toBe('error');
    expect(comp.acronis.connectionMessage).toBe('Auth (HTTP 401)');
  });

  it('muestra el mensaje de error del backend al fallar el guardado de Acronis', () => {
    const openSpy = spyOn(TestBed.inject(ToastService), 'error');
    mockSvc.patchAcronis.and.returnValue(throwError(() => ({ error: { message: 'INTEGRATIONS_ENCRYPT_KEY no está configurada' } })));

    comp.saveAcronis();

    expect(comp.acronis.saving).toBe(false);
    expect(openSpy).toHaveBeenCalledWith('INTEGRATIONS_ENCRYPT_KEY no está configurada');
  });
});

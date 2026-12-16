import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { BackupsConfigComponent, BACKUPS_PREFS_KEY } from './backups-config.component';
import { BackupsService } from '../../../core/services/backups.service';
import { SharedModule } from '../../../shared/shared.module';
import type { BackupConfig } from '../../../core/models/backup.models';

const veeamRow: BackupConfig = {
  provider: 'VEEAM', id: 'v1', clientId: 'c1', clientName: 'ACME',
  host: 'acme.ondravirtual.com.ar', port: 9419, isEnabled: true, lastConnectedAt: null,
};
const veeamOff: BackupConfig = {
  provider: 'VEEAM', id: 'v2', clientId: 'c4', clientName: 'Sarkany',
  host: '192.168.10.8', port: 9420, isEnabled: false, lastConnectedAt: null,
};
const jetRow: BackupConfig = {
  provider: 'JETBACKUP', id: 'jc1', clientId: 'c2', clientName: 'PSQ Hosting',
  jobId: 'job-1', jobName: 'PSQ', isEnabled: true,
};
const acronisRow: BackupConfig = {
  provider: 'ACRONIS', id: 'ac1', clientId: 'c3', clientName: 'Atalaya',
  policyId: 'pol-1', policyName: 'Atalaya - 365 Mails', tenantName: 'Tenant 1', isEnabled: true,
};

describe('BackupsConfigComponent', () => {
  let fixture: ComponentFixture<BackupsConfigComponent>;

  /** Las filas que salen (`@listItem` / `@expandCollapse` :leave) se quitan del DOM al terminar la animación. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  let comp: BackupsConfigComponent;
  let mockSvc: jasmine.SpyObj<BackupsService>;
  let dialog: MatDialog;
  let toast: ToastService;

  const el = () => fixture.nativeElement as HTMLElement;

  function init(rows: BackupConfig[]): void {
    mockSvc.listConfigs.and.returnValue(of(rows));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.removeItem(BACKUPS_PREFS_KEY);
    mockSvc = jasmine.createSpyObj('BackupsService', [
      'listConfigs', 'deleteConfig', 'testConnection', 'deleteJetbackupConfig', 'deleteAcronisConfig',
      'updateConfig', 'updateJetbackupConfig', 'updateAcronisConfig',
    ]);

    await TestBed.configureTestingModule({
      declarations: [BackupsConfigComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatDialogModule, MatIconModule, MatButtonModule, MatSlideToggleModule,
        MatFormFieldModule, MatInputModule, MatProgressBarModule, MatTooltipModule, SharedModule,
      ],
      providers: [{ provide: BackupsService, useValue: mockSvc }],
    }).compileComponents();
    fixture = TestBed.createComponent(BackupsConfigComponent);
    comp = fixture.componentInstance;
    dialog = TestBed.inject(MatDialog);
    toast = TestBed.inject(ToastService);
  });

  it('carga las configs al init', () => {
    init([]);
    expect(mockSvc.listConfigs).toHaveBeenCalled();
    expect(comp.loading).toBe(false);
  });

  it('tiene mecanismo de cleanup de subscripciones (DestroyRef)', () => {
    init([]);
    expect((comp as any).destroyRef).toBeDefined();
  });

  it('muestra error con reintento si falla la carga', () => {
    mockSvc.listConfigs.and.returnValue(throwError(() => new Error('fail')));
    fixture.detectChanges();
    expect(comp.loadError).toBe(true);
    expect(el().querySelector('.cfg-error')).not.toBeNull();
  });

  describe('layout dr-* con un grupo por proveedor', () => {
    beforeEach(() => init([veeamRow, veeamOff, jetRow, acronisRow]));

    it('arma un grupo por proveedor con su contador de habilitados', () => {
      const titles = Array.from(el().querySelectorAll('.dr-group-title')).map(t => t.textContent?.trim());
      expect(titles).toEqual(['Veeam', 'JetBackup', 'Acronis']);
      const counts = Array.from(el().querySelectorAll('.dr-group-count')).map(t => t.textContent?.trim());
      expect(counts[0]).toBe('1 de 2 habilitados');
      expect(el().querySelector('mat-table')).toBeNull();
    });

    it('resume totales por proveedor y deshabilitadas', () => {
      expect(comp.summary).toEqual({ total: 4, veeam: 2, jetbackup: 1, acronis: 1, disabled: 1 });
    });

    it('no muestra el grupo de un proveedor sin configuraciones', () => {
      comp.configs = [veeamRow];
      expect(comp.groups.map(g => g.provider)).toEqual(['VEEAM']);
    });

    it('muestra host:puerto en Veeam, el job en JetBackup y plan · tenant en Acronis', () => {
      const text = el().textContent as string;
      expect(text).toContain('acme.ondravirtual.com.ar');
      expect(text).toContain(':9419');
      expect(text).toContain('PSQ');
      expect(text).toContain('Atalaya - 365 Mails · Tenant 1');
    });

    it('marca como apagadas las filas deshabilitadas', () => {
      expect(el().querySelectorAll('.bc-row--off').length).toBe(1);
    });

    it('solo las filas de Veeam tienen botón de probar conexión', () => {
      expect(el().querySelectorAll('button[aria-label="Probar conexión"]').length).toBe(2);
    });
  });

  describe('orden por nombre y cards colapsables', () => {
    const veeamZ: BackupConfig = { ...veeamRow, id: 'v3', clientId: 'c5', clientName: 'Zeta' };
    const names = () => Array.from(el().querySelectorAll('.adm-name')).map(n => n.textContent?.trim());

    afterEach(() => localStorage.removeItem(BACKUPS_PREFS_KEY));

    it('ordena los clientes de cada card A→Z por defecto', () => {
      init([veeamZ, veeamOff, veeamRow]);
      fixture.detectChanges();
      expect(names()).toEqual(['ACME', 'Sarkany', 'Zeta']);
    });

    it('el toggle de orden pasa a Z→A y lo recuerda', () => {
      init([veeamZ, veeamOff, veeamRow]);
      comp.onSortChange('desc');
      fixture.detectChanges();
      expect(names()).toEqual(['Zeta', 'Sarkany', 'ACME']);
      expect(JSON.parse(localStorage.getItem(BACKUPS_PREFS_KEY)!).sortDir).toBe('desc');
    });

    it('click en el header colapsa la card, oculta sus filas y lo recuerda', async () => {
      init([veeamRow, jetRow]);
      fixture.detectChanges();
      (el().querySelector('.dr-group-hd') as HTMLElement).click();
      fixture.detectChanges();
      await settle();
      expect(names()).toEqual(['PSQ Hosting']);
      expect(JSON.parse(localStorage.getItem(BACKUPS_PREFS_KEY)!).collapsed).toEqual(['VEEAM']);
    });

    it('con búsqueda activa muestra las filas aunque la card esté colapsada', async () => {
      localStorage.setItem(BACKUPS_PREFS_KEY, JSON.stringify({ sortDir: 'asc', collapsed: ['VEEAM'] }));
      fixture = TestBed.createComponent(BackupsConfigComponent);
      comp = fixture.componentInstance;
      init([veeamRow, jetRow]);
      fixture.detectChanges();
      expect(names()).toEqual(['PSQ Hosting']);

      comp.search = 'acme';
      fixture.detectChanges();
      await settle();
      expect(names()).toEqual(['ACME']);
    });
  });

  describe('buscador', () => {
    beforeEach(() => init([veeamRow, veeamOff, jetRow, acronisRow]));

    it('filtra por cliente o detalle y oculta grupos vacíos', () => {
      comp.search = 'atalaya';
      expect(comp.groups.map(g => g.provider)).toEqual(['ACRONIS']);
      comp.search = '192.168';
      expect(comp.groups[0].rows.map(r => r.id)).toEqual(['v2']);
    });

    it('sin resultados muestra el aviso de vacío', () => {
      comp.search = 'zzz';
      fixture.detectChanges();
      expect(el().querySelector('.adm-empty')?.textContent).toContain('Ningún cliente coincide');
    });
  });

  describe('toggle de habilitado', () => {
    beforeEach(() => init([veeamRow, jetRow, acronisRow]));

    it('usa el endpoint de cada proveedor y actualiza la fila local', () => {
      mockSvc.updateConfig.and.returnValue(of({} as any));
      mockSvc.updateJetbackupConfig.and.returnValue(of({} as any));
      mockSvc.updateAcronisConfig.and.returnValue(of({} as any));

      comp.toggleEnabled(veeamRow, false);
      comp.toggleEnabled(jetRow, false);
      comp.toggleEnabled(acronisRow, false);

      expect(mockSvc.updateConfig).toHaveBeenCalledWith('v1', { isEnabled: false });
      expect(mockSvc.updateJetbackupConfig).toHaveBeenCalledWith('jc1', { isEnabled: false });
      expect(mockSvc.updateAcronisConfig).toHaveBeenCalledWith('ac1', { isEnabled: false });
      expect(comp.configs.every(c => !c.isEnabled)).toBe(true);
      expect(comp.saved).toBe(true);
      expect(mockSvc.listConfigs).toHaveBeenCalledTimes(1);
    });

    it('revierte la fila y avisa si falla', () => {
      mockSvc.updateConfig.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
      const error = spyOn(toast, 'error');
      comp.toggleEnabled(veeamRow, false);
      expect(comp.configs.find(c => c.id === 'v1')!.isEnabled).toBe(true);
      expect(error).toHaveBeenCalledWith('boom');
    });
  });

  it('testConnection muestra el resultado en un toast ok, o de error si falló', () => {
    init([]);
    mockSvc.testConnection.and.returnValue(of({ success: true, message: 'Conectado. 12 jobs.' }));
    const ok = spyOn(toast, 'ok');
    const error = spyOn(toast, 'error');
    comp.testConnection({ id: 'x' } as any);
    expect(ok).toHaveBeenCalledWith('Conectado. 12 jobs.');
    mockSvc.testConnection.and.returnValue(of({ success: false, message: 'Timeout' }));
    comp.testConnection({ id: 'x' } as any);
    expect(error).toHaveBeenCalledWith('Timeout');
  });

  describe('delete', () => {
    beforeEach(() => {
      init([veeamRow, jetRow, acronisRow]);
      mockSvc.deleteConfig.and.returnValue(of(undefined));
      mockSvc.deleteJetbackupConfig.and.returnValue(of(undefined));
      mockSvc.deleteAcronisConfig.and.returnValue(of(undefined));
    });

    it('usa el endpoint de cada proveedor y saca la fila local sin recargar', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      comp.delete(veeamRow);
      comp.delete(jetRow);
      comp.delete(acronisRow);
      expect(mockSvc.deleteConfig).toHaveBeenCalledWith('v1');
      expect(mockSvc.deleteJetbackupConfig).toHaveBeenCalledWith('jc1');
      expect(mockSvc.deleteAcronisConfig).toHaveBeenCalledWith('ac1');
      expect(comp.configs.length).toBe(0);
      expect(mockSvc.listConfigs).toHaveBeenCalledTimes(1);
    });

    it('no elimina si el usuario cancela el diálogo', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(false) } as any);
      comp.delete(jetRow);
      expect(mockSvc.deleteJetbackupConfig).not.toHaveBeenCalled();
    });

    it('muestra toast de error si la API de eliminación falla', () => {
      mockSvc.deleteConfig.and.returnValue(throwError(() => new Error('Server error')));
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      const errorSpy = spyOn(toast, 'error');
      comp.delete(veeamRow);
      expect(errorSpy).toHaveBeenCalledWith('No se pudo eliminar la configuración.');
      expect(comp.configs.length).toBe(3);
    });
  });
});

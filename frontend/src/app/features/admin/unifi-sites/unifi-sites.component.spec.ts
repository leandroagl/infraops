import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FormsModule } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { UnifiSitesComponent, UNIFI_PREFS_KEY } from './unifi-sites.component';
import { SharedModule } from '../../../shared/shared.module';
import { AlertsService } from '../../../core/services/alerts.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import type { UnifiSiteConfig } from '../../../core/models/alerts.models';

const site = (id: string, siteId: string, over: Partial<UnifiSiteConfig> = {}): UnifiSiteConfig => ({
  id, clientId: 'c1', clientName: 'ACME', siteId, siteName: `Site ${siteId}`, isEnabled: true, createdAt: '2026-01-01',
  ...over,
});

describe('UnifiSitesComponent', () => {
  let fixture: ComponentFixture<UnifiSitesComponent>;

  /** Las filas que salen (`@listItem` / `@expandCollapse` :leave) se quitan del DOM al terminar la animación. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  let comp: UnifiSitesComponent;
  let svc: jasmine.SpyObj<AlertsService>;
  let dialog: MatDialog;
  let toast: ToastService;

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    localStorage.removeItem(UNIFI_PREFS_KEY);
    svc = jasmine.createSpyObj('AlertsService', ['getSites', 'updateSite', 'deleteSite']);
    svc.getSites.and.returnValue(of([
      site('a', 's1'),
      site('b', 's2', { clientId: 'c2', clientName: 'Atalaya', siteName: null as unknown as string }),
      site('c', 's3', { clientName: 'Sarkany', clientId: 'c3', isEnabled: false }),
    ]));

    await TestBed.configureTestingModule({
      declarations: [UnifiSitesComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatDialogModule, MatIconModule, MatSlideToggleModule,
        MatButtonModule, MatTooltipModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, SharedModule,
      ],
      providers: [{ provide: AlertsService, useValue: svc }],
    }).compileComponents();
    fixture = TestBed.createComponent(UnifiSitesComponent);
    comp = fixture.componentInstance;
    dialog = TestBed.inject(MatDialog);
    toast = TestBed.inject(ToastService);
    fixture.detectChanges();
  });

  it('carga los sites al iniciar', () => {
    expect(svc.getSites).toHaveBeenCalled();
    expect(comp.sites.map(s => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('muestra error con reintento si falla la carga', () => {
    svc.getSites.and.returnValue(throwError(() => new Error('fail')));
    comp.loadSites();
    fixture.detectChanges();
    expect(comp.loadError).toBe(true);
    expect(el().querySelector('.cfg-error')).not.toBeNull();
  });

  describe('layout dr-*', () => {
    it('un solo grupo UniFi con contador de habilitados y una fila por site', () => {
      expect(el().querySelector('mat-table')).toBeNull();
      expect(el().querySelectorAll('.dr-group').length).toBe(1);
      expect(el().querySelector('.dr-group-count')?.textContent?.trim()).toBe('2 de 3 habilitados');
      expect(el().querySelectorAll('.us-row').length).toBe(3);
      expect(el().querySelectorAll('.us-row--off').length).toBe(1);
    });

    it('resume sites, clientes distintos y deshabilitados', () => {
      expect(comp.summary).toEqual({ sites: 3, clients: 3, disabled: 1 });
    });

    it('usa toggle en lugar de checkbox', () => {
      expect(el().querySelectorAll('mat-slide-toggle').length).toBe(3);
      expect(el().querySelector('mat-checkbox')).toBeNull();
    });
  });

  describe('orden por nombre y card colapsable', () => {
    const names = () => Array.from(el().querySelectorAll('.adm-name')).map(n => n.textContent?.trim());

    afterEach(() => localStorage.removeItem(UNIFI_PREFS_KEY));

    it('ordena por cliente A→Z y pasa a Z→A recordándolo', () => {
      comp.sites = [comp.sites[2], comp.sites[0], comp.sites[1]];
      fixture.detectChanges();
      expect(names()).toEqual(['ACME', 'Atalaya', 'Sarkany']);

      comp.onSortChange('desc');
      fixture.detectChanges();
      expect(names()).toEqual(['Sarkany', 'Atalaya', 'ACME']);
      expect(JSON.parse(localStorage.getItem(UNIFI_PREFS_KEY)!).sortDir).toBe('desc');
    });

    it('click en el header colapsa la card y lo recuerda; con búsqueda se muestra igual', async () => {
      (el().querySelector('.dr-group-hd') as HTMLElement).click();
      fixture.detectChanges();
      await settle();
      expect(el().querySelectorAll('.us-row').length).toBe(0);
      expect(JSON.parse(localStorage.getItem(UNIFI_PREFS_KEY)!).collapsed).toEqual(['UNIFI']);

      comp.search = 'sark';
      fixture.detectChanges();
      expect(el().querySelectorAll('.us-row').length).toBe(1);
    });
  });

  it('el buscador filtra por cliente, nombre o id del site', () => {
    comp.search = 'atalaya';
    expect(comp.filtered.map(s => s.id)).toEqual(['b']);
    comp.search = 's3';
    expect(comp.filtered.map(s => s.id)).toEqual(['c']);
    comp.search = 'zzz';
    fixture.detectChanges();
    expect(el().querySelector('.adm-empty')?.textContent).toContain('Ningún site coincide');
  });

  describe('toggleEnabled', () => {
    it('actualiza la fila local de forma optimista', () => {
      svc.updateSite.and.returnValue(of({ ...comp.sites[0], isEnabled: false }));
      comp.toggleEnabled(comp.sites[0], false);
      expect(svc.updateSite).toHaveBeenCalledWith('a', { isEnabled: false });
      expect(comp.sites[0].isEnabled).toBe(false);
      expect(comp.saved).toBe(true);
    });

    it('revierte y avisa si falla', () => {
      svc.updateSite.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
      const error = spyOn(toast, 'error');
      comp.toggleEnabled(comp.sites[0], false);
      expect(comp.sites[0].isEnabled).toBe(true);
      expect(error).toHaveBeenCalledWith('boom');
    });
  });

  it('al editar abre el diálogo con configuredSiteIds de los sites cargados', () => {
    const openSpy = spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(null) } as any);
    comp.openSiteDialog(comp.sites[0]);
    const config = openSpy.calls.mostRecent().args[1] as { data: { configuredSiteIds: string[] } };
    expect(config.data.configuredSiteIds).toEqual(['s1', 's2', 's3']);
  });

  it('al eliminar quita el site del array local sin recargar', () => {
    spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
    svc.deleteSite.and.returnValue(of(undefined));
    comp.deleteSite(comp.sites[0]);
    expect(svc.getSites).toHaveBeenCalledTimes(1);
    expect(comp.sites.map(s => s.id)).toEqual(['b', 'c']);
  });
});

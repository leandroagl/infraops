import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { UnifiSitesComponent } from './unifi-sites.component';
import { AlertsService } from '../../../core/services/alerts.service';
import type { UnifiSiteConfig } from '../../../core/models/alerts.models';

const site = (id: string, siteId: string): UnifiSiteConfig => ({
  id, clientId: 'c1', clientName: 'ACME', siteId, siteName: `Site ${siteId}`, isEnabled: true, createdAt: '2026-01-01',
});

describe('UnifiSitesComponent', () => {
  let fixture: ComponentFixture<UnifiSitesComponent>;
  let svc: jasmine.SpyObj<AlertsService>;
  let dialog: MatDialog;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('AlertsService', ['getSites', 'updateSite', 'deleteSite']);
    svc.getSites.and.returnValue(of([site('a', 's1'), site('b', 's2')]));

    await TestBed.configureTestingModule({
      declarations: [UnifiSitesComponent],
      imports: [
        NoopAnimationsModule, MatDialogModule, MatIconModule, MatSnackBarModule, MatTableModule,
        MatCheckboxModule, MatButtonModule, MatTooltipModule, MatProgressSpinnerModule,
      ],
      providers: [{ provide: AlertsService, useValue: svc }],
    }).compileComponents();
    fixture = TestBed.createComponent(UnifiSitesComponent);
    dialog = TestBed.inject(MatDialog);
    fixture.detectChanges();
  });

  it('carga los sites al iniciar', () => {
    expect(svc.getSites).toHaveBeenCalled();
    expect(fixture.componentInstance.sites.map(s => s.id)).toEqual(['a', 'b']);
  });

  it('al editar abre el diálogo con configuredSiteIds de los sites cargados', () => {
    const openSpy = spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(null) } as any);
    fixture.componentInstance.openSiteDialog(fixture.componentInstance.sites[0]);
    const config = openSpy.calls.mostRecent().args[1] as { data: { configuredSiteIds: string[] } };
    expect(config.data.configuredSiteIds).toEqual(['s1', 's2']);
  });

  it('al eliminar quita el site del array local sin recargar', () => {
    spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
    svc.deleteSite.and.returnValue(of(undefined));
    fixture.componentInstance.deleteSite(fixture.componentInstance.sites[0]);
    expect(svc.getSites).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.sites.map(s => s.id)).toEqual(['b']);
  });
});

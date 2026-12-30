import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { UnifiSiteDialogComponent, UnifiSiteDialogData } from './unifi-site-dialog.component';
import { AlertsService } from '../../../../core/services/alerts.service';
import { ClientsService } from '../../../../core/services/clients.service';
import { SharedModule } from '../../../../shared/shared.module';
import type { UnifiSiteConfig } from '../../../../core/models/alerts.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

describe('UnifiSiteDialogComponent', () => {
  let fixture: ComponentFixture<UnifiSiteDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  const setup = async (data: UnifiSiteDialogData, sites$: Observable<unknown> = of([])) => {
    await TestBed.configureTestingModule({
      declarations: [UnifiSiteDialogComponent],
      imports: [
        NoopAnimationsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatSelectModule,
        MatCheckboxModule, MatButtonModule, MatProgressSpinnerModule, SharedModule,
      ],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['ok', 'error']) },
        { provide: AlertsService, useValue: { getAvailableSites: () => sites$ } },
        { provide: ClientsService, useValue: { getAll: () => of([]) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UnifiSiteDialogComponent);
    fixture.detectChanges();
  };

  it('alta: shell "Agregar sites UniFi" con intención net y botón "Agregar"', async () => {
    await setup({ site: null, configuredSiteIds: [] });
    expect(el().querySelector('app-dialog-shell')!.classList.contains('dlg-intent--net')).toBe(true);
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Agregar sites UniFi');
    expect(el().querySelector('.dlg-primary')?.textContent?.trim()).toBe('Agregar');
  });

  it('edición: título con el site y subtítulo con el cliente', async () => {
    const site = { id: 's1', siteId: 'x', siteName: 'Sede Centro', clientName: 'Sarkany', isEnabled: true } as UnifiSiteConfig;
    await setup({ site, configuredSiteIds: [] });
    expect(el().querySelector('.dlg-title')?.textContent?.trim()).toBe('Sede Centro');
    expect(el().querySelector('.dlg-subtitle')?.textContent?.trim()).toBe('Sarkany');
  });

  const callout = () => el().querySelector('.dlg-callout--crit')?.textContent?.trim();

  it('si falla la carga de sites muestra el mensaje del backend', async () => {
    const err = new HttpErrorResponse({ status: 502, error: { message: 'UniFi no responde' } });
    await setup({ site: null, configuredSiteIds: [] }, throwError(() => err));
    expect(callout()).toBe('UniFi no responde');
  });

  it('sin mensaje del backend cae al texto genérico', async () => {
    await setup({ site: null, configuredSiteIds: [] }, throwError(() => new HttpErrorResponse({ status: 0 })));
    expect(callout()).toBe('No se pudieron cargar los sites de UniFi. Verificá la API key en Integraciones.');
  });
});

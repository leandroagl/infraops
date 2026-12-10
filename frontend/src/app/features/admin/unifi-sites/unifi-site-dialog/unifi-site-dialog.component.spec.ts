import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { of } from 'rxjs';
import { UnifiSiteDialogComponent, UnifiSiteDialogData } from './unifi-site-dialog.component';
import { AlertsService } from '../../../../core/services/alerts.service';
import { ClientsService } from '../../../../core/services/clients.service';
import { SharedModule } from '../../../../shared/shared.module';
import type { UnifiSiteConfig } from '../../../../core/models/alerts.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

describe('UnifiSiteDialogComponent', () => {
  let fixture: ComponentFixture<UnifiSiteDialogComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  const setup = async (data: UnifiSiteDialogData) => {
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
        { provide: AlertsService, useValue: { getAvailableSites: () => of([]) } },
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
});

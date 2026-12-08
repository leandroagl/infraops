import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Subject, of, throwError } from 'rxjs';
import { BackupTicketRouteComponent } from './backup-ticket-route.component';
import { MonitoringService } from '../../../../core/services/monitoring.service';
import { IntegrationConfigService } from '../../../../core/services/integration-config.service';
import { MonitoringSettings } from '../../../../core/models/monitoring.models';

describe('BackupTicketRouteComponent', () => {
  let fixture: ComponentFixture<BackupTicketRouteComponent>;
  let component: BackupTicketRouteComponent;
  let monitoring: jasmine.SpyObj<MonitoringService>;
  let integration: jasmine.SpyObj<IntegrationConfigService>;
  let snack: jasmine.SpyObj<MatSnackBar>;

  const initial: MonitoringSettings = { source: 'BACKUP', helpdeskTeamId: 3, tagIds: [10] };

  async function setup(): Promise<void> {
    monitoring = jasmine.createSpyObj('MonitoringService', ['getSettings', 'patchSettings']);
    monitoring.getSettings.and.returnValue(of(initial));
    integration = jasmine.createSpyObj('IntegrationConfigService', ['getHelpdeskTeams', 'getHelpdeskTags']);
    integration.getHelpdeskTeams.and.returnValue(of([{ id: 3, name: 'Infra' }, { id: 5, name: 'Soporte' }]));
    integration.getHelpdeskTags.and.returnValue(of([{ id: 10, name: 'Backup' }, { id: 11, name: 'Urgente' }]));
    snack = jasmine.createSpyObj('MatSnackBar', ['open']);
    await TestBed.configureTestingModule({
      declarations: [BackupTicketRouteComponent],
      imports: [
        NoopAnimationsModule, ReactiveFormsModule, MatFormFieldModule, MatSelectModule,
        MatSnackBarModule,
      ],
      providers: [
        { provide: MonitoringService, useValue: monitoring },
        { provide: IntegrationConfigService, useValue: integration },
      ],
    }).overrideProvider(MatSnackBar, { useValue: snack }).compileComponents();
    fixture = TestBed.createComponent(BackupTicketRouteComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('carga equipos, tags y settings de BACKUP y los muestra seleccionados', async () => {
    await setup();
    expect(monitoring.getSettings).toHaveBeenCalledOnceWith('backup');
    expect(component.teams.length).toBe(2);
    expect(component.tags.length).toBe(2);
    expect(component.teamCtrl.value).toBe(3);
    expect(component.tagsCtrl.value).toEqual([10]);
    expect(fixture.nativeElement.textContent).toContain('Ruta del ticket');
  });

  it('cambiar equipo llama patchSettings y actualiza el estado local con la respuesta, sin recargar', async () => {
    await setup();
    monitoring.patchSettings.and.returnValue(of({ source: 'BACKUP', helpdeskTeamId: 5, tagIds: [10] }));
    component.onTeamChange(5);
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('backup', { helpdeskTeamId: 5 });
    expect(component.settings?.helpdeskTeamId).toBe(5);
    expect(component.teamCtrl.value).toBe(5);
    expect(monitoring.getSettings).toHaveBeenCalledTimes(1);
  });

  it('elegir "Soporte (por defecto)" envía helpdeskTeamId null', async () => {
    await setup();
    monitoring.patchSettings.and.returnValue(of({ source: 'BACKUP', helpdeskTeamId: null, tagIds: [10] }));
    component.onTeamChange(null);
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('backup', { helpdeskTeamId: null });
  });

  it('cambiar tags llama patchSettings con tagIds', async () => {
    await setup();
    monitoring.patchSettings.and.returnValue(of({ source: 'BACKUP', helpdeskTeamId: 3, tagIds: [10, 11] }));
    component.onTagsChange([10, 11]);
    expect(monitoring.patchSettings).toHaveBeenCalledOnceWith('backup', { tagIds: [10, 11] });
    expect(component.settings?.tagIds).toEqual([10, 11]);
  });

  it('error al guardar muestra snackbar y vuelve al valor anterior', async () => {
    await setup();
    monitoring.patchSettings.and.returnValue(throwError(() => new Error('500')));
    component.teamCtrl.setValue(5);
    component.onTeamChange(5);
    expect(snack.open).toHaveBeenCalled();
    expect(component.teamCtrl.value).toBe(3);
    expect(component.settings?.helpdeskTeamId).toBe(3);

    component.tagsCtrl.setValue([10, 11]);
    component.onTagsChange([10, 11]);
    expect(component.tagsCtrl.value).toEqual([10]);
  });

  it('mientras guarda, los selects quedan deshabilitados', async () => {
    await setup();
    const pending = new Subject<MonitoringSettings>();
    monitoring.patchSettings.and.returnValue(pending);
    component.onTeamChange(5);
    expect(component.saving).toBeTrue();
    pending.next({ source: 'BACKUP', helpdeskTeamId: 5, tagIds: [10] });
    pending.complete();
    expect(component.saving).toBeFalse();
  });

  it('si fallan los settings muestra aviso de error', async () => {
    await setup();
    monitoring.getSettings.and.returnValue(throwError(() => new Error('500')));
    component.ngOnInit();
    fixture.detectChanges();
    expect(component.loadError).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('No se pudo cargar');
  });

  describe('formato de Reglas de desvío', () => {
    const el = (): HTMLElement => fixture.nativeElement;

    it('el equipo va en el banner de ruta y los tags en el header del grupo Backups', async () => {
      await setup();
      expect(el().querySelector('.dr-header .dr-title')?.textContent).toContain('Ruta del ticket');
      expect(el().querySelector('.dr-route')?.textContent).toContain('Los tickets de backups se abren en el equipo');
      expect(el().querySelector('.dr-route mat-select[aria-label="Equipo del ticket"]')).not.toBeNull();
      expect(el().querySelector('.dr-group .dr-group-hd .dr-group-title')?.textContent?.trim()).toBe('Backups');
      expect(el().querySelector('.dr-group-hd .dr-tags-field mat-select[aria-label="Tags del ticket"]')).not.toBeNull();
    });

    it('muestra "Cambios guardados" recién después de guardar OK', async () => {
      await setup();
      expect(el().querySelector('.dr-saved')).toBeNull();
      monitoring.patchSettings.and.returnValue(of({ source: 'BACKUP', helpdeskTeamId: 5, tagIds: [10] }));
      component.onTeamChange(5);
      fixture.detectChanges();
      expect(el().querySelector('.dr-saved')?.textContent).toContain('Cambios guardados');
    });

    it('un error al guardar no muestra "Cambios guardados"', async () => {
      await setup();
      monitoring.patchSettings.and.returnValue(throwError(() => new Error('500')));
      component.onTagsChange([11]);
      fixture.detectChanges();
      expect(el().querySelector('.dr-saved')).toBeNull();
    });
  });
});

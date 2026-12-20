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
import { PrtgProbesComponent, PRTG_PREFS_KEY } from './prtg-probes.component';
import { SharedModule } from '../../../shared/shared.module';
import { PrtgService } from '../../../core/services/prtg.service';
import { ClientsService } from '../../../core/services/clients.service';
import { ToastService } from '../../../shared/components/toast/toast.service';
import type { PrtgMute, PrtgProbeMapping } from '../../../core/models/prtg.models';

const probe = (id: string, objid: number, clientId: string, over: Partial<PrtgProbeMapping> = {}): PrtgProbeMapping => ({
  id, probeObjid: objid, probeName: `Probe ${objid}`, clientId, autoTicket: true, autoTicketSince: null, createdAt: '2026-01-01', ...over,
});
const mute = (objid: number): PrtgMute => ({
  sensorObjid: objid, sensorName: `Ping ${objid}`, deviceName: 'srv1', reason: 'ruido', mutedBy: 'u1', mutedAt: '2026-12-01T10:00:00Z',
});

describe('PrtgProbesComponent', () => {
  let fixture: ComponentFixture<PrtgProbesComponent>;
  let comp: PrtgProbesComponent;
  let svc: jasmine.SpyObj<PrtgService>;
  let dialog: MatDialog;
  let toast: ToastService;
  const el = () => fixture.nativeElement as HTMLElement;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    localStorage.removeItem(PRTG_PREFS_KEY);
    svc = jasmine.createSpyObj('PrtgService', ['getProbes', 'updateProbe', 'deleteProbe', 'getMutes', 'deleteMute']);
    svc.getProbes.and.returnValue(of([probe('a', 1, 'c1'), probe('b', 2, 'c2', { autoTicket: false })]));
    svc.getMutes.and.returnValue(of([mute(10), mute(11)]));
    const clients = jasmine.createSpyObj('ClientsService', ['getAll']);
    clients.getAll.and.returnValue(of([
      { id: 'c1', name: 'ACME', isActive: true }, { id: 'c2', name: 'Atalaya', isActive: true },
    ]));

    await TestBed.configureTestingModule({
      declarations: [PrtgProbesComponent],
      imports: [
        NoopAnimationsModule, FormsModule, MatDialogModule, MatIconModule, MatSlideToggleModule,
        MatButtonModule, MatTooltipModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, SharedModule,
      ],
      providers: [{ provide: PrtgService, useValue: svc }, { provide: ClientsService, useValue: clients }],
    }).compileComponents();
    fixture = TestBed.createComponent(PrtgProbesComponent);
    comp = fixture.componentInstance;
    dialog = TestBed.inject(MatDialog);
    toast = TestBed.inject(ToastService);
    fixture.detectChanges();
  });

  afterEach(() => localStorage.removeItem(PRTG_PREFS_KEY));

  it('lista probes con nombre de cliente resuelto y sin mat-table', () => {
    expect(el().querySelector('mat-table')).toBeNull();
    expect(el().querySelectorAll('.pp-row').length).toBe(2);
    expect(Array.from(el().querySelectorAll('.pp-row .adm-name')).map(n => n.textContent?.trim())).toEqual(['ACME', 'Atalaya']);
  });

  it('el buscador filtra por cliente o probe', () => {
    comp.search = 'atal';
    expect(comp.filtered.map(p => p.id)).toEqual(['b']);
    comp.search = 'probe 1';
    expect(comp.filtered.map(p => p.id)).toEqual(['a']);
    comp.search = 'zzz';
    fixture.detectChanges();
    expect(el().querySelector('.adm-empty')?.textContent).toContain('Ningún probe coincide');
  });

  describe('toggleAutoTicket', () => {
    it('actualiza optimista y llama al backend', () => {
      svc.updateProbe.and.returnValue(of(probe('b', 2, 'c2', { autoTicket: true })));
      comp.toggleAutoTicket(comp.probes[1], true);
      expect(svc.updateProbe).toHaveBeenCalledWith('b', { autoTicket: true });
      expect(comp.probes[1].autoTicket).toBe(true);
    });

    it('revierte y avisa si falla', () => {
      svc.updateProbe.and.returnValue(throwError(() => ({ error: { message: 'boom' } })));
      const error = spyOn(toast, 'error');
      comp.toggleAutoTicket(comp.probes[1], true);
      expect(comp.probes[1].autoTicket).toBe(false);
      expect(error).toHaveBeenCalledWith('boom');
    });
  });

  it('el diálogo recibe los objid ya mapeados y agrega el resultado', () => {
    const openSpy = spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(probe('z', 3, 'c1')) } as any);
    comp.openDialog();
    const cfg = openSpy.calls.mostRecent().args[1] as { data: { mappedObjids: number[] } };
    expect(cfg.data.mappedObjids).toEqual([1, 2]);
    expect(comp.probes.map(p => p.id)).toEqual(['a', 'b', 'z']);
  });

  it('al eliminar un probe lo quita del array local sin recargar', () => {
    spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
    svc.deleteProbe.and.returnValue(of(undefined));
    comp.deleteProbe(comp.probes[0]);
    expect(svc.deleteProbe).toHaveBeenCalledWith('a');
    expect(svc.getProbes).toHaveBeenCalledTimes(1);
    expect(comp.probes.map(p => p.id)).toEqual(['b']);
  });

  describe('sensores silenciados', () => {
    it('muestra una fila por sensor', async () => {
      await settle();
      expect(el().querySelectorAll('.pm-row').length).toBe(2);
    });

    it('quitar silencio saca la fila localmente', async () => {
      svc.deleteMute.and.returnValue(of(undefined));
      comp.unmute(comp.mutes[0]);
      expect(svc.deleteMute).toHaveBeenCalledWith(10);
      fixture.detectChanges();
      await settle();
      expect(comp.mutes.map(m => m.sensorObjid)).toEqual([11]);
      expect(el().querySelectorAll('.pm-row').length).toBe(1);
      expect(svc.getMutes).toHaveBeenCalledTimes(1);
    });

    it('si falla quitar silencio mantiene la fila y avisa', () => {
      svc.deleteMute.and.returnValue(throwError(() => ({ error: { message: 'nope' } })));
      const error = spyOn(toast, 'error');
      comp.unmute(comp.mutes[0]);
      expect(comp.mutes.length).toBe(2);
      expect(error).toHaveBeenCalledWith('nope');
    });
  });
});

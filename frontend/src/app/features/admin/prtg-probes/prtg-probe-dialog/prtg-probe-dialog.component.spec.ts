import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ReactiveFormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PrtgProbeDialogComponent } from './prtg-probe-dialog.component';
import { SharedModule } from '../../../../shared/shared.module';
import { PrtgService } from '../../../../core/services/prtg.service';
import { ClientsService } from '../../../../core/services/clients.service';
import type { PrtgProbeMapping } from '../../../../core/models/prtg.models';

describe('PrtgProbeDialogComponent', () => {
  let fixture: ComponentFixture<PrtgProbeDialogComponent>;
  let comp: PrtgProbeDialogComponent;
  let svc: jasmine.SpyObj<PrtgService>;
  let ref: jasmine.SpyObj<MatDialogRef<PrtgProbeDialogComponent>>;

  beforeEach(async () => {
    svc = jasmine.createSpyObj('PrtgService', ['getAvailableProbes', 'createProbe']);
    svc.getAvailableProbes.and.returnValue(of([
      { objid: 1, name: 'Casa central', connected: true, clientId: 'c1' },
      { objid: 2, name: 'Sucursal', connected: false, clientId: null },
    ]));
    ref = jasmine.createSpyObj('MatDialogRef', ['close']);
    const clients = jasmine.createSpyObj('ClientsService', ['getAll']);
    clients.getAll.and.returnValue(of([
      { id: 'c1', name: 'ACME', isActive: true }, { id: 'c2', name: 'Viejo', isActive: false },
    ]));

    await TestBed.configureTestingModule({
      declarations: [PrtgProbeDialogComponent],
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatSelectModule,
        MatButtonModule, MatProgressSpinnerModule, SharedModule],
      providers: [
        { provide: PrtgService, useValue: svc },
        { provide: ClientsService, useValue: clients },
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: { mappedObjids: [1] } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PrtgProbeDialogComponent);
    comp = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('carga probes disponibles y solo clientes activos', () => {
    expect(comp.probes.length).toBe(2);
    expect(comp.clients.map(c => c.id)).toEqual(['c1']);
  });

  it('los probes ya mapeados quedan deshabilitados', () => {
    expect(comp.isMapped(comp.probes[0])).toBe(true);
    expect(comp.isMapped(comp.probes[1])).toBe(false);
  });

  it('no es válido sin probe y cliente; guarda y cierra con el mapeo creado', () => {
    expect(comp.isValid).toBe(false);
    comp.form.patchValue({ probeObjid: 2, clientId: 'c1' });
    expect(comp.isValid).toBe(true);
    const created = { id: 'n' } as PrtgProbeMapping;
    svc.createProbe.and.returnValue(of(created));
    comp.save();
    expect(svc.createProbe).toHaveBeenCalledWith({ probeObjid: 2, probeName: 'Sucursal', clientId: 'c1' });
    expect(ref.close).toHaveBeenCalledWith(created);
  });
});

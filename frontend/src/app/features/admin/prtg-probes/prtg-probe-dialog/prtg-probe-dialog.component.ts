import { Component, DestroyRef, inject, Inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { PrtgService } from '../../../../core/services/prtg.service';
import { ClientsService } from '../../../../core/services/clients.service';
import { Client } from '../../../../core/models/client.models';
import type { AvailablePrtgProbe, PrtgProbeMapping } from '../../../../core/models/prtg.models';
import { ToastService } from '../../../../shared/components/toast/toast.service';

export interface PrtgProbeDialogData {
  mappedObjids: number[];
}

@Component({
    selector: 'app-prtg-probe-dialog',
    templateUrl: './prtg-probe-dialog.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class PrtgProbeDialogComponent implements OnInit {
  saving = false;
  loading = false;
  probesError = '';
  probes: AvailablePrtgProbe[] = [];
  clients: Client[] = [];

  form = new FormGroup({
    probeObjid: new FormControl<number | null>(null, [Validators.required]),
    clientId: new FormControl<string | null>(null, [Validators.required]),
  });

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: PrtgService,
    private readonly clientsSvc: ClientsService,
    private readonly toast: ToastService,
    private readonly dialogRef: MatDialogRef<PrtgProbeDialogComponent>,
    @Inject(MAT_DIALOG_DATA) readonly data: PrtgProbeDialogData,
  ) {}

  ngOnInit(): void {
    this.clientsSvc.getAll().pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(all => { this.clients = all.filter(c => c.isActive); });
    this.loading = true;
    this.svc.getAvailableProbes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: probes => { this.probes = probes; this.loading = false; },
      error: () => {
        this.probesError = 'No se pudieron cargar los probes de PRTG. Verificá la integración.';
        this.loading = false;
      },
    });
  }

  isMapped(p: AvailablePrtgProbe): boolean {
    return this.data.mappedObjids.includes(p.objid) || p.clientId !== null;
  }

  get isValid(): boolean { return this.form.valid; }

  save(): void {
    if (!this.isValid) return;
    const probe = this.probes.find(p => p.objid === this.form.controls.probeObjid.value);
    if (!probe) return;
    this.saving = true;
    this.svc.createProbe({
      probeObjid: probe.objid,
      probeName: probe.name,
      clientId: this.form.controls.clientId.value!,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (created: PrtgProbeMapping) => { this.toast.ok('Probe mapeado'); this.dialogRef.close(created); },
      error: (err: { error?: { message?: string } }) => {
        this.saving = false;
        this.toast.error(err?.error?.message ?? 'Error al guardar');
      },
    });
  }

  cancel(): void { this.dialogRef.close(null); }
}

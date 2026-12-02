import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FormBuilder, FormGroup } from '@angular/forms';
import { AlertsService } from '../../../core/services/alerts.service';
import type { UnifiAutoConfig } from '../../../core/models/alerts.models';

@Component({
  selector: 'app-alerts-config',
  templateUrl: './alerts-config.component.html',
  styleUrl: './alerts-config.component.scss',
})
export class AlertsConfigComponent implements OnInit {
  savingAuto = false;
  autoForm: FormGroup;
  readonly severityOptions = ['critical', 'high', 'medium', 'low'];
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private readonly svc: AlertsService,
    private readonly snackBar: MatSnackBar,
    private readonly fb: FormBuilder,
  ) {
    this.autoForm = this.fb.group({
      enabled: [false],
      severities: [['critical']],
      helpdeskTeamId: [null],
      tagIds: [[]],
    });
  }

  ngOnInit(): void { this.loadAutoConfig(); }

  loadAutoConfig(): void {
    this.svc.getAutoConfig().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: cfg => this.autoForm.patchValue(cfg),
    });
  }

  saveAutoConfig(): void {
    this.savingAuto = true;
    this.svc.patchAutoConfig(this.autoForm.value as UnifiAutoConfig).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: cfg => {
        this.autoForm.patchValue(cfg);
        this.savingAuto = false;
        this.snackBar.open('Configuración guardada', 'Cerrar', { duration: 3000 });
      },
      error: () => {
        this.savingAuto = false;
        this.snackBar.open('Error al guardar', 'Cerrar', { duration: 3000 });
      },
    });
  }
}

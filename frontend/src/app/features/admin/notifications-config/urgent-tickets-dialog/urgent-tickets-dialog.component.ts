import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NotificationsService } from '../../../../core/services/notifications.service';
import { UrgentBacklogPreview, UrgentBacklogPreviewItem } from '../../../../core/models/notification.models';
import { ExpirationType } from '../../../../core/models/notification.models';
import { daysUntilLabel, daysUntilLevel } from '../../../../shared/utils/urgency';
import { ToastService } from '../../../../shared/components/toast/toast.service';

export interface UrgentTicketsDialogData {
  minDays: number;
  maxDays: number;
}

@Component({
  selector: 'app-urgent-tickets-dialog',
  templateUrl: './urgent-tickets-dialog.component.html',
  styleUrl: './urgent-tickets-dialog.component.scss',
})
export class UrgentTicketsDialogComponent implements OnInit {
  loading = true;
  creating = false;
  preview: UrgentBacklogPreview | null = null;
  error: string | null = null;
  readonly displayedColumns = ['type', 'itemName', 'daysUntil'];

  constructor(
    private readonly dialogRef: MatDialogRef<UrgentTicketsDialogComponent>,
    @Inject(MAT_DIALOG_DATA) readonly data: UrgentTicketsDialogData,
    private readonly svc: NotificationsService,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    this.svc.getUrgentBacklogPreview(this.data.minDays, this.data.maxDays).subscribe({
      next: (preview) => {
        this.preview = preview;
        this.loading = false;
      },
      error: () => {
        this.error = 'No se pudo cargar la vista previa.';
        this.loading = false;
      },
    });
  }

  confirm(): void {
    this.creating = true;
    this.svc.createUrgentBacklogTickets(this.data.minDays, this.data.maxDays).subscribe({
      next: (result) => {
        this.dialogRef.close(result);
        const message = `${result.created} ticket${result.created !== 1 ? 's' : ''} creado${result.created !== 1 ? 's' : ''}` +
          (result.errors > 0 ? ` (${result.errors} error${result.errors !== 1 ? 'es' : ''})` : '');
        if (result.errors > 0) this.toast.warn(message);
        else this.toast.ok(message);
      },
      error: () => {
        this.creating = false;
        this.error = 'Error al crear los tickets.';
      },
    });
  }

  cancel(): void {
    this.dialogRef.close(null);
  }

  typeLabel(type: ExpirationType): string {
    const map: Record<ExpirationType, string> = {
      asset_warranty: 'Garantía',
      certificate:    'Certificado',
      domain:         'Dominio',
      software:       'Licencia',
    };
    return map[type];
  }

  daysLabel(item: UrgentBacklogPreviewItem): string {
    return daysUntilLabel(item.daysUntil);
  }

  daysClass(item: UrgentBacklogPreviewItem): string {
    return `days--${daysUntilLevel(item.daysUntil)}`;
  }
}

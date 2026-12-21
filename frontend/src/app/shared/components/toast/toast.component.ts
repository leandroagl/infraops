import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';

export type ToastIntent = 'ok' | 'warn' | 'error' | 'info';

export interface ToastLink {
  label: string;
  url: string;
}

export interface ToastData {
  intent: ToastIntent;
  message: string;
  link?: ToastLink;
}

/** Contenido del toast; se abre siempre vía ToastService (que define posición, duración y panel). */
@Component({
    selector: 'app-toast',
    templateUrl: './toast.component.html',
    styleUrl: './toast.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ToastComponent {
  constructor(
    @Inject(MAT_SNACK_BAR_DATA) readonly data: ToastData,
    readonly ref: MatSnackBarRef<ToastComponent>,
  ) {}
}

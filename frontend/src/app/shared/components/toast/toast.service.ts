import { Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ToastComponent, ToastData, ToastIntent, ToastLink } from './toast.component';

const SHORT_MS = 4000;
const LONG_MS = 7000;
/** Con link se deja más tiempo para alcanzar a hacer click. */
const LINK_MS = 8000;

/**
 * Formato único de toasts: abajo a la derecha, color por intención (ok · warn · error · info),
 * link opcional (ej. el ticket de Odoo recién creado). No usar `MatSnackBar.open` directo.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  constructor(private readonly snackBar: MatSnackBar) {}

  ok(message: string, link?: ToastLink): void { this.show('ok', message, link); }
  info(message: string, link?: ToastLink): void { this.show('info', message, link); }
  warn(message: string, link?: ToastLink): void { this.show('warn', message, link); }
  error(message: string, link?: ToastLink): void { this.show('error', message, link); }

  private show(intent: ToastIntent, message: string, link?: ToastLink): void {
    const data: ToastData = { intent, message, link };
    const base = intent === 'ok' || intent === 'info' ? SHORT_MS : LONG_MS;
    this.snackBar.openFromComponent(ToastComponent, {
      data,
      duration: link ? LINK_MS : base,
      horizontalPosition: 'end',
      verticalPosition: 'bottom',
      panelClass: 'toast-panel',
      politeness: intent === 'error' ? 'assertive' : 'polite',
    });
  }
}

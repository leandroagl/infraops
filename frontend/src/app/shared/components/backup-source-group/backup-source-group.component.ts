import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import type { VeeamTroubleshoot } from '../../utils/veeam-troubleshoot';

/**
 * Grupo de jobs de un servidor u origen de backup (Monitoreo y control Veeam): header con nombre, host y estado,
 * el aviso "Revisar configuración" si no respondió, y los jobs proyectados debajo.
 */
@Component({
    selector: 'app-backup-source-group',
    templateUrl: './backup-source-group.component.html',
    styleUrl: './backup-source-group.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class BackupSourceGroupComponent {
  @Input() title = '';
  @Input() subtitle: string | null = null;
  @Input() state: 'ok' | 'warn' | 'crit' = 'ok';
  /** Texto del indicador a la derecha (conectado / no responde / deshabilitado); null = sin indicador. */
  @Input() badge: string | null = null;
  @Input() troubleshoot: VeeamTroubleshoot | null = null;
  @Input() error: string | null = null;
}

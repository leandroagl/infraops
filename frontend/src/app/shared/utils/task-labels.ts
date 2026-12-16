import { TaskStatus, TaskType } from '../../core/models/task.models';
import { DialogIntent } from '../components/dialog-shell/dialog-shell.component';

/** Texto legible en español para un TaskStatus. */
export function statusLabel(status: TaskStatus): string {
  const labels: Record<TaskStatus, string> = {
    PENDING:     'Pendiente',
    IN_PROGRESS: 'En curso',
    DONE:        'Listo',
    ESCALATED:   'Escalado',
    NOT_DONE:    'No hecho',
  };
  return labels[status] ?? status;
}

/** Clase CSS badge para un TaskStatus. */
export function statusBadge(status: TaskStatus): string {
  const map: Record<TaskStatus, string> = {
    PENDING:     'badge--neutral',
    IN_PROGRESS: 'badge--accent',
    DONE:        'badge--ok',
    ESCALATED:   'badge--warn',
    NOT_DONE:    'badge--crit',
  };
  return map[status] ?? 'badge--neutral';
}

/** Label corta en español para un TaskType (uso en tablas). */
export function typeLabel(type: TaskType): string {
  const labels: Record<TaskType, string> = {
    SERVER_HOST_MAINTENANCE:    'VMware / BMC',
    WINDOWS_DOMAIN_MAINTENANCE: 'Windows / AD',
    QNAP_MAINTENANCE:           'QNAP/NAS',
    VEEAM_BACKUP:               'Veeam',
    ROUTER_MAINTENANCE:         'Router / FW',
    TERMINAL_MAINTENANCE:       'Terminales',
    SITE_VISIT:                 'Visita',
    AV_CONTROL:                 'Antivirus',
    UPS_CONTROL:                'UPS',
    ENDPOINT_INVENTORY:         'Inventario',
    EXPIRATION_CONTROL:         'Vencimiento',
  };
  return labels[type] ?? '';
}

/** Label larga en español para un TaskType (uso en drawers y listas). */
export function typeLabelLong(type: TaskType): string {
  const labels: Record<TaskType, string> = {
    SERVER_HOST_MAINTENANCE:    'Mantenimiento de hosts VMware',
    WINDOWS_DOMAIN_MAINTENANCE: 'Mantenimiento Windows y dominios',
    QNAP_MAINTENANCE:           'Mantenimiento QNAP/NAS',
    VEEAM_BACKUP:               'Mantenimiento de backups Veeam',
    ROUTER_MAINTENANCE:         'Mantenimiento de router y firewall',
    TERMINAL_MAINTENANCE:       'Visita de terminales',
    SITE_VISIT:                 'Visita presencial',
    AV_CONTROL:                 'Control antivirus',
    UPS_CONTROL:                'Control UPS',
    ENDPOINT_INVENTORY:         'Inventario',
    EXPIRATION_CONTROL:         'Vencimiento de licencia, dominio, garantía o certificado',
  };
  return labels[type] ?? '';
}

/** Label legible para un subtipo de vencimiento (expirationType). */
export function expirationTypeLabel(expirationType: string | null | undefined): string {
  const map: Record<string, string> = {
    asset_warranty: 'Garantía',
    certificate:    'Certificado',
    domain:         'Dominio',
    software:       'Licencia',
    service_review: 'Revisión de servicio',
  };
  return (expirationType && map[expirationType]) ? map[expirationType] : 'Vencimiento';
}

/** Clase CSS badge para un TaskType. */
export function typeBadge(type: TaskType): string {
  const map: Record<TaskType, string> = {
    SERVER_HOST_MAINTENANCE:    'badge--vmware',
    WINDOWS_DOMAIN_MAINTENANCE: 'badge--win',
    QNAP_MAINTENANCE:           'badge--nas',
    VEEAM_BACKUP:               'badge--bkp',
    ROUTER_MAINTENANCE:         'badge--net',
    TERMINAL_MAINTENANCE:       'badge--purple',
    SITE_VISIT:                 'badge--purple',
    AV_CONTROL:                 'badge--av',
    UPS_CONTROL:                'badge--ups',
    ENDPOINT_INVENTORY:         'badge--neutral',
    EXPIRATION_CONTROL:         'badge--warn',
  };
  return map[type] ?? 'badge--neutral';
}

/** Intención de color de un popup ligado a un TaskType (mismo color que su badge). */
export function typeIntent(type: TaskType): DialogIntent {
  return typeBadge(type).replace('badge--', '') as DialogIntent;
}

/** Color CSS de un TaskType (mismo que su badge), para puntos y acentos de cards. */
export function typeColor(type: TaskType): string {
  return `var(--${typeIntent(type)})`;
}

import { RouterKind } from '../../../../core/models/router-doc.models';

export interface ChecklistOption {
  value: string;
  label: string;
}

export interface ChecklistItem {
  control: string;
  question: string;
  options: ChecklistOption[];
  /** "↳ dónde mirar" (MikroTik); null = sin ayuda. */
  help: string | null;
  kinds: RouterKind[];
}

/** Valores que disparan el recordatorio de ticket Odoo (regla 1). */
export const NEGATIVE_VALUES = ['pending', 'remaining', 'found', 'no', 'problem', 'errors'];

const ALL_KINDS: RouterKind[] = ['mikrotik', 'unifi', 'other'];

/** Checklist por router. "Versión instalada" (texto, si Actualizado) la maneja el form aparte. */
export const ROUTER_CHECK_ITEMS: ChecklistItem[] = [
  {
    control: 'firmware',
    question: 'Firmware',
    options: [
      { value: 'up_to_date', label: 'Al día' },
      { value: 'updated', label: 'Actualizado' },
      { value: 'pending', label: 'Pendiente' },
    ],
    help: 'System → Packages → Check For Updates',
    kinds: ALL_KINDS,
  },
  {
    control: 'backup',
    question: 'Backup de config',
    options: [
      { value: 'yes', label: 'Sí' },
      { value: 'no', label: 'No' },
    ],
    help: null,
    kinds: ALL_KINDS,
  },
  {
    control: 'vpnDisabledUsers',
    question: 'Usuarios VPN deshabilitados',
    options: [
      { value: 'none', label: 'Ninguno' },
      { value: 'removed', label: 'Eliminados' },
      { value: 'remaining', label: 'Quedan' },
    ],
    help: 'PPP → Secrets (filas grises)',
    kinds: ['mikrotik'],
  },
  {
    control: 'natOpenNoAddressList',
    question: 'NAT abiertos al mundo sin address-list',
    options: [
      { value: 'none', label: 'Ninguno' },
      { value: 'found', label: 'Hay' },
    ],
    help: 'IP → Firewall → NAT: dstnat sin src-address-list',
    kinds: ['mikrotik'],
  },
  {
    control: 'dualIsp',
    question: 'Ambos proveedores activos',
    options: [
      { value: 'yes', label: 'Sí' },
      { value: 'no', label: 'No' },
      { value: 'single', label: '1 solo ISP' },
    ],
    help: 'IP → Routes: default routes activas',
    kinds: ALL_KINDS,
  },
];

/** Checklist por par HA MikroTik (una vez por par). */
export const HA_CHECK_ITEMS: ChecklistItem[] = [
  {
    control: 'vrrpRoles',
    question: 'Roles VRRP correctos',
    options: [
      { value: 'ok', label: 'OK' },
      { value: 'problem', label: 'Problema' },
    ],
    help: 'Interfaces → VRRP, flag R solo en el master',
    kinds: ['mikrotik'],
  },
  {
    control: 'priority',
    question: 'Prioridad master > backup',
    options: [
      { value: 'ok', label: 'OK' },
      { value: 'problem', label: 'Problema' },
    ],
    help: 'Interfaces → VRRP → Priority',
    kinds: ['mikrotik'],
  },
  {
    control: 'sameVersion',
    question: 'Misma versión de RouterOS',
    options: [
      { value: 'ok', label: 'OK' },
      { value: 'problem', label: 'Problema' },
    ],
    help: 'System → Packages en ambos',
    kinds: ['mikrotik'],
  },
  {
    control: 'syncScript',
    question: 'Script de sync sin errores',
    options: [
      { value: 'ok', label: 'OK' },
      { value: 'errors', label: 'Con errores' },
      { value: 'none', label: 'Sin script' },
    ],
    help: 'Log topic script · System → Scheduler',
    kinds: ['mikrotik'],
  },
];

export const UNIFI_NOT_APPLICABLE = 'VRRP, usuarios VPN y NAT no aplican (lo gestiona el controller)';

export const TICKET_REMINDER = 'Abrí el ticket en Odoo antes de resolver o escalar';

import { AuditAction, AuditResult } from '../../core/models/audit.models';

const ACTION_LABELS: Record<AuditAction, string> = {
  LOGIN: 'Login',
  LOGIN_FAILED: 'Login fallido',
  LOGIN_LOCKED: 'Cuenta bloqueada',
  LOGOUT: 'Logout',
  TOKEN_REUSE: 'Reuso de sesión',
  PASSWORD_CHANGED: 'Cambio de contraseña',
  USER_CREATED: 'Usuario creado',
  USER_UPDATED: 'Usuario modificado',
  USER_DELETED: 'Usuario eliminado',
  USER_UNLOCKED: 'Usuario desbloqueado',
  SESSION_REVOKED: 'Sesiones cerradas',
  INTEGRATION_CONFIG_UPDATED: 'Integración modificada',
  AUDIT_PURGED: 'Auditoría purgada',
};

const RESULT_LABELS: Record<AuditResult, string> = {
  OK: 'OK',
  UNAUTHORIZED: 'Rechazado',
  LOCKED: 'Bloqueado',
  ERROR: 'Error',
};

export function auditActionLabel(a: AuditAction): string {
  return ACTION_LABELS[a] ?? a;
}

export function auditResultLabel(r: AuditResult): string {
  return RESULT_LABELS[r] ?? r;
}

/** Color semántico del resultado (clases .ok/.warn/.crit del design system). */
export function auditResultState(r: AuditResult): 'ok' | 'warn' | 'crit' {
  if (r === 'OK') return 'ok';
  if (r === 'ERROR') return 'warn';
  return 'crit';
}

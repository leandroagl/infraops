// Auditoría de seguridad (GET /audit-logs). Ver backend/src/audit.

export type AuditAction =
  | 'LOGIN'
  | 'LOGIN_FAILED'
  | 'LOGIN_LOCKED'
  | 'LOGOUT'
  | 'TOKEN_REUSE'
  | 'PASSWORD_CHANGED'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DELETED'
  | 'USER_UNLOCKED'
  | 'SESSION_REVOKED'
  | 'INTEGRATION_CONFIG_UPDATED'
  | 'AUDIT_PURGED';

export const AUDIT_ACTIONS: AuditAction[] = [
  'LOGIN', 'LOGIN_FAILED', 'LOGIN_LOCKED', 'LOGOUT', 'TOKEN_REUSE', 'PASSWORD_CHANGED',
  'USER_CREATED', 'USER_UPDATED', 'USER_DELETED', 'USER_UNLOCKED', 'SESSION_REVOKED',
  'INTEGRATION_CONFIG_UPDATED', 'AUDIT_PURGED',
];

export type AuditResult = 'OK' | 'UNAUTHORIZED' | 'LOCKED' | 'ERROR';

export const AUDIT_RESULTS: AuditResult[] = ['OK', 'UNAUTHORIZED', 'LOCKED', 'ERROR'];

export interface AuditFilters {
  userId?: string;
  action?: AuditAction;
  result?: AuditResult;
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD, inclusive */
  to?: string;
}

export interface AuditLogItem {
  id: string;
  createdAt: string;
  action: AuditAction;
  result: AuditResult;
  email: string | null;
  userId: string | null;
  userName: string | null;
  ip: string;
  detail: Record<string, unknown> | null;
}

export interface AuditSummary {
  total: number;
  loginsOk: number;
  loginsFailed: number;
  activeUsers: number;
}

export interface AuditListResult {
  items: AuditLogItem[];
  total: number;
  summary: AuditSummary;
}

export interface SuspiciousIp {
  ip: string;
  attempts: number;
  last: string;
}

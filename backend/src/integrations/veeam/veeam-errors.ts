/**
 * Por qué no se pudo leer un servidor Veeam: guía el aviso "Revisar configuración".
 * disabled = apagado en Admin → Backups (no se intenta conectar).
 */
export type VeeamErrorKind = 'dns' | 'timeout' | 'refused' | 'auth' | 'version' | 'disabled' | 'other';

const DNS_CODES = ['ENOTFOUND', 'EAI_AGAIN'];
const TIMEOUT_CODES = ['ETIMEDOUT', 'ECONNABORTED', 'EHOSTUNREACH', 'ENETUNREACH'];
const REFUSED_CODES = ['ECONNREFUSED', 'ECONNRESET', 'EPROTO'];

/** Tipo de falla de conexión con el VBR (errores de axios/Node y los propios de VeeamService). */
export function classifyVeeamError(err: unknown): Exclude<VeeamErrorKind, 'disabled'> {
  const e = (err ?? {}) as { code?: string; message?: string; response?: { status?: number } };
  const status = e.response?.status;
  if (status === 401 || status === 403) return 'auth';
  const code = e.code ?? '';
  if (DNS_CODES.includes(code)) return 'dns';
  if (TIMEOUT_CODES.includes(code)) return 'timeout';
  if (REFUSED_CODES.includes(code)) return 'refused';
  const msg = (e.message ?? '').toLowerCase();
  if (/timeout|timed out/.test(msg)) return 'timeout';
  if (msg.includes('versión de api')) return 'version';
  if (msg.includes('authentication failed')) return 'auth';
  return 'other';
}

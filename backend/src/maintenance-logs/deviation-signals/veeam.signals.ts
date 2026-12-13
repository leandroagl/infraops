import { VeeamBackupPayload } from '../log-item.interface';

export function anyVmWithoutBackup(payload: VeeamBackupPayload): boolean {
  return payload.vms.some((vm) => vm.coverage === 'no_backup');
}

// Un "Guardar progreso" puede traer la prueba sin resultado: no cuenta hasta que lo tenga
// (los desvíos se crean al guardar y no se borran).
function restoreResult(payload: VeeamBackupPayload): 'ok' | 'warning' | 'error' | null {
  const t = payload.restoreTest;
  if (!t?.done) return null;
  return t.result === 'ok' || t.result === 'warning' || t.result === 'error' ? t.result : null;
}

/** Se hizo la prueba de restore: lleva tiempo, el desvío permite cargar el ticket con las horas. */
export function restoreTestDone(payload: VeeamBackupPayload): boolean {
  return restoreResult(payload) !== null;
}

export function restoreTestWithProblems(payload: VeeamBackupPayload): boolean {
  const r = restoreResult(payload);
  return r === 'warning' || r === 'error';
}

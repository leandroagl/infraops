import { VeeamBackupPayload } from '../log-item.interface';
import { anyVmWithoutBackup, minFullsInMonth, restoreTestDone, restoreTestWithProblems } from './veeam.signals';

describe('veeam deviation signals', () => {
  describe('anyVmWithoutBackup', () => {
    it('es true si alguna VM tiene coverage no_backup', () => {
      const payload: VeeamBackupPayload = {
        type: 'VEEAM_BACKUP',
        notes: null,
        vms: [
          { vmName: 'VM1', coverage: 'job', fullsInMonth: 2 },
          { vmName: 'VM2', coverage: 'no_backup', fullsInMonth: null },
        ],
      };
      expect(anyVmWithoutBackup(payload)).toBe(true);
    });

    it('es false si todas las VMs tienen alguna cobertura', () => {
      const payload: VeeamBackupPayload = {
        type: 'VEEAM_BACKUP',
        notes: null,
        vms: [
          { vmName: 'VM1', coverage: 'job', fullsInMonth: 2 },
          { vmName: 'VM2', coverage: 'agent', fullsInMonth: 1 },
          { vmName: 'VM3', coverage: 'excluded', fullsInMonth: null },
        ],
      };
      expect(anyVmWithoutBackup(payload)).toBe(false);
    });

    it('es false si no hay VMs registradas', () => {
      const payload: VeeamBackupPayload = { type: 'VEEAM_BACKUP', notes: null, vms: [] };
      expect(anyVmWithoutBackup(payload)).toBe(false);
    });
  });

  describe('minFullsInMonth', () => {
    const payload = (vms: VeeamBackupPayload['vms']): VeeamBackupPayload => ({ type: 'VEEAM_BACKUP', notes: null, vms });

    it('devuelve el mínimo de fulls entre VMs con job o agent', () => {
      expect(minFullsInMonth(payload([
        { vmName: 'VM1', coverage: 'job', fullsInMonth: 3 },
        { vmName: 'VM2', coverage: 'agent', fullsInMonth: 1 },
      ]))).toBe(1);
      expect(minFullsInMonth(payload([{ vmName: 'VM1', coverage: 'job', fullsInMonth: 0 }]))).toBe(0);
    });

    it('ignora excluidas, sin backup y fulls desconocidos (null)', () => {
      expect(minFullsInMonth(payload([
        { vmName: 'VM1', coverage: 'job', fullsInMonth: 2 },
        { vmName: 'VM2', coverage: 'excluded', fullsInMonth: 0 },
        { vmName: 'VM3', coverage: 'no_backup', fullsInMonth: 0 },
        { vmName: 'VM4', coverage: 'job', fullsInMonth: null },
      ]))).toBe(2);
    });

    it('null si no queda ninguna VM que cuente', () => {
      expect(minFullsInMonth(payload([]))).toBeNull();
      expect(minFullsInMonth(payload([{ vmName: 'VM1', coverage: 'job', fullsInMonth: null }]))).toBeNull();
    });
  });

  describe('prueba de restore', () => {
    const base: VeeamBackupPayload = { type: 'VEEAM_BACKUP', notes: null, vms: [] };
    const done = (result: 'ok' | 'warning' | 'error'): VeeamBackupPayload => ({
      ...base,
      restoreTest: { done: true, cycle: 1, vmName: 'DC', type: 'files', what: null, pointDate: '2026-12-11', durationMin: 8, result, note: null, completesCycle: false },
    });

    it('restoreTestDone: true si se registró la prueba (para cargar el ticket con el tiempo)', () => {
      expect(restoreTestDone(done('ok'))).toBe(true);
    });
    it('restoreTestDone: false si no se hizo o el log es viejo', () => {
      expect(restoreTestDone({ ...base, restoreTest: { done: false, cycle: 1 } })).toBe(false);
      expect(restoreTestDone(base)).toBe(false);
    });
    it('prueba a medio cargar (guardar progreso sin resultado) no cuenta para ninguna señal', () => {
      const draft = { ...done('ok'), restoreTest: { ...(done('ok').restoreTest as object), result: null } } as unknown as VeeamBackupPayload;
      expect(restoreTestDone(draft)).toBe(false);
      expect(restoreTestWithProblems(draft)).toBe(false);
    });

    it('restoreTestWithProblems: true con Warning o Error, false con OK', () => {
      expect(restoreTestWithProblems(done('warning'))).toBe(true);
      expect(restoreTestWithProblems(done('error'))).toBe(true);
      expect(restoreTestWithProblems(done('ok'))).toBe(false);
      expect(restoreTestWithProblems(base)).toBe(false);
    });
  });
});

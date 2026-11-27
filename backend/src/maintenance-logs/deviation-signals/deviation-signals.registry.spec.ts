import { TaskType } from '../../tasks/task-type.enum';
import { AvControlPayload, QnapPayload } from '../log-item.interface';
import { getDeviationSignals } from './deviation-signals.registry';

describe('deviation signals registry', () => {
  it('devuelve las señales de QNAP con sus keys esperadas', () => {
    const keys = getDeviationSignals(TaskType.QNAP_MAINTENANCE).map((s) => s.key);
    expect(keys).toEqual(['anyDiskWithError', 'maxUsedSpacePct']);
  });

  it('devuelve la señal de Veeam esperada', () => {
    const keys = getDeviationSignals(TaskType.VEEAM_BACKUP).map((s) => s.key);
    expect(keys).toEqual(['anyVmWithoutBackup']);
  });

  it('devuelve las señales de Windows Domain con sus keys esperadas', () => {
    const keys = getDeviationSignals(TaskType.WINDOWS_DOMAIN_MAINTENANCE).map((s) => s.key);
    expect(keys).toEqual([
      'anyServerWithPendingUpdates',
      'anyServerWithRestartScriptError',
      'anyDcWithReplIssue',
      'anyDcWithDnsIssue',
      'anyDcWithSysvolIssue',
    ]);
  });

  it('devuelve las señales de AV_CONTROL con sus keys esperadas, todas numéricas', () => {
    const signals = getDeviationSignals(TaskType.AV_CONTROL);
    expect(signals.map((s) => s.key)).toEqual([
      'maxLicenseUsagePct',
      'minLicenseUsagePct',
      'totalOfflineDevices',
      'totalOutdatedDevices',
      'totalActiveDetections',
    ]);
    expect(signals.every((s) => s.valueType === 'number')).toBe(true);
  });

  it('el compute de las señales de AV_CONTROL usa el payload', () => {
    const payload: AvControlPayload = {
      type: 'AV_CONTROL',
      licenses: [
        {
          infradocSoftwareId: 1,
          productName: 'Trend Micro Worry-Free',
          licenseType: 'Device',
          seats: 10,
          devicesInConsole: 12,
          offlineDevices: 2,
          offlineHostnames: 'PC-01, PC-07',
          decommissionedRemoved: 1,
          outdatedDevices: 3,
          autoResolvedDetections: 9,
          activeDetections: 1,
          activeDetectionsDetail: 'PC-03: Trojan.Generic',
        },
      ],
    };
    const byKey = new Map(getDeviationSignals(TaskType.AV_CONTROL).map((s) => [s.key, s]));
    expect(byKey.get('maxLicenseUsagePct')!.compute(payload)).toBe(120);
    expect(byKey.get('minLicenseUsagePct')!.compute(payload)).toBe(120);
    expect(byKey.get('totalOfflineDevices')!.compute(payload)).toBe(2);
    expect(byKey.get('totalOutdatedDevices')!.compute(payload)).toBe(3);
    expect(byKey.get('totalActiveDetections')!.compute(payload)).toBe(1);
  });

  it('devuelve array vacío para un TaskType sin señales configuradas todavía', () => {
    expect(getDeviationSignals(TaskType.TERMINAL_MAINTENANCE)).toEqual([]);
  });

  it('el compute de cada señal registrada da el mismo resultado que la función standalone', () => {
    const payload: QnapPayload = {
      type: 'QNAP_MAINTENANCE',
      qnap: [
        {
          deviceId: 1,
          deviceName: 'NAS-1',
          diskCount: 4,
          totalSpaceGB: 100,
          usedSpaceGB: 90,
          disksWithError: [],
          raidStatus: 'ok',
          firmwareVersion: '5.0',
          firmwareUpdated: true,
        },
      ],
    };
    const signals = getDeviationSignals(TaskType.QNAP_MAINTENANCE);
    const maxUsed = signals.find((s) => s.key === 'maxUsedSpacePct')!;
    expect(maxUsed.compute(payload)).toBe(90);
    expect(maxUsed.valueType).toBe('number');

    const anyError = signals.find((s) => s.key === 'anyDiskWithError')!;
    expect(anyError.compute(payload)).toBe(false);
    expect(anyError.valueType).toBe('boolean');
  });
});

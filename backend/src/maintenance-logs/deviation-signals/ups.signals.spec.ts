import { UpsControlPayload, UpsUnitEntry } from '../log-item.interface';
import {
  anyAlarmPresent,
  anyBatteryToReplace,
  anyUpsCommDown,
  anyUpsOverloaded,
} from './ups.signals';

function unit(overrides: Partial<UpsUnitEntry> = {}): UpsUnitEntry {
  return {
    infradocAssetId: 1,
    name: 'UPS Rack Principal',
    batteryInstalled: null,
    batteryState: 'ok',
    alarmsPresent: false,
    alarmsText: null,
    loadState: 'ok',
    commState: 'ok',
    ...overrides,
  };
}

function payload(...units: UpsUnitEntry[]): UpsControlPayload {
  return { type: 'UPS_CONTROL', units };
}

describe('ups deviation signals', () => {
  describe('anyBatteryToReplace', () => {
    it('true si alguna unidad tiene batería a reemplazar', () => {
      const p = payload(unit({ batteryState: 'ok' }), unit({ infradocAssetId: 2, batteryState: 'replace' }));
      expect(anyBatteryToReplace(p)).toBe(true);
    });

    it('false si todas reportan batería y ninguna a reemplazar', () => {
      const p = payload(unit({ batteryState: 'ok' }), unit({ infradocAssetId: 2, batteryState: 'degraded' }));
      expect(anyBatteryToReplace(p)).toBe(false);
    });

    it('null si ninguna unidad trae batteryState', () => {
      expect(anyBatteryToReplace(payload(unit({ batteryState: null })))).toBeNull();
    });

    it('null si no hay unidades', () => {
      expect(anyBatteryToReplace(payload())).toBeNull();
    });
  });

  describe('anyAlarmPresent', () => {
    it('true si alguna unidad tiene alarma', () => {
      const p = payload(unit({ alarmsPresent: false }), unit({ infradocAssetId: 2, alarmsPresent: true }));
      expect(anyAlarmPresent(p)).toBe(true);
    });

    it('null si ninguna unidad trae alarmsPresent', () => {
      expect(anyAlarmPresent(payload(unit({ alarmsPresent: null })))).toBeNull();
    });
  });

  describe('anyUpsOverloaded', () => {
    it('true si alguna unidad está sobrecargada', () => {
      const p = payload(unit({ loadState: 'ok' }), unit({ infradocAssetId: 2, loadState: 'overloaded' }));
      expect(anyUpsOverloaded(p)).toBe(true);
    });

    it('null si ninguna unidad trae loadState', () => {
      expect(anyUpsOverloaded(payload(unit({ loadState: null })))).toBeNull();
    });
  });

  describe('anyUpsCommDown', () => {
    it('true si alguna unidad está sin comunicación', () => {
      const p = payload(unit({ commState: 'ok' }), unit({ infradocAssetId: 2, commState: 'down' }));
      expect(anyUpsCommDown(p)).toBe(true);
    });

    it('not_managed no cuenta como sin comunicación', () => {
      const p = payload(unit({ commState: 'not_managed' }), unit({ infradocAssetId: 2, commState: 'ok' }));
      expect(anyUpsCommDown(p)).toBe(false);
    });

    it('null si ninguna unidad trae commState', () => {
      expect(anyUpsCommDown(payload(unit({ commState: null })))).toBeNull();
    });
  });
});

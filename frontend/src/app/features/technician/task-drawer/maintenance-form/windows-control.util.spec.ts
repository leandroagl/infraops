import { InfraAsset } from '../../../../core/models/infradoc.models';
import { DcHealthSnapshot } from '../../../../core/models/maintenance-log.models';
import {
  emptyControlValue,
  findDcSnapshot,
  isControlComplete,
  parseDcSnapshot,
  toControlValue,
  toWindowsEntry,
  WindowsControlValue,
} from './windows-control.util';

const dc = (assetId: number, name: string): InfraAsset => ({
  assetId, name, ip: null, bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1: null, uri2: null,
});
const dcs = [dc(5, 'DC01'), dc(6, 'DC02')];

const snap = (overrides: Partial<DcHealthSnapshot> = {}): DcHealthSnapshot => ({
  is_dc: true, dc_name: 'DC01', domain: 'contoso.local', collected_at: '2026-06-17T10:00:00Z',
  repl_healthy: true, repl_failures: 0, repl_partners: 1, repl_max_age_hours: 1,
  dns_test_pass: true, dns_service_ok: true, dns_srv_ok: true, dns_zone_count: 3,
  sysvol_state_ok: true, sysvol_backlog: 0, sysvol_replication: 'DFSR', warnings: [], ...overrides,
});

describe('windows-control.util', () => {
  describe('parseDcSnapshot', () => {
    it('vacío: sin snapshot y sin error', () => {
      expect(parseDcSnapshot('  ')).toEqual({ snapshot: null, error: null });
    });

    it('acepta BOM y saltos de línea', () => {
      expect(parseDcSnapshot(`\uFEFF
${JSON.stringify(snap(), null, 2)}
`).snapshot?.dc_name).toBe('DC01');
    });

    for (const raw of ['{mal', 'null', '[]', '"x"', '{}']) {
      it(`JSON inválido: ${raw}`, () => {
        expect(parseDcSnapshot(raw)).toEqual({ snapshot: null, error: 'JSON inválido' });
      });
    }

    it('sin los chequeos del script: incompleto', () => {
      expect(parseDcSnapshot('{"is_dc":true}')).toEqual({ snapshot: null, error: 'JSON incompleto: volver a correr el script' });
      expect(parseDcSnapshot(JSON.stringify(snap({ sysvol_state_ok: undefined }))).snapshot).toBeNull();
    });

    it('un chequeo en null es válido (DC único sin replicación)', () => {
      expect(parseDcSnapshot(JSON.stringify(snap({ repl_healthy: null }))).snapshot).not.toBeNull();
    });

    it('is_dc false', () => {
      expect(parseDcSnapshot('{"is_dc":false}'))
        .toEqual({ snapshot: null, error: 'Este equipo no es un controlador de dominio' });
    });
  });

  describe('findDcSnapshot', () => {
    it('por assetId aunque el orden no coincida', () => {
      expect(findDcSnapshot([snap({ assetId: 6, dc_name: 'X' })], dcs, 1)?.dc_name).toBe('X');
    });

    it('solo se guardó el segundo: el primero queda vacío', () => {
      expect(findDcSnapshot([snap({ assetId: 6 })], dcs, 0)).toBeNull();
    });

    it('log viejo: por dc_name, sin mayúsculas ni sufijo de dominio', () => {
      expect(findDcSnapshot([snap({ dc_name: 'dc02.contoso.local' })], dcs, 1)).not.toBeNull();
      expect(findDcSnapshot([snap({ dc_name: 'dc02.contoso.local' })], dcs, 0)).toBeNull();
    });

    it('log viejo sin coincidencia de nombre: por posición si hay igual cantidad', () => {
      expect(findDcSnapshot([snap({ dc_name: 'A' }), snap({ dc_name: 'B' })], dcs, 1)?.dc_name).toBe('B');
    });

    it('log viejo: si solo coincide un nombre, el otro va por posición', () => {
      const saved = [snap({ dc_name: 'DC01' }), snap({ dc_name: 'SRV-DC02' })];
      expect(findDcSnapshot(saved, dcs, 0)?.dc_name).toBe('DC01');
      expect(findDcSnapshot(saved, dcs, 1)?.dc_name).toBe('SRV-DC02');
    });

    it('log viejo: por posición no toma el snapshot de otro DC', () => {
      const saved = [snap({ dc_name: 'X' }), snap({ dc_name: 'DC01' })];
      expect(findDcSnapshot(saved, dcs, 1)).toBeNull();
    });

    it('log viejo sin coincidencia y distinta cantidad: null', () => {
      expect(findDcSnapshot([snap({ dc_name: 'A' })], dcs, 0)).toBeNull();
    });
  });

  describe('isControlComplete', () => {
    const v: WindowsControlValue = { updates: 'ok', restartScript: 'ok', notChecked: false, notCheckedReason: '' };

    it('ambos campos cargados', () => expect(isControlComplete(v)).toBe(true));
    it('falta uno', () => expect(isControlComplete({ ...v, updates: null })).toBe(false));
    it('no se pudo, con motivo', () => {
      expect(isControlComplete({ updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado' })).toBe(true);
    });
    it('no se pudo, motivo en blanco', () => {
      expect(isControlComplete({ ...v, notChecked: true, notCheckedReason: '   ' })).toBe(false);
    });
  });

  describe('conversión valor ↔ entry', () => {
    const asset = dcs[0];

    it('emptyControlValue: todo sin controlar', () => {
      expect(emptyControlValue()).toEqual({ updates: null, restartScript: null, notChecked: false, notCheckedReason: '' });
    });

    it('toWindowsEntry: notChecked descarta valores y recorta el motivo', () => {
      expect(toWindowsEntry(asset, { updates: 'ok', restartScript: 'ok', notChecked: true, notCheckedReason: ' apagado ' }))
        .toEqual({ serverId: 5, serverName: 'DC01', updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado' });
    });

    it('toWindowsEntry: controlado no agrega notChecked', () => {
      expect(toWindowsEntry(asset, { updates: 'ok', restartScript: 'no_task', notChecked: false, notCheckedReason: '' }))
        .toEqual({ serverId: 5, serverName: 'DC01', updates: 'ok', restartScript: 'no_task' });
    });

    it('toControlValue: log viejo sin notChecked', () => {
      expect(toControlValue({ serverId: 1, serverName: 'a', updates: 'ok', restartScript: 'ok' }))
        .toEqual({ updates: 'ok', restartScript: 'ok', notChecked: false, notCheckedReason: '' });
    });
  });
});

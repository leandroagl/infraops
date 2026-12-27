import { InfraAsset } from '../../../../core/models/infradoc.models';
import { DcHealthSnapshot } from '../../../../core/models/maintenance-log.models';
import { findDcSnapshot, isControlComplete, parseDcSnapshot, WindowsControlValue } from './windows-control.util';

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
      expect(parseDcSnapshot('﻿\r\n{"is_dc":true,"dc_name":"DC01"}\r\n').snapshot?.dc_name).toBe('DC01');
    });

    for (const raw of ['{mal', 'null', '[]', '"x"', '{}']) {
      it(`JSON inválido: ${raw}`, () => {
        expect(parseDcSnapshot(raw)).toEqual({ snapshot: null, error: 'JSON inválido' });
      });
    }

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
});

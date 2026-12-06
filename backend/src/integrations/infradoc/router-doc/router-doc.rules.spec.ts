import { computeRouterMissing, haRole, haWarnings, pairHa, routerKind } from './router-doc.rules';
import { RouterDocEntry } from './router-doc.types';

type Base = Omit<RouterDocEntry, 'missing' | 'warnings' | 'infradocUrl'>;

function base(overrides: Partial<Base> = {}): Base {
  return {
    assetId: 1,
    name: 'RT-01',
    kind: 'mikrotik',
    make: 'Mikrotik',
    model: 'RB4011',
    firmware: '7.16',
    purchaseDate: '2024-01-01',
    ip: '192.168.1.1',
    url: null,
    locationId: 3,
    ...overrides,
  };
}

function entry(overrides: Partial<RouterDocEntry> = {}): RouterDocEntry {
  return { ...base(), missing: [], warnings: [], infradocUrl: 'https://doc/x', ...overrides };
}

const locName = (id: number | null) => (id === null ? 'Sin sede' : `Sede ${id}`);

describe('router-doc rules', () => {
  describe('routerKind', () => {
    it.each([
      ['Mikrotik', 'mikrotik'],
      ['MikroTik ', 'mikrotik'],
      ['mikrotik', 'mikrotik'],
      ['Unifi', 'unifi'],
      ['Ubiquiti', 'unifi'],
      ['Fortinet', 'other'],
      [null, 'other'],
    ])('%s → %s', (make, kind) => {
      expect(routerKind(make)).toBe(kind);
    });
  });

  describe('haRole', () => {
    it('tag "ha master" → master', () => {
      expect(haRole([{ tag_name: 'ha master' }])).toBe('master');
    });

    it('tag " HA Backup " → backup', () => {
      expect(haRole([{ tag_name: 'Sucursal' }, { tag_name: ' HA Backup ' }])).toBe('backup');
    });

    it.each([[[{ tag_name: 'Sucursal' }]], [null], [undefined]])('%s → null', (tags) => {
      expect(haRole(tags)).toBeNull();
    });
  });

  describe('computeRouterMissing', () => {
    it('MikroTik simple sin URL → no pide url', () => {
      expect(computeRouterMissing(base())).toEqual([]);
    });

    it('UniFi sin URL → pide url', () => {
      expect(computeRouterMissing(base({ kind: 'unifi', make: 'Unifi' }))).toEqual(['url']);
    });

    it('HA sin URL → pide url', () => {
      expect(computeRouterMissing(base({ haRole: 'master' }))).toEqual(['url']);
    });

    it('todo vacío → los cinco campos base, nunca serie ni garantía', () => {
      const missing = computeRouterMissing(
        base({ kind: 'other', make: null, model: ' ', firmware: null, purchaseDate: null, ip: null }),
      );
      expect(missing).toEqual(['make', 'model', 'firmware', 'purchase', 'ip']);
    });
  });

  describe('haWarnings', () => {
    it('descripción con HA y sin tag → HA_UNTAGGED', () => {
      expect(haWarnings('MASTER HA', null)).toEqual(['HA_UNTAGGED']);
    });

    it('con tag → nada', () => {
      expect(haWarnings('MASTER HA', 'master')).toEqual([]);
    });

    it('HA dentro de otra palabra → nada', () => {
      expect(haWarnings('CHAPA', null)).toEqual([]);
    });

    it('sin descripción → nada', () => {
      expect(haWarnings(null, null)).toEqual([]);
    });
  });

  describe('pairHa', () => {
    it('master + backup misma sede → un par, sin singles', () => {
      const master = entry({ assetId: 15, haRole: 'master', locationId: 3 });
      const backup = entry({ assetId: 16, haRole: 'backup', locationId: 3 });
      const simple = entry({ assetId: 20 });
      const { pairs, singles } = pairHa([backup, simple, master], locName);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].master?.assetId).toBe(15);
      expect(pairs[0].backup?.assetId).toBe(16);
      expect(pairs[0].locationName).toBe('Sede 3');
      expect(pairs[0].master?.missing).not.toContain('haPeer');
      expect(singles.map((s) => s.assetId)).toEqual([20]);
    });

    it('solo master → par incompleto con haPeer faltante', () => {
      const { pairs, singles } = pairHa([entry({ assetId: 15, haRole: 'master' })], locName);
      expect(singles).toEqual([]);
      expect(pairs).toHaveLength(1);
      expect(pairs[0].backup).toBeNull();
      expect(pairs[0].master?.missing).toContain('haPeer');
    });

    it('master y backup en sedes distintas → dos pares incompletos', () => {
      const { pairs } = pairHa(
        [entry({ assetId: 15, haRole: 'master', locationId: 3 }), entry({ assetId: 16, haRole: 'backup', locationId: 4 })],
        locName,
      );
      expect(pairs).toHaveLength(2);
      expect(pairs.map((p) => [p.locationId, p.master?.assetId ?? null, p.backup?.assetId ?? null])).toEqual([
        [3, 15, null],
        [4, null, 16],
      ]);
      expect(pairs[1].backup?.missing).toContain('haPeer');
    });

    it('dos pares en la misma sede → empareja por orden de assetId', () => {
      const { pairs } = pairHa(
        [
          entry({ assetId: 30, haRole: 'master' }),
          entry({ assetId: 11, haRole: 'backup' }),
          entry({ assetId: 10, haRole: 'master' }),
          entry({ assetId: 31, haRole: 'backup' }),
        ],
        locName,
      );
      expect(pairs.map((p) => [p.master?.assetId, p.backup?.assetId])).toEqual([
        [10, 11],
        [30, 31],
      ]);
    });
  });
});

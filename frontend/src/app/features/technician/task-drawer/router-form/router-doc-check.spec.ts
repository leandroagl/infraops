import { HaPairDoc, RouterDoc, RouterDocEntry, RouterProbe } from '../../../../core/models/router-doc.models';
import { allRouters, buildRouterDocCheck, haSameIp } from './router-doc-check';

const router = (o: Partial<RouterDocEntry> = {}): RouterDocEntry => ({
  assetId: 10, name: 'RT-01', kind: 'mikrotik', make: 'Mikrotik', model: 'RB4011', firmware: '7.16',
  purchaseDate: '2024-01-01', ip: '192.168.1.1', url: null, locationId: 3, missing: [], warnings: [],
  infradocUrl: 'https://doc/x', ...o,
});

const pair = (o: Partial<HaPairDoc> = {}): HaPairDoc => ({
  locationId: 3, locationName: 'Central',
  master: router({ assetId: 15, name: 'RT-MASTER', haRole: 'master', url: 'm.ddns.net' }),
  backup: router({ assetId: 16, name: 'RT-BACKUP', haRole: 'backup', url: 'b.ddns.net' }),
  ...o,
});

const doc = (o: Partial<RouterDoc> = {}): RouterDoc => ({
  routers: [], haPairs: [], networks: [], networkMissing: [], networkErrors: [], networkWarnings: [],
  networkLoadError: false, ...o,
});

const probe = (assetId: number, resolvedIp: string | null): RouterProbe =>
  ({ assetId, reachable: true, ms: 10, resolvedIp });

const NOW = '2026-12-06T12:00:00Z';

describe('router-doc-check', () => {
  it('allRouters: sueltos + master/backup no nulos', () => {
    const d = doc({ routers: [router()], haPairs: [pair({ backup: null })] });
    expect(allRouters(d).map(r => r.assetId)).toEqual([10, 15]);
  });

  describe('haSameIp', () => {
    it('true con las dos IPs resueltas iguales', () => {
      const probes = new Map([[15, probe(15, '181.1.1.10')], [16, probe(16, '181.1.1.10')]]);
      expect(haSameIp(pair(), probes)).toBe(true);
    });

    it('false con IPs distintas, una null o sin probe', () => {
      expect(haSameIp(pair(), new Map([[15, probe(15, '1.1.1.1')], [16, probe(16, '2.2.2.2')]]))).toBe(false);
      expect(haSameIp(pair(), new Map([[15, probe(15, null)], [16, probe(16, null)]]))).toBe(false);
      expect(haSameIp(pair(), new Map([[15, probe(15, '1.1.1.1')]]))).toBe(false);
    });
  });

  describe('buildRouterDocCheck', () => {
    it('faltante de router → r:<id>:<campo> con etiqueta', () => {
      const d = doc({ routers: [router({ assetId: 15, name: 'RT-Central', missing: ['firmware'] })] });

      const check = buildRouterDocCheck(d, new Map(), NOW);

      expect(check.missing).toEqual(['r:15:firmware']);
      expect(check.labels['r:15:firmware']).toBe('RT-Central · Firmware');
      expect(check.checkedAt).toBe(NOW);
    });

    it('incluye faltantes de los routers del par y de la red', () => {
      const d = doc({
        haPairs: [pair({ backup: null, master: router({ assetId: 15, name: 'RT-M', haRole: 'master', missing: ['haPeer'] }) })],
        networkMissing: [{ key: 'wan', label: 'WAN / Modem-ONT' }],
      });

      const check = buildRouterDocCheck(d, new Map(), NOW);

      expect(check.missing).toEqual(['r:15:haPeer', 'wan']);
      expect(check.labels['r:15:haPeer']).toBe('RT-M · Par HA');
      expect(check.labels['wan']).toBe('WAN / Modem-ONT');
    });

    it('par con misma IP resuelta → HA_SAME_IP:<master>-<backup>', () => {
      const probes = new Map([[15, probe(15, '181.1.1.10')], [16, probe(16, '181.1.1.10')]]);

      const check = buildRouterDocCheck(doc({ haPairs: [pair()] }), probes, NOW);

      expect(check.errors).toEqual(['HA_SAME_IP:15-16']);
      expect(check.labels['HA_SAME_IP:15-16']).toBe('Par HA Central · CNAME con la misma IP');
    });

    it('par con IPs distintas → sin error', () => {
      const probes = new Map([[15, probe(15, '181.1.1.10')], [16, probe(16, '181.1.1.11')]]);
      expect(buildRouterDocCheck(doc({ haPairs: [pair()] }), probes, NOW).errors).toEqual([]);
    });

    it('errores y avisos de red por clave; HA_UNTAGGED por router', () => {
      const d = doc({
        routers: [router({ assetId: 20, name: 'RT-X', warnings: ['HA_UNTAGGED'] })],
        networkErrors: [{
          code: 'IP_DUPLICATE', key: 'IP_DUPLICATE:loc:3:1', label: 'IP repetida · Central · Switch / DVR',
          locationId: 3, ip: '192.168.0.105', assetNames: ['Switch', 'DVR'],
        }],
        networkWarnings: [{ code: 'LAN_NO_DHCP', key: 'LAN_NO_DHCP:net:3', label: 'LAN · LAN sin DHCP', locationId: 3 }],
      });

      const check = buildRouterDocCheck(d, new Map(), NOW);

      expect(check.errors).toEqual(['IP_DUPLICATE:loc:3:1']);
      expect(check.warnings).toEqual(['LAN_NO_DHCP:net:3', 'HA_UNTAGGED:20']);
      expect(check.labels['HA_UNTAGGED:20']).toContain('RT-X');
    });

    it('ninguna etiqueta guarda valores técnicos (IP de IP_DUPLICATE)', () => {
      const d = doc({
        networkErrors: [{
          code: 'IP_DUPLICATE', key: 'IP_DUPLICATE:loc:3:1', label: 'IP repetida · Central · Switch / DVR',
          locationId: 3, ip: '192.168.0.105', assetNames: ['Switch', 'DVR'],
        }],
      });

      const check = buildRouterDocCheck(d, new Map(), NOW);

      expect(Object.values(check.labels).some(l => l.includes('192.168.0.105'))).toBe(false);
      expect(JSON.stringify(check)).not.toContain('192.168.0.105');
    });

    it('networkLoadError → solo lo de routers, sin claves de red', () => {
      const d = doc({
        routers: [router({ assetId: 15, missing: ['ip'] })],
        networkMissing: [{ key: 'net:1:gateway', label: 'LAN · gateway' }],
        networkErrors: [{ code: 'NET_OVERLAP', key: 'NET_OVERLAP:net:1-2', label: 'x', locationId: 3 }],
        networkLoadError: true,
      });

      const check = buildRouterDocCheck(d, new Map(), NOW);

      expect(check.missing).toEqual(['r:15:ip']);
      expect(check.errors).toEqual([]);
      expect(Object.keys(check.labels).some(k => k.includes('net:'))).toBe(false);
    });

    it('networkLoadError → marca networkUnavailable (el cierre no afirma "redes sin faltantes")', () => {
      const check = buildRouterDocCheck(doc({ networkLoadError: true }), new Map(), NOW);
      expect(check.networkUnavailable).toBe(true);
    });

    it('redes leídas → sin networkUnavailable', () => {
      const check = buildRouterDocCheck(doc(), new Map(), NOW);
      expect(check.networkUnavailable).toBeUndefined();
    });
  });
});

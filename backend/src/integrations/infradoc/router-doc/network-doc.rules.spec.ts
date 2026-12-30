import {
  computeNetworkFindings,
  ipToNum,
  maskOf,
  parseCidr,
  parseDhcpRange,
} from './network-doc.rules';
import { AssetIp, RawInfradocLocation, RawInfradocNetwork } from './router-doc.types';

function net(id: number, overrides: Partial<RawInfradocNetwork> = {}): RawInfradocNetwork {
  return {
    network_id: String(id),
    network_name: `Red ${id}`,
    network_type: 'Storage',
    network: '10.0.0.0/24',
    network_vlan: null,
    network_subnet: null,
    network_gateway: null,
    network_dhcp_range: null,
    network_primary_dns: null,
    network_location_id: null,
    network_client_id: '1',
    network_archived_at: null,
    ...overrides,
  };
}

function loc(id: number, name: string): RawInfradocLocation {
  return { location_id: String(id), location_name: name };
}

function run(
  networks: RawInfradocNetwork[],
  opts: { locations?: RawInfradocLocation[]; assets?: AssetIp[]; routerIps?: string[]; hasModem?: boolean } = {},
) {
  return computeNetworkFindings({
    networks,
    locations: opts.locations ?? [],
    assets: opts.assets ?? [],
    routerIps: opts.routerIps ?? [],
    hasModem: opts.hasModem ?? true,
  });
}

const keys = (items: { key: string }[]) => items.map((i) => i.key);

describe('network-doc rules', () => {
  describe('parseCidr', () => {
    it('/22 → rango completo', () => {
      expect(parseCidr('192.168.0.0/22')).toEqual({
        prefix: 22,
        start: ipToNum('192.168.0.0'),
        end: ipToNum('192.168.3.255'),
      });
    });

    it.each(['foo', '', null, '192.168.0.0/33', '300.1.1.1/24'])('%s → null', (cidr) => {
      expect(parseCidr(cidr)).toBeNull();
    });
  });

  describe('maskOf', () => {
    it.each([
      [24, '255.255.255.0'],
      [22, '255.255.252.0'],
      [32, '255.255.255.255'],
      [0, '0.0.0.0'],
    ])('%s → %s', (prefix, mask) => {
      expect(maskOf(prefix)).toBe(mask);
    });
  });

  describe('parseDhcpRange', () => {
    it('acepta "a - b" con IPs completas', () => {
      expect(parseDhcpRange('192.168.1.6 - 192.168.1.254')).toEqual([
        ipToNum('192.168.1.6'),
        ipToNum('192.168.1.254'),
      ]);
    });

    it.each(['.100-.200', '', null, 'basura', '192.168.1.6'])('%s → null', (range) => {
      expect(parseDhcpRange(range)).toBeNull();
    });
  });

  describe('coherencia por red', () => {
    it('máscara distinta del prefijo → MASK_MISMATCH', () => {
      const r = run([net(1, { network: '192.168.0.0/22', network_subnet: '255.255.255.248' })]);
      expect(keys(r.errors)).toEqual(['MASK_MISMATCH:net:1']);
    });

    it('máscara igual al prefijo → sin error', () => {
      const r = run([net(1, { network: '192.168.0.0/22', network_subnet: '255.255.252.0' })]);
      expect(r.errors).toEqual([]);
    });

    it('gateway fuera de la red → GATEWAY_OUTSIDE', () => {
      const r = run([net(1, { network: '192.168.10.0/24', network_gateway: '192.168.11.1' })]);
      expect(keys(r.errors)).toEqual(['GATEWAY_OUTSIDE:net:1']);
      expect(r.errors[0].label).toBe('Red 1 · gateway fuera de la red');
    });

    it('DHCP fuera de la red → DHCP_OUTSIDE', () => {
      const r = run([net(1, { network: '192.168.1.0/24', network_dhcp_range: '192.168.1.81-192.168.3.194' })]);
      expect(keys(r.errors)).toEqual(['DHCP_OUTSIDE:net:1']);
    });

    it('DHCP con formato abreviado se ignora', () => {
      const r = run([net(1, { network: '192.168.1.0/24', network_dhcp_range: '.100-.200' })]);
      expect(r.errors).toEqual([]);
    });

    it('CIDR inválido → solo CIDR_INVALID', () => {
      const r = run([
        net(1, {
          network: 'no-es-cidr',
          network_subnet: '255.255.255.0',
          network_gateway: '10.9.9.9',
          network_dhcp_range: '10.9.9.1-10.9.9.9',
        }),
        net(2, { network: '10.0.0.0/24' }),
      ]);
      expect(keys(r.errors)).toEqual(['CIDR_INVALID:net:1']);
    });
  });

  describe('superposición y sedes', () => {
    it('misma sede, mismo rango → NET_OVERLAP una vez', () => {
      const r = run(
        [
          net(1, { network_name: 'LAN', network: '192.168.1.0/24', network_location_id: '5' }),
          net(2, { network_name: 'Default', network: '192.168.1.0/24', network_location_id: '5' }),
        ],
        { locations: [loc(5, 'Central'), loc(6, 'Sucursal')] },
      );
      expect(keys(r.errors)).toEqual(['NET_OVERLAP:net:1-2']);
      expect(r.errors[0].label).toBe('Superpuestas · LAN / Default');
      expect(r.errors[0].networkIds).toEqual([1, 2]);
    });

    it('mismo rango en sedes distintas → warning, sin error', () => {
      const r = run(
        [
          net(1, { network: '192.168.1.0/24', network_location_id: '5' }),
          net(2, { network: '192.168.1.0/24', network_location_id: '6' }),
        ],
        { locations: [loc(5, 'Central'), loc(6, 'Sucursal')] },
      );
      expect(r.errors).toEqual([]);
      expect(r.warnings.map((w) => w.code)).toEqual(['RANGE_REPEATED_OTHER_SITE']);
    });

    it('sin sede con 1 location → se compara como esa sede', () => {
      const r = run(
        [
          net(1, { network: '192.168.1.0/24', network_location_id: '0' }),
          net(2, { network: '192.168.1.0/25', network_location_id: '5' }),
        ],
        { locations: [loc(5, 'Central')] },
      );
      expect(keys(r.errors)).toEqual(['NET_OVERLAP:net:1-2']);
      expect(r.missing).toEqual([]);
      expect(r.sites).toHaveLength(1);
      expect(r.sites[0].locationName).toBe('Central');
    });

    it('sin sede con 2 locations → faltante sede, sin overlap, grupo "Sin sede" al final', () => {
      const r = run(
        [
          net(1, { network_name: 'Vieja', network: '192.168.1.0/24', network_location_id: null }),
          net(2, { network: '192.168.1.0/24', network_location_id: '6' }),
          net(3, { network: '10.1.0.0/24', network_location_id: '5' }),
        ],
        { locations: [loc(6, 'Zarate'), loc(5, 'Central')] },
      );
      expect(r.errors).toEqual([]);
      expect(r.missing).toEqual([{ key: 'net:1:location', label: 'Vieja · sede' }]);
      expect(r.sites.map((s) => s.locationName)).toEqual(['Central', 'Zarate', 'Sin sede']);
      expect(r.sites[2].locationId).toBeNull();
    });
  });

  describe('redes tipo VPN (pool dentro de la LAN)', () => {
    it('VPN con el mismo rango que una LAN de la misma sede → sin NET_OVERLAP (caso Covema)', () => {
      const r = run(
        [
          net(18, { network_name: 'VLAN STAFF', network_type: 'LAN', network: '192.168.16.0/24', network_location_id: '12' }),
          net(165, { network_name: 'VPN', network_type: 'VPN', network: '192.168.16.0/24', network_location_id: '12' }),
        ],
        { locations: [loc(12, 'Oficina Pilar')] },
      );
      expect(r.errors).toEqual([]);
    });

    it('VPN con el mismo rango en otra sede → sin aviso RANGE_REPEATED', () => {
      const r = run(
        [
          net(1, { network_type: 'LAN', network: '192.168.16.0/24', network_location_id: '5' }),
          net(2, { network_type: 'vpn', network: '192.168.16.0/24', network_location_id: '6' }),
        ],
        { locations: [loc(5, 'A'), loc(6, 'B')] },
      );
      expect(r.warnings.map((w) => w.code)).not.toContain('RANGE_REPEATED_OTHER_SITE');
    });

    it('VPN sigue pasando por los chequeos propios (máscara)', () => {
      const r = run([net(1, { network_type: 'VPN', network: '10.8.0.0/24', network_subnet: '255.255.0.0' })]);
      expect(keys(r.errors)).toEqual(['MASK_MISMATCH:net:1']);
    });

    it('dos LAN superpuestas siguen siendo error aunque haya una VPN', () => {
      const r = run(
        [
          net(19, { network_name: 'VLAN Telefonía', network_type: 'LAN', network: '192.168.0.1/24', network_location_id: '12' }),
          net(120, { network_name: 'Telefonia', network_type: 'LAN', network: '192.168.0.0/24', network_location_id: '0' }),
          net(165, { network_type: 'VPN', network: '192.168.0.0/24', network_location_id: '12' }),
        ],
        { locations: [loc(12, 'Oficina Pilar')] },
      );
      expect(keys(r.errors)).toEqual(['NET_OVERLAP:net:19-120']);
    });
  });

  describe('faltantes', () => {
    it('LAN sin gateway → net:1:gateway', () => {
      const r = run([net(1, { network_type: 'LAN', network_primary_dns: '8.8.8.8', network_dhcp_range: '10.0.0.10-10.0.0.20' })]);
      expect(r.missing).toEqual([{ key: 'net:1:gateway', label: 'Red 1 · gateway' }]);
    });

    it('Guest sin DNS → net:1:dns (tipo sin distinguir mayúsculas)', () => {
      const r = run([net(1, { network_type: 'guest', network_gateway: '10.0.0.1' })]);
      expect(keys(r.missing)).toEqual(['net:1:dns']);
    });

    it('Storage sin gateway ni DNS → nada', () => {
      expect(run([net(1, { network_type: 'Storage' })]).missing).toEqual([]);
    });

    it('LAN sin DHCP → warning LAN_NO_DHCP; Guest sin DHCP → nada', () => {
      const full = { network_gateway: '10.0.0.1', network_primary_dns: '10.0.0.1' };
      const lan = run([net(1, { network_type: 'LAN', ...full })]);
      expect(lan.warnings.map((w) => w.code)).toEqual(['LAN_NO_DHCP']);
      const guest = run([net(1, { network_type: 'Guest', ...full })]);
      expect(guest.warnings).toEqual([]);
    });

    it('sin red WAN y sin Modem/ONT → faltante wan', () => {
      expect(run([], { hasModem: false }).missing).toEqual([{ key: 'wan', label: 'WAN / Modem-ONT' }]);
    });

    it('sin red WAN pero con Modem/ONT → sin faltante', () => {
      expect(run([], { hasModem: true }).missing).toEqual([]);
    });

    it('con red WAN → sin faltante aunque no haya modem', () => {
      expect(run([net(1, { network_type: 'WAN' })], { hasModem: false }).missing).toEqual([]);
    });
  });

  describe('IP repetida', () => {
    const locs = [loc(20, 'Central'), loc(21, 'Sucursal')];

    it('dos assets misma IP y sede → IP_DUPLICATE', () => {
      const r = run([], {
        locations: locs,
        assets: [
          { name: 'Switch HP', type: 'Switch', ip: '192.168.0.105', locationId: 20 },
          { name: 'DVR', type: 'Other', ip: '192.168.0.105', locationId: 20 },
        ],
      });
      expect(keys(r.errors)).toEqual(['IP_DUPLICATE:loc:20:1']);
      expect(r.errors[0].label).toContain('Switch HP / DVR');
      expect(r.errors[0].label).toContain('Central');
      expect(r.errors[0].ip).toBe('192.168.0.105');
    });

    it('misma IP en sedes distintas → nada', () => {
      const r = run([], {
        locations: locs,
        assets: [
          { name: 'A', type: 'Switch', ip: '192.168.0.105', locationId: 20 },
          { name: 'B', type: 'Other', ip: '192.168.0.105', locationId: 21 },
        ],
      });
      expect(r.errors).toEqual([]);
    });

    it('assets sin sede con 2+ locations quedan fuera', () => {
      const r = run([], {
        locations: locs,
        assets: [
          { name: 'A', type: 'Switch', ip: '192.168.0.105', locationId: null },
          { name: 'B', type: 'Other', ip: '192.168.0.105', locationId: null },
        ],
      });
      expect(r.errors).toEqual([]);
    });

    it('numera por sede en orden de IP', () => {
      const r = run([], {
        locations: locs,
        assets: [
          { name: 'A', type: 'x', ip: '192.168.0.20', locationId: 20 },
          { name: 'B', type: 'x', ip: '192.168.0.20', locationId: 20 },
          { name: 'C', type: 'x', ip: '192.168.0.3', locationId: 20 },
          { name: 'D', type: 'x', ip: '192.168.0.3', locationId: 20 },
        ],
      });
      expect(r.errors.map((e) => [e.key, e.ip])).toEqual([
        ['IP_DUPLICATE:loc:20:1', '192.168.0.3'],
        ['IP_DUPLICATE:loc:20:2', '192.168.0.20'],
      ]);
    });
  });

  describe('filas de la ficha', () => {
    it('gatewayIsRouter true cuando el gateway es IP de un router', () => {
      const r = run(
        [
          net(1, { network: '192.168.1.0/24', network_gateway: '192.168.1.1' }),
          net(2, { network: '192.168.2.0/24', network_gateway: '192.168.2.1' }),
        ],
        { routerIps: ['192.168.1.1'] },
      );
      const rows = r.sites[0].networks;
      expect(rows.map((n) => [n.id, n.gatewayIsRouter])).toEqual([
        [1, true],
        [2, false],
      ]);
    });
  });
});

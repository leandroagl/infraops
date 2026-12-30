import { classifyUrls, computeMissing, hostKind, normalizeBmcType, parsePort, pickBmcInterface } from './server-doc.rules';
import { ServerDocDto } from './server-doc.types';

describe('server-doc rules', () => {
  describe('parsePort', () => {
    it.each([
      ['https://1.2.3.4:694', 694],
      ['https://1.2.3.4:344/ui', 344],
      ['1.2.3.4:345', 345],
      ['https://host.cliente.com', null],
      ['', null],
    ])('%s → %s', (uri, port) => {
      expect(parsePort(uri)).toBe(port);
    });
  });

  describe('classifyUrls', () => {
    it('orden estándar: URL1 BMC 694, URL2 VMware 344, sin avisos', () => {
      expect(classifyUrls('https://x:694', 'https://x:344')).toEqual({
        bmcUrl: { url: 'https://x:694', port: 694 },
        vmwareUrl: { url: 'https://x:344', port: 344 },
        warnings: [],
      });
    });

    it('orden invertido → URL_ORDER, igual clasifica por puerto', () => {
      expect(classifyUrls('https://x:344', 'https://x:694')).toEqual({
        bmcUrl: { url: 'https://x:694', port: 694 },
        vmwareUrl: { url: 'https://x:344', port: 344 },
        warnings: ['URL_ORDER'],
      });
    });

    it('BMC 693 con VMware 344 → BMC_PORT_CONVENTION', () => {
      expect(classifyUrls('https://x:693', 'https://x:344').warnings).toEqual(['BMC_PORT_CONVENTION']);
    });

    it('pareja 697/347 es válida', () => {
      expect(classifyUrls('https://x:697', 'https://x:347').warnings).toEqual([]);
    });

    it('solo VMware: bmc null, sin avisos', () => {
      expect(classifyUrls('https://x:344', null)).toEqual({
        vmwareUrl: { url: 'https://x:344', port: 344 },
        bmcUrl: null,
        warnings: [],
      });
    });

    it('puerto fuera de rangos (8006) → URL_UNCLASSIFIED', () => {
      expect(classifyUrls(null, 'https://x:8006')).toEqual({ vmwareUrl: null, bmcUrl: null, warnings: ['URL_UNCLASSIFIED'] });
    });

    it('URL sin puerto → URL_UNCLASSIFIED', () => {
      expect(classifyUrls('https://host.com', null).warnings).toEqual(['URL_UNCLASSIFIED']);
    });

    it('URL sin esquema se devuelve con https:// para que el link abra', () => {
      expect(classifyUrls('1.2.3.4:694', 'host.cliente.com:344')).toEqual({
        bmcUrl: { url: 'https://1.2.3.4:694', port: 694 },
        vmwareUrl: { url: 'https://host.cliente.com:344', port: 344 },
        warnings: [],
      });
    });

    it('BMC solo con puerto 693 → BMC_PORT_CONVENTION', () => {
      expect(classifyUrls('https://x:693', null).warnings).toEqual(['BMC_PORT_CONVENTION']);
    });
  });

  describe('hostKind', () => {
    it.each<[string | null, string[], string]>([
      ['VMware ESXi 8.0', [], 'esxi'],
      ['Windows server 2016', [], 'windows'],
      ['Windows Server 2019', ['hyper-v'], 'hyperv'],
      [null, [], 'esxi'],
      ['', ['Hyper-V'], 'esxi'],
    ])('os=%s tags=%j → %s', (os, tags, kind) => {
      expect(hostKind(os, tags)).toBe(kind);
    });
  });

  describe('normalizeBmcType', () => {
    it.each<[string | null, string | null]>([
      ['ILO', 'iLO'],
      ['iDRAC Management', 'iDRAC'],
      ['XClarity', 'xClarity'],
      ['eth1', null],
      [null, null],
    ])('%s → %s', (raw, out) => {
      expect(normalizeBmcType(raw)).toBe(out);
    });
  });

  describe('computeMissing', () => {
    const full: Omit<ServerDocDto, 'missing' | 'warnings' | 'infradocUrl'> = {
      assetId: 1, name: 'esxi01', kind: 'esxi',
      make: 'Dell', model: 'R740', os: 'VMware ESXi 8.0', serial: '7XK2QH3',
      cpu: '2x Xeon', ramGb: '128', storage: '6x 1.2TB',
      purchaseDate: '2022-05-02', warrantyExpire: '2027-05-02',
      primaryIp: '10.0.0.11', primaryIfaceName: 'vmk0', bmcIp: '10.0.0.12', bmcType: 'iDRAC',
      vmwareUrl: { url: 'https://x:344', port: 344 }, bmcUrl: { url: 'https://x:694', port: 694 },
      linkedVms: ['a'],
    };

    it('ESXi completo → sin faltantes', () => {
      expect(computeMissing(full)).toEqual([]);
    });

    it('ESXi sin cpu/ram/storage/garantía → esos campos en orden', () => {
      expect(computeMissing({ ...full, cpu: null, ramGb: null, storage: null, warrantyExpire: null }))
        .toEqual(['cpu', 'ram', 'storage', 'warrantyExpire']);
    });

    it('ESXi sin VMs vinculadas → linkedVms', () => {
      expect(computeMissing({ ...full, linkedVms: [] })).toEqual(['linkedVms']);
    });

    it('Windows sin URL VMware ni VMs → no aplican', () => {
      expect(computeMissing({ ...full, kind: 'windows', vmwareUrl: null, linkedVms: [] })).toEqual([]);
    });

    it('Hyper-V sin VMs → linkedVms, sin vmwareUrl', () => {
      expect(computeMissing({ ...full, kind: 'hyperv', vmwareUrl: null, linkedVms: [] })).toEqual(['linkedVms']);
    });
  });

  describe('pickBmcInterface', () => {
    const iface = (name: string, primary: '0' | '1', ip = '10.0.0.1') =>
      ({ interface_id: name, interface_name: name, interface_ip: ip, interface_primary: primary });

    it('prefiere la interfaz con nombre de BMC aunque haya otra NIC secundaria', () => {
      const r = pickBmcInterface([iface('vmk0', '1'), iface('vmk1', '0', '10.0.0.2'), iface('XClarity', '0', '10.0.0.3')]);
      expect(r?.interface_ip).toBe('10.0.0.3');
    });

    it('sin nombre reconocible usa la primera no primaria', () => {
      expect(pickBmcInterface([iface('vmk0', '1'), iface('eth1', '0', '10.0.0.2')])?.interface_ip).toBe('10.0.0.2');
    });

    it('solo la primaria → null', () => {
      expect(pickBmcInterface([iface('vmk0', '1')])).toBeNull();
    });
  });
});

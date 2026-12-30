import { docGapCountOf } from './doc-gap-count';

describe('docGapCountOf', () => {
  const entry = (missing: string[]) => ({
    hostId: 1, hostName: 'h', missing, warnings: [], checkedAt: '2026-12-06T00:00:00Z',
  });

  it('null para payloads de otro tipo', () => {
    expect(docGapCountOf({ type: 'UPS_CONTROL', ups: [] })).toBeNull();
  });

  it('null si el payload de servidores no tiene docCheck', () => {
    expect(docGapCountOf({ type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [] })).toBeNull();
  });

  it('0 con docCheck vacío', () => {
    expect(docGapCountOf({ type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [], docCheck: [] })).toBe(0);
  });

  it('suma los faltantes de todos los hosts', () => {
    expect(
      docGapCountOf({
        type: 'SERVER_HOST_MAINTENANCE',
        esxiHosts: [],
        docCheck: [entry(['cpu', 'ram', 'vm:SQL02']), entry(['serial', 'bmcUrl'])],
      }),
    ).toBe(5);
  });

  it('null para valores que no son payload', () => {
    expect(docGapCountOf(null)).toBeNull();
    expect(docGapCountOf('x')).toBeNull();
  });

  describe('ROUTER_MAINTENANCE', () => {
    const docCheck = (missing: string[], errors: string[]) => ({
      missing, errors, warnings: ['LAN_NO_DHCP:net:3'], labels: {}, checkedAt: '2026-12-06T00:00:00Z',
    });

    it('null si el payload de routers no tiene docCheck', () => {
      expect(docGapCountOf({ type: 'ROUTER_MAINTENANCE', router: [] })).toBeNull();
    });

    it('cuenta faltantes + errores, no avisos', () => {
      expect(
        docGapCountOf({
          type: 'ROUTER_MAINTENANCE',
          router: [],
          docCheck: docCheck(['wan'], ['NET_OVERLAP:net:1-2', 'HA_SAME_IP:15-16']),
        }),
      ).toBe(3);
    });

    it('0 con docCheck sin faltantes ni errores', () => {
      expect(docGapCountOf({ type: 'ROUTER_MAINTENANCE', router: [], docCheck: docCheck([], []) })).toBe(0);
    });

    it('null si docCheck no es objeto (log corrupto)', () => {
      expect(docGapCountOf({ type: 'ROUTER_MAINTENANCE', router: [], docCheck: [] })).toBeNull();
    });
  });

  describe('QNAP_MAINTENANCE', () => {
    const entry = (missing: string[], errors: string[]) => ({
      assetId: 7, hostName: 'NAS', missing, errors, warnings: ['URL_PORT_CONVENTION'], checkedAt: '2026-12-06T00:00:00Z',
    });

    it('suma faltantes + errores de cada NAS, no avisos', () => {
      expect(
        docGapCountOf({
          type: 'QNAP_MAINTENANCE',
          qnap: [],
          docCheck: [entry(['mac', 'ports'], ['DRIVES_EXCEED_BAYS']), entry([], [])],
        }),
      ).toBe(3);
    });

    it('null sin docCheck', () => {
      expect(docGapCountOf({ type: 'QNAP_MAINTENANCE', qnap: [] })).toBeNull();
    });

    it('0 con docCheck vacío', () => {
      expect(docGapCountOf({ type: 'QNAP_MAINTENANCE', qnap: [], docCheck: [] })).toBe(0);
    });
  });

  describe('VEEAM_BACKUP', () => {
    it('cuenta los faltantes de docCheck.missing', () => {
      expect(docGapCountOf({
        type: 'VEEAM_BACKUP', vms: [], notes: null,
        docCheck: { missing: ['vm-not-in-infradoc:APP-NEW', 'vm-not-in-vmware:FS-2019'] },
      })).toBe(2);
    });

    it('null sin docCheck (log viejo o modo manual)', () => {
      expect(docGapCountOf({ type: 'VEEAM_BACKUP', vms: [], notes: null })).toBeNull();
    });
  });

  describe('UPS_CONTROL', () => {
    const ups = (missing: string[], warnings: string[]) => ({
      assetId: 1, name: 'UPS', missing, warnings, checkedAt: '2026-12-13T00:00:00Z',
    });

    it('suma los faltantes de cada UPS; los avisos no cuentan', () => {
      expect(docGapCountOf({
        type: 'UPS_CONTROL', units: [],
        docCheck: [ups(['mac', 'serial'], ['BATTERY_REPLACE_DUE']), ups(['ip'], [])],
      })).toBe(3);
    });

    it('0 con docCheck vacío', () => {
      expect(docGapCountOf({ type: 'UPS_CONTROL', units: [], docCheck: [] })).toBe(0);
    });

    it('null sin docCheck (log viejo)', () => {
      expect(docGapCountOf({ type: 'UPS_CONTROL', units: [] })).toBeNull();
    });
  });
});

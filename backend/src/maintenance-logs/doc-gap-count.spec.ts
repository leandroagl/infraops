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
});

import { docGapGroups, docGapTotal } from './doc-gaps';

describe('docGapGroups', () => {
  it('servidores: campos y VMs, sin los equipos completos', () => {
    const groups = docGapGroups({
      type: 'SERVER_HOST_MAINTENANCE',
      docCheck: [
        { hostId: 1, hostName: 'SRV-01', missing: ['serial', 'vm:APP01'], warnings: ['URL_ORDER'] },
        { hostId: 2, hostName: 'SRV-02', missing: [], warnings: [] },
      ],
    });
    expect(groups).toEqual([{ name: 'SRV-01', items: ['Serie', 'VM APP01'] }]);
    expect(docGapTotal(groups)).toBe(2);
  });

  it('NAS: faltantes y errores', () => {
    const groups = docGapGroups({
      type: 'QNAP_MAINTENANCE',
      docCheck: [{ assetId: 1, hostName: 'NAS-02', missing: ['raid'], errors: ['DRIVES_EXCEED_BAYS'], warnings: [] }],
    });
    expect(groups).toEqual([{ name: 'NAS-02', items: ['RAID', 'Discos > bahías'] }]);
  });

  it('UPS', () => {
    expect(docGapGroups({ type: 'UPS_CONTROL', docCheck: [{ assetId: 1, name: 'UPS-RACK', missing: ['mac'], warnings: [] }] }))
      .toEqual([{ name: 'UPS-RACK', items: ['MAC'] }]);
  });

  it('routers: por equipo, y las redes y el par HA juntos', () => {
    const groups = docGapGroups({
      type: 'ROUTER_MAINTENANCE',
      docCheck: {
        missing: ['r:7:firmware', 'r:7:purchase', 'net:3:gateway'],
        errors: ['HA_SAME_IP:7-8'],
        warnings: ['w'],
        labels: {
          'r:7:firmware': 'RTR · Casa Central · Firmware',
          'r:7:purchase': 'RTR · Casa Central · Compra',
          'net:3:gateway': 'LAN Depósito · gateway',
          'HA_SAME_IP:7-8': 'Par HA Central · CNAME con la misma IP',
        },
      },
    });
    expect(groups).toEqual([
      { name: 'RTR · Casa Central', items: ['Firmware', 'Compra'] },
      { name: 'Redes y HA', items: ['LAN Depósito · gateway', 'Par HA Central · CNAME con la misma IP'] },
    ]);
    expect(docGapTotal(groups)).toBe(4);
  });

  it('Veeam: VMs que faltan de un lado o del otro', () => {
    expect(docGapGroups({ type: 'VEEAM_BACKUP', docCheck: { missing: ['vm-not-in-infradoc:APP01', 'vm-not-in-vmware:OLD'] } }))
      .toEqual([{ name: 'No está en InfraDoc', items: ['APP01'] }, { name: 'No está en VMware', items: ['OLD'] }]);
  });

  it('una clave desconocida se muestra tal cual y cuenta', () => {
    expect(docGapGroups({ type: 'UPS_CONTROL', docCheck: [{ name: 'U', missing: ['nuevo'] }] })).toEqual([{ name: 'U', items: ['nuevo'] }]);
    expect(docGapGroups({ type: 'ROUTER_MAINTENANCE', docCheck: { missing: ['r:1:x'], errors: [], labels: {} } }))
      .toEqual([{ name: 'Redes y HA', items: ['r:1:x'] }]);
    expect(docGapTotal(docGapGroups({ type: 'VEEAM_BACKUP', docCheck: { missing: ['otra'] } }))).toBe(1);
  });

  it('sin control de documentación → vacío', () => {
    expect(docGapGroups(null)).toEqual([]);
    expect(docGapGroups({ type: 'UPS_CONTROL' })).toEqual([]);
    expect(docGapGroups({ type: 'WINDOWS_DOMAIN_MAINTENANCE', docCheck: [] })).toEqual([]);
  });
});

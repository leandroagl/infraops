import { buildCoverage, RawObjectPoints } from './veeam-coverage';
import { VeeamJobDetail } from './dto/veeam-api.dto';

const ORPHAN = '00000000-0000-0000-0000-000000000000';
const monthStart = new Date('2026-12-01T00:00:00-03:00');

const job = (over: Partial<VeeamJobDetail> & { id: string; name: string }): VeeamJobDetail => ({
  type: 'Backup',
  isDisabled: false,
  storage: { retentionPolicy: { type: 'Days', quantity: 7 } },
  ...over,
});

const pt = (type: string, creationTime: string, backupId: string) => ({ type, creationTime, backupId });

describe('buildCoverage', () => {
  it('cuenta fulls del mes y toma el último punto por VM', () => {
    const objects: RawObjectPoints[] = [{
      objectName: 'DC',
      points: [
        pt('Increment', '2026-12-09T00:01:00-03:00', 'b1'),
        pt('Full', '2026-12-05T00:01:00-03:00', 'b1'),
        pt('Full', '2026-11-28T00:01:00-03:00', 'b1'),
      ],
    }];
    const [j] = buildCoverage([job({ id: 'j1', name: '01 DC' })], [{ id: 'b1', jobId: 'j1' }], objects, monthStart);
    expect(j.vms).toEqual([{ name: 'DC', fullsInMonth: 1, lastPointAt: '2026-12-09T00:01:00-03:00' }]);
  });

  it('puntos sin type (API anterior a 1.2) → fullsInMonth null, no 0', () => {
    const objects: RawObjectPoints[] = [{
      objectName: 'DC',
      points: [
        { creationTime: '2026-12-09T00:01:00-03:00', backupId: 'b1' },
        { creationTime: '2026-12-05T00:01:00-03:00', backupId: 'b1' },
      ],
    }];
    const [j] = buildCoverage([job({ id: 'j1', name: '01 DC' })], [{ id: 'b1', jobId: 'j1' }], objects, monthStart);
    expect(j.vms).toEqual([{ name: 'DC', fullsInMonth: null, lastPointAt: '2026-12-09T00:01:00-03:00' }]);
  });

  it('vincula VM con job por backupId → jobId', () => {
    const objects: RawObjectPoints[] = [
      { objectName: 'DC', points: [pt('Full', '2026-12-05T00:00:00-03:00', 'b1')] },
      { objectName: 'FS', points: [pt('Full', '2026-12-05T01:00:00-03:00', 'b2')] },
    ];
    const res = buildCoverage(
      [job({ id: 'j1', name: '01 DC' }), job({ id: 'j2', name: '02 FS' })],
      [{ id: 'b1', jobId: 'j1' }, { id: 'b2', jobId: 'j2' }],
      objects, monthStart,
    );
    expect(res.map((j) => [j.name, j.vms.map((v) => v.name)])).toEqual([['01 DC', ['DC']], ['02 FS', ['FS']]]);
  });

  it('ignora backups huérfanos (jobId 0000…) y no duplica la VM', () => {
    const objects: RawObjectPoints[] = [
      { objectName: '47FS', points: [pt('Full', '2026-12-06T00:00:00-03:00', 'b-job')] },
      { objectName: '47FS', points: [pt('Full', '2026-12-07T00:00:00-03:00', 'b-old'), pt('Full', '2026-12-08T00:00:00-03:00', 'b-old')] },
    ];
    const [j] = buildCoverage(
      [job({ id: 'j1', name: '06 47FS' })],
      [{ id: 'b-job', jobId: 'j1' }, { id: 'b-old', jobId: ORPHAN }],
      objects, monthStart,
    );
    expect(j.vms).toEqual([{ name: '47FS', fullsInMonth: 1, lastPointAt: '2026-12-06T00:00:00-03:00' }]);
  });

  it('job sin puntos e includes con nombre → VM con 0 fulls y lastPointAt null', () => {
    const [j] = buildCoverage(
      [job({ id: 'j1', name: 'Nuevo', virtualMachines: { includes: [{ name: 'APP-NEW' }] } })],
      [], [], monthStart,
    );
    expect(j.vms).toEqual([{ name: 'APP-NEW', fullsInMonth: 0, lastPointAt: null }]);
  });

  it('job sin puntos e includes null → vms vacío', () => {
    const [j] = buildCoverage(
      [job({ id: 'j1', name: 'Viejo', virtualMachines: { includes: [{ name: null }, { name: null }] } })],
      [], [], monthStart,
    );
    expect(j.vms).toEqual([]);
  });

  it("kind 'replica' para tipos de réplica y 'backup' para Backup; descarta otros tipos", () => {
    const res = buildCoverage(
      [
        job({ id: 'j1', name: 'Replicas', type: 'VSphereReplica' }),
        job({ id: 'j2', name: '01 DC', type: 'Backup' }),
        job({ id: 'j3', name: 'Config', type: 'ConfigurationBackup' }),
      ],
      [], [], monthStart,
    );
    expect(res.map((j) => [j.name, j.kind])).toEqual([['Replicas', 'replica'], ['01 DC', 'backup']]);
  });

  it('retention null si storage.retentionPolicy falta', () => {
    const [j] = buildCoverage([job({ id: 'j1', name: 'R', type: 'VSphereReplica', storage: undefined })], [], [], monthStart);
    expect(j.retention).toBeNull();
  });

  it('devuelve retención, deshabilitado e id del job', () => {
    const [j] = buildCoverage(
      [job({ id: 'j1', name: 'QA', isDisabled: true, storage: { retentionPolicy: { type: 'RestorePoints', quantity: 5 } } })],
      [], [], monthStart,
    );
    expect(j).toMatchObject({ id: 'j1', disabled: true, retention: { type: 'RestorePoints', quantity: 5 } });
  });

  it('job multi-VM: 3 objetos en el mismo backup → 3 VMs', () => {
    const objects: RawObjectPoints[] = ['NEO_DB', 'NEO_APP', 'Neoretail'].map((n) => ({
      objectName: n, points: [pt('Full', '2026-12-06T00:00:00-03:00', 'b1')],
    }));
    const [j] = buildCoverage([job({ id: 'j1', name: '04 NEO RETAIL' })], [{ id: 'b1', jobId: 'j1' }], objects, monthStart);
    expect(j.vms.map((v) => v.name)).toEqual(['NEO_DB', 'NEO_APP', 'Neoretail']);
  });
  describe('agents (Veeam Agent: no aparecen en /jobs, se leen de /backups)', () => {
    const ap = (creationTime: string, backupId: string, type = 'Full') => ({ type, creationTime, backupId, name: 'FS.atalaya.local' });

    it('backup de plataforma física → job kind agent con host e IP aunque su job no esté en /jobs', () => {
      const objects: RawObjectPoints[] = [{
        objectName: '192.168.16.238',
        points: [ap('2026-12-12T04:31:08-03:00', 'ba'), ap('2026-12-05T04:31:08-03:00', 'ba'), ap('2026-11-28T04:31:08-03:00', 'ba')],
      }];
      const res = buildCoverage(
        [], [{ id: 'ba', jobId: 'jx', name: 'FS_Disco_E - 192.168.16.238', platformName: 'WindowsPhysical' }], objects, monthStart,
      );
      expect(res).toEqual([{
        id: 'ba', name: 'FS_Disco_E', kind: 'agent', disabled: false, retention: null,
        agentHost: { fqdn: 'FS.atalaya.local', ip: '192.168.16.238' },
        vms: [{ name: '192.168.16.238', fullsInMonth: 2, lastPointAt: '2026-12-12T04:31:08-03:00' }],
      }]);
    });

    it('agent con jobId huérfano (0000…) = "Disk (Imported)" en Veeam, sin job: se ignora', () => {
      const objects: RawObjectPoints[] = [{ objectName: '192.168.2.59', points: [ap('2026-09-18T02:43:47-03:00', 'bo', 'Increment')] }];
      const res = buildCoverage([], [{ id: 'bo', jobId: ORPHAN, name: 'SAS_E - 192.168.2.59', platformName: 'WindowsPhysical' }], objects, monthStart);
      expect(res).toEqual([]);
    });

    it('mismo equipo con varios backups de agent → un job por backup', () => {
      const objects: RawObjectPoints[] = [{ objectName: '192.168.2.59', points: [ap('2026-12-01T02:00:00-03:00', 'b1'), ap('2026-12-02T02:00:00-03:00', 'b2')] }];
      const res = buildCoverage([], [
        { id: 'b1', jobId: 'ja', name: 'SAS_E - 192.168.2.59', platformName: 'WindowsPhysical' },
        { id: 'b2', jobId: 'jb', name: 'SATA_F - 192.168.2.59', platformName: 'WindowsPhysical' },
      ], objects, monthStart);
      expect(res.map((j) => j.name)).toEqual(['SAS_E', 'SATA_F']);
    });

    it('backup de VMware con job inexistente no se convierte en agent', () => {
      const res = buildCoverage([], [{ id: 'bv', jobId: ORPHAN, name: 'NEOLAB', platformName: 'VMware' }], [], monthStart);
      expect(res).toEqual([]);
    });
  });
});

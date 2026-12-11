import { BadRequestException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { VeeamControlService } from './veeam-control.service';
import { TaskType } from '../tasks/task-type.enum';

jest.mock('dns', () => ({ promises: { lookup: jest.fn() } }));

const lookup = dns.lookup as unknown as jest.Mock;

describe('VeeamControlService', () => {
  const task = { id: 't1', clientId: 'c1', type: TaskType.VEEAM_BACKUP, scheduledDate: '2026-12-01' };
  let taskRepo: { findOne: jest.Mock };
  let logRepo: { findOne: jest.Mock };
  let configRepo: { findOne: jest.Mock };
  let veeam: { getCoverage: jest.Mock; getJobStatuses: jest.Mock };
  let integrationConfig: { getVeeamConfigDecrypted: jest.Mock };
  let infrastructure: { getClientInfrastructure: jest.Mock };
  let assets: { getAssets: jest.Mock };
  let clients: { findClientMeta: jest.Mock };
  let svc: VeeamControlService;

  const coverage = {
    version: '12.3',
    jobs: [{ id: 'j1', name: '01 DC', kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 4 },
      vms: [{ name: 'DC', fullsInMonth: 4, lastPointAt: new Date().toISOString() }] }],
  };

  const serverLog = { payload: { type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [
    { assetId: 1, vmwareCheck: { vms: { names: ['DC', 'TS01'] } } },
    { assetId: 2, vmwareCheck: { vms: { names: ['APP-NEW'] } } },
  ] } };
  const veeamLog = { payload: { type: 'VEEAM_BACKUP', notes: null, vms: [
    { vmName: 'DC', coverage: 'job', fullsInMonth: 4 },
    { vmName: 'TS01', coverage: 'agent', fullsInMonth: 2 },
  ] } };

  function logsBy(type: TaskType, value: unknown) {
    logRepo.findOne.mockImplementation((opts: { where: { task: { type: TaskType } } }) =>
      Promise.resolve(opts.where.task.type === type ? value : null));
  }

  beforeEach(() => {
    taskRepo = { findOne: jest.fn().mockResolvedValue(task) };
    logRepo = { findOne: jest.fn().mockImplementation((opts: { where: { task: { type: TaskType } } }) =>
      Promise.resolve(opts.where.task.type === TaskType.SERVER_HOST_MAINTENANCE ? serverLog : veeamLog)) };
    configRepo = { findOne: jest.fn().mockResolvedValue({ host: '192.168.1.15', port: 9419, isEnabled: true }) };
    veeam = {
      getCoverage: jest.fn().mockResolvedValue(coverage),
      getJobStatuses: jest.fn().mockResolvedValue([]),
    };
    integrationConfig = { getVeeamConfigDecrypted: jest.fn().mockResolvedValue({ username: 'u', password: 'p' }) };
    infrastructure = { getClientInfrastructure: jest.fn().mockResolvedValue({
      windowsVMs: [{ name: 'TS01' }], domainControllers: [{ name: 'DC' }], linuxVMs: [],
    }) };
    assets = { getAssets: jest.fn().mockResolvedValue([{ asset_id: '77', interface_ip: '192.168.1.15' }]) };
    clients = { findClientMeta: jest.fn().mockResolvedValue({ isInternal: false, infradocId: 5 }) };
    lookup.mockReset();
    svc = new VeeamControlService(
      taskRepo as never, logRepo as never, configRepo as never, veeam as never,
      integrationConfig as never, infrastructure as never, assets as never, clients as never,
    );
  });

  it('arma el control con Veeam OK', async () => {
    const dto = await svc.getForTask('t1');
    expect(dto.server).toEqual({ host: '192.168.1.15', port: 9419, version: '12.3', reachable: true, error: null, infradocAssetId: 77 });
    expect(dto.jobs.map((j) => j.name)).toEqual(['01 DC']);
    expect(dto.outsideVms.map((v) => v.vmName)).toEqual(['TS01', 'APP-NEW']);
    expect(dto.docMissing).toEqual(['vm-not-in-infradoc:APP-NEW']);
  });

  it('mes evaluado = día 1 del mes de scheduledDate', async () => {
    taskRepo.findOne.mockResolvedValue({ ...task, scheduledDate: '2026-11-15' });
    await svc.getForTask('t1');
    const monthStart: Date = veeam.getCoverage.mock.calls[0][4];
    expect([monthStart.getFullYear(), monthStart.getMonth(), monthStart.getDate(), monthStart.getHours()]).toEqual([2026, 10, 1, 0]);
  });

  it('Veeam con timeout → reachable false, error, sin jobs y VMs de InfraDoc fuera de jobs con arrastre', async () => {
    veeam.getCoverage.mockRejectedValue(new Error('timeout of 30000ms exceeded'));
    const dto = await svc.getForTask('t1');
    expect(dto.server).toMatchObject({ reachable: false, error: 'timeout of 30000ms exceeded', version: null });
    expect(dto.jobs).toEqual([]);
    expect(dto.outsideVms.find((v) => v.vmName === 'TS01')).toMatchObject({ previousCoverage: 'agent' });
    expect(dto.outsideVms.map((v) => v.vmName)).toContain('DC');
  });

  it('Veeam con 401 → reachable false', async () => {
    veeam.getCoverage.mockRejectedValue({ message: 'Request failed with status code 401', response: { status: 401 } });
    const dto = await svc.getForTask('t1');
    expect(dto.server?.reachable).toBe(false);
  });

  it('cliente sin config Veeam habilitada → server null', async () => {
    configRepo.findOne.mockResolvedValue(null);
    const dto = await svc.getForTask('t1');
    expect(dto.server).toBeNull();
    expect(veeam.getCoverage).not.toHaveBeenCalled();
  });

  it('host FQDN se resuelve a IP para buscarlo en InfraDoc', async () => {
    configRepo.findOne.mockResolvedValue({ host: 'acme.ondravirtual.com.ar', port: 9419, isEnabled: true });
    lookup.mockResolvedValue({ address: '192.168.1.15', family: 4 });
    const dto = await svc.getForTask('t1');
    expect(lookup).toHaveBeenCalledWith('acme.ondravirtual.com.ar');
    expect(dto.server?.infradocAssetId).toBe(77);
  });

  it('host IP literal no llama a lookup', async () => {
    await svc.getForTask('t1');
    expect(lookup).not.toHaveBeenCalled();
  });

  it('servidor sin asset con esa IP → faltante veeam-server-not-in-infradoc', async () => {
    assets.getAssets.mockResolvedValue([{ asset_id: '9', interface_ip: '10.0.0.1' }]);
    const dto = await svc.getForTask('t1');
    expect(dto.server?.infradocAssetId).toBeNull();
    expect(dto.docMissing).toContain('veeam-server-not-in-infradoc');
  });

  it('lookup que falla cuenta como servidor no documentado', async () => {
    configRepo.findOne.mockResolvedValue({ host: 'nada.local', port: 9419, isEnabled: true });
    lookup.mockRejectedValue(new Error('ENOTFOUND'));
    const dto = await svc.getForTask('t1');
    expect(dto.docMissing).toContain('veeam-server-not-in-infradoc');
  });

  it('sin log de servidores con nombres → vmwareAvailable false', async () => {
    logsBy(TaskType.VEEAM_BACKUP, veeamLog);
    const dto = await svc.getForTask('t1');
    expect(dto.vmwareAvailable).toBe(false);
  });

  it('réplicas: último punto = última corrida del job', async () => {
    veeam.getCoverage.mockResolvedValue({ version: '12', jobs: [
      { id: 'r1', name: 'Replicas', kind: 'replica', disabled: false, retention: null, vms: [{ name: 'DC', fullsInMonth: 0, lastPointAt: null }] },
    ] });
    const last = new Date().toISOString();
    veeam.getJobStatuses.mockResolvedValue([{ jobId: 'r1', jobName: 'Replicas', lastRunAt: last }]);
    const dto = await svc.getForTask('t1');
    expect(dto.jobs[0]).toMatchObject({ kind: 'replica', lastPointAt: last, state: 'ok' });
  });

  it('busca el arrastre en el último log VEEAM_BACKUP anterior a la tarea', async () => {
    await svc.getForTask('t1');
    const veeamCall = logRepo.findOne.mock.calls.map((c) => c[0]).find((o) => o.where.task.type === TaskType.VEEAM_BACKUP);
    expect(veeamCall.where.task.clientId).toBe('c1');
    expect(veeamCall.where.task.id).toBeDefined(); // excluye la tarea actual
    expect(veeamCall.order).toEqual({ task: { scheduledDate: 'DESC' } });
  });

  it('tarea de otro tipo → BadRequestException', async () => {
    taskRepo.findOne.mockResolvedValue({ ...task, type: TaskType.QNAP_MAINTENANCE });
    await expect(svc.getForTask('t1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

import { buildBackupItems } from './backup-items.builder';
import type {
  BackupJobStatusDto,
  ClientBackupStatusDto,
  ClientStatus,
  JobResult,
} from '../../backups/dto/backup-status.dto';
import type { BackupProvider } from '../../backups/backup-provider';
import type { BackupItemDetail } from '../dto/monitoring-item.dto';
import type { SignalResolver } from '../monitoring-signal-rules.service';

/** Resolver de defaults del registry: todo activo, backup.stale en 48 h. */
const defaults: SignalResolver = (key) => ({ enabled: true, threshold: key === 'backup.stale' ? 48 : null });

/** Resolver con apagados/umbrales por (señal, cliente); lo no listado usa los defaults. */
function resolver(opts: { off?: string[]; stale?: Record<string, number> }): SignalResolver {
  return (key, clientId) => {
    if (opts.off?.includes(`${key}@${clientId}`) || opts.off?.includes(key)) return { enabled: false, threshold: null };
    if (key === 'backup.stale') return { enabled: true, threshold: opts.stale?.[clientId ?? ''] ?? 48 };
    return { enabled: true, threshold: null };
  };
}

const build = (statuses: ClientBackupStatusDto[], resolve: SignalResolver = defaults) =>
  buildBackupItems(statuses, resolve);

function job(over: Partial<BackupJobStatusDto> = {}): BackupJobStatusDto {
  return {
    provider: 'VEEAM' as BackupProvider,
    jobId: 'j1',
    jobName: 'FS',
    jobType: 'Backup',
    isRunning: false,
    lastResult: 'Success' as JobResult,
    lastMessage: null,
    lastRunAt: '2026-12-08T01:00:00.000Z',
    hoursAgo: 5,
    isStale: false,
    ...over,
  };
}

function client(
  jobs: BackupJobStatusDto[],
  status: ClientStatus = 'ok',
): ClientBackupStatusDto {
  return {
    clientId: 'c1',
    clientName: 'Cliente Uno',
    status,
    totalJobs: jobs.length,
    okCount: 0,
    warnCount: 0,
    critCount: 0,
    hasRunningJob: jobs.some((j) => j.isRunning),
    lastReadAt: '2026-12-08T06:00:00.000Z',
    jobs,
  };
}

describe('buildBackupItems', () => {
  it('groups 2 Failed jobs of the same client into one backup.failed item', () => {
    const items = build([
      client(
        [
          job({ jobId: 'a', jobName: 'FS', lastResult: 'Failed' }),
          job({ jobId: 'b', jobName: 'SQL01', lastResult: 'Failed' }),
        ],
        'crit',
      ),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'BACKUP:c1:backup.failed',
      source: 'BACKUP',
      signalKey: 'backup.failed',
      severity: 'CRIT',
      count: 2,
      title: 'Backup fallido',
      subtitle: 'FS · SQL01 — Error',
      clientId: 'c1',
      clientName: 'Cliente Uno',
    });
    expect((items[0].detail as BackupItemDetail).affectedJobIds).toEqual(['a', 'b']);
    expect((items[0].detail as BackupItemDetail).jobs).toHaveLength(2);
    expect((items[0].detail as BackupItemDetail).lastReadAt).toBe('2026-12-08T06:00:00.000Z');
  });

  it('each job falls in one signal only (failed > warning > stale)', () => {
    const items = build([
      client([job({ lastResult: 'Failed', hoursAgo: 52 })], 'crit'),
    ]);
    expect(items.map((i) => i.signalKey)).toEqual(['backup.failed']);
  });

  it('Warning job yields backup.warning WARN', () => {
    const items = build([client([job({ lastResult: 'Warning' })], 'warn')]);
    expect(items[0]).toMatchObject({
      signalKey: 'backup.warning',
      severity: 'WARN',
      title: 'Backup con warning',
    });
  });

  it('Success job with hoursAgo 49 not running yields backup.stale WARN', () => {
    const items = build([client([job({ hoursAgo: 49 })])]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      signalKey: 'backup.stale',
      severity: 'WARN',
      title: 'Job sin ejecutar > 48 h',
      subtitle: 'FS — sin correr hace más de 48 h',
    });
  });

  it('Success job with hoursAgo 47 is still OK', () => {
    const items = build([client([job({ hoursAgo: 47 })])]);
    expect(items[0].severity).toBe('OK');
  });

  it('job without any recorded run (orphan) yields backup.stale WARN when others have data', () => {
    const items = build([
      client([
        job({ jobId: 'a', jobName: 'DC' }),
        job({ jobId: 'b', jobName: 'IIS2', lastResult: null, lastRunAt: null, hoursAgo: null }),
      ]),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ signalKey: 'backup.stale', severity: 'WARN', count: 1 });
    expect((items[0].detail as BackupItemDetail).affectedJobIds).toEqual(['b']);
  });

  it('running job with old lastRunAt yields no item (OK item instead)', () => {
    const items = build([client([job({ hoursAgo: 49, isRunning: true })])]);
    expect(items).toHaveLength(1);
    expect(items[0].signalKey).not.toBe('backup.stale');
    expect(items[0].severity).toBe('OK');
  });

  it('job with lastResult null does not yield backup.failed', () => {
    const items = build([
      client([job({ lastResult: null, lastRunAt: null, hoursAgo: null })]),
    ]);
    expect(items.some((i) => i.signalKey === 'backup.failed')).toBe(false);
  });

  it('disconnected client yields one backup.no_data WARN with count 1 and no jobs', () => {
    const items = build([client([], 'disconnected')]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'BACKUP:c1:backup.no_data',
      signalKey: 'backup.no_data',
      severity: 'WARN',
      count: 1,
      title: 'Sin lectura de backups',
    });
    expect((items[0].detail as BackupItemDetail).jobs).toEqual([]);
    expect((items[0].detail as BackupItemDetail).sources).toEqual([]);
  });

  describe('varios servidores: uno caído', () => {
    const sources = [
      { key: 'VEEAM:v1', provider: 'VEEAM' as const, host: 'h', port: 9419, reachable: true, error: null, errorKind: null },
      { key: 'VEEAM:v2', provider: 'VEEAM' as const, host: 'h', port: 9420, reachable: false, error: 'timeout', errorKind: 'timeout' as const },
    ];

    it('no_data lleva los jobs del que respondió y las fuentes (el drawer agrupa por servidor)', () => {
      const c = { ...client([job({ jobId: 'a', sourceKey: 'VEEAM:v1' })], 'disconnected'), sources };
      const items = build([c]);
      expect(items.map((i) => i.signalKey)).toEqual(['backup.no_data']);
      const d = items[0].detail as BackupItemDetail;
      expect(d.jobs.map((j) => j.jobId)).toEqual(['a']);
      expect(d.sources).toEqual(sources);
    });

    it('los jobs con problema del servidor que respondió siguen generando su ítem', () => {
      const c = { ...client([job({ jobId: 'a', lastResult: 'Failed', sourceKey: 'VEEAM:v1' })], 'disconnected'), sources };
      expect(build([c]).map((i) => i.signalKey)).toEqual(['backup.no_data', 'backup.failed']);
    });
  });

  it('el detalle de los ítems de jobs también lleva las fuentes', () => {
    const sources = [{ key: 'JETBACKUP', provider: 'JETBACKUP' as const, host: null, port: null, reachable: true, error: null, errorKind: null }];
    const items = build([{ ...client([job({ lastResult: 'Failed' })]), sources }]);
    expect((items[0].detail as BackupItemDetail).sources).toEqual(sources);
  });

  it('client with monitored=false (no enabled source) yields no item', () => {
    const c = client([], 'disconnected');
    c.monitored = false;
    expect(build([c])).toEqual([]);
  });

  it('detail.jobs holds all client jobs while affectedJobIds only the group', () => {
    const items = build([
      client([job({ jobId: 'j1', lastResult: 'Failed' }), job({ jobId: 'j2' })]),
    ]);
    expect(items).toHaveLength(1);
    const d = items[0].detail as BackupItemDetail;
    expect(d.jobs.map((j) => j.jobId)).toEqual(['j1', 'j2']);
    expect(d.affectedJobIds).toEqual(['j1']);
  });

  it('client without active signals yields one OK item', () => {
    const items = build([client([job()])]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'BACKUP:c1:ok',
      severity: 'OK',
      title: 'Backups OK',
    });
  });

  it('maps provider names and joins mixed providers with " + "', () => {
    const jp = build([
      client([job({ provider: 'JETBACKUP', lastResult: 'Failed' })], 'crit'),
    ]);
    expect(jp[0].provider).toBe('JetBackup');
    const ac = build([
      client([job({ provider: 'ACRONIS', lastResult: 'Failed' })], 'crit'),
    ]);
    expect(ac[0].provider).toBe('Acronis');
    const mixed = build([
      client(
        [
          job({ jobId: 'a', provider: 'VEEAM', lastResult: 'Failed' }),
          job({ jobId: 'b', provider: 'JETBACKUP', lastResult: 'Failed' }),
        ],
        'crit',
      ),
    ]);
    expect(mixed[0].provider).toBe('Veeam + JetBackup');
  });

  it('since is the oldest lastRunAt of affected jobs; odooTicketId is null', () => {
    const items = build([
      client(
        [
          job({ jobId: 'a', lastResult: 'Failed', lastRunAt: '2026-12-07T01:00:00.000Z' }),
          job({ jobId: 'b', lastResult: 'Failed', lastRunAt: '2026-12-05T01:00:00.000Z' }),
        ],
        'crit',
      ),
    ]);
    expect(items[0].since).toBe('2026-12-05T01:00:00.000Z');
    expect(items[0].odooTicketId).toBeNull();
  });

  describe('reglas efectivas', () => {
    it('umbral 170 h del cliente: 100 h no genera stale y el cliente sale ok', () => {
      const items = build([client([job({ hoursAgo: 100 })])], resolver({ stale: { c1: 170 } }));
      expect(items.map((i) => i.signalKey)).toEqual(['backup.ok']);
    });

    it('umbral 170 h: título y subtítulo usan el umbral del cliente', () => {
      const items = build([client([job({ hoursAgo: 200 })])], resolver({ stale: { c1: 170 } }));
      expect(items[0].title).toBe('Job sin ejecutar > 170 h');
      expect(items[0].subtitle).toBe('FS — sin correr hace más de 170 h');
    });

    it('otro cliente con default 48 y 100 h -> stale "> 48 h"', () => {
      const other = { ...client([job({ hoursAgo: 100 })]), clientId: 'c2' };
      const items = build([other], resolver({ stale: { c1: 170 } }));
      expect(items[0]).toMatchObject({ signalKey: 'backup.stale', title: 'Job sin ejecutar > 48 h' });
    });

    it('backup.failed apagado + Failed con 100 h -> backup.stale', () => {
      const items = build(
        [client([job({ lastResult: 'Failed', hoursAgo: 100 })], 'crit')],
        resolver({ off: ['backup.failed'] }),
      );
      expect(items.map((i) => i.signalKey)).toEqual(['backup.stale']);
    });

    it('backup.failed apagado + Failed con 2 h -> backup.ok', () => {
      const items = build(
        [client([job({ lastResult: 'Failed', hoursAgo: 2 })], 'crit')],
        resolver({ off: ['backup.failed'] }),
      );
      expect(items.map((i) => i.signalKey)).toEqual(['backup.ok']);
    });

    it('backup.no_data apagado para el cliente -> sin ítems', () => {
      expect(build([client([], 'disconnected')], resolver({ off: ['backup.no_data@c1'] }))).toEqual([]);
    });
  });
});

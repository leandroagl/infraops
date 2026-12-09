import { buildBackupItems } from './backup-items.builder';
import type {
  BackupJobStatusDto,
  ClientBackupStatusDto,
  ClientStatus,
  JobResult,
} from '../../backups/dto/backup-status.dto';
import type { BackupProvider } from '../../backups/backup-provider';
import type { BackupItemDetail } from '../dto/monitoring-item.dto';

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
    const items = buildBackupItems([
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
      subtitle: 'FS · SQL01 — Failed',
      clientId: 'c1',
      clientName: 'Cliente Uno',
    });
    expect((items[0].detail as BackupItemDetail).affectedJobIds).toEqual(['a', 'b']);
    expect((items[0].detail as BackupItemDetail).jobs).toHaveLength(2);
    expect((items[0].detail as BackupItemDetail).lastReadAt).toBe('2026-12-08T06:00:00.000Z');
  });

  it('each job falls in one signal only (failed > warning > stale)', () => {
    const items = buildBackupItems([
      client([job({ lastResult: 'Failed', hoursAgo: 52 })], 'crit'),
    ]);
    expect(items.map((i) => i.signalKey)).toEqual(['backup.failed']);
  });

  it('Warning job yields backup.warning WARN', () => {
    const items = buildBackupItems([client([job({ lastResult: 'Warning' })], 'warn')]);
    expect(items[0]).toMatchObject({
      signalKey: 'backup.warning',
      severity: 'WARN',
      title: 'Backup con warning',
    });
  });

  it('Success job with hoursAgo 49 not running yields backup.stale WARN', () => {
    const items = buildBackupItems([client([job({ hoursAgo: 49 })])]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      signalKey: 'backup.stale',
      severity: 'WARN',
      title: 'Job sin ejecutar > 48 h',
      subtitle: 'FS — sin correr hace más de 48 h',
    });
  });

  it('Success job with hoursAgo 47 is still OK', () => {
    const items = buildBackupItems([client([job({ hoursAgo: 47 })])]);
    expect(items[0].severity).toBe('OK');
  });

  it('job without any recorded run (orphan) yields backup.stale WARN when others have data', () => {
    const items = buildBackupItems([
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
    const items = buildBackupItems([client([job({ hoursAgo: 49, isRunning: true })])]);
    expect(items).toHaveLength(1);
    expect(items[0].signalKey).not.toBe('backup.stale');
    expect(items[0].severity).toBe('OK');
  });

  it('job with lastResult null does not yield backup.failed', () => {
    const items = buildBackupItems([
      client([job({ lastResult: null, lastRunAt: null, hoursAgo: null })]),
    ]);
    expect(items.some((i) => i.signalKey === 'backup.failed')).toBe(false);
  });

  it('disconnected client yields one backup.no_data WARN with count 1 and no jobs', () => {
    const items = buildBackupItems([client([], 'disconnected')]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'BACKUP:c1:backup.no_data',
      signalKey: 'backup.no_data',
      severity: 'WARN',
      count: 1,
      title: 'Sin lectura de backups',
    });
    expect((items[0].detail as BackupItemDetail).jobs).toEqual([]);
  });

  it('client with monitored=false (no enabled source) yields no item', () => {
    const c = client([], 'disconnected');
    c.monitored = false;
    expect(buildBackupItems([c])).toEqual([]);
  });

  it('detail.jobs holds all client jobs while affectedJobIds only the group', () => {
    const items = buildBackupItems([
      client([job({ jobId: 'j1', lastResult: 'Failed' }), job({ jobId: 'j2' })]),
    ]);
    expect(items).toHaveLength(1);
    const d = items[0].detail as BackupItemDetail;
    expect(d.jobs.map((j) => j.jobId)).toEqual(['j1', 'j2']);
    expect(d.affectedJobIds).toEqual(['j1']);
  });

  it('client without active signals yields one OK item', () => {
    const items = buildBackupItems([client([job()])]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'BACKUP:c1:ok',
      severity: 'OK',
      title: 'Backups OK',
    });
  });

  it('maps provider names and joins mixed providers with " + "', () => {
    const jp = buildBackupItems([
      client([job({ provider: 'JETBACKUP', lastResult: 'Failed' })], 'crit'),
    ]);
    expect(jp[0].provider).toBe('JetBackup');
    const ac = buildBackupItems([
      client([job({ provider: 'ACRONIS', lastResult: 'Failed' })], 'crit'),
    ]);
    expect(ac[0].provider).toBe('Acronis');
    const mixed = buildBackupItems([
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
    const items = buildBackupItems([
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
});

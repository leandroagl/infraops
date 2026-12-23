import { MonitoringSettingsService } from './monitoring-settings.service';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';

describe('MonitoringSettingsService', () => {
  let rows: Map<string, MonitoringSourceSettings>;
  let service: MonitoringSettingsService;
  let repoMock: { save: jest.Mock; upsert: jest.Mock };

  beforeEach(() => {
    rows = new Map();
    const repo = {
      findOne: jest.fn(async ({ where }: { where: { source: string } }) => rows.get(where.source) ?? null),
      save: jest.fn(async (row: MonitoringSourceSettings) => {
        rows.set(row.source, { ...row });
        return row;
      }),
      upsert: jest.fn(async (row: Partial<MonitoringSourceSettings>, _keys: string[]) => {
        rows.set(row.source!, { ...(rows.get(row.source!) ?? {}), ...row } as MonitoringSourceSettings);
      }),
    };
    repoMock = repo;
    service = new MonitoringSettingsService(repo as never);
  });

  it('get without a row -> null team and empty tags', async () => {
    expect(await service.get('BACKUP')).toEqual({ source: 'BACKUP', helpdeskTeamId: null, tagIds: [] });
  });

  it('patch upserts and returns what was saved', async () => {
    const result = await service.patch('BACKUP', { helpdeskTeamId: 7, tagIds: [1, 2] });
    expect(result).toEqual({ source: 'BACKUP', helpdeskTeamId: 7, tagIds: [1, 2] });
    expect(await service.get('BACKUP')).toEqual(result);
  });

  it('patch no pisa lastSyncedAt (no guarda la fila completa)', async () => {
    const synced = new Date('2026-12-09T10:00:00Z');
    rows.set('BACKUP', { source: 'BACKUP', lastSyncedAt: synced } as MonitoringSourceSettings);
    await service.patch('BACKUP', { helpdeskTeamId: 7 });
    expect(repoMock.save).not.toHaveBeenCalled();
    const [payload] = repoMock.upsert.mock.calls[0];
    expect(payload).not.toHaveProperty('lastSyncedAt');
    expect(rows.get('BACKUP')!.lastSyncedAt).toEqual(synced);
  });

  it('partial patch keeps the field not sent', async () => {
    await service.patch('BACKUP', { helpdeskTeamId: 7, tagIds: [1, 2] });
    expect(await service.patch('BACKUP', { tagIds: [3] })).toEqual({ source: 'BACKUP', helpdeskTeamId: 7, tagIds: [3] });
    expect(await service.patch('BACKUP', { helpdeskTeamId: null })).toEqual({ source: 'BACKUP', helpdeskTeamId: null, tagIds: [3] });
  });

  it('getSchedules: horario de las 3 fuentes con su última corrida', async () => {
    rows.set('NETWORK', { source: 'NETWORK', lastSyncedAt: new Date('2026-12-23T13:10:00Z') } as MonitoringSourceSettings);
    await expect(service.getSchedules()).resolves.toEqual([
      { source: 'BACKUP', label: 'diario 07:30', lastSyncedAt: null },
      { source: 'NETWORK', label: 'cada 10 min L–V 9–18', lastSyncedAt: '2026-12-23T13:10:00.000Z' },
      { source: 'EXPIRATION', label: 'diario 08:00', lastSyncedAt: null },
    ]);
  });
});

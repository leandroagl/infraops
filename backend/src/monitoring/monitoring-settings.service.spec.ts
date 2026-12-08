import { MonitoringSettingsService } from './monitoring-settings.service';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';

describe('MonitoringSettingsService', () => {
  let rows: Map<string, MonitoringSourceSettings>;
  let service: MonitoringSettingsService;

  beforeEach(() => {
    rows = new Map();
    const repo = {
      findOne: jest.fn(async ({ where }: { where: { source: string } }) => rows.get(where.source) ?? null),
      save: jest.fn(async (row: MonitoringSourceSettings) => {
        rows.set(row.source, { ...row });
        return row;
      }),
    };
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

  it('partial patch keeps the field not sent', async () => {
    await service.patch('BACKUP', { helpdeskTeamId: 7, tagIds: [1, 2] });
    expect(await service.patch('BACKUP', { tagIds: [3] })).toEqual({ source: 'BACKUP', helpdeskTeamId: 7, tagIds: [3] });
    expect(await service.patch('BACKUP', { helpdeskTeamId: null })).toEqual({ source: 'BACKUP', helpdeskTeamId: null, tagIds: [3] });
  });
});

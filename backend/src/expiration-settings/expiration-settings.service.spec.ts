import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ExpirationType } from '../notifications/dto/expiration-item.dto';
import { ExpirationTypeSetting } from './expiration-type-setting.entity';
import { ExpirationSettingsService, ExpirationTypeSettingsEntry } from './expiration-settings.service';

function row(overrides: Partial<ExpirationTypeSetting> = {}): ExpirationTypeSetting {
  return {
    type: 'domain',
    enabled: false,
    daysAhead: 15,
    helpdeskTeamId: null,
    tagIds: [],
    taskName: null,
    ticketDescription: null,
    timesheetDescription: null,
    defaultTimeMinutes: null,
    autoTicketSince: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as ExpirationTypeSetting;
}

function entry(overrides: Partial<ExpirationTypeSettingsEntry> = {}): ExpirationTypeSettingsEntry {
  return {
    enabled: false,
    helpdeskTeamId: 3,
    daysAhead: 30,
    tagIds: [1, 2],
    taskName: 'Renovar dominio',
    ticketDescription: null,
    timesheetDescription: null,
    defaultTimeMinutes: 15,
    ...overrides,
  };
}

describe('ExpirationSettingsService', () => {
  let service: ExpirationSettingsService;
  let rows: ExpirationTypeSetting[];
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };

  beforeEach(async () => {
    rows = [];
    repo = {
      find: jest.fn(async () => rows),
      findOne: jest.fn(async ({ where }: { where: { type: ExpirationType } }) =>
        rows.find((r) => r.type === where.type) ?? null),
      create: jest.fn((data: Partial<ExpirationTypeSetting>) => ({ ...data }) as ExpirationTypeSetting),
      save: jest.fn(async (e: ExpirationTypeSetting) => {
        rows = rows.filter((r) => r.type !== e.type).concat(e);
        return e;
      }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpirationSettingsService,
        { provide: getRepositoryToken(ExpirationTypeSetting), useValue: repo },
      ],
    }).compile();
    service = module.get(ExpirationSettingsService);
  });

  describe('getAll', () => {
    it('sin filas devuelve los 5 tipos con defaults', async () => {
      const all = await service.getAll();
      expect(all.map((s) => s.type)).toEqual(['asset_warranty', 'certificate', 'domain', 'software', 'service_review']);
      for (const s of all) {
        expect(s.daysAhead).toBe(15);
        expect(s.enabled).toBe(false);
        expect(s.helpdeskTeamId).toBeNull();
        expect(s.tagIds).toEqual([]);
        expect(s.autoTicketSince).toBeNull();
      }
    });

    it('mezcla filas existentes con defaults', async () => {
      rows = [row({ type: 'domain', daysAhead: 30, enabled: true, helpdeskTeamId: 7 })];
      const all = await service.getAll();
      const domain = all.find((s) => s.type === 'domain')!;
      expect(domain.daysAhead).toBe(30);
      expect(domain.enabled).toBe(true);
      expect(domain.helpdeskTeamId).toBe(7);
      expect(all.filter((s) => s.type !== 'domain').every((s) => s.daysAhead === 15)).toBe(true);
    });
  });

  describe('get', () => {
    it('devuelve el default si no hay fila', async () => {
      const s = await service.get('software');
      expect(s).toEqual(expect.objectContaining({ type: 'software', enabled: false, daysAhead: 15 }));
    });
  });

  describe('save', () => {
    const now = new Date('2026-12-15T10:00:00Z');

    it('al activar setea autoTicketSince = now', async () => {
      const saved = await service.save('domain', entry({ enabled: true }), now);
      expect(saved.autoTicketSince).toEqual(now);
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({
        type: 'domain', enabled: true, autoTicketSince: now, daysAhead: 30, helpdeskTeamId: 3, tagIds: [1, 2],
      }));
    });

    it('sin cambio de enabled conserva autoTicketSince', async () => {
      const since = new Date('2026-11-01T00:00:00Z');
      rows = [row({ type: 'domain', enabled: true, autoTicketSince: since })];
      const saved = await service.save('domain', entry({ enabled: true, daysAhead: 45 }), now);
      expect(saved.autoTicketSince).toEqual(since);
      expect(saved.daysAhead).toBe(45);
    });

    it('al desactivar pone autoTicketSince en null', async () => {
      rows = [row({ type: 'domain', enabled: true, autoTicketSince: new Date('2026-11-01T00:00:00Z') })];
      const saved = await service.save('domain', entry({ enabled: false }), now);
      expect(saved.autoTicketSince).toBeNull();
    });

    it('apagar y prender resetea autoTicketSince', async () => {
      rows = [row({ type: 'domain', enabled: true, autoTicketSince: new Date('2026-11-01T00:00:00Z') })];
      await service.save('domain', entry({ enabled: false }), new Date('2026-12-14T00:00:00Z'));
      const saved = await service.save('domain', entry({ enabled: true }), now);
      expect(saved.autoTicketSince).toEqual(now);
    });

    it('acepta el tipo service_review', async () => {
      await expect(service.save('service_review', entry(), now)).resolves.toMatchObject({ type: 'service_review' });
    });

    it('con tipo inválido lanza BadRequestException', async () => {
      await expect(service.save('otro' as ExpirationType, entry(), now)).rejects.toThrow(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });
});

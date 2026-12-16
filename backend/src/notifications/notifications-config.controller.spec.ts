import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsConfigController } from './notifications-config.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ExpirationSettingsService } from '../expiration-settings/expiration-settings.service';
import { UserRole } from '../users/user-role.enum';

const mockSettings = {
  getAll: jest.fn(),
  save: jest.fn(),
};

describe('NotificationsConfigController', () => {
  let controller: NotificationsConfigController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsConfigController],
      providers: [
        { provide: ExpirationSettingsService, useValue: mockSettings },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();
    controller = module.get<NotificationsConfigController>(NotificationsConfigController);
  });

  it('GET / delega en getAll', async () => {
    mockSettings.getAll.mockResolvedValue([{ type: 'domain' }]);
    const result = await controller.getAll();
    expect(mockSettings.getAll).toHaveBeenCalled();
    expect(result).toEqual([{ type: 'domain' }]);
  });

  it('PATCH /:type delega en save(type, dto) y devuelve la fila', async () => {
    const entry = {
      enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [],
      taskName: null, ticketDescription: null, timesheetDescription: null, defaultTimeMinutes: null,
    };
    mockSettings.save.mockResolvedValue({ type: 'domain', ...entry, autoTicketSince: null });

    const result = await controller.patch('domain', entry);

    expect(mockSettings.save).toHaveBeenCalledWith('domain', entry);
    expect(result).toEqual({ type: 'domain', ...entry, autoTicketSince: null });
  });

  it('PATCH /:type completa con null los campos opcionales que no vienen en el body', async () => {
    mockSettings.save.mockResolvedValue({});
    await controller.patch('domain', { enabled: false, helpdeskTeamId: null, daysAhead: 15, tagIds: [] });
    expect(mockSettings.save).toHaveBeenCalledWith('domain', {
      enabled: false, helpdeskTeamId: null, daysAhead: 15, tagIds: [],
      taskName: null, ticketDescription: null, timesheetDescription: null, defaultTimeMinutes: null,
    });
  });

  it('ya no expone urgentPreview ni createUrgentTickets', () => {
    const api = controller as unknown as Record<string, unknown>;
    expect(api['urgentPreview']).toBeUndefined();
    expect(api['createUrgentTickets']).toBeUndefined();
  });

  it('tiene JwtAuthGuard y RolesGuard aplicados', () => {
    const guards = Reflect.getMetadata('__guards__', NotificationsConfigController);
    expect(guards).toContain(JwtAuthGuard);
    expect(guards).toContain(RolesGuard);
  });

  it('solo ADMIN', () => {
    expect(Reflect.getMetadata('roles', NotificationsConfigController)).toEqual([UserRole.ADMIN]);
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsConfigController } from './notifications-config.controller';
import { ExpirationTicketsService } from './expiration-tickets.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ExpirationSettingsService } from '../expiration-settings/expiration-settings.service';
import { UserRole } from '../users/user-role.enum';

const mockSettings = {
  getAll: jest.fn(),
  save: jest.fn(),
};

const mockService = {
  getUrgentBacklogPreview: jest.fn(),
  createUrgentBacklogTickets: jest.fn(),
};

describe('NotificationsConfigController', () => {
  let controller: NotificationsConfigController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsConfigController],
      providers: [
        { provide: ExpirationTicketsService, useValue: mockService },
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

  it('GET /urgent-preview llama getUrgentBacklogPreview con minDays y maxDays parseados', async () => {
    mockService.getUrgentBacklogPreview.mockResolvedValue({ count: 2, items: [] });
    const result = await controller.urgentPreview('6', '17');
    expect(mockService.getUrgentBacklogPreview).toHaveBeenCalledWith(6, 17);
    expect(result).toEqual({ count: 2, items: [] });
  });

  it('GET /urgent-preview usa defaults (0, 17) si no se pasan los días', async () => {
    mockService.getUrgentBacklogPreview.mockResolvedValue({ count: 0, items: [] });
    await controller.urgentPreview(undefined, undefined);
    expect(mockService.getUrgentBacklogPreview).toHaveBeenCalledWith(0, 17);
  });

  it('POST /urgent-tickets llama createUrgentBacklogTickets con minDays y maxDays parseados', async () => {
    mockService.createUrgentBacklogTickets.mockResolvedValue({ created: 3, errors: 0 });
    const result = await controller.createUrgentTickets('6', '17');
    expect(mockService.createUrgentBacklogTickets).toHaveBeenCalledWith(6, 17);
    expect(result).toEqual({ created: 3, errors: 0 });
  });

  it('POST /urgent-tickets usa defaults (0, 17) si no se pasan los días', async () => {
    mockService.createUrgentBacklogTickets.mockResolvedValue({ created: 0, errors: 0 });
    await controller.createUrgentTickets(undefined, undefined);
    expect(mockService.createUrgentBacklogTickets).toHaveBeenCalledWith(0, 17);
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

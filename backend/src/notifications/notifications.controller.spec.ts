import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { NotificationsController } from './notifications.controller';
import { ExpirationTicketsService } from './expiration-tickets.service';

describe('NotificationsController', () => {
  let controller: NotificationsController;
  let service: { getExpirationByTaskId: jest.Mock };

  beforeEach(async () => {
    service = { getExpirationByTaskId: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        { provide: ExpirationTicketsService, useValue: service },
        { provide: JwtAuthGuard, useValue: { canActivate: () => true } },
      ],
    }).compile();

    controller = module.get<NotificationsController>(NotificationsController);
  });

  it('ya no expone GET /notifications/expirations (Vencimientos se lee desde Monitoreo)', () => {
    expect((controller as unknown as Record<string, unknown>)['getExpirations']).toBeUndefined();
  });

  it('delega en getExpirationByTaskId con el taskId de la URL', async () => {
    service.getExpirationByTaskId.mockResolvedValue(null);
    await controller.getExpirationByTaskId('task-1');
    expect(service.getExpirationByTaskId).toHaveBeenCalledWith('task-1');
  });

  it('tiene JwtAuthGuard aplicado', () => {
    const guards = Reflect.getMetadata('__guards__', NotificationsController);
    expect(guards).toContain(JwtAuthGuard);
  });
});

import { TicketLogService } from '../ticket-log/ticket-log.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import { ExpirationTicketsService } from './expiration-tickets.service';
import { NotificationsService } from './notifications.service';
import { ExpirationTicket } from './expiration-ticket.entity';
import { ExpirationItemDto } from './dto/expiration-item.dto';
import { OdooService } from '../integrations/odoo/odoo.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { Client } from '../clients/client.entity';
import { TasksService } from '../tasks/tasks.service';
import { TaskType } from '../tasks/task-type.enum';
import { AppNotificationsService } from '../app-notifications/app-notifications.service';
import { ExpirationSettingsService, ExpirationTypeSettingsView } from '../expiration-settings/expiration-settings.service';
import { ExpirationType } from './dto/expiration-item.dto';

describe('ExpirationTicketsService', () => {
  let service: ExpirationTicketsService;
  let notificationsService: { getExpirations: jest.Mock };
  let ticketRepo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; insert: jest.Mock; update: jest.Mock };
  let odooService: { createExpirationTicket: jest.Mock; getTicketSlaDeadline: jest.Mock };
  let integrationConfigService: { getOdooConfigDecrypted: jest.Mock; getOdoo: jest.Mock; patchOdoo: jest.Mock };
  let clientRepo: { findOne: jest.Mock; find: jest.Mock };
  let tasksService: { createFromExistingTicket: jest.Mock };
  let appNotificationsService: { create: jest.Mock };
  let expirationSettings: { get: jest.Mock };
  let ticketLog: { record: jest.Mock };
  const manual = { trigger: 'MANUAL' as const, userId: 'user-1' };

  const settingsFor = (type: ExpirationType, overrides: Partial<ExpirationTypeSettingsView> = {}): ExpirationTypeSettingsView => ({
    type, enabled: false, helpdeskTeamId: null, daysAhead: 15, tagIds: [], taskName: null,
    ticketDescription: null, timesheetDescription: null, defaultTimeMinutes: null, autoTicketSince: null,
    ...overrides,
  });

  const makeItem = (overrides: Partial<ExpirationItemDto> = {}): ExpirationItemDto => ({
    sourceId: 'd1', type: 'domain', clientId: 1, clientName: 'Acme',
    itemName: 'acme.com', expireDate: '2026-07-15', daysUntil: 17,
    ...overrides,
  });

  const defaultConfig = {
    url: 'u', db: 'd', username: 'u', apiKey: 'k',
    helpdeskTeamId: 7,
    stageInProgressName: 'En curso', stageNotDoneName: 'No realizadas', stageDoneName: 'Hecho',
  };

  beforeEach(async () => {
    notificationsService = { getExpirations: jest.fn() };
    ticketRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockResolvedValue({ id: 'ticket-row-1' }),
      insert: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    odooService = { createExpirationTicket: jest.fn(), getTicketSlaDeadline: jest.fn().mockResolvedValue(null) };
    integrationConfigService = {
      getOdooConfigDecrypted: jest.fn().mockResolvedValue(defaultConfig),
      getOdoo: jest.fn().mockResolvedValue(defaultConfig),
      patchOdoo: jest.fn(),
    };
    clientRepo = { findOne: jest.fn(), find: jest.fn().mockResolvedValue([]) };
    tasksService = { createFromExistingTicket: jest.fn().mockResolvedValue({ id: 'task-1' }) };
    ticketLog = { record: jest.fn() };
    appNotificationsService = { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) };
    expirationSettings = {
      get: jest.fn(async (type: ExpirationType) => type === 'domain'
        ? settingsFor('domain', { enabled: true, helpdeskTeamId: 9, daysAhead: 30 })
        : settingsFor(type)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpirationTicketsService,
        { provide: NotificationsService,        useValue: notificationsService },
        { provide: getRepositoryToken(ExpirationTicket), useValue: ticketRepo },
        { provide: OdooService,                 useValue: odooService },
        { provide: IntegrationConfigService,    useValue: integrationConfigService },
        { provide: getRepositoryToken(Client),  useValue: clientRepo },
        { provide: TasksService,                useValue: tasksService },
        { provide: AppNotificationsService,     useValue: appNotificationsService },
        { provide: ExpirationSettingsService,   useValue: expirationSettings },
        { provide: TicketLogService,            useValue: ticketLog },
      ],
    }).compile();

    service = module.get<ExpirationTicketsService>(ExpirationTicketsService);
  });

  describe('getExpirationsWithTickets', () => {
    it('delega en NotificationsService con el parámetro days', async () => {
      notificationsService.getExpirations.mockResolvedValue([]);
      await service.getExpirationsWithTickets(30);
      expect(notificationsService.getExpirations).toHaveBeenCalledWith(30);
    });

    it('no consulta el repositorio cuando InfraDoc no devuelve items', async () => {
      notificationsService.getExpirations.mockResolvedValue([]);
      await service.getExpirationsWithTickets();
      expect(ticketRepo.find).not.toHaveBeenCalled();
    });

    it('agrega odooTicketId cuando existe fila con odooTicketId no nulo', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 142 },
      ]);

      const result = await service.getExpirationsWithTickets();
      expect(result[0].odooTicketId).toBe(142);
    });

    it('deja odooTicketId ausente cuando la fila tiene odooTicketId null (backlog pre-sembrado)', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      ]);

      const result = await service.getExpirationsWithTickets();
      expect(result[0].odooTicketId).toBeUndefined();
    });

    it('deja odooTicketId ausente cuando no hay fila para ese item', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([]);

      const result = await service.getExpirationsWithTickets();
      expect(result[0].odooTicketId).toBeUndefined();
    });

    it('no matchea si el expireDate difiere — una renovación cuenta como vencimiento nuevo', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ expireDate: '2027-07-15' })]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 142 },
      ]);

      const result = await service.getExpirationsWithTickets();
      expect(result[0].odooTicketId).toBeUndefined();
    });

    it('no matchea si el type difiere con el mismo sourceId', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ type: 'certificate' })]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 142 },
      ]);

      const result = await service.getExpirationsWithTickets();
      expect(result[0].odooTicketId).toBeUndefined();
    });
  });

  describe('getExpirationByTaskId', () => {
    it('devuelve null si no hay fila con ese taskId', async () => {
      ticketRepo.findOne.mockResolvedValue(null);

      const result = await service.getExpirationByTaskId('task-1');

      expect(result).toBeNull();
      expect(ticketRepo.findOne).toHaveBeenCalledWith({ where: { taskId: 'task-1' } });
    });

    it('devuelve el detalle enriquecido con el ítem vivo de InfraDoc cuando existe', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);

      const result = await service.getExpirationByTaskId('task-1');

      expect(notificationsService.getExpirations).toHaveBeenCalledWith();
      expect(result).toEqual(expect.objectContaining({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', clientName: 'Acme', itemName: 'acme.com',
        daysUntil: 17, odooTicketId: 500,
      }));
    });

    it('si InfraDoc falla, igual devuelve el detalle con el tiempo estimado de la config local', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: null, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockRejectedValue(new Error('InfraDoc caído'));
      expirationSettings.get.mockResolvedValue(settingsFor('domain', { defaultTimeMinutes: 30 }));

      const result = await service.getExpirationByTaskId('task-1');

      expect(result).toEqual(expect.objectContaining({
        type: 'domain', sourceId: 'd1', itemName: null, clientName: null, daysUntil: null,
        defaultTimeMinutes: 30,
      }));
    });

    it('devuelve un detalle parcial (sin itemName) si el ítem ya no aparece en InfraDoc', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([]);

      const result = await service.getExpirationByTaskId('task-1');

      expect(result).toEqual(expect.objectContaining({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', itemName: null, daysUntil: null, odooTicketId: 500,
      }));
    });

    it('getExpirationByTaskId toma defaultTimeMinutes del tipo desde ExpirationSettingsService', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      expirationSettings.get.mockResolvedValue(settingsFor('domain', { defaultTimeMinutes: 20 }));

      const result = await service.getExpirationByTaskId('task-1');

      expect(expirationSettings.get).toHaveBeenCalledWith('domain');
      expect(result?.defaultTimeMinutes).toBe(20);
    });

    it('defaultTimeMinutes es null si no hay config para ese tipo', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'certificate', sourceId: 'c1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([]);

      const result = await service.getExpirationByTaskId('task-1');

      expect(result?.defaultTimeMinutes).toBeNull();
    });

    it('incluye slaDaysUntil calculado desde el sla_deadline real del ticket en Odoo', async () => {
      jest.useFakeTimers().setSystemTime(new Date(2026, 6, 1));
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      odooService.getTicketSlaDeadline.mockResolvedValue('2026-07-15 12:00:00');

      const result = await service.getExpirationByTaskId('task-1');

      expect(odooService.getTicketSlaDeadline).toHaveBeenCalledWith(500);
      expect(result?.slaDaysUntil).toBe(14);

      jest.useRealTimers();
    });

    it('slaDaysUntil es null si la tarea no tiene odooTicketId', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'certificate', sourceId: 'c1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: null, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([]);

      const result = await service.getExpirationByTaskId('task-1');

      expect(odooService.getTicketSlaDeadline).not.toHaveBeenCalled();
      expect(result?.slaDaysUntil).toBeNull();
    });

    it('slaDaysUntil es null si Odoo no devuelve deadline para el ticket (sin SLA aplicable)', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      odooService.getTicketSlaDeadline.mockResolvedValue(null);

      const result = await service.getExpirationByTaskId('task-1');

      expect(result?.slaDaysUntil).toBeNull();
    });

    it('slaDaysUntil es null si falla la consulta a Odoo (degradación graceful)', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      odooService.getTicketSlaDeadline.mockRejectedValue(new Error('Odoo no disponible'));

      const result = await service.getExpirationByTaskId('task-1');

      expect(result?.slaDaysUntil).toBeNull();
    });
  });

  it('ya no tiene cron propio ni "Tickets urgentes" (los tickets automáticos los abre el cron de Monitoreo)', () => {
    const api = service as unknown as Record<string, unknown>;
    expect(api['createPendingExpirationTickets']).toBeUndefined();
    expect(api['getUrgentBacklogPreview']).toBeUndefined();
    expect(api['createUrgentBacklogTickets']).toBeUndefined();
    expect(api['seedBacklogForType']).toBeUndefined();
  });

  describe('createTicketForItem', () => {
    const client = { id: 'client-uuid', infradocId: 1, isActive: true };

    beforeEach(() => {
      clientRepo.findOne.mockResolvedValue(client);
      odooService.createExpirationTicket.mockResolvedValue(4242);
    });

    it('creates ticket + task using the type config team and returns the ticket id', async () => {
      const id = await service.createTicketForItem(makeItem(), manual);
      expect(id).toBe(4242);
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'd1' }), 'client-uuid', 9, [], null, null,
      );
      expect(tasksService.createFromExistingTicket).toHaveBeenCalledWith(
        expect.objectContaining({ type: TaskType.EXPIRATION_CONTROL, odooTicketId: 4242 }),
      );
    });

    it('registra el ticket como EXPIRATION con el nombre enviado a Odoo y la tarea creada', async () => {
      await service.createTicketForItem(makeItem(), manual);

      expect(ticketLog.record).toHaveBeenCalledWith({
        odooTicketId: 4242,
        source: 'EXPIRATION',
        trigger: 'MANUAL',
        userId: 'user-1',
        clientId: 'client-uuid',
        title: 'Dominio – acme.com',
        sourceRef: 'task-1',
      });
    });

    it('registra como AUTO sin usuario cuando lo abre el cron', async () => {
      await service.createTicketForItem(makeItem(), { trigger: 'AUTO' });

      expect(ticketLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ trigger: 'AUTO', userId: null }),
      );
    });

    it('registra el ticket sin referencia si falló crear la tarea asociada', async () => {
      tasksService.createFromExistingTicket.mockRejectedValue(new Error('db down'));

      await service.createTicketForItem(makeItem(), manual);

      expect(ticketLog.record).toHaveBeenCalledWith(expect.objectContaining({ odooTicketId: 4242, sourceRef: null }));
    });

    it('works even when the type is disabled (manual open)', async () => {
      expirationSettings.get.mockResolvedValue(settingsFor('domain', { enabled: false, helpdeskTeamId: 9 }));
      await expect(service.createTicketForItem(makeItem(), manual)).resolves.toBe(4242);
    });

    it('createTicketForItem usa equipo, tags, nombre y texto del tipo desde ExpirationSettingsService', async () => {
      expirationSettings.get.mockResolvedValue(settingsFor('certificate', {
        enabled: true, helpdeskTeamId: 12, tagIds: [4, 5], taskName: 'Renovar cert', ticketDescription: 'Desc',
      }));
      await service.createTicketForItem(makeItem({ type: 'certificate' }), manual);
      expect(expirationSettings.get).toHaveBeenCalledWith('certificate');
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.anything(), 'client-uuid', 12, [4, 5], 'Renovar cert', 'Desc',
      );
    });

    it('falls back to the Support team when the type has no team', async () => {
      expirationSettings.get.mockResolvedValue(settingsFor('domain'));
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({ ...defaultConfig, supportHelpdeskTeamId: 3 });
      await service.createTicketForItem(makeItem(), manual);
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.anything(), 'client-uuid', 3, [], null, null,
      );
    });

    it('400 when no team resolves', async () => {
      expirationSettings.get.mockResolvedValue(settingsFor('domain'));
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toBeInstanceOf(BadRequestException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('400 when the client is not linked in InfraOps', async () => {
      clientRepo.findOne.mockResolvedValue(null);
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toBeInstanceOf(BadRequestException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('409 when a row with odooTicketId already exists; Odoo not called', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 99 },
      );
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toBeInstanceOf(ConflictException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('400 message uses the Vencimientos label', async () => {
      expirationSettings.get.mockResolvedValue(settingsFor('domain'));
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toThrow(
        'No hay equipo de Odoo configurado para Vencimientos',
      );
    });

    it('maps 23505 on insert to 409 (concurrent double open)', async () => {
      ticketRepo.save.mockRejectedValue({ code: '23505' });
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toBeInstanceOf(ConflictException);
    });

    it('rethrows other insert errors', async () => {
      ticketRepo.save.mockRejectedValue(new Error('db down'));
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toThrow('db down');
    });

    it('409 when the seeded row was already completed by another request (0 rows updated)', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      );
      ticketRepo.update.mockResolvedValue({ affected: 0 });
      await expect(service.createTicketForItem(makeItem(), manual)).rejects.toBeInstanceOf(ConflictException);
      expect(tasksService.createFromExistingTicket).not.toHaveBeenCalled();
    });

    it('reuses a seeded row (odooTicketId null) instead of inserting', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      );
      await service.createTicketForItem(makeItem(), manual);
      expect(ticketRepo.update).toHaveBeenCalledWith({ id: 'r1', odooTicketId: IsNull() }, { odooTicketId: 4242 });
      expect(ticketRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('integración con AppNotificationsService', () => {
    beforeEach(() => {
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1', infradocId: 1 });
      odooService.createExpirationTicket.mockResolvedValue(999);
    });

    it('llama appNotificationsService.create con los datos del ticket creado', async () => {
      const item = makeItem({ type: 'domain', clientId: 1 });

      await service.createTicketForItem(item, manual);

      expect(appNotificationsService.create).toHaveBeenCalledWith(
        'EXPIRATION_TICKET_CREATED',
        expect.objectContaining({
          clientName: item.clientName,
          expirationType: item.type,
          itemName: item.itemName,
          daysUntil: item.daysUntil,
          odooTicketId: 999,
        }),
      );
    });

    it('no propaga la excepción si appNotificationsService.create falla', async () => {
      appNotificationsService.create.mockRejectedValue(new Error('DB error'));
      await expect(service.createTicketForItem(makeItem(), manual)).resolves.toBe(999);
    });
  });
});

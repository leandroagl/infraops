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

describe('ExpirationTicketsService', () => {
  let service: ExpirationTicketsService;
  let notificationsService: { getExpirations: jest.Mock };
  let ticketRepo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; insert: jest.Mock; update: jest.Mock };
  let odooService: { createExpirationTicket: jest.Mock; getTicketSlaDeadline: jest.Mock };
  let integrationConfigService: { getOdooConfigDecrypted: jest.Mock; getOdoo: jest.Mock; patchOdoo: jest.Mock };
  let clientRepo: { findOne: jest.Mock; find: jest.Mock };
  let tasksService: { createFromExistingTicket: jest.Mock };
  let appNotificationsService: { create: jest.Mock };

  const makeItem = (overrides: Partial<ExpirationItemDto> = {}): ExpirationItemDto => ({
    sourceId: 'd1', type: 'domain', clientId: 1, clientName: 'Acme',
    itemName: 'acme.com', expireDate: '2026-07-15', daysUntil: 17,
    ...overrides,
  });

  const defaultConfig = {
    url: 'u', db: 'd', username: 'u', apiKey: 'k',
    helpdeskTeamId: 7, expirationsHelpdeskTeamId: 9,
    expirationsTicketDaysAhead: 30, expirationsTagIds: [],
    expirationsTypeConfigs: {
      domain: { enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] },
    },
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
    appNotificationsService = { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) };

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
      integrationConfigService.getOdoo.mockResolvedValue({
        expirationsTypeConfigs: { domain: { defaultTimeMinutes: 30 } },
      });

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

    it('incluye defaultTimeMinutes resuelto desde expirationsTypeConfigs para el tipo de la fila', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      integrationConfigService.getOdoo.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: {
          domain: { enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [], defaultTimeMinutes: 20 },
        },
      });

      const result = await service.getExpirationByTaskId('task-1');

      expect(result?.defaultTimeMinutes).toBe(20);
    });

    it('defaultTimeMinutes es null si no hay config para ese tipo', async () => {
      ticketRepo.findOne.mockResolvedValue({
        type: 'certificate', sourceId: 'c1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 500, taskId: 'task-1',
      });
      notificationsService.getExpirations.mockResolvedValue([]);
      integrationConfigService.getOdoo.mockResolvedValue(defaultConfig);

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

  describe('createPendingExpirationTickets', () => {
    it('retorna sin hacer nada si ningún tipo está habilitado con equipo configurado', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig, expirationsTypeConfigs: {},
      });
      await service.createPendingExpirationTickets();
      expect(notificationsService.getExpirations).not.toHaveBeenCalled();
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('retorna sin hacer nada si el único tipo configurado está deshabilitado', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: { domain: { enabled: false, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] } },
      });
      await service.createPendingExpirationTickets();
      expect(notificationsService.getExpirations).not.toHaveBeenCalled();
    });

    it('retorna sin hacer nada si el tipo habilitado no tiene helpdeskTeamId', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: { domain: { enabled: true, helpdeskTeamId: null, daysAhead: 30, tagIds: [] } },
      });
      await service.createPendingExpirationTickets();
      expect(notificationsService.getExpirations).not.toHaveBeenCalled();
    });

    it('pide vencimientos usando el mayor daysAhead entre los tipos habilitados', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: {
          domain:   { enabled: true, helpdeskTeamId: 9,  daysAhead: 15, tagIds: [] },
          software: { enabled: true, helpdeskTeamId: 11, daysAhead: 45, tagIds: [] },
        },
      });
      notificationsService.getExpirations.mockResolvedValue([]);
      await service.createPendingExpirationTickets();
      expect(notificationsService.getExpirations).toHaveBeenCalledWith(45);
    });

    it('no crea ticket para un item cuyo daysUntil supera el daysAhead propio de su tipo', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 31 })]);
      await service.createPendingExpirationTickets();
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('no crea ticket para un tipo deshabilitado aunque otro tipo sí esté habilitado', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: {
          domain:   { enabled: false, helpdeskTeamId: 9,  daysAhead: 30, tagIds: [] },
          software: { enabled: true,  helpdeskTeamId: 11, daysAhead: 30, tagIds: [] },
        },
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem({ type: 'domain' })]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('crea ticket y persiste para item dentro del umbral sin ticket existente', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'd1', type: 'domain' }),
        'client-uuid-1', 9, [], undefined, undefined,
      );
      expect(ticketRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'domain', sourceId: 'd1',
          expireDate: '2026-07-15', odooTicketId: 500,
          clientId: 'client-uuid-1',
        }),
      );
    });

    it('pasa taskName y ticketDescription del tipo configurado a createExpirationTicket', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: {
          domain: {
            enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [],
            taskName: 'Dominio', ticketDescription: 'Verificar renovación',
          },
        },
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'd1', type: 'domain' }),
        'client-uuid-1', 9, [], 'Dominio', 'Verificar renovación',
      );
    });

    it('crea la Task asociada al ticket y guarda taskId en la fila de expiration_tickets', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([]);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-1' });
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);
      tasksService.createFromExistingTicket.mockResolvedValue({ id: 'task-1' });

      await service.createPendingExpirationTickets();

      expect(tasksService.createFromExistingTicket).toHaveBeenCalledWith({
        clientId: 'client-uuid-1',
        type: TaskType.EXPIRATION_CONTROL,
        odooTicketId: 500,
        scheduledDate: expect.any(String),
        expirationType: 'domain',
      });
      expect(ticketRepo.update).toHaveBeenCalledWith('ticket-row-1', { taskId: 'task-1' });
    });

    it('si falla crear la Task, loguea y no aborta el batch — la fila de expiration_tickets ya quedó guardada', async () => {
      notificationsService.getExpirations.mockResolvedValue([
        makeItem({ sourceId: 'd1' }),
        makeItem({ sourceId: 'd2', itemName: 'otro.com' }),
      ]);
      ticketRepo.find.mockResolvedValue([]);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-1' });
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);
      tasksService.createFromExistingTicket
        .mockRejectedValueOnce(new Error('DB caída'))
        .mockResolvedValueOnce({ id: 'task-2' });

      await expect(service.createPendingExpirationTickets()).resolves.toBeUndefined();

      expect(odooService.createExpirationTicket).toHaveBeenCalledTimes(2);
      expect(ticketRepo.save).toHaveBeenCalledTimes(2);
      expect(ticketRepo.update).toHaveBeenCalledTimes(1);
    });

    it('usa el helpdeskTeamId y tagIds propios del tipo, no un valor global', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsHelpdeskTeamId: 999, expirationsTagIds: [999],
        expirationsTypeConfigs: {
          domain: { enabled: true, helpdeskTeamId: 42, daysAhead: 30, tagIds: [3, 4] },
        },
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.anything(), 'client-uuid-1', 42, [3, 4], undefined, undefined,
      );
    });

    it('skippea item que ya tiene registro en expiration_tickets', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 100 },
      ]);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('error en un item no aborta el batch — continúa con el siguiente', async () => {
      notificationsService.getExpirations.mockResolvedValue([
        makeItem({ sourceId: 'd1' }),
        makeItem({ sourceId: 'd2', itemName: 'otro.com' }),
      ]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket
        .mockRejectedValueOnce(new Error('Odoo error'))
        .mockResolvedValueOnce(501);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).toHaveBeenCalledTimes(2);
      expect(ticketRepo.save).toHaveBeenCalledTimes(1);
    });

    it('skippea item cuando el cliente InfraDoc no existe en InfraOps', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ clientId: 999 })]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue(null);

      await service.createPendingExpirationTickets();

      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('busca el cliente filtrando por isActive:true', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(500);

      await service.createPendingExpirationTickets();

      expect(clientRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ isActive: true }) }),
      );
    });

    it('no relanza si getOdooConfigDecrypted falla — loguea y retorna', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockRejectedValue(new Error('DB caída'));
      await expect(service.createPendingExpirationTickets()).resolves.toBeUndefined();
    });

    it('no relanza si getExpirations falla — loguea y retorna', async () => {
      notificationsService.getExpirations.mockRejectedValue(new Error('InfraDoc caído'));
      await expect(service.createPendingExpirationTickets()).resolves.toBeUndefined();
    });
  });

  describe('getUrgentBacklogPreview', () => {
    it('devuelve count 0 si ningún tipo está habilitado con equipo configurado', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig, expirationsTypeConfigs: {},
      });
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
      expect(notificationsService.getExpirations).not.toHaveBeenCalled();
    });

    it('devuelve count 0 si no hay items de InfraDoc dentro del rango', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 20 })]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
    });

    it('incluye items dentro del rango [minDays, maxDays] de un tipo habilitado', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([]);

      const result = await service.getUrgentBacklogPreview(6, 17);

      expect(result.count).toBe(1);
      expect(result.items[0]).toMatchObject({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientName: 'Acme', itemName: 'acme.com', daysUntil: 10,
      });
    });

    it('excluye items por debajo de minDays', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 3 })]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
    });

    it('excluye items por encima de maxDays', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 18 })]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
    });

    it('excluye items de un tipo deshabilitado', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: { domain: { enabled: false, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] } },
      });
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
    });

    it('excluye items que ya tienen un ticket real (fila con odooTicketId no nulo)', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 100 },
      ]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result).toEqual({ count: 0, items: [] });
    });

    it('incluye items con fila pre-sembrada (odooTicketId null, backlog al activar el tipo)', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([
        { id: 'row-1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      ]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result.count).toBe(1);
    });

    it('incluye items que nunca tuvieron fila en expiration_tickets', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([]);
      const result = await service.getUrgentBacklogPreview(6, 17);
      expect(result.count).toBe(1);
    });

    it('consulta InfraDoc pasando maxDays', async () => {
      notificationsService.getExpirations.mockResolvedValue([]);
      await service.getUrgentBacklogPreview(6, 17);
      expect(notificationsService.getExpirations).toHaveBeenCalledWith(17);
    });
  });

  describe('createUrgentBacklogTickets', () => {
    it('devuelve created 0 y errors 0 si no hay candidatos', async () => {
      notificationsService.getExpirations.mockResolvedValue([]);
      const result = await service.createUrgentBacklogTickets(6, 17);
      expect(result).toEqual({ created: 0, errors: 0 });
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('crea ticket e inserta una fila nueva para un item que nunca tuvo fila en expiration_tickets', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(700);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-new' });
      tasksService.createFromExistingTicket.mockResolvedValue({ id: 'task-urgent-1' });

      const result = await service.createUrgentBacklogTickets(6, 17);

      expect(result).toEqual({ created: 1, errors: 0 });
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'd1', type: 'domain' }),
        'client-uuid-1', 9, [], undefined, undefined,
      );
      expect(ticketRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
        clientId: 'client-uuid-1', odooTicketId: 700,
      }));
      expect(ticketRepo.update).toHaveBeenCalledWith('ticket-row-new', { taskId: 'task-urgent-1' });
    });

    it('actualiza la fila existente en vez de insertar una nueva cuando ya estaba pre-sembrada', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([
        { id: 'row-1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      ]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(700);
      tasksService.createFromExistingTicket.mockResolvedValue({ id: 'task-urgent-1' });

      const result = await service.createUrgentBacklogTickets(6, 17);

      expect(result).toEqual({ created: 1, errors: 0 });
      expect(ticketRepo.save).not.toHaveBeenCalled();
      expect(ticketRepo.update).toHaveBeenCalledWith({ id: 'row-1', odooTicketId: IsNull() }, { odooTicketId: 700 });
      expect(ticketRepo.update).toHaveBeenCalledWith('row-1', { taskId: 'task-urgent-1' });
    });

    it('cuenta como error y continúa si el cliente InfraDoc no existe (o está inactivo) en InfraOps', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10, clientId: 999 })]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue(null);

      const result = await service.createUrgentBacklogTickets(6, 17);

      expect(result).toEqual({ created: 0, errors: 1 });
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('error en Odoo no aborta el batch — cuenta como error y sigue con el siguiente', async () => {
      notificationsService.getExpirations.mockResolvedValue([
        makeItem({ sourceId: 'd1', daysUntil: 10 }),
        makeItem({ sourceId: 'd2', itemName: 'otro.com', daysUntil: 12 }),
      ]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket
        .mockRejectedValueOnce(new Error('Odoo error'))
        .mockResolvedValueOnce(701);

      const result = await service.createUrgentBacklogTickets(6, 17);

      expect(result).toEqual({ created: 1, errors: 1 });
    });

    it('si falla crear la Task no aborta — el ticket ya quedó guardado', async () => {
      notificationsService.getExpirations.mockResolvedValue([makeItem({ daysUntil: 10 })]);
      ticketRepo.find.mockResolvedValue([]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1' });
      odooService.createExpirationTicket.mockResolvedValue(700);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-new' });
      tasksService.createFromExistingTicket.mockRejectedValue(new Error('DB caída'));

      const result = await service.createUrgentBacklogTickets(6, 17);

      expect(result).toEqual({ created: 1, errors: 0 });
      expect(ticketRepo.save).toHaveBeenCalled();
    });
  });

  describe('createTicketForItem', () => {
    const client = { id: 'client-uuid', infradocId: 1, isActive: true };

    beforeEach(() => {
      clientRepo.findOne.mockResolvedValue(client);
      odooService.createExpirationTicket.mockResolvedValue(4242);
    });

    it('creates ticket + task using the type config team and returns the ticket id', async () => {
      const id = await service.createTicketForItem(makeItem());
      expect(id).toBe(4242);
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.objectContaining({ sourceId: 'd1' }), 'client-uuid', 9, [], undefined, undefined,
      );
      expect(tasksService.createFromExistingTicket).toHaveBeenCalledWith(
        expect.objectContaining({ type: TaskType.EXPIRATION_CONTROL, odooTicketId: 4242 }),
      );
    });

    it('works even when the type is disabled (manual open)', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig,
        expirationsTypeConfigs: { domain: { enabled: false, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] } },
      });
      await expect(service.createTicketForItem(makeItem())).resolves.toBe(4242);
    });

    it('falls back to the Support team when the type has no team', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({
        ...defaultConfig, supportHelpdeskTeamId: 3, expirationsTypeConfigs: {},
      });
      await service.createTicketForItem(makeItem());
      expect(odooService.createExpirationTicket).toHaveBeenCalledWith(
        expect.anything(), 'client-uuid', 3, [], undefined, undefined,
      );
    });

    it('400 when no team resolves', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({ ...defaultConfig, expirationsTypeConfigs: {} });
      await expect(service.createTicketForItem(makeItem())).rejects.toBeInstanceOf(BadRequestException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('400 when the client is not linked in InfraOps', async () => {
      clientRepo.findOne.mockResolvedValue(null);
      await expect(service.createTicketForItem(makeItem())).rejects.toBeInstanceOf(BadRequestException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('409 when a row with odooTicketId already exists; Odoo not called', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 99 },
      );
      await expect(service.createTicketForItem(makeItem())).rejects.toBeInstanceOf(ConflictException);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('400 message uses the Vencimientos label', async () => {
      integrationConfigService.getOdooConfigDecrypted.mockResolvedValue({ ...defaultConfig, expirationsTypeConfigs: {} });
      await expect(service.createTicketForItem(makeItem())).rejects.toThrow(
        'No hay equipo de Odoo configurado para Vencimientos',
      );
    });

    it('maps 23505 on insert to 409 (concurrent double open)', async () => {
      ticketRepo.save.mockRejectedValue({ code: '23505' });
      await expect(service.createTicketForItem(makeItem())).rejects.toBeInstanceOf(ConflictException);
    });

    it('rethrows other insert errors', async () => {
      ticketRepo.save.mockRejectedValue(new Error('db down'));
      await expect(service.createTicketForItem(makeItem())).rejects.toThrow('db down');
    });

    it('409 when the seeded row was already completed by another request (0 rows updated)', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      );
      ticketRepo.update.mockResolvedValue({ affected: 0 });
      await expect(service.createTicketForItem(makeItem())).rejects.toBeInstanceOf(ConflictException);
      expect(tasksService.createFromExistingTicket).not.toHaveBeenCalled();
    });

    it('reuses a seeded row (odooTicketId null) instead of inserting', async () => {
      ticketRepo.findOne.mockResolvedValue(
        { id: 'r1', type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: null },
      );
      await service.createTicketForItem(makeItem());
      expect(ticketRepo.update).toHaveBeenCalledWith({ id: 'r1', odooTicketId: IsNull() }, { odooTicketId: 4242 });
      expect(ticketRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('saveTypeConfig', () => {
    const entry = { enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] };

    it('persiste la config vía IntegrationConfigService.patchOdoo, mergeada con los otros tipos', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({
        expirationsTypeConfigs: { certificate: { enabled: true, helpdeskTeamId: 3, daysAhead: 15, tagIds: [] } },
      });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: {} });
      notificationsService.getExpirations.mockResolvedValue([]);

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(integrationConfigService.patchOdoo).toHaveBeenCalledWith(
        {
          expirationsTypeConfigs: {
            certificate: { enabled: true, helpdeskTeamId: 3, daysAhead: 15, tagIds: [] },
            domain: entry,
          },
        },
        'admin@test.com',
      );
    });

    it('pre-siembra el backlog del tipo que pasa de deshabilitado a habilitado', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({
        expirationsTypeConfigs: { domain: { enabled: false, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] } },
      });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: { domain: entry } });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      clientRepo.find.mockResolvedValue([{ id: 'client-uuid-1', infradocId: 1 }]);

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(ticketRepo.insert).toHaveBeenCalledWith([
        expect.objectContaining({
          type: 'domain', sourceId: 'd1', expireDate: '2026-07-15',
          clientId: 'client-uuid-1', odooTicketId: null,
        }),
      ]);
      expect(odooService.createExpirationTicket).not.toHaveBeenCalled();
    });

    it('no pre-siembra el tipo que ya estaba habilitado (sin transición)', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({
        expirationsTypeConfigs: { domain: { enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [] } },
      });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: { domain: entry } });

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(notificationsService.getExpirations).not.toHaveBeenCalled();
      expect(ticketRepo.insert).not.toHaveBeenCalled();
    });

    it('trata la primera config guardada para ese tipo (sin fila previa) como transición a habilitado', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({ expirationsTypeConfigs: null });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: { domain: entry } });
      notificationsService.getExpirations.mockResolvedValue([]);

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(notificationsService.getExpirations).toHaveBeenCalledWith(30);
    });

    it('no pre-siembra items que ya tienen fila de tracking', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({ expirationsTypeConfigs: {} });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: { domain: entry } });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      ticketRepo.find.mockResolvedValue([
        { type: 'domain', sourceId: 'd1', expireDate: '2026-07-15', odooTicketId: 500 },
      ]);

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(ticketRepo.insert).not.toHaveBeenCalled();
    });

    it('omite items cuyo cliente InfraDoc no existe (o está inactivo) al pre-sembrar', async () => {
      integrationConfigService.getOdoo.mockResolvedValue({ expirationsTypeConfigs: {} });
      integrationConfigService.patchOdoo.mockResolvedValue({ expirationsTypeConfigs: { domain: entry } });
      notificationsService.getExpirations.mockResolvedValue([makeItem()]);
      clientRepo.find.mockResolvedValue([]);

      await service.saveTypeConfig('domain', entry, 'admin@test.com');

      expect(ticketRepo.insert).not.toHaveBeenCalled();
    });
  });

  describe('integración con AppNotificationsService', () => {
    it('llama appNotificationsService.create con los datos del ticket creado', async () => {
      const item = makeItem({ type: 'domain', clientId: 1 });
      notificationsService.getExpirations.mockResolvedValue([item]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1', infradocId: 1 });
      odooService.createExpirationTicket.mockResolvedValue(999);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-1' });
      tasksService.createFromExistingTicket.mockResolvedValue({ id: 'task-1' });

      await service.createPendingExpirationTickets();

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
      const item = makeItem({ type: 'domain', clientId: 1 });
      notificationsService.getExpirations.mockResolvedValue([item]);
      clientRepo.findOne.mockResolvedValue({ id: 'client-uuid-1', infradocId: 1 });
      odooService.createExpirationTicket.mockResolvedValue(999);
      ticketRepo.save.mockResolvedValue({ id: 'ticket-row-1' });
      tasksService.createFromExistingTicket.mockResolvedValue({ id: 'task-1' });
      appNotificationsService.create.mockRejectedValue(new Error('DB error'));

      await expect(service.createPendingExpirationTickets()).resolves.not.toThrow();
    });
  });
});

import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import { Client } from '../clients/client.entity';
import { OdooService } from '../integrations/odoo/odoo.service';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { InfradocSoftwareService, SecurityLicense } from '../integrations/infradoc/infradoc-software.service';
import { ClientInfrastructureDto } from '../integrations/infradoc/dto/client-infrastructure.dto';
import { TaskConfigService } from '../task-config/task-config.service';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Technician } from '../technicians/technician.entity';
import { User } from '../users/user.entity';
import { FilterTasksDto } from './dto/filter-tasks.dto';
import { TaskStatus } from './task-status.enum';
import { TaskType } from './task-type.enum';
import { Task } from './task.entity';
import { TasksService } from './tasks.service';
import { TaskNotApplicableException } from './task-not-applicable.exception';
import { TaskHistoryService } from './task-history.service';
import { TicketLogService } from '../ticket-log/ticket-log.service';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';

describe('TasksService', () => {
  let service: TasksService;
  let taskRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let clientRepository: { findOne: jest.Mock };
  let technicianRepository: { findOne: jest.Mock };
  let logRepository: { delete: jest.Mock; findOne: jest.Mock; find: jest.Mock };
  let veeamConfigRepository: { existsBy: jest.Mock };
  let ticketLog: { record: jest.Mock };
  let history: { statusChanged: jest.Mock; technicianChanged: jest.Mock };
  const actor = { userId: 'user-1', source: 'TASK' as const };
  let odooService: {
    createTicket: jest.Mock;
    closeTicket: jest.Mock;
    markTicketNotDone: jest.Mock;
    resolveEmployeeId: jest.Mock;
    postInternalNote: jest.Mock;
    assignTechnicianToTicket: jest.Mock;
  };
  let infrastructureService: { getClientInfrastructure: jest.Mock; getUpsAssets: jest.Mock };
  let infradocSoftwareService: { getSecurityLicenses: jest.Mock };
  let taskConfigService: { findOne: jest.Mock };

  const emptyInfra: ClientInfrastructureDto = {
    esxiHosts: [], windowsVMs: [], domainControllers: [], linuxVMs: [], nas: [], routers: [],
  };

  const infraWithWindows: ClientInfrastructureDto = {
    ...emptyInfra,
    windowsVMs: [{ assetId: 1, name: 'WS-01', ip: null, bmcIp: null, bmcType: null, os: 'Windows Server 2019', make: null, model: null, uri1: null, uri2: null }],
  };

  const mockUserWithOdooId = { id: 'user-1' };

  const mockClient: Client = {
    id: 'client-1',
    infradocId: 10,
    name: 'ACME SA',
    abbreviation: null,
    type: null,
    website: null,
    referral: null,
    rate: null,
    currencyCode: null,
    netTerms: null,
    taxIdNumber: null,
    isLead: false,
    primaryAddress: null,
    notes: null,
    isActive: true,
    isInternal: false,
    lastSyncedAt: null,
    odooPartnerId: null,
    odooSyncedAt: null,
    odooSaleLineId: null,
    createdAt: new Date('2026-01-01'),
  };

  const mockTechnician: Technician = {
    id: 'tech-1',
    user: { id: 'user-1' } as User,
    createdAt: new Date('2026-01-01'),
  };

  const mockTask: Task = {
    id: 'task-1',
    clientId: 'client-1',
    client: mockClient,
    technicianId: 'tech-1',
    technician: mockTechnician,
    type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
    status: TaskStatus.PENDING,
    scheduledDate: '2026-06-01',
    completedDate: null,
    odooTicketId: null,
    expirationType: null,
    docGapCount: null,
    docGapStart: null,
    createdAt: new Date('2026-05-01'),
  };

  beforeEach(async () => {
    taskRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    clientRepository = { findOne: jest.fn() };
    technicianRepository = { findOne: jest.fn() };
    logRepository = { delete: jest.fn(), findOne: jest.fn().mockResolvedValue(null), find: jest.fn().mockResolvedValue([]) };
    odooService = {
      createTicket: jest.fn(),
      closeTicket: jest.fn(),
      markTicketNotDone: jest.fn().mockResolvedValue(undefined),
      resolveEmployeeId: jest.fn(),
      postInternalNote: jest.fn().mockResolvedValue(undefined),
      assignTechnicianToTicket: jest.fn().mockResolvedValue(undefined),
    };
    infrastructureService = { getClientInfrastructure: jest.fn(), getUpsAssets: jest.fn() };
    infradocSoftwareService = { getSecurityLicenses: jest.fn() };
    veeamConfigRepository = { existsBy: jest.fn().mockResolvedValue(false) };
    ticketLog = { record: jest.fn() };
    history = { statusChanged: jest.fn(), technicianChanged: jest.fn() };
    taskConfigService = {
      findOne: jest.fn().mockResolvedValue({ odooTagIds: [1] }),
    };

    const module = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(Task),           useValue: taskRepository },
        { provide: getRepositoryToken(Client),         useValue: clientRepository },
        { provide: getRepositoryToken(Technician),     useValue: technicianRepository },
        { provide: getRepositoryToken(MaintenanceLog), useValue: logRepository },
        { provide: getRepositoryToken(VeeamClientConfig), useValue: veeamConfigRepository },
        { provide: OdooService,                        useValue: odooService },
        { provide: InfrastructureService,              useValue: infrastructureService },
        { provide: InfradocSoftwareService,            useValue: infradocSoftwareService },
        { provide: TaskConfigService,                  useValue: taskConfigService },
        { provide: TicketLogService,                   useValue: ticketLog },
        { provide: TaskHistoryService,                 useValue: history },
      ],
    }).compile();

    service = module.get(TasksService);
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('retorna todas las tareas sin filtros', async () => {
      taskRepository.find.mockResolvedValue([mockTask]);

      const result = await service.findAll({});

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: {},
        relations: { client: true, technician: { user: true } },
        order: { scheduledDate: 'ASC' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('task-1');
    });

    it('incluye avatarUrl en el técnico del response', async () => {
      const taskWithAvatar = {
        ...mockTask,
        technician: { ...mockTechnician, user: { id: 'user-1', avatarPath: 'photo.jpg' } as User },
      };
      taskRepository.find.mockResolvedValue([taskWithAvatar]);

      const result = await service.findAll({});

      expect((result[0].technician!.user as any).avatarUrl).toBe('/avatars/photo.jpg');
    });

    it('retorna avatarUrl null cuando el técnico no tiene foto', async () => {
      const taskWithNoAvatar = {
        ...mockTask,
        technician: { ...mockTechnician, user: { id: 'user-1', avatarPath: null } as User },
      };
      taskRepository.find.mockResolvedValue([taskWithNoAvatar]);

      const result = await service.findAll({});

      expect((result[0].technician!.user as any).avatarUrl).toBeNull();
    });

    it('incluye las notas del maintenance log de cada tarea', async () => {
      taskRepository.find.mockResolvedValue([mockTask]);
      logRepository.find.mockResolvedValue([{ taskId: 'task-1', notes: 'Se reinició el servicio.' }]);

      const result = await service.findAll({});

      expect(logRepository.find).toHaveBeenCalledWith({
        where: { taskId: In(['task-1']) },
        select: { taskId: true, notes: true },
      });
      expect((result[0] as any).notes).toBe('Se reinició el servicio.');
    });

    it('notes es null cuando la tarea no tiene maintenance log', async () => {
      taskRepository.find.mockResolvedValue([mockTask]);
      logRepository.find.mockResolvedValue([]);

      const result = await service.findAll({});

      expect((result[0] as any).notes).toBeNull();
    });

    it('no consulta logRepository cuando no hay tareas', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({});

      expect(logRepository.find).not.toHaveBeenCalled();
    });

    it('aplica filtro por status cuando se provee', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ status: TaskStatus.PENDING });

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: { status: TaskStatus.PENDING },
        relations: { client: true, technician: { user: true } },
        order: { scheduledDate: 'ASC' },
      });
    });

    it('aplica filtro por clientId cuando se provee', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ clientId: 'client-1' });

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: { clientId: 'client-1' },
        relations: { client: true, technician: { user: true } },
        order: { scheduledDate: 'ASC' },
      });
    });

    it('aplica filtro por technicianId cuando se provee', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ technicianId: 'tech-1' });

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: { technicianId: 'tech-1' },
        relations: { client: true, technician: { user: true } },
        order: { scheduledDate: 'ASC' },
      });
    });

    it('aplica filtro por type cuando se provee', async () => {
      taskRepository.find.mockResolvedValue([mockTask]);

      await service.findAll({
        type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
      });

      expect(taskRepository.find).toHaveBeenCalledWith({
        where: { type: TaskType.WINDOWS_DOMAIN_MAINTENANCE },
        relations: { client: true, technician: { user: true } },
        order: { scheduledDate: 'ASC' },
      });
    });

    describe('rama persistente de EXPIRATION_CONTROL (solo aplica en el mes calendario actual)', () => {
      beforeEach(() => {
        jest.useFakeTimers().setSystemTime(new Date('2026-06-15'));
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('aplica filtro por month y year usando rango de scheduledDate, y suma la rama de EXPIRATION_CONTROL abiertas cuando el mes pedido es el actual', async () => {
        taskRepository.find.mockResolvedValue([mockTask]);

        await service.findAll({ year: 2026, month: 6 });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(true);
        const [monthBranch, persistentBranch] = call.where;
        expect(monthBranch.scheduledDate._type).toBe('between');
        expect(monthBranch.scheduledDate._value).toEqual(['2026-06-01', '2026-06-30']);
        expect(persistentBranch.type).toBe(TaskType.EXPIRATION_CONTROL);
        expect(persistentBranch.status._type).toBe('in');
        expect(persistentBranch.status._value).toEqual([TaskStatus.PENDING, TaskStatus.IN_PROGRESS]);
        expect(persistentBranch.scheduledDate).toBeUndefined();
      });

      it('no suma la rama persistente si se filtra explícitamente por otro type', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2026, month: 6, type: TaskType.WINDOWS_DOMAIN_MAINTENANCE });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(false);
        expect(call.where.type).toBe(TaskType.WINDOWS_DOMAIN_MAINTENANCE);
      });

      it('no suma la rama persistente si se filtra por un status cerrado', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2026, month: 6, status: TaskStatus.DONE });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(false);
        expect(call.where.status).toBe(TaskStatus.DONE);
      });

      it('respeta un status abierto explícito en la rama persistente', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2026, month: 6, status: TaskStatus.PENDING });

        const call = taskRepository.find.mock.calls[0][0];
        const [, persistentBranch] = call.where;
        expect(persistentBranch.status).toBe(TaskStatus.PENDING);
      });

      it('suma la rama persistente si se filtra explícitamente por type EXPIRATION_CONTROL', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2026, month: 6, type: TaskType.EXPIRATION_CONTROL });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(true);
      });

      it('no suma la rama persistente al pedir un mes distinto al actual, aunque type/status lo permitirían', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2026, month: 5 });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(false);
        expect(call.where.scheduledDate._value).toEqual(['2026-05-01', '2026-05-31']);
      });

      it('no suma la rama persistente al pedir el mismo mes de otro año', async () => {
        taskRepository.find.mockResolvedValue([]);

        await service.findAll({ year: 2025, month: 6 });

        const call = taskRepository.find.mock.calls[0][0];
        expect(Array.isArray(call.where)).toBe(false);
      });
    });

    it('no aplica filtro de rango si solo se provee year sin month', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ year: 2026 });

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.scheduledDate).toBeUndefined();
    });

    it('aplica IsNull en technicianId cuando unassigned=true', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ unassigned: true });

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.technicianId).toMatchObject({ _type: 'isNull' });
    });

    it('ignora technicianId cuando unassigned=true', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ unassigned: true, technicianId: 'tech-1' });

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.technicianId).toMatchObject({ _type: 'isNull' });
    });

    it('docIncomplete=true filtra tareas con docGapCount > 0', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ docIncomplete: true });

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.docGapCount).toMatchObject({ _type: 'moreThan', _value: 0 });
    });

    it('docIncomplete=true solo trae tareas cerradas (DONE / ESCALATED)', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({ docIncomplete: true });

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.status).toMatchObject({ _type: 'in', _value: [TaskStatus.DONE, TaskStatus.ESCALATED] });
    });

    it('sin docIncomplete no filtra por docGapCount', async () => {
      taskRepository.find.mockResolvedValue([]);

      await service.findAll({});

      const call = taskRepository.find.mock.calls[0][0];
      expect(call.where.docGapCount).toBeUndefined();
    });
  });

  describe('create', () => {
    const createDto = {
      clientId: 'client-1',
      technicianId: 'tech-1',
      type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
      scheduledDate: '2026-06-01',
    };

    it('crea y devuelve la tarea con cliente y técnico cargados', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(infraWithWindows);
      odooService.createTicket.mockResolvedValue(42);
      taskRepository.create.mockReturnValue({ ...mockTask, odooTicketId: 42 });
      taskRepository.save.mockResolvedValue({ ...mockTask, odooTicketId: 42 });
      taskRepository.findOne.mockResolvedValue({ ...mockTask, odooTicketId: 42 });

      const result = await service.create(createDto, actor);

      expect(odooService.createTicket).toHaveBeenCalledWith(
        'client-1',
        'tech-1',
        TaskType.WINDOWS_DOMAIN_MAINTENANCE,
      );
      expect(taskRepository.create).toHaveBeenCalledWith({
        clientId: 'client-1',
        technicianId: 'tech-1',
        type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
        scheduledDate: '2026-06-01',
        odooTicketId: 42,
      });
      expect(taskRepository.save).toHaveBeenCalled();
      expect(result.odooTicketId).toBe(42);
    });

    it('no guarda la tarea si Odoo falla al crear el ticket', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(infraWithWindows);
      odooService.createTicket.mockRejectedValue(
        new ServiceUnavailableException('Odoo no disponible'),
      );

      await expect(service.create(createDto, actor)).rejects.toThrow(ServiceUnavailableException);
      expect(taskRepository.save).not.toHaveBeenCalled();
      expect(ticketLog.record).not.toHaveBeenCalled();
    });

    describe('registro del ticket', () => {
      beforeEach(() => {
        clientRepository.findOne.mockResolvedValue(mockClient);
        technicianRepository.findOne.mockResolvedValue(mockTechnician);
        infrastructureService.getClientInfrastructure.mockResolvedValue(infraWithWindows);
        odooService.createTicket.mockResolvedValue(42);
        taskRepository.create.mockReturnValue({ ...mockTask, odooTicketId: 42 });
        taskRepository.save.mockResolvedValue({ ...mockTask, id: 'task-new', odooTicketId: 42 });
        taskRepository.findOne.mockResolvedValue({ ...mockTask, id: 'task-new', odooTicketId: 42 });
      });

      it('registra el ticket de una tarea suelta como TASK manual, con el nombre del ticket en Odoo', async () => {
        await service.create(createDto, actor);

        expect(ticketLog.record).toHaveBeenCalledWith({
          odooTicketId: 42,
          source: 'TASK',
          trigger: 'MANUAL',
          userId: 'user-1',
          clientId: 'client-1',
          title: 'Mantenimiento de servidores y dominio Windows',
          sourceRef: 'task-new',
        });
      });

      it('registra el ticket de la generación del ciclo como CYCLE', async () => {
        await service.create(createDto, { userId: 'user-2', source: 'CYCLE' });

        expect(ticketLog.record).toHaveBeenCalledWith(
          expect.objectContaining({ source: 'CYCLE', trigger: 'MANUAL', userId: 'user-2' }),
        );
      });

      it('no registra nada si Odoo no devolvió ticket', async () => {
        odooService.createTicket.mockResolvedValue(null);

        await service.create(createDto, actor);

        expect(ticketLog.record).not.toHaveBeenCalled();
      });
    });

    it('lanza NotFoundException con mensaje si el cliente no existe', async () => {
      clientRepository.findOne.mockResolvedValue(null);

      await expect(service.create(createDto, actor)).rejects.toThrow(
        'Cliente no encontrado',
      );
    });

    it('lanza NotFoundException con mensaje si el técnico no existe', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(null);

      await expect(service.create(createDto, actor)).rejects.toThrow(
        'Técnico no encontrado',
      );
    });

    it('lanza BadRequestException si cliente sin VMs Windows para WINDOWS_DOMAIN_MAINTENANCE', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(emptyInfra);

      await expect(service.create(createDto, actor)).rejects.toThrow(
        'El cliente no tiene VMs Windows ni controladores de dominio en InfraDoc',
      );
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si cliente sin esxiHosts para SERVER_HOST_MAINTENANCE', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(emptyInfra);

      await expect(
        service.create({ ...createDto, type: TaskType.SERVER_HOST_MAINTENANCE }, actor),
      ).rejects.toThrow('El cliente no tiene servidores ESXi/BMC registrados en InfraDoc');
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si cliente sin routers para ROUTER_MAINTENANCE', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(emptyInfra);

      await expect(
        service.create({ ...createDto, type: TaskType.ROUTER_MAINTENANCE }, actor),
      ).rejects.toThrow('El cliente no tiene routers/firewalls registrados en InfraDoc');
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si cliente sin NAS para QNAP_MAINTENANCE', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockResolvedValue(emptyInfra);

      await expect(
        service.create({ ...createDto, type: TaskType.QNAP_MAINTENANCE }, actor),
      ).rejects.toThrow('El cliente no tiene dispositivos NAS/QNAP registrados en InfraDoc');
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    describe('VEEAM_BACKUP', () => {
      const veeamDto = { ...createDto, type: TaskType.VEEAM_BACKUP };
      const infraWithNas: ClientInfrastructureDto = {
        ...emptyInfra,
        nas: [{ assetId: 2, name: 'NAS-01', ip: null, bmcIp: null, bmcType: null, os: null, make: null, model: null, uri1: null, uri2: null }],
      };

      beforeEach(() => {
        clientRepository.findOne.mockResolvedValue(mockClient);
        technicianRepository.findOne.mockResolvedValue(mockTechnician);
      });

      it('crea la tarea si el cliente tiene Veeam cargado en Admin, aunque no tenga NAS', async () => {
        veeamConfigRepository.existsBy.mockResolvedValue(true);
        infrastructureService.getClientInfrastructure.mockResolvedValue(emptyInfra);
        odooService.createTicket.mockResolvedValue(900);
        taskRepository.create.mockReturnValue(mockTask);
        taskRepository.save.mockResolvedValue(mockTask);
        taskRepository.findOne.mockResolvedValue(mockTask);

        await service.create(veeamDto, actor);

        expect(taskRepository.save).toHaveBeenCalledTimes(1);
        // Sin filtrar isEnabled: un servidor deshabilitado (Veeam viejo sin API) lleva control manual.
        expect(veeamConfigRepository.existsBy).toHaveBeenCalledWith({ clientId: 'client-1' });
      });

      it('rechaza sin abrir ticket si el cliente tiene NAS pero no Veeam', async () => {
        infrastructureService.getClientInfrastructure.mockResolvedValue(infraWithNas);

        await expect(service.create(veeamDto, actor)).rejects.toThrow(
          'El cliente no tiene servidores Veeam cargados en Admin → Backups',
        );
        expect(odooService.createTicket).not.toHaveBeenCalled();
      });

      // La generación del ciclo separa "no corresponde" de los errores que hay que corregir.
      it('sin Veeam es "no corresponde"; sin tags configurados, no', async () => {
        await expect(service.create(veeamDto, actor)).rejects.toBeInstanceOf(TaskNotApplicableException);

        taskConfigService.findOne.mockResolvedValue({ odooTagIds: [] });
        await expect(service.create(veeamDto, actor)).rejects.not.toBeInstanceOf(TaskNotApplicableException);
      });
    });

    it('no llama a InfrastructureService y crea tarea para SITE_VISIT', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      odooService.createTicket.mockResolvedValue(null);
      taskRepository.create.mockReturnValue({ ...mockTask, type: TaskType.SITE_VISIT, odooTicketId: null });
      taskRepository.save.mockResolvedValue({ ...mockTask, type: TaskType.SITE_VISIT, odooTicketId: null });
      taskRepository.findOne.mockResolvedValue({ ...mockTask, type: TaskType.SITE_VISIT, odooTicketId: null });

      await service.create({ ...createDto, type: TaskType.SITE_VISIT }, actor);

      expect(infrastructureService.getClientInfrastructure).not.toHaveBeenCalled();
      expect(taskRepository.save).toHaveBeenCalled();
    });

    it('propaga ServiceUnavailableException cuando InfraDoc no está disponible', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      infrastructureService.getClientInfrastructure.mockRejectedValue(
        new ServiceUnavailableException('InfraDoc no disponible'),
      );

      await expect(service.create(createDto, actor)).rejects.toThrow(ServiceUnavailableException);
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    describe('AV_CONTROL', () => {
      const kaspersky: SecurityLicense = {
        infradocSoftwareId: 7,
        productName: 'Kaspersky Endpoint Security Cloud',
        version: null,
        licenseType: 'Device',
        seats: 25,
        expiresAt: '2027-03-15',
      };
      const avTask = { ...mockTask, type: TaskType.AV_CONTROL, odooTicketId: 42 };

      beforeEach(() => {
        clientRepository.findOne.mockResolvedValue(mockClient);
        technicianRepository.findOne.mockResolvedValue(mockTechnician);
      });

      it('crea la tarea si el cliente tiene licencias de seguridad en InfraDoc', async () => {
        infradocSoftwareService.getSecurityLicenses.mockResolvedValue([kaspersky]);
        odooService.createTicket.mockResolvedValue(42);
        taskRepository.create.mockReturnValue(avTask);
        taskRepository.save.mockResolvedValue(avTask);
        taskRepository.findOne.mockResolvedValue(avTask);

        await service.create({ ...createDto, type: TaskType.AV_CONTROL }, actor);

        expect(infradocSoftwareService.getSecurityLicenses).toHaveBeenCalledWith(10);
        expect(odooService.createTicket).toHaveBeenCalledWith('client-1', 'tech-1', TaskType.AV_CONTROL);
        expect(taskRepository.save).toHaveBeenCalled();
      });

      it('no consulta los assets de InfraDoc', async () => {
        infradocSoftwareService.getSecurityLicenses.mockResolvedValue([kaspersky]);
        odooService.createTicket.mockResolvedValue(42);
        taskRepository.create.mockReturnValue(avTask);
        taskRepository.save.mockResolvedValue(avTask);
        taskRepository.findOne.mockResolvedValue(avTask);

        await service.create({ ...createDto, type: TaskType.AV_CONTROL }, actor);

        expect(infrastructureService.getClientInfrastructure).not.toHaveBeenCalled();
      });

      it('lanza BadRequestException si el cliente no tiene licencias de seguridad', async () => {
        infradocSoftwareService.getSecurityLicenses.mockResolvedValue([]);

        await expect(
          service.create({ ...createDto, type: TaskType.AV_CONTROL }, actor),
        ).rejects.toThrow(
          new BadRequestException('El cliente no tiene licencias de antivirus (Security Software) en InfraDoc'),
        );
        expect(odooService.createTicket).not.toHaveBeenCalled();
      });

      it('lanza BadRequestException sin consultar InfraDoc si el cliente no está vinculado a InfraDoc', async () => {
        clientRepository.findOne.mockResolvedValue({ ...mockClient, infradocId: null });

        await expect(
          service.create({ ...createDto, type: TaskType.AV_CONTROL }, actor),
        ).rejects.toThrow(BadRequestException);
        expect(infradocSoftwareService.getSecurityLicenses).not.toHaveBeenCalled();
        expect(odooService.createTicket).not.toHaveBeenCalled();
      });

      it('propaga ServiceUnavailableException si InfraDoc no responde', async () => {
        infradocSoftwareService.getSecurityLicenses.mockRejectedValue(
          new ServiceUnavailableException('InfraDoc no disponible'),
        );

        await expect(
          service.create({ ...createDto, type: TaskType.AV_CONTROL }, actor),
        ).rejects.toThrow(ServiceUnavailableException);
        expect(odooService.createTicket).not.toHaveBeenCalled();
      });
    });

    describe('UPS_CONTROL', () => {
      const ups = { assetId: 5, name: 'UPS Rack', batteryInstalled: null, watts: null, va: null };
      const upsTask = { ...mockTask, type: TaskType.UPS_CONTROL, odooTicketId: 43 };

      beforeEach(() => {
        clientRepository.findOne.mockResolvedValue(mockClient);
        technicianRepository.findOne.mockResolvedValue(mockTechnician);
      });

      it('crea la tarea si el cliente tiene UPS en InfraDoc', async () => {
        infrastructureService.getUpsAssets.mockResolvedValue([ups]);
        odooService.createTicket.mockResolvedValue(43);
        taskRepository.create.mockReturnValue(upsTask);
        taskRepository.save.mockResolvedValue(upsTask);
        taskRepository.findOne.mockResolvedValue(upsTask);

        await service.create({ ...createDto, type: TaskType.UPS_CONTROL }, actor);

        expect(infrastructureService.getUpsAssets).toHaveBeenCalledWith('client-1');
        expect(odooService.createTicket).toHaveBeenCalledWith('client-1', 'tech-1', TaskType.UPS_CONTROL);
      });

      it('lanza BadRequestException sin abrir ticket si el cliente no tiene UPS', async () => {
        infrastructureService.getUpsAssets.mockResolvedValue([]);

        await expect(
          service.create({ ...createDto, type: TaskType.UPS_CONTROL }, actor),
        ).rejects.toThrow(
          new BadRequestException('El cliente no tiene equipos UPS registrados en InfraDoc'),
        );
        expect(odooService.createTicket).not.toHaveBeenCalled();
      });
    });

    it('lanza BadRequestException si el tipo de tarea no tiene tags de Odoo configurados', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskConfigService.findOne.mockResolvedValue({ odooTagIds: [] });

      await expect(service.create(createDto, actor)).rejects.toThrow(
        'El tipo de tarea WINDOWS_DOMAIN_MAINTENANCE no tiene tags de Odoo configurados',
      );
      expect(infrastructureService.getClientInfrastructure).not.toHaveBeenCalled();
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si no existe configuración para el tipo de tarea', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskConfigService.findOne.mockResolvedValue(null);

      await expect(service.create(createDto, actor)).rejects.toThrow(BadRequestException);
      expect(odooService.createTicket).not.toHaveBeenCalled();
    });
  });

  describe('createFromExistingTicket', () => {
    const params = {
      clientId: 'client-1',
      type: TaskType.EXPIRATION_CONTROL,
      odooTicketId: 777,
      scheduledDate: '2026-08-15',
    };

    it('crea la tarea sin técnico, con el odooTicketId recibido, sin llamar a Odoo', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      taskRepository.create.mockReturnValue({
        ...mockTask,
        type: TaskType.EXPIRATION_CONTROL,
        technicianId: null,
        technician: null,
        odooTicketId: 777,
        scheduledDate: '2026-08-15',
      });
      taskRepository.save.mockResolvedValue({
        ...mockTask,
        type: TaskType.EXPIRATION_CONTROL,
        technicianId: null,
        technician: null,
        odooTicketId: 777,
        scheduledDate: '2026-08-15',
      });
      taskRepository.findOne.mockResolvedValue({
        ...mockTask,
        type: TaskType.EXPIRATION_CONTROL,
        technicianId: null,
        technician: null,
        odooTicketId: 777,
        scheduledDate: '2026-08-15',
      });

      const result = await service.createFromExistingTicket(params);

      expect(taskRepository.create).toHaveBeenCalledWith({
        clientId: 'client-1',
        technicianId: null,
        type: TaskType.EXPIRATION_CONTROL,
        scheduledDate: '2026-08-15',
        odooTicketId: 777,
        expirationType: null,
      });
      expect(taskRepository.save).toHaveBeenCalled();
      expect(odooService.createTicket).not.toHaveBeenCalled();
      expect(infrastructureService.getClientInfrastructure).not.toHaveBeenCalled();
      expect(result.technicianId).toBeNull();
      expect(result.odooTicketId).toBe(777);
    });

    it('persiste expirationType cuando se provee en params', async () => {
      clientRepository.findOne.mockResolvedValue(mockClient);
      taskRepository.create.mockReturnValue({ ...mockTask, expirationType: 'domain' });
      taskRepository.save.mockResolvedValue({ ...mockTask, expirationType: 'domain' });
      taskRepository.findOne.mockResolvedValue({ ...mockTask, expirationType: 'domain' });

      await service.createFromExistingTicket({ ...params, expirationType: 'domain' });

      expect(taskRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ expirationType: 'domain' }),
      );
    });

    it('lanza NotFoundException si el cliente no existe', async () => {
      clientRepository.findOne.mockResolvedValue(null);

      await expect(service.createFromExistingTicket(params)).rejects.toThrow(
        'Cliente no encontrado',
      );
      expect(taskRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('actualiza campos editables y devuelve la tarea actualizada', async () => {
      const updatedTask = { ...mockTask, technicianId: 'tech-2' };
      taskRepository.findOne
        .mockResolvedValueOnce(mockTask)
        .mockResolvedValueOnce(updatedTask);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.update('task-1', { technicianId: 'tech-2' });

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        technicianId: 'tech-2',
      });
      expect(result.technicianId).toBe('tech-2');
    });

    it('lanza BadRequestException si el body está vacío', async () => {
      await expect(service.update('task-1', {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lanza NotFoundException si la tarea no existe', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('nonexistent', { scheduledDate: '2026-07-01' }),
      ).rejects.toThrow('Tarea no encontrada');
    });

    it('lanza NotFoundException si el technicianId nuevo no existe', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      technicianRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('task-1', { technicianId: 'nonexistent' }),
      ).rejects.toThrow('Técnico no encontrado');
    });

    it('llama assignTechnicianToTicket cuando se asigna técnico y la tarea tiene odooTicketId', async () => {
      const taskWithTicket = { ...mockTask, odooTicketId: 42 };
      taskRepository.findOne
        .mockResolvedValueOnce(taskWithTicket)
        .mockResolvedValueOnce({ ...taskWithTicket, technicianId: 'tech-2' });
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { technicianId: 'tech-2' });

      expect(odooService.assignTechnicianToTicket).toHaveBeenCalledWith(42, 'tech-2');
    });

    it('no llama assignTechnicianToTicket cuando la tarea no tiene odooTicketId', async () => {
      taskRepository.findOne
        .mockResolvedValueOnce(mockTask)
        .mockResolvedValueOnce({ ...mockTask, technicianId: 'tech-2' });
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { technicianId: 'tech-2' });

      expect(odooService.assignTechnicianToTicket).not.toHaveBeenCalled();
    });

    it('no llama assignTechnicianToTicket cuando solo cambia scheduledDate', async () => {
      const taskWithTicket = { ...mockTask, odooTicketId: 42 };
      taskRepository.findOne
        .mockResolvedValueOnce(taskWithTicket)
        .mockResolvedValueOnce(taskWithTicket);
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { scheduledDate: '2026-07-01' });

      expect(odooService.assignTechnicianToTicket).not.toHaveBeenCalled();
    });
  });

  describe('reasignar una tarea cerrada', () => {
    beforeEach(() => technicianRepository.findOne.mockResolvedValue(mockTechnician));

    it.each([TaskStatus.DONE, TaskStatus.ESCALATED, TaskStatus.NOT_DONE])('se rechaza en %s, sin tocar la tarea ni Odoo', async (status) => {
      taskRepository.findOne.mockResolvedValue({ ...mockTask, status, odooTicketId: 99 });
      await expect(service.update('task-1', { technicianId: 'tech-2' })).rejects.toThrow(
        new BadRequestException('No se puede reasignar una tarea cerrada'),
      );
      expect(taskRepository.update).not.toHaveBeenCalled();
      expect(odooService.assignTechnicianToTicket).not.toHaveBeenCalled();
    });

    it('cambiar solo la fecha de una cerrada sigue permitido', async () => {
      taskRepository.findOne.mockResolvedValue({ ...mockTask, status: TaskStatus.DONE });
      await service.update('task-1', { scheduledDate: '2026-07-01' });
      expect(taskRepository.update).toHaveBeenCalledWith('task-1', { scheduledDate: '2026-07-01' });
    });
  });

  describe('motivos del cierre', () => {
    const close = async (docGapCount: number | null, docGapReason?: string) => {
      taskRepository.findOne.mockResolvedValue({ ...mockTask, status: TaskStatus.IN_PROGRESS, docGapCount });
      await service.updateStatus('task-1', TaskStatus.DONE, { docGapReason });
      return taskRepository.update.mock.calls[0][1] as Partial<Task>;
    };

    it('DONE con faltantes guarda el motivo sin espacios de más', async () => {
      expect((await close(3, '  Sin factura ')).docGapReason).toBe('Sin factura');
    });

    it('un motivo de solo espacios es como no cargarlo', async () => {
      expect((await close(3, '   ')).docGapReason).toBeNull();
    });

    it('sin faltantes no guarda motivo', async () => {
      expect(await close(0, 'Sin factura')).not.toHaveProperty('docGapReason');
    });

    it('NOT_DONE guarda el motivo, o el del cierre automático', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      await service.updateStatus('task-1', TaskStatus.NOT_DONE, { reason: 'Cliente canceló' });
      await service.updateStatus('task-1', TaskStatus.NOT_DONE);
      expect(taskRepository.update.mock.calls.map((c) => (c[1] as Partial<Task>).notDoneReason)).toEqual([
        'Cliente canceló',
        'Cierre automático de fin de mes',
      ]);
    });
  });

  describe('historial de la tarea', () => {
    beforeEach(() => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      technicianRepository.findOne.mockResolvedValue(mockTechnician);
      taskRepository.update.mockResolvedValue({ affected: 1 });
    });

    it('registra la reasignación: de quién, a quién y quién la hizo', async () => {
      await service.update('task-1', { technicianId: 'tech-2' }, 'user-9');
      expect(history.technicianChanged).toHaveBeenCalledWith('task-1', 'tech-1', 'tech-2', 'user-9');
    });

    it('reasignar al mismo técnico o cambiar solo la fecha no deja registro', async () => {
      await service.update('task-1', { technicianId: 'tech-1' }, 'user-9');
      await service.update('task-1', { scheduledDate: '2026-07-01' }, 'user-9');
      expect(history.technicianChanged).not.toHaveBeenCalled();
    });

    it('registra el cambio de estado', async () => {
      await service.updateStatus('task-1', TaskStatus.IN_PROGRESS, { userId: 'user-9' });
      expect(history.statusChanged).toHaveBeenCalledWith('task-1', TaskStatus.PENDING, TaskStatus.IN_PROGRESS, 'user-9');
    });

    it('sin usuario (cierre automático de fin de mes) queda como automático', async () => {
      await service.updateStatus('task-1', TaskStatus.NOT_DONE);
      expect(history.statusChanged).toHaveBeenCalledWith('task-1', TaskStatus.PENDING, TaskStatus.NOT_DONE, null);
    });

    it('si el cambio no se guarda, no deja registro', async () => {
      taskRepository.update.mockRejectedValue(new Error('db caída'));
      await expect(service.updateStatus('task-1', TaskStatus.IN_PROGRESS)).rejects.toThrow('db caída');
      await expect(service.update('task-1', { technicianId: 'tech-2' })).rejects.toThrow('db caída');
      expect(history.statusChanged).not.toHaveBeenCalled();
      expect(history.technicianChanged).not.toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it('lanza BadRequestException al transicionar sin técnico asignado', async () => {
      taskRepository.findOne.mockResolvedValue({
        ...mockTask,
        technicianId: null,
        technician: null,
      });

      await expect(
        service.updateStatus('task-1', TaskStatus.IN_PROGRESS),
      ).rejects.toThrow('Asigná un técnico antes de continuar');
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('permite PENDING → NOT_DONE sin técnico (cierre automático de fin de mes)', async () => {
      const sinTecnico = { ...mockTask, technicianId: null, technician: null };
      taskRepository.findOne
        .mockResolvedValueOnce(sinTecnico)
        .mockResolvedValueOnce({ ...sinTecnico, status: TaskStatus.NOT_DONE });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateStatus('task-1', TaskStatus.NOT_DONE, {
        reason: 'Cierre automático de fin de mes',
      });

      expect(result.status).toBe(TaskStatus.NOT_DONE);
    });

    it('transiciona PENDING → IN_PROGRESS correctamente', async () => {
      taskRepository.findOne
        .mockResolvedValueOnce(mockTask)
        .mockResolvedValueOnce({ ...mockTask, status: TaskStatus.IN_PROGRESS });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateStatus(
        'task-1',
        TaskStatus.IN_PROGRESS,
      );

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.IN_PROGRESS,
        completedDate: null,
      });
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('transiciona PENDING → NOT_DONE y setea completedDate', async () => {
      const now = new Date();
      jest.useFakeTimers().setSystemTime(now);
      taskRepository.findOne
        .mockResolvedValueOnce(mockTask)
        .mockResolvedValueOnce({
          ...mockTask,
          status: TaskStatus.NOT_DONE,
          completedDate: now,
        });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateStatus('task-1', TaskStatus.NOT_DONE);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.NOT_DONE,
        completedDate: now,
        notDoneReason: 'Cierre automático de fin de mes',
      });
      expect(result.completedDate).toEqual(now);

      jest.useRealTimers();
    });

    it('transiciona IN_PROGRESS → DONE y setea completedDate', async () => {
      const inProgressTask = { ...mockTask, status: TaskStatus.IN_PROGRESS };
      const now = new Date();
      jest.useFakeTimers().setSystemTime(now);
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({
          ...inProgressTask,
          status: TaskStatus.DONE,
          completedDate: now,
        });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateStatus('task-1', TaskStatus.DONE);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.DONE,
        completedDate: now,
      });
      expect(result.completedDate).toEqual(now);

      jest.useRealTimers();
    });

    it('transiciona IN_PROGRESS → ESCALATED y setea completedDate', async () => {
      const inProgressTask = { ...mockTask, status: TaskStatus.IN_PROGRESS };
      const now = new Date();
      jest.useFakeTimers().setSystemTime(now);
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({
          ...inProgressTask,
          status: TaskStatus.ESCALATED,
          completedDate: now,
        });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.ESCALATED);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.ESCALATED,
        completedDate: now,
      });

      jest.useRealTimers();
    });

    it('refecha scheduledDate al mes de resolución para una EXPIRATION_CONTROL que se cierra DONE', async () => {
      const expirationTask = {
        ...mockTask, type: TaskType.EXPIRATION_CONTROL,
        status: TaskStatus.IN_PROGRESS, scheduledDate: '2026-08-01',
      };
      const now = new Date('2026-09-15T12:00:00Z');
      jest.useFakeTimers().setSystemTime(now);
      taskRepository.findOne
        .mockResolvedValueOnce(expirationTask)
        .mockResolvedValueOnce({ ...expirationTask, status: TaskStatus.DONE, completedDate: now });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.DONE);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.DONE,
        completedDate: now,
        scheduledDate: '2026-09-01',
      });

      jest.useRealTimers();
    });

    it('no toca scheduledDate al cerrar una tarea que no es EXPIRATION_CONTROL', async () => {
      const inProgressTask = { ...mockTask, status: TaskStatus.IN_PROGRESS, scheduledDate: '2026-08-01' };
      const now = new Date('2026-09-15T12:00:00Z');
      jest.useFakeTimers().setSystemTime(now);
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE, completedDate: now });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.DONE);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.DONE,
        completedDate: now,
      });

      jest.useRealTimers();
    });

    it('no toca scheduledDate en una transición no terminal (PENDING → IN_PROGRESS) aunque sea EXPIRATION_CONTROL', async () => {
      const expirationTask = { ...mockTask, type: TaskType.EXPIRATION_CONTROL, scheduledDate: '2026-08-01' };
      taskRepository.findOne
        .mockResolvedValueOnce(expirationTask)
        .mockResolvedValueOnce({ ...expirationTask, status: TaskStatus.IN_PROGRESS });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.IN_PROGRESS);

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', {
        status: TaskStatus.IN_PROGRESS,
        completedDate: null,
      });
    });

    it('lanza BadRequestException en transición inválida PENDING → DONE', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);

      await expect(
        service.updateStatus('task-1', TaskStatus.DONE),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException en transición inválida PENDING → ESCALATED', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);

      await expect(
        service.updateStatus('task-1', TaskStatus.ESCALATED),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si la tarea ya está en estado terminal', async () => {
      const doneTask = { ...mockTask, status: TaskStatus.DONE };
      taskRepository.findOne.mockResolvedValue(doneTask);

      await expect(
        service.updateStatus('task-1', TaskStatus.PENDING),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si la tarea no existe', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateStatus('nonexistent', TaskStatus.IN_PROGRESS),
      ).rejects.toThrow('Tarea no encontrada');
    });

    it('llama closeTicket al transicionar a DONE cuando la tarea tiene odooTicketId', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.resolveEmployeeId).toHaveBeenCalledWith('user-1');
      expect(odooService.closeTicket).toHaveBeenCalledWith(42, 22, 1.5, inProgressTask.type, null);
    });

    it('pasa expirationType de la tarea a closeTicket cuando está seteado', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        type: TaskType.EXPIRATION_CONTROL,
        expirationType: 'domain',
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.closeTicket).toHaveBeenCalledWith(42, 22, 1.5, TaskType.EXPIRATION_CONTROL, 'domain');
    });

    it('llama markTicketNotDone al transicionar a NOT_DONE cuando la tarea tiene odooTicketId', async () => {
      const taskWithTicket = {
        ...mockTask,
        status: TaskStatus.PENDING,
        odooTicketId: 55,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(taskWithTicket)
        .mockResolvedValueOnce({
          ...taskWithTicket,
          status: TaskStatus.NOT_DONE,
        });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.markTicketNotDone.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      await service.updateStatus('task-1', TaskStatus.NOT_DONE, { reason: 'Sin tiempo disponible' });

      expect(odooService.markTicketNotDone).toHaveBeenCalledWith(55, 22, 'Sin tiempo disponible');
    });

    it('no actualiza el status en DB si Odoo falla al cerrar el ticket (atomicidad)', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne.mockResolvedValueOnce(inProgressTask);
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockRejectedValue(
        new ServiceUnavailableException('Odoo down'),
      );
      await expect(
        service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 60 }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('no llama closeTicket cuando odooTicketId es null', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: null,
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.closeTicket).not.toHaveBeenCalled();
      expect(odooService.resolveEmployeeId).not.toHaveBeenCalled();
    });

    it('no llama closeTicket al transicionar a ESCALATED', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({
          ...inProgressTask,
          status: TaskStatus.ESCALATED,
        });
      taskRepository.update.mockResolvedValue({ affected: 1 });

      await service.updateStatus('task-1', TaskStatus.ESCALATED);

      expect(odooService.closeTicket).not.toHaveBeenCalled();
    });

    it('propaga el error de Odoo y no actualiza el status en DB cuando closeTicket falla', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne.mockResolvedValueOnce(inProgressTask);
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockRejectedValue(
        new ServiceUnavailableException('Odoo caído'),
      );
      await expect(
        service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 }),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si el técnico no tiene odooEmployeeId y hay ticket', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne.mockResolvedValueOnce(inProgressTask);
      odooService.resolveEmployeeId.mockResolvedValue(null);
      await expect(
        service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 }),
      ).rejects.toThrow(BadRequestException);
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si la tarea tiene ticket pero el técnico no tiene usuario asociado', async () => {
      const taskWithNoUser = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: null },
      };
      taskRepository.findOne.mockResolvedValueOnce(taskWithNoUser);

      await expect(
        service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 60 }),
      ).rejects.toThrow(BadRequestException);
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('postea nota interna en Odoo al completar DONE cuando el log tiene notes', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      logRepository.findOne.mockResolvedValue({ notes: 'Se detectó disco con advertencia.' });
      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.postInternalNote).toHaveBeenCalledWith(42, 'Se detectó disco con advertencia.', 'user-1');
    });

    it('no postea nota interna cuando el log no tiene notes', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      logRepository.findOne.mockResolvedValue({ notes: null });
      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.postInternalNote).not.toHaveBeenCalled();
    });

    it('no postea nota interna cuando no existe log para la tarea', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      logRepository.findOne.mockResolvedValue(null);
      await service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 });

      expect(odooService.postInternalNote).not.toHaveBeenCalled();
    });

    it('no postea nota interna al transicionar a NOT_DONE', async () => {
      const taskWithTicket = {
        ...mockTask,
        status: TaskStatus.PENDING,
        odooTicketId: 55,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(taskWithTicket)
        .mockResolvedValueOnce({ ...taskWithTicket, status: TaskStatus.NOT_DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.markTicketNotDone.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      logRepository.findOne.mockResolvedValue({ notes: 'Nota que no debe enviarse.' });
      await service.updateStatus('task-1', TaskStatus.NOT_DONE, { reason: 'Cancelada' });

      expect(odooService.postInternalNote).not.toHaveBeenCalled();
    });

    it('completa la transición a DONE aunque postInternalNote falle', async () => {
      const inProgressTask = {
        ...mockTask,
        status: TaskStatus.IN_PROGRESS,
        odooTicketId: 42,
        technician: { user: mockUserWithOdooId },
      };
      taskRepository.findOne
        .mockResolvedValueOnce(inProgressTask)
        .mockResolvedValueOnce({ ...inProgressTask, status: TaskStatus.DONE });
      odooService.resolveEmployeeId.mockResolvedValue(22);
      odooService.closeTicket.mockResolvedValue(undefined);
      taskRepository.update.mockResolvedValue({ affected: 1 });
      logRepository.findOne.mockResolvedValue({ notes: 'Nota.' });
      odooService.postInternalNote.mockRejectedValue(new Error('Odoo caído'));
      await expect(service.updateStatus('task-1', TaskStatus.DONE, { timeSpentMinutes: 90 })).resolves.not.toThrow();
      expect(taskRepository.update).toHaveBeenCalledWith('task-1', expect.objectContaining({ status: TaskStatus.DONE }));
    });
  });

  describe('updateStatus → NOT_DONE', () => {
    const taskWithOdoo: Task = {
      ...mockTask,
      id: 'task-nd',
      status: TaskStatus.IN_PROGRESS,
      odooTicketId: 999,
      technician: { ...mockTechnician, user: { id: 'user-1' } as User },
    };

    beforeEach(() => {
      taskRepository.findOne.mockResolvedValue(taskWithOdoo);
      taskRepository.update.mockResolvedValue(undefined);
      odooService.resolveEmployeeId.mockResolvedValue(42);
      odooService.markTicketNotDone.mockResolvedValue(undefined);
      taskRepository.findOne
        .mockResolvedValueOnce(taskWithOdoo)   // primera llamada: encontrar tarea
        .mockResolvedValueOnce(taskWithOdoo);  // segunda llamada: loadTask
    });

    it('llama a markTicketNotDone con ticketId, employeeId y reason', async () => {
      await service.updateStatus('task-nd', TaskStatus.NOT_DONE, {
        reason: 'Cliente canceló',
      });
      expect(odooService.markTicketNotDone).toHaveBeenCalledWith(
        999,
        42,
        'Cliente canceló',
      );
    });

    it('usa reason por defecto cuando no se provee', async () => {
      await service.updateStatus('task-nd', TaskStatus.NOT_DONE, {});
      expect(odooService.markTicketNotDone).toHaveBeenCalledWith(
        999,
        42,
        'Cierre automático de fin de mes',
      );
    });

    it('NO llama a closeTicket al marcar NOT_DONE', async () => {
      await service.updateStatus('task-nd', TaskStatus.NOT_DONE, {
        reason: 'Cancelada',
      });
      expect(odooService.closeTicket).not.toHaveBeenCalled();
    });

    it('no llama a markTicketNotDone si no hay odooTicketId', async () => {
      taskRepository.findOne
        .mockReset()
        .mockResolvedValueOnce({ ...taskWithOdoo, odooTicketId: null })
        .mockResolvedValueOnce({ ...taskWithOdoo, odooTicketId: null });
      await service.updateStatus('task-nd', TaskStatus.NOT_DONE, {
        reason: 'Sin ticket',
      });
      expect(odooService.markTicketNotDone).not.toHaveBeenCalled();
    });
  });

});


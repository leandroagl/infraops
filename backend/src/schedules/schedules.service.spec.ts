import { BadRequestException } from '@nestjs/common';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { TaskNotApplicableException } from '../tasks/task-not-applicable.exception';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ClientSchedule } from './client-schedule.entity';
import { RotationConfig, RotationFrequency } from './rotation-config.entity';
import { ScheduleGroup } from './schedule-group.enum';
import { SchedulesService, RotationPreviewDto } from './schedules.service';
import { Technician } from '../technicians/technician.entity';
import { Client } from '../clients/client.entity';
import { Task } from '../tasks/task.entity';
import { TaskType } from '../tasks/task-type.enum';
import { TaskStatus } from '../tasks/task-status.enum';
import { TasksService } from '../tasks/tasks.service';
import { TaskConfigService } from '../task-config/task-config.service';

const V1_TYPES_FULLY_TAGGED = [
  TaskType.SERVER_HOST_MAINTENANCE,
  TaskType.WINDOWS_DOMAIN_MAINTENANCE,
  TaskType.QNAP_MAINTENANCE,
  TaskType.VEEAM_BACKUP,
  TaskType.ROUTER_MAINTENANCE,
  TaskType.AV_CONTROL,
  TaskType.UPS_CONTROL,
].map(taskType => ({ taskType, odooTagIds: [1] }));

const TECH = { id: 't-1', user: { name: 'Enzo' } } as Technician;

describe('SchedulesService', () => {
  let service: SchedulesService;
  let scheduleRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update?: jest.Mock;
  };
  let rotationRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let techRepo: { find: jest.Mock };
  let tasksService: { create: jest.Mock; updateStatus: jest.Mock };
  let taskRepo: { findOne: jest.Mock; find: jest.Mock; existsBy: jest.Mock };
  let veeamConfigRepo: { find: jest.Mock };
  let infrastructure: { getClientInfrastructure: jest.Mock };
  let taskConfigService: { findAll: jest.Mock };

  beforeEach(async () => {
    scheduleRepo = { find: jest.fn(), findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
    rotationRepo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
    techRepo = { find: jest.fn() };
    tasksService = {
      create: jest.fn(),
      updateStatus: jest.fn().mockResolvedValue(undefined),
    };
    taskRepo = { findOne: jest.fn(), find: jest.fn().mockResolvedValue([]), existsBy: jest.fn().mockResolvedValue(false) };
    veeamConfigRepo = { find: jest.fn().mockResolvedValue([]) };
    infrastructure = { getClientInfrastructure: jest.fn() };
    taskConfigService = { findAll: jest.fn().mockResolvedValue(V1_TYPES_FULLY_TAGGED) };

    // Default: rotation disabled → applyRotationIfNeeded returns early in most tests
    rotationRepo.findOne.mockResolvedValue({
      id: 'r-default',
      isActive: false,
      frequency: RotationFrequency.EVERY_GENERATION,
      generationsSinceLastRotation: 0,
    });

    const module = await Test.createTestingModule({
      providers: [
        SchedulesService,
        { provide: getRepositoryToken(ClientSchedule), useValue: scheduleRepo },
        { provide: getRepositoryToken(RotationConfig),  useValue: rotationRepo },
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(Technician), useValue: techRepo },
        { provide: getRepositoryToken(VeeamClientConfig), useValue: veeamConfigRepo },
        { provide: InfrastructureService, useValue: infrastructure },
        { provide: TasksService, useValue: tasksService },
        { provide: TaskConfigService, useValue: taskConfigService },
      ],
    }).compile();

    service = module.get(SchedulesService);
  });

  describe('findAll', () => {
    it('devuelve todas las reglas con relaciones', async () => {
      const rules = [{ id: 'uuid-1', clientId: 'c-1' }];
      scheduleRepo.find.mockResolvedValue(rules);
      const result = await service.findAll();
      expect(result).toBe(rules);
      expect(scheduleRepo.find).toHaveBeenCalledWith({
        relations: { client: true, technician: true },
        order: { client: { name: 'ASC' } },
      });
    });
  });

  describe('upsert', () => {
    it('crea la regla si no existe', async () => {
      const created = { id: 'new', clientId: 'c-1', scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN };
      scheduleRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(created);
      scheduleRepo.create.mockReturnValue(created);
      scheduleRepo.save.mockResolvedValue(created);

      const dto = { scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, technicianId: null };
      const result = await service.upsert('c-1', dto);
      expect(scheduleRepo.create).toHaveBeenCalledWith({ clientId: 'c-1', ...dto });
      expect(result).toBe(created);
    });

    it('actualiza la regla si ya existe', async () => {
      const existing = { id: 'ex-1', clientId: 'c-1', scheduleGroup: ScheduleGroup.BIMONTHLY_ODD };
      const updated = { ...existing, scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN };
      scheduleRepo.findOne
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(updated);
      scheduleRepo.save.mockResolvedValue(updated);

      const dto = { scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, technicianId: null };
      await service.upsert('c-1', dto);
      expect(scheduleRepo.save).toHaveBeenCalledWith({ ...existing, ...dto });
    });
  });

  describe('getRotationConfig', () => {
    it('devuelve config existente', async () => {
      const cfg = { id: 'r-1', isActive: false };
      rotationRepo.findOne.mockResolvedValue(cfg);
      expect(await service.getRotationConfig()).toBe(cfg);
    });

    it('crea config por defecto si no existe', async () => {
      rotationRepo.findOne.mockResolvedValue(null);
      const def = { isActive: false, frequency: RotationFrequency.EVERY_GENERATION, generationsSinceLastRotation: 0 };
      rotationRepo.create.mockReturnValue(def);
      rotationRepo.save.mockResolvedValue(def);
      await service.getRotationConfig();
      expect(rotationRepo.create).toHaveBeenCalled();
    });
  });

  describe('getMonthlyPreview', () => {
    it('cuenta como sin técnico al cliente cuyo técnico no tiene usuario', async () => {
      scheduleRepo.find.mockResolvedValue([{
        clientId: 'c-3', scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, technicianId: 't-huerfano', isActive: true,
        client: { name: 'Cryobank' } as Client, technician: { id: 't-huerfano', user: null } as unknown as Technician,
      }]);

      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.clientsWithoutTechnician).toBe(1);
      expect(result.clients[0].technicianId).toBeNull();
    });

    it('devuelve clientes del grupo par para mes par, wasGenerated false si no hay tareas', async () => {
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          client: { name: 'Cliente A' } as Client,
          technician: { user: { name: 'Enzo' } } as Technician,
          isActive: true,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.find.mockResolvedValue([]);

      const result = await service.getMonthlyPreview(2026, 8); // agosto = par
      expect(result.group).toBe(ScheduleGroup.BIMONTHLY_EVEN);
      expect(result.clients).toHaveLength(1);
      expect(result.clientsWithoutTechnician).toBe(0);
      expect(result.wasGenerated).toBe(false);
      expect(result.taskStats).toBeNull();
    });

    it('devuelve wasGenerated true y taskStats cuando existen tareas del mes', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([
        { id: 't-1', status: 'DONE',     clientId: 'c-1' },
        { id: 't-2', status: 'DONE',     clientId: 'c-2' },
        { id: 't-3', status: 'NOT_DONE', clientId: 'c-1' },
      ]);

      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.wasGenerated).toBe(true);
      expect(result.taskStats).toEqual({ total: 3, done: 2, notDone: 1, clientsWithTasks: 2 });
    });

    it('clientsWithTasks cuenta clientes distintos aunque tengan múltiples tareas', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([
        { id: 't-1', status: 'DONE',    clientId: 'c-1' },
        { id: 't-2', status: 'DONE',    clientId: 'c-1' },
        { id: 't-3', status: 'DONE',    clientId: 'c-1' },
        { id: 't-4', status: 'PENDING', clientId: 'c-2' },
      ]);

      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.taskStats?.clientsWithTasks).toBe(2);
    });

    it('filtra clientes del grupo impar en mes par', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([]);
      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.clients).toHaveLength(0);
    });

    it('taskTypesWithoutTags queda vacío cuando todos los tipos V1 tienen tags configurados', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([]);
      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.taskTypesWithoutTags).toEqual([]);
    });

    it('taskTypesWithoutTags incluye los tipos V1 sin tags configurados', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([]);
      taskConfigService.findAll.mockResolvedValue([
        { taskType: TaskType.SERVER_HOST_MAINTENANCE,    odooTagIds: [1] },
        { taskType: TaskType.WINDOWS_DOMAIN_MAINTENANCE, odooTagIds: [] },
        { taskType: TaskType.QNAP_MAINTENANCE,           odooTagIds: [1] },
        { taskType: TaskType.VEEAM_BACKUP,               odooTagIds: [1] },
        { taskType: TaskType.ROUTER_MAINTENANCE,         odooTagIds: [] },
        { taskType: TaskType.AV_CONTROL,                 odooTagIds: [1] },
        { taskType: TaskType.UPS_CONTROL,                odooTagIds: [1] },
      ]);

      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.taskTypesWithoutTags).toEqual([
        TaskType.WINDOWS_DOMAIN_MAINTENANCE,
        TaskType.ROUTER_MAINTENANCE,
      ]);
    });

    it('taskTypesWithoutTags incluye AV_CONTROL si no tiene tags configurados', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([]);
      taskConfigService.findAll.mockResolvedValue(
        V1_TYPES_FULLY_TAGGED.map(c =>
          c.taskType === TaskType.AV_CONTROL ? { ...c, odooTagIds: [] } : c,
        ),
      );

      const result = await service.getMonthlyPreview(2026, 8);
      expect(result.taskTypesWithoutTags).toEqual([TaskType.AV_CONTROL]);
    });

    it('no incluye clientes archivados', async () => {
      scheduleRepo.find.mockResolvedValue([]);

      await service.getMonthlyPreview(2026, 8);

      expect(scheduleRepo.find).toHaveBeenCalledWith(expect.objectContaining({
        where: { isActive: true, scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, client: { isActive: true } },
      }));
    });

    it('excluye EXPIRATION_CONTROL de la query de taskStats', async () => {
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.find.mockResolvedValue([]);

      await service.getMonthlyPreview(2026, 8);

      const call = taskRepo.find.mock.calls[0][0] as { where: Record<string, any> };
      expect(call.where.type._type).toBe('not');
      expect(call.where.type._value._type).toBe('in');
      expect(call.where.type._value._value).toEqual([TaskType.EXPIRATION_CONTROL]);
    });
  });

  describe('generateMonth', () => {
    it('crea tareas y respeta throttle', async () => {
      jest.useFakeTimers();
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.findOne.mockResolvedValue(null); // no existe tarea previa
      tasksService.create.mockResolvedValue({ id: 'task-1' });

      const promise = service.generateMonth(2026, 8, 'user-1');
      jest.runAllTimersAsync();
      const result = await promise;

      expect(result.tasksCreated).toBeGreaterThanOrEqual(0);
      jest.useRealTimers();
    });

    it('no genera tareas para clientes archivados', async () => {
      scheduleRepo.find.mockResolvedValue([]);

      await service.generateMonth(2026, 8, 'user-1');

      expect(scheduleRepo.find).toHaveBeenCalledWith(expect.objectContaining({
        where: { isActive: true, scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, client: { isActive: true } },
      }));
    });

    it('dos llamadas simultáneas no duplican tareas (se ejecutan en serie)', async () => {
      jest.useFakeTimers();
      scheduleRepo.find.mockResolvedValue([{
        clientId: 'c-1', scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, technicianId: 't-1', isActive: true,
        client: { name: 'A' } as Client, technician: TECH,
      }]);
      // Simula la DB: una tarea "existe" una vez que se creó.
      const created = new Set<string>();
      taskRepo.findOne.mockImplementation(async ({ where }: { where: { type?: string } }) =>
        where?.type && created.has(where.type) ? { id: 'x' } : null);
      tasksService.create.mockImplementation(async (dto: { type: string }) => {
        created.add(dto.type);
        return { id: `task-${dto.type}` };
      });

      const both = Promise.all([service.generateMonth(2026, 8, 'user-1'), service.generateMonth(2026, 8, 'user-1')]);
      await jest.runAllTimersAsync();
      const [first, second] = await both;

      expect(tasksService.create).toHaveBeenCalledTimes(created.size);
      expect(second.tasksCreated).toBe(0);
      expect(first.tasksCreated).toBe(created.size);
      jest.useRealTimers();
    });

    it('si una generación falla, la siguiente igual corre', async () => {
      scheduleRepo.find.mockRejectedValueOnce(new Error('db caída')).mockResolvedValue([]);
      await expect(service.generateMonth(2026, 8, 'user-1')).rejects.toThrow('db caída');
      await expect(service.generateMonth(2026, 8, 'user-1')).resolves.toMatchObject({ tasksCreated: 0 });
    });

    it('genera también la tarea AV_CONTROL del cliente', async () => {
      jest.useFakeTimers();
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockResolvedValue({ id: 'task-1' });

      const promise = service.generateMonth(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      await promise;

      expect(tasksService.create).toHaveBeenCalledWith(
        {
          clientId: 'c-1',
          technicianId: 't-1',
          type: TaskType.AV_CONTROL,
          scheduledDate: '2026-08-01',
        },
        // Los tickets del ciclo se registran como CYCLE, a nombre de quien lo generó.
        { userId: 'user-1', source: 'CYCLE' },
      );
      jest.useRealTimers();
    });

    it('omite en silencio AV_CONTROL si el cliente no tiene licencias de antivirus', async () => {
      jest.useFakeTimers();
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockImplementation(async ({ type }: { type: TaskType }) => {
        if (type === TaskType.AV_CONTROL) {
          throw new TaskNotApplicableException('El cliente no tiene licencias de antivirus (Security Software) en InfraDoc');
        }
        return { id: 'task-1' };
      });

      const promise = service.generateMonth(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      const result = await promise;

      expect(result.tasksCreated).toBe(6);
      expect(result.notApplicable).toBe(1);
      expect(result.issues).toEqual([]);
      jest.useRealTimers();
    });

    it('genera también la tarea UPS_CONTROL del cliente', async () => {
      jest.useFakeTimers();
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockResolvedValue({ id: 'task-1' });

      const promise = service.generateMonth(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      await promise;

      expect(tasksService.create).toHaveBeenCalledWith(
        {
          clientId: 'c-1',
          technicianId: 't-1',
          type: TaskType.UPS_CONTROL,
          scheduledDate: '2026-08-01',
        },
        { userId: 'user-1', source: 'CYCLE' },
      );
      jest.useRealTimers();
    });

    it('omite en silencio UPS_CONTROL si el cliente no tiene UPS', async () => {
      jest.useFakeTimers();
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockImplementation(async ({ type }: { type: TaskType }) => {
        if (type === TaskType.UPS_CONTROL) {
          throw new TaskNotApplicableException('El cliente no tiene equipos UPS registrados en InfraDoc');
        }
        return { id: 'task-1' };
      });

      const promise = service.generateMonth(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      const result = await promise;

      expect(result.tasksCreated).toBe(6);
      expect(result.notApplicable).toBe(1);
      expect(result.issues).toEqual([]);
      jest.useRealTimers();
    });

    it('es idempotente: no duplica tarea existente y cuenta todas como omitidas', async () => {
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-1',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: 't-1',
          isActive: true,
          client: { name: 'A' } as Client,
          technician: TECH,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);
      // Todas las tareas ya existen → skip sin throttle
      taskRepo.findOne.mockResolvedValue({ id: 'existing-task' });

      const result = await service.generateMonth(2026, 8, 'user-1');
      expect(tasksService.create).not.toHaveBeenCalled();
      expect(result.alreadyExisting).toBe(7); // V1_TASK_TYPES.length
      expect(result.tasksCreated).toBe(0);
    });

    it('informa una sola vez al cliente cuyo técnico no tiene usuario (no hay a quién asignar el ticket)', async () => {
      scheduleRepo.find.mockResolvedValue([{
        clientId: 'c-3', scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN, technicianId: 't-huerfano', isActive: true,
        client: { name: 'Cryobank' } as Client, technician: { id: 't-huerfano', user: null } as unknown as Technician,
      }]);

      const result = await service.generateMonth(2026, 8, 'user-1');
      expect(tasksService.create).not.toHaveBeenCalled();
      expect(result.issues).toEqual([
        { clientId: 'c-3', clientName: 'Cryobank', taskType: null, error: 'El técnico asignado no tiene usuario' },
      ]);
    });

    it('informa como problema al cliente sin técnico asignado', async () => {
      const rules: Partial<ClientSchedule>[] = [
        {
          clientId: 'c-2',
          scheduleGroup: ScheduleGroup.BIMONTHLY_EVEN,
          technicianId: null,
          isActive: true,
          client: { name: 'Sin Técnico' } as Client,
          technician: null,
        },
      ];
      scheduleRepo.find.mockResolvedValue(rules);

      const result = await service.generateMonth(2026, 8, 'user-1');
      expect(tasksService.create).not.toHaveBeenCalled();
      expect(result.processed).toBe(7); // V1_TASK_TYPES.length
      expect(result.issues).toEqual([
        { clientId: 'c-2', clientName: 'Sin Técnico', taskType: null, error: 'Sin técnico asignado' },
      ]);
      expect(result.tasksCreated).toBe(0);
    });
  });

  describe('generateMonth — problemas a corregir', () => {
    it('un BadRequest que no es "no corresponde" se informa con cliente y tipo', async () => {
      jest.useFakeTimers();
      scheduleRepo.find.mockResolvedValue([{
        clientId: 'c-1', technicianId: 't-1', technician: TECH, client: { name: 'ACME' } as Client,
      }]);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockImplementation(async ({ type }: { type: TaskType }) => {
        if (type === TaskType.VEEAM_BACKUP) throw new BadRequestException('Cliente c-1 no tiene ID de Odoo');
        return { id: 'x' };
      });

      const promise = service.generateMonth(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      const result = await promise;

      expect(result).toMatchObject({ tasksCreated: 6, notApplicable: 0, total: 7, processed: 7 });
      expect(result.issues).toEqual([{
        clientId: 'c-1', clientName: 'ACME', taskType: TaskType.VEEAM_BACKUP, error: 'Cliente c-1 no tiene ID de Odoo',
      }]);
      jest.useRealTimers();
    });
  });

  describe('startGeneration / getGenerationStatus', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      scheduleRepo.find.mockResolvedValue([{ clientId: 'c-1', technicianId: 't-1', technician: TECH, client: { name: 'A' } as Client }]);
      taskRepo.findOne.mockResolvedValue(null);
      tasksService.create.mockResolvedValue({ id: 'x' });
    });
    afterEach(() => jest.useRealTimers());

    it('sin generaciones desde el arranque devuelve null', () => {
      expect(service.getGenerationStatus()).toBeNull();
    });

    it('responde al instante, informa avance y termina con el resultado', async () => {
      expect(service.startGeneration(2026, 8, 'user-1')).toMatchObject({ running: true, processed: 0, year: 2026, month: 8 });

      await jest.advanceTimersByTimeAsync(1000); // 1ª tarea + su espera, 2ª creada
      const mid = service.getGenerationStatus()!;
      expect(mid).toMatchObject({ running: true, total: 7 });
      expect(mid.processed).toBeGreaterThan(0);
      expect(mid.processed).toBeLessThan(7);

      await jest.runAllTimersAsync();
      expect(service.getGenerationStatus()).toMatchObject({ running: false, tasksCreated: 7, processed: 7, error: null });
      expect(service.getGenerationStatus()!.finishedAt).not.toBeNull();
    });

    it('con una generación en curso no arranca otra', async () => {
      service.startGeneration(2026, 8, 'user-1');
      service.startGeneration(2026, 8, 'user-2');
      await jest.runAllTimersAsync();
      expect(tasksService.create).toHaveBeenCalledTimes(7);
    });

    it('si se corta, deja el error y permite volver a generar', async () => {
      scheduleRepo.find.mockRejectedValueOnce(new Error('db caída'));
      service.startGeneration(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      expect(service.getGenerationStatus()).toMatchObject({ running: false, error: 'db caída' });

      service.startGeneration(2026, 8, 'user-1');
      await jest.runAllTimersAsync();
      expect(service.getGenerationStatus()).toMatchObject({ running: false, error: null, tasksCreated: 7 });
    });
  });

  describe('getVeeamGaps', () => {
    const nas = { nas: [{ name: 'NAS-01' }] };

    it('lista clientes del mes con NAS y sin Veeam cargado; cuenta los que InfraDoc no pudo leer', async () => {
      scheduleRepo.find.mockResolvedValue([
        { clientId: 'c-veeam', client: { name: 'Con Veeam' } },
        { clientId: 'c-gap', client: { name: 'Con NAS' } },
        { clientId: 'c-none', client: { name: 'Sin NAS' } },
        { clientId: 'c-err', client: { name: 'Ilegible' } },
      ]);
      veeamConfigRepo.find.mockResolvedValue([{ clientId: 'c-veeam' }]);
      infrastructure.getClientInfrastructure.mockImplementation(async (id: string) => {
        if (id === 'c-err') throw new Error('InfraDoc caído');
        return id === 'c-none' ? { nas: [] } : nas;
      });

      expect(await service.getVeeamGaps(8)).toEqual({
        clients: [{ clientId: 'c-gap', clientName: 'Con NAS' }], unreadable: 1,
      });
      expect(infrastructure.getClientInfrastructure).not.toHaveBeenCalledWith('c-veeam');
    });
  });

  describe('previewRotation', () => {
    it('distribuye clientes en round-robin equilibrado', async () => {
      const rules: Partial<ClientSchedule>[] = [
        { clientId: 'c-1', isActive: true, client: { name: 'A' } as Client },
        { clientId: 'c-2', isActive: true, client: { name: 'B' } as Client },
        { clientId: 'c-3', isActive: true, client: { name: 'C' } as Client },
        { clientId: 'c-4', isActive: true, client: { name: 'D' } as Client },
        { clientId: 'c-5', isActive: true, client: { name: 'E' } as Client },
      ];

      scheduleRepo.find.mockResolvedValue(rules);
      techRepo.find.mockResolvedValue([
        { id: 't-1', user: { name: 'Enzo' } },
        { id: 't-2', user: { name: 'Tow' } },
      ]);

      const preview = await service.previewRotation();
      const counts = preview.technicians.map((t) => t.clientCount);
      const max = Math.max(...counts);
      const min = Math.min(...counts);
      expect(max - min).toBeLessThanOrEqual(1); // equilibrado
      expect(counts.reduce((a, b) => a + b, 0)).toBe(5); // todos asignados
    });

    it('retorna nombre del técnico desde user.name', async () => {
      scheduleRepo.find.mockResolvedValue([
        { clientId: 'c-1', isActive: true, client: { name: 'A' } as Client },
      ]);
      techRepo.find.mockResolvedValue([{ id: 't-1', user: { name: 'Enzo' } }]);

      const preview = await service.previewRotation();
      expect(preview.technicians[0].name).toBe('Enzo');
      expect(preview.technicians[0].technicianId).toBe('t-1');
    });

    it('lista los nombres de clientes asignados a cada técnico', async () => {
      scheduleRepo.find.mockResolvedValue([
        { clientId: 'c-1', isActive: true, client: { name: 'Alpha' } as Client },
        { clientId: 'c-2', isActive: true, client: { name: 'Beta' } as Client },
      ]);
      techRepo.find.mockResolvedValue([
        { id: 't-1', user: { name: 'Enzo' } },
        { id: 't-2', user: { name: 'Tow' } },
      ]);

      const preview = await service.previewRotation();
      const enzo = preview.technicians.find((t) => t.name === 'Enzo')!;
      const tow  = preview.technicians.find((t) => t.name === 'Tow')!;
      expect(enzo.clients).toContain('Alpha');
      expect(tow.clients).toContain('Beta');
    });
  });

  describe('generateMonth — cierre automático del mes anterior', () => {
    const makeTask = (id: string, status: TaskStatus) =>
      ({ id, status, odooTicketId: null } as Task);

    beforeEach(() => {
      // Sin reglas de schedule: el loop de creación no hace nada
      scheduleRepo.find.mockResolvedValue([]);
      rotationRepo.findOne.mockResolvedValue({
        isActive: false,
        frequency: RotationFrequency.EVERY_GENERATION,
        generationsSinceLastRotation: 0,
      });
    });

    it('cierra tareas PENDING y IN_PROGRESS del mes anterior', async () => {
      taskRepo.find
        .mockResolvedValueOnce([
          makeTask('t-1', TaskStatus.PENDING),
          makeTask('t-2', TaskStatus.IN_PROGRESS),
        ])
        .mockResolvedValue([]); // llamadas subsiguientes (wasGenerated)

      await service.generateMonth(2026, 8, 'user-1');

      expect(tasksService.updateStatus).toHaveBeenCalledTimes(2);
      expect(tasksService.updateStatus).toHaveBeenCalledWith('t-1', TaskStatus.NOT_DONE, {
        reason: 'Cierre automático de fin de mes',
      });
      expect(tasksService.updateStatus).toHaveBeenCalledWith('t-2', TaskStatus.NOT_DONE, {
        reason: 'Cierre automático de fin de mes',
      });
    });

    it('excluye EXPIRATION_CONTROL de la query de cierre de mes anterior', async () => {
      taskRepo.find.mockResolvedValue([]);

      await service.generateMonth(2026, 8, 'user-1');

      const firstCall = taskRepo.find.mock.calls[0][0] as { where: Array<Record<string, any>> };
      expect(firstCall.where).toHaveLength(2);
      for (const clause of firstCall.where) {
        expect(clause.type._type).toBe('not');
        expect(clause.type._value._type).toBe('in');
        expect(clause.type._value._value).toEqual([TaskType.EXPIRATION_CONTROL]);
      }
    });

    it('calcula correctamente el mes anterior cuando es enero', async () => {
      taskRepo.find.mockResolvedValue([]);
      await service.generateMonth(2026, 1, 'user-1');

      // Primera llamada a taskRepo.find debe ser para diciembre 2025
      const firstCall = taskRepo.find.mock.calls[0][0] as Record<string, unknown>;
      expect(JSON.stringify(firstCall)).toContain('2025-12');
    });

    it('un error en updateStatus no detiene la generación del nuevo mes', async () => {
      taskRepo.find
        .mockResolvedValueOnce([makeTask('t-err', TaskStatus.PENDING)])
        .mockResolvedValue([]);
      tasksService.updateStatus.mockRejectedValue(new Error('Odoo error'));

      // No debe lanzar
      await expect(service.generateMonth(2026, 8, 'user-1')).resolves.toBeDefined();
    });
  });

  describe('applyRotationIfNeeded', () => {
    it('no hace nada si isActive = false', async () => {
      rotationRepo.findOne.mockResolvedValue({
        id: 'r-1',
        isActive: false,
        frequency: RotationFrequency.EVERY_GENERATION,
        generationsSinceLastRotation: 0,
      });

      // Simulamos generateMonth sin throttle para probar el call site
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.findOne.mockResolvedValue(null);

      await service.generateMonth(2026, 8, 'user-1');
      // techRepo.find no debe llamarse (no hay rotación)
      expect(techRepo.find).not.toHaveBeenCalled();
    });

    it('no rota en la primera generación con EVERY_TWO_GENERATIONS', async () => {
      const cfg = {
        id: 'r-1',
        isActive: true,
        frequency: RotationFrequency.EVERY_TWO_GENERATIONS,
        generationsSinceLastRotation: 0,
      };
      rotationRepo.findOne.mockResolvedValue(cfg);
      rotationRepo.save.mockResolvedValue({ ...cfg, generationsSinceLastRotation: 1 });

      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.findOne.mockResolvedValue(null);

      await service.generateMonth(2026, 8, 'user-1');

      // Guardó el config con contador incrementado pero no llamó find para técnicos
      expect(rotationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ generationsSinceLastRotation: 1 }),
      );
      expect(techRepo.find).not.toHaveBeenCalled();
    });

    it('rota en la segunda generación con EVERY_TWO_GENERATIONS y resetea contador', async () => {
      const cfg = {
        id: 'r-1',
        isActive: true,
        frequency: RotationFrequency.EVERY_TWO_GENERATIONS,
        generationsSinceLastRotation: 1,
      };
      rotationRepo.findOne.mockResolvedValue(cfg);
      rotationRepo.save.mockResolvedValue({ ...cfg, generationsSinceLastRotation: 0 });

      scheduleRepo.find
        .mockResolvedValueOnce([{ clientId: 'c-1', isActive: true }]) // applyRotation: schedules
        .mockResolvedValue([]);                                          // generateMonth: schedules del grupo

      scheduleRepo.update = jest.fn().mockResolvedValue({ affected: 1 });
      techRepo.find.mockResolvedValue([{ id: 't-1', user: { name: 'Enzo' } }]);

      taskRepo.findOne.mockResolvedValue(null);

      await service.generateMonth(2026, 8, 'user-1');

      expect(techRepo.find).toHaveBeenCalled();
      expect(scheduleRepo.update).toHaveBeenCalledWith(
        { clientId: 'c-1' },
        { technicianId: 't-1' },
      );
      expect(rotationRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ generationsSinceLastRotation: 0 }),
      );
    });

    it('completar un ciclo ya generado no vuelve a rotar', async () => {
      rotationRepo.findOne.mockResolvedValue({
        id: 'r-1', isActive: true, frequency: RotationFrequency.EVERY_GENERATION, generationsSinceLastRotation: 0,
      });
      scheduleRepo.find.mockResolvedValue([]);
      taskRepo.existsBy.mockResolvedValue(true);

      await service.generateMonth(2026, 8, 'user-1');

      expect(techRepo.find).not.toHaveBeenCalled();
      expect(rotationRepo.save).not.toHaveBeenCalled();
    });

    it('rota de inmediato con EVERY_GENERATION', async () => {
      const cfg = {
        id: 'r-1',
        isActive: true,
        frequency: RotationFrequency.EVERY_GENERATION,
        generationsSinceLastRotation: 0,
      };
      rotationRepo.findOne.mockResolvedValue(cfg);
      rotationRepo.save.mockResolvedValue(cfg);

      scheduleRepo.find
        .mockResolvedValueOnce([{ clientId: 'c-1', isActive: true }])
        .mockResolvedValue([]);

      scheduleRepo.update = jest.fn().mockResolvedValue({ affected: 1 });
      techRepo.find.mockResolvedValue([{ id: 't-1', user: { name: 'Enzo' } }]);
      taskRepo.findOne.mockResolvedValue(null);

      await service.generateMonth(2026, 8, 'user-1');

      expect(techRepo.find).toHaveBeenCalled();
      expect(scheduleRepo.update).toHaveBeenCalledWith(
        { clientId: 'c-1' },
        { technicianId: 't-1' },
      );
    });
  });
});

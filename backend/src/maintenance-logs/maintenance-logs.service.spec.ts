import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { TaskStatus } from '../tasks/task-status.enum';
import { TaskType } from '../tasks/task-type.enum';
import { Technician } from '../technicians/technician.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role.enum';
import { CreateLogDto } from './dto/create-log.dto';
import { UpdateLogDto } from './dto/update-log.dto';
import { MaintenanceLog } from './maintenance-log.entity';
import { WindowsDomainPayload } from './log-item.interface';
import { MaintenanceLogsService } from './maintenance-logs.service';
import { MaintenanceDeviationEvaluatorService } from '../maintenance-deviations/maintenance-deviation-evaluator.service';

describe('MaintenanceLogsService', () => {
  let service: MaintenanceLogsService;
  let logRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let taskRepository: { findOne: jest.Mock; update: jest.Mock };
  let userRepository: { findOne: jest.Mock };
  let deviationEvaluator: { evaluate: jest.Mock };

  const mockTechnician: Technician = {
    id: 'tech-1',
    user: {} as Technician['user'],
    createdAt: new Date('2026-01-01'),
  };

  const mockTask: Task = {
    id: 'task-1',
    clientId: 'client-1',
    client: null as any,
    technicianId: 'tech-1',
    technician: mockTechnician,
    type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
    status: TaskStatus.IN_PROGRESS,
    scheduledDate: '2026-06-01',
    completedDate: null,
    expirationType: null,
    odooTicketId: null,
    docGapCount: null,
    docGapStart: null,
    createdAt: new Date('2026-05-01'),
  };

  const mockUser: User = {
    id: 'user-1',
    name: 'Valen',
    email: 'valen@ondra.com.ar',
    passwordHash: 'hash',
    role: UserRole.TECHNICIAN,
    mustChangePassword: false,
    lastLogoutAt: null,
    isActive: true,
    technicianId: 'tech-1',
    technician: mockTechnician,
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    avatarPath: null,
    createdAt: new Date('2026-01-01'),
  };

  const mockPayload: WindowsDomainPayload = {
    type: 'WINDOWS_DOMAIN_MAINTENANCE',
    windows: {
      servers: [
        { serverId: 1, serverName: '47DC', restartScript: 'ok', updates: 'ok' },
      ],
      domainControllers: [],
    },
  };

  const mockLog: MaintenanceLog = {
    id: 'log-1',
    taskId: 'task-1',
    task: mockTask,
    technicianId: 'tech-1',
    technician: mockTechnician,
    payload: mockPayload,
    notes: null,
    registeredAt: new Date('2026-06-01'),
  };

  const createDto: CreateLogDto = {
    payload: mockPayload,
  };

  beforeEach(async () => {
    logRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
    };
    taskRepository = { findOne: jest.fn(), update: jest.fn() };
    userRepository = { findOne: jest.fn() };
    deviationEvaluator = { evaluate: jest.fn().mockResolvedValue([]) };

    const module = await Test.createTestingModule({
      providers: [
        MaintenanceLogsService,
        {
          provide: getRepositoryToken(MaintenanceLog),
          useValue: logRepository,
        },
        { provide: getRepositoryToken(Task), useValue: taskRepository },
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: MaintenanceDeviationEvaluatorService, useValue: deviationEvaluator },
      ],
    }).compile();

    service = module.get(MaintenanceLogsService);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('crea y devuelve el log con relaciones cargadas', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne
        .mockResolvedValueOnce(null) // comprueba duplicado
        .mockResolvedValueOnce(mockLog); // loadLog
      userRepository.findOne.mockResolvedValue(mockUser);
      logRepository.create.mockReturnValue(mockLog);
      logRepository.save.mockResolvedValue(mockLog);

      const result = await service.create('task-1', createDto, 'user-1');

      expect(taskRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'task-1' },
      });
      expect(logRepository.findOne).toHaveBeenCalledWith({
        where: { taskId: 'task-1' },
      });
      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
      });
      expect(deviationEvaluator.evaluate).toHaveBeenCalledWith(mockLog, mockTask);
      expect(logRepository.create).toHaveBeenCalledWith({
        taskId: 'task-1',
        technicianId: 'tech-1',
        payload: createDto.payload,
        notes: null,
      });
      expect(result.id).toBe('log-1');
    });

    it('lanza NotFoundException si la tarea no existe', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create('nonexistent', createDto, 'user-1'),
      ).rejects.toThrow('Tarea no encontrada');
    });

    it('lanza ConflictException si ya existe un log para la tarea', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(mockLog);

      await expect(
        service.create('task-1', createDto, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('lanza ForbiddenException si el usuario no tiene perfil técnico', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(null);
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        technicianId: null,
      });

      await expect(
        service.create('task-1', createDto, 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(null);
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create('task-1', createDto, 'user-1'),
      ).rejects.toThrow('Usuario no encontrado');
    });
  });

  describe('findByTaskId', () => {
    it('devuelve el log de la tarea', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(mockLog);

      const result = await service.findByTaskId('task-1');

      expect(taskRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'task-1' },
      });
      expect(logRepository.findOne).toHaveBeenCalledWith({
        where: { taskId: 'task-1' },
        relations: { task: true, technician: true },
      });
      expect(result.id).toBe('log-1');
    });

    it('lanza NotFoundException si la tarea no existe', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(service.findByTaskId('nonexistent')).rejects.toThrow(
        'Tarea no encontrada',
      );
    });

    it('lanza NotFoundException si la tarea no tiene log', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(null);

      await expect(service.findByTaskId('task-1')).rejects.toThrow(
        'Esta tarea no tiene log registrado',
      );
    });
  });

  describe('update', () => {
    it('actualiza payload y devuelve el log actualizado', async () => {
      const updatedPayload: WindowsDomainPayload = {
        type: 'WINDOWS_DOMAIN_MAINTENANCE',
        windows: {
          servers: [
            {
              serverId: 1,
              serverName: '47DC',
              restartScript: 'error',
              updates: 'pending',
            },
          ],
          domainControllers: [],
        },
      };
      const updatedLog = { ...mockLog, payload: updatedPayload };
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne
        .mockResolvedValueOnce(mockLog) // buscar por taskId
        .mockResolvedValueOnce(updatedLog); // loadLog
      logRepository.update.mockResolvedValue({ affected: 1 });

      const dto: UpdateLogDto = { payload: updatedPayload };
      const result = await service.update('task-1', dto);

      expect(logRepository.update).toHaveBeenCalledWith('log-1', {
        payload: dto.payload,
      });
      expect(
        (result.payload as WindowsDomainPayload).windows.servers[0]
          .restartScript,
      ).toBe('error');
      expect(deviationEvaluator.evaluate).toHaveBeenCalledWith(updatedLog, mockTask);
    });

    it('no evalúa desvíos si el update no incluye payload (ej. solo notes)', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne
        .mockResolvedValueOnce(mockLog)
        .mockResolvedValueOnce(mockLog);
      logRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { notes: 'solo una nota' });

      expect(deviationEvaluator.evaluate).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si el body está vacío', async () => {
      await expect(service.update('task-1', {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lanza NotFoundException si la tarea no tiene log', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValue(null);

      await expect(service.update('task-1', { notes: 'test' })).rejects.toThrow(
        'Esta tarea no tiene log registrado',
      );
    });

    it('lanza NotFoundException si la tarea no existe', async () => {
      taskRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('nonexistent', { notes: 'test' }),
      ).rejects.toThrow('Tarea no encontrada');
    });
  });
  describe('lo que faltaba documentar al empezar (doc_gap_start)', () => {
    const upsCheck = (n: number) => [{ assetId: 1, name: 'UPS-01', missing: Array(n).fill('mac'), warnings: [], checkedAt: 'x' }];
    const upsTask = (over: Partial<Task> = {}): Task => ({ ...mockTask, type: TaskType.UPS_CONTROL, ...over });
    const record = async (task: Task | null, docCheck: unknown, type = TaskType.UPS_CONTROL) => {
      taskRepository.findOne.mockResolvedValue(task);
      return service.recordDocStart('task-1', { type, docCheck });
    };
    const startUpdates = (): unknown[] =>
      taskRepository.update.mock.calls
        .filter((c) => 'docGapStart' in (c[1] as object))
        .map((c) => (c[1] as Partial<Task>).docGapStart);

    it('la primera apertura fija el valor, también si no falta nada', async () => {
      expect(await record(upsTask(), upsCheck(5))).toEqual({ docGapStart: 5 });
      expect(await record(upsTask(), upsCheck(0))).toEqual({ docGapStart: 0 });
      expect(startUpdates()).toEqual([5, 0]);
    });

    it('después solo puede subir', async () => {
      expect(await record(upsTask({ docGapStart: 5 }), upsCheck(2))).toEqual({ docGapStart: 5 });
      expect(await record(upsTask({ docGapStart: 5 }), upsCheck(7))).toEqual({ docGapStart: 7 });
      expect(startUpdates()).toEqual([7]);
    });

    it('solo escribe si la tarea sigue abierta', async () => {
      await record(upsTask(), upsCheck(5));
      expect(taskRepository.update).toHaveBeenCalledWith(
        { id: 'task-1', status: In([TaskStatus.PENDING, TaskStatus.IN_PROGRESS]) },
        { docGapStart: 5 },
      );
      taskRepository.update.mockClear();
      expect(await record(upsTask({ status: TaskStatus.DONE, docGapStart: 3 }), upsCheck(5))).toEqual({ docGapStart: 3 });
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it.each([[{ foo: 1 }], [[{ missing: { length: '1; x' } }]]])('ignora un docCheck que no se puede contar: %j', async (docCheck) => {
      expect(await record(upsTask(), docCheck)).toEqual({ docGapStart: null });
      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('rechaza otro tipo de tarea y tareas inexistentes', async () => {
      await expect(record(upsTask(), upsCheck(1), TaskType.QNAP_MAINTENANCE)).rejects.toThrow(BadRequestException);
      await expect(record(null, upsCheck(1))).rejects.toThrow(NotFoundException);
    });

    describe('al guardar el control', () => {
      const save = async (task: Task, n: number) => {
        taskRepository.findOne.mockResolvedValue(task);
        logRepository.findOne.mockResolvedValue(mockLog);
        await service.update('task-1', { payload: { type: 'UPS_CONTROL', units: [], docCheck: upsCheck(n) } as MaintenanceLog['payload'] });
        return startUpdates();
      };

      it('suma los faltantes que aparecieron después de abrir', async () => {
        expect(await save(upsTask({ docGapStart: 2 }), 4)).toEqual([4]);
      });

      it('sin faltantes no inventa un inicio', async () => {
        expect(await save(upsTask(), 0)).toEqual([]);
      });

      it('en una tarea cerrada no lo toca', async () => {
        expect(await save(upsTask({ status: TaskStatus.DONE, docGapStart: 2 }), 4)).toEqual([]);
      });
    });
  });

  describe('doc_gap_count', () => {
    const serverPayload = {
      type: 'SERVER_HOST_MAINTENANCE',
      esxiHosts: [],
      docCheck: [
        { hostId: 1, hostName: 'a', missing: ['cpu', 'ram', 'storage'], warnings: [], checkedAt: 'x' },
        { hostId: 2, hostName: 'b', missing: ['serial', 'vm:SQL02'], warnings: [], checkedAt: 'x' },
      ],
    } as unknown as MaintenanceLog['payload'];

    it('create con docCheck setea docGapCount en la tarea', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(mockLog);
      userRepository.findOne.mockResolvedValue(mockUser);
      logRepository.create.mockReturnValue(mockLog);
      logRepository.save.mockResolvedValue(mockLog);

      await service.create('task-1', { payload: serverPayload }, 'user-1');

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', { docGapCount: 5 });
    });

    it('create sin docCheck no toca la tarea', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(mockLog);
      userRepository.findOne.mockResolvedValue(mockUser);
      logRepository.create.mockReturnValue(mockLog);
      logRepository.save.mockResolvedValue(mockLog);

      await service.create('task-1', createDto, 'user-1');

      expect(taskRepository.update).not.toHaveBeenCalled();
    });

    it('update con payload nuevo recalcula docGapCount', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValueOnce(mockLog).mockResolvedValueOnce(mockLog);
      logRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { payload: serverPayload });

      expect(taskRepository.update).toHaveBeenCalledWith('task-1', { docGapCount: 5 });
    });

    it('update con solo notes no toca docGapCount', async () => {
      taskRepository.findOne.mockResolvedValue(mockTask);
      logRepository.findOne.mockResolvedValueOnce(mockLog).mockResolvedValueOnce(mockLog);
      logRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('task-1', { notes: 'x' });

      expect(taskRepository.update).not.toHaveBeenCalled();
    });
  });
});

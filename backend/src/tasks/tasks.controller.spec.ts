import type { JwtPayload } from '../auth/auth.types';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from '../clients/client.entity';
import { Technician } from '../technicians/technician.entity';
import { CreateTaskDto } from './dto/create-task.dto';
import { FilterTasksDto } from './dto/filter-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { UserRole } from '../users/user-role.enum';
import { TaskStatus } from './task-status.enum';
import { TaskType } from './task-type.enum';
import { Task } from './task.entity';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

describe('TasksController', () => {
  let controller: TasksController;
  let tasksService: {
    findAll: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateStatus: jest.Mock;
  };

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
    user: {} as Technician['user'],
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
    expirationType: null,
    odooTicketId: null,
    docGapCount: null,
    docGapStart: null,
    createdAt: new Date('2026-05-01'),
  };

  beforeEach(async () => {
    tasksService = {
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateStatus: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [{ provide: TasksService, useValue: tasksService }],
    }).compile();

    controller = module.get(TasksController);
  });

  describe('findAll', () => {
    it('llama a tasksService.findAll con los filtros del query y devuelve el resultado', async () => {
      tasksService.findAll.mockResolvedValue([mockTask]);
      const filters = { status: TaskStatus.PENDING } as FilterTasksDto;

      const result = await controller.findAll(filters);

      expect(tasksService.findAll).toHaveBeenCalledWith(filters);
      expect(result).toEqual([mockTask]);
    });

    it('llama a tasksService.findAll con objeto vacío si no hay filtros', async () => {
      tasksService.findAll.mockResolvedValue([]);

      await controller.findAll({});

      expect(tasksService.findAll).toHaveBeenCalledWith({});
    });
  });

  describe('create', () => {
    const dto: CreateTaskDto = {
      clientId: 'client-1',
      technicianId: 'tech-1',
      type: TaskType.WINDOWS_DOMAIN_MAINTENANCE,
      scheduledDate: '2026-06-01',
    };

    it('llama a tasksService.create con el DTO y devuelve la tarea creada', async () => {
      tasksService.create.mockResolvedValue(mockTask);

      const result = await controller.create(dto, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.create).toHaveBeenCalledWith(dto, { userId: 'user-1', source: 'TASK' });
      expect(result).toEqual(mockTask);
    });

    it('propaga NotFoundException si el servicio lanza una', async () => {
      tasksService.create.mockRejectedValue(new NotFoundException());

      await expect(controller.create(dto, { sub: 'user-1' } as JwtPayload)).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    const dto: UpdateTaskDto = { technicianId: 'tech-2' };

    it('llama a tasksService.update con id y DTO, devuelve la tarea actualizada', async () => {
      const updated = { ...mockTask, technicianId: 'tech-2' };
      tasksService.update.mockResolvedValue(updated);

      const result = await controller.update('task-1', dto, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.update).toHaveBeenCalledWith('task-1', dto, 'user-1');
      expect(result).toEqual(updated);
    });

    it('propaga NotFoundException si la tarea no existe', async () => {
      tasksService.update.mockRejectedValue(new NotFoundException());

      await expect(controller.update('nonexistent', dto, { sub: 'user-1' } as JwtPayload)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propaga BadRequestException si el body está vacío', async () => {
      tasksService.update.mockRejectedValue(new BadRequestException());

      await expect(controller.update('task-1', {}, { sub: 'user-1' } as JwtPayload)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('assignTechnician', () => {
    it('delega en tasksService.update pasando solo el technicianId', async () => {
      const updated = { ...mockTask, technicianId: 'tech-2' };
      tasksService.update.mockResolvedValue(updated);

      const result = await controller.assignTechnician('task-1', { technicianId: 'tech-2' }, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.update).toHaveBeenCalledWith('task-1', { technicianId: 'tech-2' }, 'user-1');
      expect(result).toEqual(updated);
    });

    it('está habilitado para todos los roles', () => {
      const roles = Reflect.getMetadata(
        'roles',
        TasksController.prototype.assignTechnician,
      );
      expect(roles).toEqual(
        expect.arrayContaining([
          UserRole.ADMIN,
          UserRole.TL,
          UserRole.TECHNICIAN,
          UserRole.COORDINATOR,
        ]),
      );
    });
  });

  describe('updateStatus', () => {
    const dto: UpdateTaskStatusDto = { status: TaskStatus.IN_PROGRESS };

    it('llama a tasksService.updateStatus con id, status y options', async () => {
      const updated = { ...mockTask, status: TaskStatus.IN_PROGRESS };
      tasksService.updateStatus.mockResolvedValue(updated);

      const result = await controller.updateStatus('task-1', dto, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.updateStatus).toHaveBeenCalledWith(
        'task-1',
        TaskStatus.IN_PROGRESS,
        { timeSpentMinutes: undefined, reason: undefined, userId: 'user-1' },
      );
      expect(result).toEqual(updated);
    });

    it('pasa timeSpentMinutes y reason cuando están presentes en el dto', async () => {
      const dtoWithTime: UpdateTaskStatusDto = {
        status: TaskStatus.DONE,
        timeSpentMinutes: 90,
        reason: 'Completado sin incidentes',
      };
      const updated = { ...mockTask, status: TaskStatus.DONE };
      tasksService.updateStatus.mockResolvedValue(updated);

      await controller.updateStatus('task-1', dtoWithTime, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.updateStatus).toHaveBeenCalledWith(
        'task-1',
        TaskStatus.DONE,
        { timeSpentMinutes: 90, reason: 'Completado sin incidentes', userId: 'user-1' },
      );
    });

    it('pasa docGapReason al service', async () => {
      await controller.updateStatus(
        'task-1',
        { status: TaskStatus.DONE, timeSpentMinutes: 90, docGapReason: 'Sin factura' },
        { sub: 'user-1' } as JwtPayload,
      );
      expect(tasksService.updateStatus).toHaveBeenCalledWith(
        'task-1',
        TaskStatus.DONE,
        expect.objectContaining({ docGapReason: 'Sin factura' }),
      );
    });

    it('pasa reason al service en PATCH status con NOT_DONE', async () => {
      const updatedTask = { id: 'task-1', status: 'NOT_DONE' } as Task;
      jest.spyOn(tasksService, 'updateStatus').mockResolvedValue(updatedTask);

      const result = await controller.updateStatus('task-1', {
        status: TaskStatus.NOT_DONE,
        reason: 'Cliente canceló',
      }, { sub: 'user-1' } as JwtPayload);

      expect(tasksService.updateStatus).toHaveBeenCalledWith('task-1', TaskStatus.NOT_DONE, {
        timeSpentMinutes: undefined,
        reason: 'Cliente canceló',
        userId: 'user-1',
      });
      expect(result).toBe(updatedTask);
    });

    it('propaga NotFoundException si la tarea no existe', async () => {
      tasksService.updateStatus.mockRejectedValue(new NotFoundException());

      await expect(controller.updateStatus('nonexistent', dto, { sub: 'user-1' } as JwtPayload)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propaga BadRequestException en transición inválida', async () => {
      tasksService.updateStatus.mockRejectedValue(new BadRequestException());

      await expect(controller.updateStatus('task-1', dto, { sub: 'user-1' } as JwtPayload)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

});


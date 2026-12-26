import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Between, In, Not } from 'typeorm';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Task } from '../tasks/task.entity';
import { TaskType } from '../tasks/task-type.enum';
import { DevCycleService } from './dev-cycle.service';
import { SchedulesService } from './schedules.service';

describe('DevCycleService', () => {
  let service: DevCycleService;
  let em: { find: jest.Mock; delete: jest.Mock };
  let taskRepo: { update: jest.Mock; manager: { transaction: jest.Mock } };
  let schedules: {
    getGenerationStatus: jest.Mock;
    clearGenerationStatus: jest.Mock;
  };

  const cyclicalIn = (from: string, to: string) => ({
    scheduledDate: Between(from, to),
    type: Not(In([TaskType.EXPIRATION_CONTROL])),
  });

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 26, 12));
    em = {
      find: jest.fn().mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]),
      delete: jest.fn(),
    };
    taskRepo = {
      update: jest.fn().mockResolvedValue({ affected: 3 }),
      manager: {
        transaction: jest.fn((fn: (m: typeof em) => unknown) => fn(em)),
      },
    };
    schedules = {
      getGenerationStatus: jest.fn().mockReturnValue(null),
      clearGenerationStatus: jest.fn(),
    };
    const module = await Test.createTestingModule({
      providers: [
        DevCycleService,
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: SchedulesService, useValue: schedules },
      ],
    }).compile();
    service = module.get(DevCycleService);
  });

  afterEach(() => jest.useRealTimers());

  it('limpiar: borra controles y tareas cíclicas del mes en curso, sin tocar vencimientos', async () => {
    expect(await service.resetCurrentMonth()).toEqual({ tasks: 2 });
    expect(em.find).toHaveBeenCalledWith(Task, {
      where: cyclicalIn('2026-12-01', '2026-12-31'),
      select: { id: true },
    });
    expect(em.delete.mock.calls).toEqual([
      [MaintenanceLog, { taskId: In(['t-1', 't-2']) }],
      [Task, { id: In(['t-1', 't-2']) }],
    ]);
    expect(schedules.clearGenerationStatus).toHaveBeenCalled();
  });

  it('limpiar sin tareas: no borra nada', async () => {
    em.find.mockResolvedValue([]);
    expect(await service.resetCurrentMonth()).toEqual({ tasks: 0 });
    expect(em.delete).not.toHaveBeenCalled();
  });

  it('simular cambio de mes: pasa las tareas cíclicas al mes anterior', async () => {
    expect(await service.moveToPreviousMonth()).toEqual({ tasks: 3 });
    expect(taskRepo.update).toHaveBeenCalledWith(
      cyclicalIn('2026-12-01', '2026-12-31'),
      { scheduledDate: '2026-11-01' },
    );
    expect(schedules.clearGenerationStatus).toHaveBeenCalled();
  });

  it('en enero el mes anterior es diciembre del año pasado', async () => {
    jest.setSystemTime(new Date(2027, 0, 5, 12));
    await service.moveToPreviousMonth();
    expect(taskRepo.update).toHaveBeenCalledWith(
      cyclicalIn('2027-01-01', '2027-01-31'),
      { scheduledDate: '2026-12-01' },
    );
  });

  it('con una generación en curso no toca nada', async () => {
    schedules.getGenerationStatus.mockReturnValue({ running: true });
    await expect(service.resetCurrentMonth()).rejects.toThrow(
      ConflictException,
    );
    await expect(service.moveToPreviousMonth()).rejects.toThrow(
      ConflictException,
    );
    expect(taskRepo.manager.transaction).not.toHaveBeenCalled();
    expect(taskRepo.update).not.toHaveBeenCalled();
  });
});

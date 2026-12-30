import { Logger } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TaskHistory } from './task-history.entity';
import { TaskHistoryService } from './task-history.service';
import { TaskStatus } from './task-status.enum';

describe('TaskHistoryService', () => {
  const insert = jest.fn();
  const service = new TaskHistoryService({ insert } as unknown as Repository<TaskHistory>);

  beforeEach(() => insert.mockReset().mockResolvedValue(undefined));

  it('guarda un cambio de estado', () => {
    service.statusChanged('task-1', TaskStatus.PENDING, TaskStatus.IN_PROGRESS, 'user-1');
    expect(insert).toHaveBeenCalledWith({
      taskId: 'task-1', kind: 'STATUS', fromStatus: TaskStatus.PENDING, toStatus: TaskStatus.IN_PROGRESS, userId: 'user-1',
    });
  });

  it('guarda una reasignación (sin técnico previo en una tarea sin asignar)', () => {
    service.technicianChanged('task-1', null, 'tech-2', 'user-1');
    expect(insert).toHaveBeenCalledWith({
      taskId: 'task-1', kind: 'TECHNICIAN', fromTechnicianId: null, toTechnicianId: 'tech-2', userId: 'user-1',
    });
  });

  it('un error de DB no rompe al que llama: queda en el log', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    insert.mockRejectedValue(new Error('db caída'));

    expect(() => service.statusChanged('task-1', TaskStatus.PENDING, TaskStatus.IN_PROGRESS, null)).not.toThrow();
    await new Promise(process.nextTick);

    expect(error).toHaveBeenCalledWith(expect.stringContaining('db caída'));
    error.mockRestore();
  });
});

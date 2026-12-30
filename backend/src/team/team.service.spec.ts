import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In, IsNull, Not } from 'typeorm';
import { MaintenanceDeviation } from '../maintenance-deviations/maintenance-deviation.entity';
import { MaintenanceDeviationStatus } from '../maintenance-deviations/maintenance-deviation-status.enum';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { TaskStatus } from '../tasks/task-status.enum';
import { TaskType } from '../tasks/task-type.enum';
import { Task } from '../tasks/task.entity';
import { TasksService } from '../tasks/tasks.service';
import { Technician } from '../technicians/technician.entity';
import { TeamService } from './team.service';

describe('TeamService', () => {
  const month = { year: 2027, month: 1 };
  const tech = (id: string, name: string, avatarPath: string | null = null) => ({ id, user: { id: `u-${id}`, name, avatarPath } });
  const taskOf = (id: string, technician: unknown) =>
    ({ id, technicianId: (technician as { id: string } | null)?.id ?? null, technician, client: { name: 'ACME' }, clientId: 'c1',
      type: TaskType.UPS_CONTROL, status: TaskStatus.DONE, docGapCount: 2, docGapStart: 3, expirationType: null, scheduledDate: '2027-01-01' });

  let service: TeamService;
  const tasksService = { findAll: jest.fn() };
  const taskRepo = { find: jest.fn() };
  const logRepo = { find: jest.fn() };
  const deviationRepo = { count: jest.fn() };
  const technicianRepo = { findOne: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        TeamService,
        { provide: TasksService, useValue: tasksService },
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(MaintenanceLog), useValue: logRepo },
        { provide: getRepositoryToken(MaintenanceDeviation), useValue: deviationRepo },
        { provide: getRepositoryToken(Technician), useValue: technicianRepo },
      ],
    }).compile();
    service = module.get(TeamService);
  });

  it('lista a quienes tienen tareas en el mes: sin repetir, por nombre y sin mirar el rol', async () => {
    const admin = tech('1', 'Zoe', 'z.png');
    tasksService.findAll.mockResolvedValue([
      taskOf('a', admin), taskOf('b', tech('2', 'Ana')), taskOf('c', admin), taskOf('d', null), taskOf('e', { id: '3', user: null }),
    ]);
    await expect(service.technicians(month)).resolves.toEqual([
      { id: '2', name: 'Ana', avatarUrl: null },
      { id: '1', name: 'Zoe', avatarUrl: '/avatars/z.png' },
    ]);
    expect(tasksService.findAll).toHaveBeenCalledWith(month);
  });

  it('arma la ficha con motivos, detalle y tickets por hallazgos', async () => {
    technicianRepo.findOne.mockResolvedValue(tech('1', 'Zoe'));
    tasksService.findAll.mockResolvedValue([taskOf('a', tech('1', 'Zoe'))]);
    taskRepo.find.mockResolvedValue([{ id: 'a', docGapReason: 'Sin factura', notDoneReason: null }]);
    logRepo.find.mockResolvedValue([{ taskId: 'a', payload: { type: 'UPS_CONTROL', docCheck: [{ name: 'U' }] } }]);
    deviationRepo.count.mockResolvedValue(2);

    const sheet = await service.sheet('1', month);

    expect(sheet).toMatchObject({ technician: { id: '1', name: 'Zoe' }, year: 2027, month: 1 });
    expect(sheet.summary).toMatchObject({ notDocumented: 1, deviationTickets: 2 });
    expect(sheet.notDocumented[0]).toMatchObject({ reason: 'Sin factura', docCheck: [{ name: 'U' }] });
    expect(tasksService.findAll).toHaveBeenCalledWith({ technicianId: '1', ...month });
    // select: false en la entidad: hay que pedirlos.
    expect(taskRepo.find).toHaveBeenCalledWith({ where: { id: In(['a']) }, select: { id: true, docGapReason: true, notDoneReason: true } });
    expect(deviationRepo.count).toHaveBeenCalledWith({
      where: { taskId: In(['a']), status: MaintenanceDeviationStatus.CONFIRMED, odooTicketId: Not(IsNull()) },
    });
  });

  it('no cuenta los vencimientos abiertos de otros meses, que /tasks suma en el mes en curso', async () => {
    const zoe = tech('1', 'Zoe');
    const old = (technician: unknown) => ({
      ...taskOf('viejo', technician), type: TaskType.EXPIRATION_CONTROL, status: TaskStatus.PENDING, scheduledDate: '2026-12-15',
    });
    tasksService.findAll.mockResolvedValue([taskOf('a', zoe), old(zoe), old(tech('2', 'Ana'))]);
    technicianRepo.findOne.mockResolvedValue(zoe);
    taskRepo.find.mockResolvedValue([]);
    logRepo.find.mockResolvedValue([]);
    deviationRepo.count.mockResolvedValue(0);

    expect((await service.technicians(month)).map((t) => t.name)).toEqual(['Zoe']);
    expect((await service.sheet('1', month)).summary).toMatchObject({ total: 1, open: 0 });
  });

  it('sin tareas en el mes devuelve la ficha en cero, sin más consultas', async () => {
    technicianRepo.findOne.mockResolvedValue(tech('1', 'Zoe'));
    tasksService.findAll.mockResolvedValue([]);
    expect((await service.sheet('1', month)).summary.total).toBe(0);
    expect(taskRepo.find).not.toHaveBeenCalled();
    expect(logRepo.find).not.toHaveBeenCalled();
    expect(deviationRepo.count).not.toHaveBeenCalled();
  });

  it.each([null, { id: '3', user: null }])('técnico inexistente o sin usuario → 404 (%j)', async (found) => {
    technicianRepo.findOne.mockResolvedValue(found);
    await expect(service.sheet('3', month)).rejects.toThrow(NotFoundException);
  });
});

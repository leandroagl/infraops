import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UserRole } from '../users/user-role.enum';
import { TeamMonthDto } from './dto/team-month.dto';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';

describe('TeamController', () => {
  const service = { technicians: jest.fn().mockResolvedValue([]), sheet: jest.fn().mockResolvedValue({}) };
  const controller = new TeamController(service as unknown as TeamService);
  const month = { year: 2027, month: 2 };

  it('delega en el service', async () => {
    await controller.technicians(month);
    await controller.sheet('t1', month);
    expect(service.technicians).toHaveBeenCalledWith(month);
    expect(service.sheet).toHaveBeenCalledWith('t1', month);
  });

  it('solo ADMIN, TL y COORDINATOR', () => {
    expect(Reflect.getMetadata('roles', TeamController)).toEqual([UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR]);
  });

  it.each([
    [{ year: '2027', month: '1' }, true],
    [{ year: '2028', month: '6' }, true],
    [{ year: '2026', month: '12' }, false],
    [{ year: '2027', month: '13' }, false],
    [{ year: '2027', month: '0' }, false],
    [{ year: '2027' }, false],
    [{ month: '3' }, false],
    [{ year: 'x', month: '1' }, false],
  ])('valida el mes %j → %p (la ficha empieza en enero de 2027)', (query, ok) => {
    expect(validateSync(plainToInstance(TeamMonthDto, query)).length === 0).toBe(ok);
  });
});

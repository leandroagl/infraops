import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { UserRole } from '../users/user-role.enum';
import { DevCycleController } from './dev-cycle.controller';
import { DevCycleGuard } from './dev-cycle.guard';

describe('DevCycleGuard', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  const setEnv = (nodeEnv?: string, allow?: string) => {
    delete process.env.NODE_ENV;
    delete process.env.ALLOW_TASK_RESET;
    if (nodeEnv !== undefined) process.env.NODE_ENV = nodeEnv;
    if (allow !== undefined) process.env.ALLOW_TASK_RESET = allow;
  };

  it('habilita solo con NODE_ENV=development y ALLOW_TASK_RESET=true', () => {
    setEnv('development', 'true');
    expect(new DevCycleGuard().canActivate()).toBe(true);
  });

  it.each([
    ['production', 'true'],
    ['production', undefined],
    ['development', undefined],
    ['development', 'false'],
    [undefined, 'true'],
    [undefined, undefined],
  ])(
    'NODE_ENV=%s y ALLOW_TASK_RESET=%s: responde 404, como si no existiera',
    (nodeEnv, allow) => {
      setEnv(nodeEnv, allow);
      expect(() => new DevCycleGuard().canActivate()).toThrow(
        NotFoundException,
      );
    },
  );

  it('protege el controller completo, antes que la sesión, y solo para ADMIN', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      DevCycleController,
    ) as unknown[];
    expect(guards[0]).toBe(DevCycleGuard);
    expect(guards).toHaveLength(3);
    expect(Reflect.getMetadata('roles', DevCycleController)).toEqual([
      UserRole.ADMIN,
    ]);
  });
});

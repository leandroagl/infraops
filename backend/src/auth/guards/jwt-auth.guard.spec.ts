import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { UserRole } from '../../users/user-role.enum';
import { JwtPayload } from '../auth.types';
import { DISPLAY_ALLOWED_KEY } from '../decorators/display-allowed.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

const makeContext = (role: UserRole): ExecutionContext =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: { role } as JwtPayload }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  }) as unknown as ExecutionContext;

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: Reflector;
  let passportCanActivate: jest.SpyInstance;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new JwtAuthGuard(reflector);
    passportCanActivate = jest
      .spyOn(AuthGuard('jwt').prototype, 'canActivate')
      .mockResolvedValue(true);
  });

  afterEach(() => jest.restoreAllMocks());

  it('devuelve false si la autenticación JWT falla', async () => {
    passportCanActivate.mockResolvedValue(false);

    await expect(guard.canActivate(makeContext(UserRole.ADMIN))).resolves.toBe(
      false,
    );
  });

  it('permite a los roles que no son DISPLAY cualquier endpoint autenticado', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

    await expect(
      guard.canActivate(makeContext(UserRole.TECHNICIAN)),
    ).resolves.toBe(true);
  });

  it('permite a DISPLAY un endpoint marcado con @DisplayAllowed()', async () => {
    const spy = jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockReturnValue(true);

    await expect(
      guard.canActivate(makeContext(UserRole.DISPLAY)),
    ).resolves.toBe(true);
    expect(spy).toHaveBeenCalledWith(DISPLAY_ALLOWED_KEY, [{}, {}]);
  });

  it('rechaza con 403 (no 401) a DISPLAY en un endpoint no marcado', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

    await expect(
      guard.canActivate(makeContext(UserRole.DISPLAY)),
    ).rejects.toThrow(ForbiddenException);
  });
});

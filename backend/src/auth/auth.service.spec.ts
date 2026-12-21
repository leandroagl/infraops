import { BadRequestException, HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role.enum';
import { AccountLockedException, InvalidCredentialsException } from './auth.exceptions';
import { AuthService, lockoutDurationMs } from './auth.service';
import { RefreshReuseException } from './auth.exceptions';
import { RefreshTokensService } from './sessions/refresh-tokens.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: { findOne: jest.Mock; update: jest.Mock; query: jest.Mock };
  let jwtService: { sign: jest.Mock };
  let refreshTokens: { issue: jest.Mock; rotateOrReuse: jest.Mock; revoke: jest.Mock; revokeAllForUser: jest.Mock };
  const issued = { token: 'refresh-token', expiresAt: new Date('2026-12-23T12:00:00Z') };

  const mockUser: User = {
    id: 'user-1',
    name: 'Lea Aguilera',
    email: 'lea@ondra.com',
    passwordHash: 'hashed_password',
    role: UserRole.TL,
    mustChangePassword: false,
    lastLogoutAt: null,
    isActive: true,
    technicianId: null,
    createdAt: new Date(),
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    technician: null,
    avatarPath: null,
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
  };

  beforeEach(async () => {
    userRepository = { findOne: jest.fn(), update: jest.fn(), query: jest.fn() };
    jwtService = { sign: jest.fn() };
    refreshTokens = {
      issue: jest.fn(),
      rotateOrReuse: jest.fn(),
      revoke: jest.fn(),
      revokeAllForUser: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: userRepository },
        { provide: JwtService, useValue: jwtService },
        { provide: RefreshTokensService, useValue: refreshTokens },
      ],
    }).compile();

    service = module.get(AuthService);
    jest.clearAllMocks();
    refreshTokens.issue.mockResolvedValue(issued);
  });

  describe('login', () => {
    const dto: LoginDto = { email: 'lea@ondra.com', password: 'pass123' };

    it('devuelve token y datos del usuario cuando las credenciales son válidas', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      const result = await service.login(dto);

      expect(result.accessToken).toBe('jwt-token');
      expect(result.mustChangePassword).toBe(false);
      expect(result.user).toEqual({
        id: 'user-1',
        name: 'Lea Aguilera',
        email: 'lea@ondra.com',
        role: UserRole.TL,
        technicianId: null,
        avatarUrl: null,
      });
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: 'user-1',
        email: 'lea@ondra.com',
        role: UserRole.TL,
        mustChangePassword: false,
      });
    });

    it('incluye mustChangePassword: true cuando el usuario debe cambiar contraseña', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        mustChangePassword: true,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      const result = await service.login(dto);

      expect(result.mustChangePassword).toBe(true);
    });

    it('DISPLAY recibe el mismo access corto que el resto (la sesión larga la da el refresh)', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, role: UserRole.DISPLAY });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      await service.login(dto);

      expect(jwtService.sign.mock.calls[0]).toHaveLength(1);
      expect(refreshTokens.issue).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1', role: UserRole.DISPLAY }),
      );
    });

    it('emite un refresh token y lo devuelve aparte de la respuesta', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      const result = await service.login(dto);

      expect(result.refresh).toEqual(issued);
    });

    it('lanza UnauthorizedException si el email no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('lanza UnauthorizedException si la password es incorrecta', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      userRepository.query.mockResolvedValue([[{ failed_attempts: 1, lock_count: 0 }], 1]);

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('lanza UnauthorizedException si el usuario está inactivo', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, isActive: false });

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('should include name and avatarUrl in login user response', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        name: 'Test User',
        avatarPath: 'abc123.jpg',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      const result = await service.login(dto);

      expect(result.user.name).toBe('Test User');
      expect(result.user.avatarUrl).toBe('/avatars/abc123.jpg');
    });

    it('should set avatarUrl to null when avatarPath is null', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        avatarPath: null,
        failedAttempts: 0,
        lockedUntil: null,
        lockCount: 0,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      const result = await service.login(dto);

      expect(result.user.avatarUrl).toBeNull();
    });

  });

  describe('login — bloqueo y anti-enumeración', () => {
    const dto: LoginDto = { email: 'lea@ondra.com', password: 'mala' };
    const NOW = new Date('2026-12-16T12:00:00Z');

    const failWith = (failedAttempts: number, lockCount = 0): void => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      userRepository.query.mockResolvedValue([
        [{ failed_attempts: failedAttempts, lock_count: lockCount }],
        1,
      ]);
    };

    const catchError = async (): Promise<HttpException> => {
      try {
        await service.login(dto);
      } catch (e) {
        return e as HttpException;
      }
      throw new Error('login no falló');
    };

    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('normaliza el email (trim + minúsculas) antes de buscar', async () => {
      userRepository.findOne.mockResolvedValue(null);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ email: ' Lea@Ondra.com ', password: 'x' }),
      ).rejects.toThrow(UnauthorizedException);

      // Búsqueda case-insensitive: usuarios viejos pueden tener el email guardado con mayúsculas
      const where = userRepository.findOne.mock.calls[0][0].where as {
        email: { objectLiteralParameters: Record<string, string>; getSql: (alias: string) => string };
      };
      expect(where.email.getSql('email')).toBe('LOWER(email) = :email');
      expect(where.email.objectLiteralParameters).toEqual({ email: 'lea@ondra.com' });
    });

    it('usuario inexistente: compara contra el hash dummy y tira 401', async () => {
      userRepository.findOne.mockResolvedValue(null);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);

      expect(bcrypt.compare).toHaveBeenCalledTimes(1);
      expect((bcrypt.compare as jest.Mock).mock.calls[0][1]).not.toBe(mockUser.passwordHash);
      expect(userRepository.query).not.toHaveBeenCalled();
    });

    it('usuario inactivo: compara contra el hash dummy (nunca el real) y tira 401', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, isActive: false });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);

      expect(bcrypt.compare).toHaveBeenCalledTimes(1);
      expect((bcrypt.compare as jest.Mock).mock.calls[0][1]).not.toBe(mockUser.passwordHash);
    });

    it('bloqueado: tira 423 con lockedUntil sin llamar a bcrypt', async () => {
      const lockedUntil = new Date(NOW.getTime() + 60_000);
      userRepository.findOne.mockResolvedValue({ ...mockUser, lockedUntil });

      const err = await catchError();

      expect(err).toBeInstanceOf(AccountLockedException);
      expect(err.getStatus()).toBe(423);
      expect(err.getResponse()).toEqual(
        expect.objectContaining({ lockedUntil: lockedUntil.toISOString() }),
      );
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('bloqueo vencido: permite intentar', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        lockedUntil: new Date(NOW.getTime() - 1000),
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      await expect(service.login(dto)).resolves.toEqual(
        expect.objectContaining({ accessToken: 'jwt-token' }),
      );
    });

    it('contraseña incorrecta: incrementa failed_attempts de forma atómica', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(1);

      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);

      expect(userRepository.query).toHaveBeenCalledWith(
        expect.stringMatching(/"?failed_attempts"?\s*=\s*"?failed_attempts"?\s*\+\s*1[\s\S]*RETURNING/i),
        ['user-1'],
      );
    });

    it('9º fallo: informa remainingAttempts 1', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(9);

      const err = await catchError();

      expect(err.getStatus()).toBe(401);
      expect(err.getResponse()).toEqual(
        expect.objectContaining({ message: 'Credenciales inválidas', remainingAttempts: 1 }),
      );
    });

    it('5º fallo (quedan 5): no informa remainingAttempts', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(5);

      const err = await catchError();

      expect(err.getResponse()).not.toHaveProperty('remainingAttempts');
    });

    it('10º fallo con lock_count 0: bloquea 5 min, resetea intentos, suma lock_count y tira 423', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(10, 0);

      const err = await catchError();

      const expected = new Date(NOW.getTime() + 5 * 60_000);
      expect(err.getStatus()).toBe(423);
      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        failedAttempts: 0,
        lockedUntil: expected,
        lockCount: 1,
      });
    });

    it('10º fallo con lock_count 1: bloquea 15 min', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(10, 1);

      await catchError();

      expect(userRepository.update).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ lockedUntil: new Date(NOW.getTime() + 15 * 60_000), lockCount: 2 }),
      );
    });

    it('10º fallo con lock_count 2: bloquea 60 min', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(10, 2);

      await catchError();

      expect(userRepository.update).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ lockedUntil: new Date(NOW.getTime() + 60 * 60_000) }),
      );
    });

    it('las excepciones llevan auditUserId si el usuario existe', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      failWith(1);

      const err = await catchError();

      expect((err as InvalidCredentialsException).auditUserId).toBe('user-1');
    });

    it('login OK resetea failed_attempts y locked_until pero no lock_count', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, failedAttempts: 3, lockCount: 2 });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      jwtService.sign.mockReturnValue('jwt-token');

      await service.login(dto);

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        failedAttempts: 0,
        lockedUntil: null,
      });
    });
  });

  describe('lockoutDurationMs', () => {
    it('0 → 5 min, 1 → 15 min, 2 o más → 60 min', () => {
      expect(lockoutDurationMs(0)).toBe(5 * 60_000);
      expect(lockoutDurationMs(1)).toBe(15 * 60_000);
      expect(lockoutDurationMs(2)).toBe(60 * 60_000);
      expect(lockoutDurationMs(7)).toBe(60 * 60_000);
    });
  });

  describe('refresh', () => {
    beforeEach(() => {
      jwtService.sign.mockReturnValue('new-access');
    });

    it('token válido: nuevo access con los datos actuales del usuario, sin refresh nuevo', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue({ kind: 'valid', userId: 'user-1' });
      userRepository.findOne.mockResolvedValue({ ...mockUser, role: UserRole.ADMIN });

      const res = await service.refresh('rt');

      expect(res.response.accessToken).toBe('new-access');
      expect(res.response.user.role).toBe(UserRole.ADMIN);
      expect(res.refresh).toBeUndefined();
      expect(userRepository.findOne).toHaveBeenCalledWith({ where: { id: 'user-1' } });
    });

    it('rotado: devuelve el refresh nuevo para la cookie', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue({
        kind: 'rotated', userId: 'user-1', token: 'rt2', expiresAt: issued.expiresAt,
      });
      userRepository.findOne.mockResolvedValue(mockUser);

      const res = await service.refresh('rt');

      expect(res.refresh).toEqual({ token: 'rt2', expiresAt: issued.expiresAt });
    });

    it('gracia (otra pestaña rotó): access nuevo sin tocar la cookie', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue({ kind: 'grace', userId: 'user-1' });
      userRepository.findOne.mockResolvedValue(mockUser);

      const res = await service.refresh('rt');

      expect(res.response.accessToken).toBe('new-access');
      expect(res.refresh).toBeUndefined();
    });

    it('token inválido/vencido → 401 Sesión expirada', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue(null);

      await expect(service.refresh('rt')).rejects.toThrow('Sesión expirada');
    });

    it('reuso de token revocado → revoca todas las sesiones del usuario y tira RefreshReuseException', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue({ kind: 'reuse', userId: 'user-1' });
      userRepository.findOne.mockResolvedValue(mockUser);

      const err = await service.refresh('rt').catch((e: unknown) => e);

      expect(err).toBeInstanceOf(RefreshReuseException);
      expect((err as RefreshReuseException).auditUserId).toBe('user-1');
      expect((err as RefreshReuseException).auditEmail).toBe('lea@ondra.com');
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user-1');
    });

    it('usuario desactivado → 401', async () => {
      refreshTokens.rotateOrReuse.mockResolvedValue({ kind: 'valid', userId: 'user-1' });
      userRepository.findOne.mockResolvedValue({ ...mockUser, isActive: false });

      await expect(service.refresh('rt')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revoca el refresh de la cookie y devuelve el usuario para auditar', async () => {
      refreshTokens.revoke.mockResolvedValue('user-1');
      userRepository.findOne.mockResolvedValue(mockUser);

      const res = await service.logout('rt');

      expect(refreshTokens.revoke).toHaveBeenCalledWith('rt');
      expect(res).toEqual({ id: 'user-1', email: 'lea@ondra.com' });
    });

    it('no toca lastLogoutAt: cerrar sesión en un dispositivo no corta los otros', async () => {
      refreshTokens.revoke.mockResolvedValue('user-1');
      userRepository.findOne.mockResolvedValue(mockUser);

      await service.logout('rt');

      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it('sin token o token desconocido → null', async () => {
      refreshTokens.revoke.mockResolvedValue(null);

      expect(await service.logout(undefined)).toBeNull();
      expect(await service.logout('x')).toBeNull();
    });
  });

  describe('changePassword', () => {
    const dto: ChangePasswordDto = {
      currentPassword: 'oldpass',
      newPassword: 'newpass123',
    };

    it('actualiza el hash y limpia mustChangePassword cuando la password actual es correcta', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('new_hashed_password');
      userRepository.update.mockResolvedValue({ affected: 1 });

      await service.changePassword('user-1', dto);

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        passwordHash: 'new_hashed_password',
        mustChangePassword: false,
        lastLogoutAt: expect.any(Date),
      });
    });

    it('cierra todas las sesiones y devuelve una sesión nueva para este dispositivo', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('h');
      jwtService.sign.mockReturnValue('new-access');

      const res = await service.changePassword('user-1', dto);

      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user-1');
      // revocar antes de emitir: el refresh nuevo no debe quedar revocado
      expect(refreshTokens.revokeAllForUser.mock.invocationCallOrder[0]).toBeLessThan(
        refreshTokens.issue.mock.invocationCallOrder[0],
      );
      expect(res.response.accessToken).toBe('new-access');
      expect(res.response.mustChangePassword).toBe(false);
      expect(res.refresh).toEqual(issued);
    });

    it('lanza UnauthorizedException si la password actual es incorrecta', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.changePassword('user-1', dto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rechaza una contraseña nueva igual a la actual', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(
        service.changePassword('user-1', { currentPassword: 'oldpass1234', newPassword: 'oldpass1234' }),
      ).rejects.toThrow(new BadRequestException('La contraseña nueva tiene que ser distinta de la actual'));
      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it('rechaza una contraseña nueva que contiene el usuario del email (sin importar mayúsculas)', async () => {
      userRepository.findOne.mockResolvedValue(mockUser); // lea@ondra.com
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(
        service.changePassword('user-1', { currentPassword: 'oldpass', newPassword: 'MiLEA2026xx' }),
      ).rejects.toThrow(new BadRequestException('La contraseña no puede contener tu usuario'));
      expect(userRepository.update).not.toHaveBeenCalled();
    });

    it('no valida contra el email si la contraseña actual es incorrecta (401 primero)', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.changePassword('user-1', { currentPassword: 'x', newPassword: 'lea12345678' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lanza UnauthorizedException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.changePassword('nonexistent', dto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});

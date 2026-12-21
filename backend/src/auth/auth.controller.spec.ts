import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Request, Response } from 'express';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';
import { UserRole } from '../users/user-role.enum';
import { AuthController } from './auth.controller';
import { AccountLockedException, InvalidCredentialsException, RefreshReuseException } from './auth.exceptions';
import { REFRESH_COOKIE } from './refresh-cookie';
import { AuthService } from './auth.service';
import { JwtPayload } from './auth.types';
import { DISPLAY_ALLOWED_KEY } from './decorators/display-allowed.decorator';
import { PASSWORD_CHANGE_ALLOWED_KEY } from './decorators/password-change-allowed.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    login: jest.Mock;
    logout: jest.Mock;
    changePassword: jest.Mock;
    refresh: jest.Mock;
  };
  let res: { cookie: jest.Mock; clearCookie: jest.Mock };
  const resp = (): Response => res as unknown as Response;
  const reqWithCookie = (token?: string): Request =>
    ({ ip: '10.0.0.5', socket: {}, cookies: token ? { [REFRESH_COOKIE]: token } : {} }) as unknown as Request;
  let audit: { log: jest.Mock };

  const req = { ip: '10.0.0.5', socket: {} } as unknown as Request;

  const currentUser: JwtPayload = {
    sub: 'user-1',
    email: 'lea@ondra.com',
    role: UserRole.TL,
    mustChangePassword: false,
  };

  beforeEach(async () => {
    authService = {
      login: jest.fn(),
      logout: jest.fn(),
      changePassword: jest.fn(),
      refresh: jest.fn(),
    };
    audit = { log: jest.fn() };
    res = { cookie: jest.fn(), clearCookie: jest.fn() };

    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    controller = module.get(AuthController);
  });

  describe('login', () => {
    const dto: LoginDto = { email: 'lea@ondra.com', password: 'pass123' };

    it('llama a authService.login, devuelve el resultado y audita LOGIN OK', async () => {
      const response: LoginResponseDto = {
        accessToken: 'jwt-token',
        mustChangePassword: false,
        user: {
          id: 'user-1',
          name: 'Lea',
          email: 'lea@ondra.com',
          role: UserRole.TL,
          technicianId: null,
          avatarUrl: null,
        },
      };
      const refresh = { token: 'rt', expiresAt: new Date('2026-12-23T12:00:00Z') };
      authService.login.mockResolvedValue({ ...response, refresh });

      const result = await controller.login(dto, req, resp());

      expect(authService.login).toHaveBeenCalledWith(dto);
      expect(result).toEqual(response);
      expect(result).not.toHaveProperty('refresh');
      expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE, 'rt', expect.objectContaining({ httpOnly: true }));
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.LOGIN,
        result: AuditResult.OK,
        ip: '10.0.0.5',
      });
    });

    it('401: audita LOGIN_FAILED con el email ingresado y el userId si existe, y re-tira', async () => {
      const err = new InvalidCredentialsException(null, 'user-1');
      authService.login.mockRejectedValue(err);

      await expect(controller.login(dto, req, resp())).rejects.toBe(err);

      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.LOGIN_FAILED,
        result: AuditResult.UNAUTHORIZED,
        ip: '10.0.0.5',
      });
    });

    it('401 de usuario inexistente: audita sin userId', async () => {
      authService.login.mockRejectedValue(new InvalidCredentialsException(null));

      await expect(controller.login(dto, req, resp())).rejects.toThrow(UnauthorizedException);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null, action: AuditAction.LOGIN_FAILED }),
      );
    });

    it('423: audita LOGIN_LOCKED / LOCKED', async () => {
      const err = new AccountLockedException(new Date(), 'user-1');
      authService.login.mockRejectedValue(err);

      await expect(controller.login(dto, req, resp())).rejects.toBe(err);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          action: AuditAction.LOGIN_LOCKED,
          result: AuditResult.LOCKED,
        }),
      );
    });

    it('otro error (ej. DB caída): no audita y re-tira', async () => {
      const err = new Error('db down');
      authService.login.mockRejectedValue(err);

      await expect(controller.login(dto, req, resp())).rejects.toBe(err);

      expect(audit.log).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    const session = {
      accessToken: 'new-access',
      mustChangePassword: false,
      user: { id: 'user-1', name: 'Lea', email: 'lea@ondra.com', role: UserRole.TL, technicianId: null, avatarUrl: null },
    };

    it('sin cookie → 401 sin llamar al service', async () => {
      await expect(controller.refresh(reqWithCookie(), resp())).rejects.toThrow(UnauthorizedException);
      expect(authService.refresh).not.toHaveBeenCalled();
    });

    it('OK sin rotar: devuelve la sesión y no toca la cookie', async () => {
      authService.refresh.mockResolvedValue({ response: session });

      const result = await controller.refresh(reqWithCookie('rt'), resp());

      expect(authService.refresh).toHaveBeenCalledWith('rt');
      expect(result).toEqual(session);
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('rotado: pone la cookie nueva', async () => {
      authService.refresh.mockResolvedValue({ response: session, refresh: { token: 'rt2', expiresAt: null } });

      await controller.refresh(reqWithCookie('rt'), resp());

      expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE, 'rt2', expect.anything());
    });

    it('inválido: limpia la cookie y re-tira', async () => {
      authService.refresh.mockRejectedValue(new UnauthorizedException('Sesión expirada'));

      await expect(controller.refresh(reqWithCookie('rt'), resp())).rejects.toThrow('Sesión expirada');

      expect(res.clearCookie).toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('reuso: limpia la cookie y audita TOKEN_REUSE', async () => {
      authService.refresh.mockRejectedValue(new RefreshReuseException('user-1', 'lea@ondra.com'));

      await expect(controller.refresh(reqWithCookie('rt'), resp())).rejects.toThrow(UnauthorizedException);

      expect(res.clearCookie).toHaveBeenCalled();
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.TOKEN_REUSE,
        result: AuditResult.UNAUTHORIZED,
        ip: '10.0.0.5',
      });
    });

    it('no usa JwtAuthGuard (el access puede estar vencido) y tiene rate limit propio', () => {
      expect(Reflect.getMetadata('__guards__', AuthController.prototype.refresh)).toBeUndefined();
    });
  });

  describe('logout', () => {
    it('revoca el refresh de la cookie, la limpia y audita LOGOUT', async () => {
      authService.logout.mockResolvedValue({ id: 'user-1', email: 'lea@ondra.com' });

      await controller.logout(reqWithCookie('rt'), resp());

      expect(authService.logout).toHaveBeenCalledWith('rt');
      expect(res.clearCookie).toHaveBeenCalled();
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.LOGOUT,
        result: AuditResult.OK,
        ip: '10.0.0.5',
      });
    });

    it('sin cookie válida: limpia igual y no audita', async () => {
      authService.logout.mockResolvedValue(null);

      await controller.logout(reqWithCookie(), resp());

      expect(res.clearCookie).toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('no requiere access token válido (funciona con la sesión vencida)', () => {
      expect(Reflect.getMetadata('__guards__', AuthController.prototype.logout)).toBeUndefined();
    });
  });

  describe('acceso del rol DISPLAY', () => {
    it('change-password está habilitado para DISPLAY', () => {
      expect(
        Reflect.getMetadata(
          DISPLAY_ALLOWED_KEY,
          AuthController.prototype.changePassword,
        ),
      ).toBe(true);
    });
  });

  it('change-password está habilitado con la contraseña pendiente de cambio', () => {
    expect(
      Reflect.getMetadata(PASSWORD_CHANGE_ALLOWED_KEY, AuthController.prototype.changePassword),
    ).toBe(true);
  });

  describe('changePassword', () => {
    const dto: ChangePasswordDto = {
      currentPassword: 'old',
      newPassword: 'newpass123',
    };

    it('llama a authService.changePassword, pone la cookie nueva, devuelve la sesión y audita', async () => {
      const response = { accessToken: 'new-access' };
      authService.changePassword.mockResolvedValue({ response, refresh: { token: 'rt2', expiresAt: null } });

      const result = await controller.changePassword(currentUser, dto, req, resp());

      expect(authService.changePassword).toHaveBeenCalledWith('user-1', dto);
      expect(result).toEqual(response);
      expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE, 'rt2', expect.anything());
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.PASSWORD_CHANGED,
        result: AuditResult.OK,
        ip: '10.0.0.5',
      });
    });

    it('contraseña actual incorrecta: audita PASSWORD_CHANGED UNAUTHORIZED y re-tira', async () => {
      const err = new UnauthorizedException('Credenciales inválidas');
      authService.changePassword.mockRejectedValue(err);

      await expect(controller.changePassword(currentUser, dto, req, resp())).rejects.toBe(err);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.PASSWORD_CHANGED,
          result: AuditResult.UNAUTHORIZED,
        }),
      );
    });
  });
});

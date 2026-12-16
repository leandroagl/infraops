import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Request } from 'express';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';
import { UserRole } from '../users/user-role.enum';
import { AuthController } from './auth.controller';
import { AccountLockedException, InvalidCredentialsException } from './auth.exceptions';
import { AuthService } from './auth.service';
import { JwtPayload } from './auth.types';
import { DISPLAY_ALLOWED_KEY } from './decorators/display-allowed.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    login: jest.Mock;
    logout: jest.Mock;
    changePassword: jest.Mock;
  };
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
    };
    audit = { log: jest.fn() };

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
      authService.login.mockResolvedValue(response);

      const result = await controller.login(dto, req);

      expect(authService.login).toHaveBeenCalledWith(dto);
      expect(result).toEqual(response);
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

      await expect(controller.login(dto, req)).rejects.toBe(err);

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

      await expect(controller.login(dto, req)).rejects.toThrow(UnauthorizedException);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null, action: AuditAction.LOGIN_FAILED }),
      );
    });

    it('423: audita LOGIN_LOCKED / LOCKED', async () => {
      const err = new AccountLockedException(new Date(), 'user-1');
      authService.login.mockRejectedValue(err);

      await expect(controller.login(dto, req)).rejects.toBe(err);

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

      await expect(controller.login(dto, req)).rejects.toBe(err);

      expect(audit.log).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('llama a authService.logout con el userId del token y audita LOGOUT', async () => {
      authService.logout.mockResolvedValue(undefined);

      await controller.logout(currentUser, req);

      expect(authService.logout).toHaveBeenCalledWith('user-1');
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'lea@ondra.com',
        action: AuditAction.LOGOUT,
        result: AuditResult.OK,
        ip: '10.0.0.5',
      });
    });
  });

  describe('acceso del rol DISPLAY', () => {
    it('logout y change-password están habilitados para DISPLAY', () => {
      expect(
        Reflect.getMetadata(DISPLAY_ALLOWED_KEY, AuthController.prototype.logout),
      ).toBe(true);
      expect(
        Reflect.getMetadata(
          DISPLAY_ALLOWED_KEY,
          AuthController.prototype.changePassword,
        ),
      ).toBe(true);
    });
  });

  describe('changePassword', () => {
    const dto: ChangePasswordDto = {
      currentPassword: 'old',
      newPassword: 'newpass123',
    };

    it('llama a authService.changePassword con userId y dto y audita PASSWORD_CHANGED OK', async () => {
      authService.changePassword.mockResolvedValue(undefined);

      await controller.changePassword(currentUser, dto, req);

      expect(authService.changePassword).toHaveBeenCalledWith('user-1', dto);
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

      await expect(controller.changePassword(currentUser, dto, req)).rejects.toBe(err);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.PASSWORD_CHANGED,
          result: AuditResult.UNAUTHORIZED,
        }),
      );
    });
  });
});

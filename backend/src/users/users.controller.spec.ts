import { Test } from '@nestjs/testing';
import { UserRole } from './user-role.enum';
import { JwtPayload } from '../auth/auth.types';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UsersController } from './users.controller';
import { UsersService, UserResponse } from './users.service';
import { Request } from 'express';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';

describe('UsersController', () => {
  let controller: UsersController;
  let audit: { log: jest.Mock };
  const req = { ip: '10.0.0.5', socket: {} } as unknown as Request;
  let usersService: {
    findAll: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateStatus: jest.Mock;
    resetPassword: jest.Mock;
    remove: jest.Mock;
    unlock: jest.Mock;
    revokeSessions: jest.Mock;
    getMe: jest.Mock;
    uploadAvatar: jest.Mock;
  };

  const currentUser: JwtPayload = {
    sub: 'admin-id',
    email: 'admin@ondra.com',
    role: UserRole.ADMIN,
    mustChangePassword: false,
  };

  beforeEach(async () => {
    audit = { log: jest.fn() };
    usersService = {
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateStatus: jest.fn(),
      resetPassword: jest.fn(),
      remove: jest.fn(),
      unlock: jest.fn(),
      revokeSessions: jest.fn(),
      getMe: jest.fn(),
      uploadAvatar: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: usersService },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    controller = module.get(UsersController);
  });

  describe('findAll', () => {
    it('llama a usersService.findAll y devuelve el resultado', async () => {
      const mockList = [{ id: 'user-1', name: 'Lea' }];
      usersService.findAll.mockResolvedValue(mockList);

      const result = await controller.findAll();

      expect(usersService.findAll).toHaveBeenCalled();
      expect(result).toEqual(mockList);
    });
  });

  describe('create', () => {
    it('llama a usersService.create con el dto y devuelve el resultado', async () => {
      const dto: CreateUserDto = {
        name: 'Valen López',
        email: 'valen@ondra.com',
        role: UserRole.TECHNICIAN,
      };
      const mockResult = { ...dto, id: 'user-2', plainPassword: 'abc123' };
      usersService.create.mockResolvedValue(mockResult);

      const result = await controller.create(dto, currentUser, req);

      expect(usersService.create).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockResult);
    });
  });

  describe('update', () => {
    it('llama a usersService.update con id, sub del usuario actual y dto', async () => {
      const dto: UpdateUserDto = { email: 'nuevo@ondra.com' };
      const mockResult = { id: 'user-1', email: 'nuevo@ondra.com' };
      usersService.update.mockResolvedValue(mockResult);

      const result = await controller.update('user-1', currentUser, dto, req);

      expect(usersService.update).toHaveBeenCalledWith(
        'user-1',
        'admin-id',
        dto,
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('updateStatus', () => {
    it('llama a usersService.updateStatus con id, sub del usuario actual e isActive', async () => {
      const dto: UpdateUserStatusDto = { isActive: false };
      const mockResult = { id: 'user-1', isActive: false };
      usersService.updateStatus.mockResolvedValue(mockResult);

      const result = await controller.updateStatus('user-1', currentUser, dto, req);

      expect(usersService.updateStatus).toHaveBeenCalledWith(
        'user-1',
        'admin-id',
        false,
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('unlock', () => {
    it('llama a usersService.unlock con el id y devuelve el usuario', async () => {
      const mockResult = { id: 'user-1', lockedUntil: null };
      usersService.unlock.mockResolvedValue(mockResult);

      const result = await controller.unlock('user-1', currentUser, req);

      expect(usersService.unlock).toHaveBeenCalledWith('user-1');
      expect(result).toEqual(mockResult);
    });

    it('requiere rol ADMIN (hereda @Roles de la clase)', () => {
      const roles = Reflect.getMetadata('roles', UsersController) as UserRole[];
      const handlerRoles = Reflect.getMetadata('roles', UsersController.prototype.unlock) as
        | UserRole[]
        | undefined;
      expect(handlerRoles).toBeUndefined();
      expect(roles).toEqual([UserRole.ADMIN]);
    });
  });

  describe('resetPassword', () => {
    it('llama a usersService.resetPassword con id y sub del usuario actual', async () => {
      const mockResult = { plainPassword: 'newpass123' };
      usersService.resetPassword.mockResolvedValue(mockResult);

      const result = await controller.resetPassword('user-1', currentUser, req);

      expect(usersService.resetPassword).toHaveBeenCalledWith(
        'user-1',
        'admin-id',
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('remove', () => {
    it('llama a usersService.remove con id y sub del usuario actual', async () => {
      usersService.remove.mockResolvedValue(undefined);

      const result = await controller.remove('user-1', currentUser, req);

      expect(usersService.remove).toHaveBeenCalledWith('user-1', 'admin-id');
      expect(result).toEqual({ ok: true });
    });
  });

  describe('GET /users/me', () => {
    it('llama a usersService.getMe con el userId del token', async () => {
      const mockUser: UserResponse = {
        id: 'uuid-1',
        name: 'Test',
        email: 'test@test.com',
        role: UserRole.ADMIN,
        mustChangePassword: false,
        isActive: true,
        technicianId: null,
        odooUserId: null,
        odooSyncedAt: null,
        odooEmployeeId: null,
        avatarUrl: null,
        lockedUntil: null,
        createdAt: new Date(),
      };
      const getMeSpy = usersService.getMe.mockResolvedValue(mockUser);

      const result = await controller.getMe(currentUser);

      expect(getMeSpy).toHaveBeenCalledWith('admin-id');
      expect(result).toEqual(mockUser);
    });
  });

  describe('POST /users/me/avatar', () => {
    it('llama a usersService.uploadAvatar con userId y file', async () => {
      const mockResponse: UserResponse = {
        id: 'uuid-1',
        name: 'Test',
        email: 'test@test.com',
        role: UserRole.ADMIN,
        mustChangePassword: false,
        isActive: true,
        technicianId: null,
        odooUserId: null,
        odooSyncedAt: null,
        odooEmployeeId: null,
        avatarUrl: '/avatars/new-uuid.jpg',
        lockedUntil: null,
        createdAt: new Date(),
      };
      const uploadSpy = usersService.uploadAvatar.mockResolvedValue(mockResponse);
      const mockFile = { buffer: Buffer.from('data'), originalname: 'photo.jpg' } as Express.Multer.File;
      const mockJwt: JwtPayload = { sub: 'uuid-1', email: 'test@test.com', role: UserRole.ADMIN, mustChangePassword: false };

      const result = await controller.uploadAvatar(mockFile, mockJwt);

      expect(uploadSpy).toHaveBeenCalledWith('uuid-1', mockFile);
      expect(result.avatarUrl).toBe('/avatars/new-uuid.jpg');
    });
  });

  describe('auditoría del ABM', () => {
    const base = { userId: 'admin-id', email: 'admin@ondra.com', result: AuditResult.OK, ip: '10.0.0.5' };
    const target = { id: 'user-1', email: 'valen@ondra.com' };

    it('create → USER_CREATED con el usuario creado', async () => {
      usersService.create.mockResolvedValue({ ...target, plainPassword: 'x' });

      await controller.create({ email: 'valen@ondra.com' } as CreateUserDto, currentUser, req);

      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.USER_CREATED,
        detail: { targetUserId: 'user-1', targetEmail: 'valen@ondra.com' },
      });
    });

    it('update → USER_UPDATED con los nombres de campo cambiados (sin valores)', async () => {
      usersService.update.mockResolvedValue(target);

      await controller.update('user-1', currentUser, { role: UserRole.TL, name: 'V' }, req);

      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.USER_UPDATED,
        detail: { targetUserId: 'user-1', targetEmail: 'valen@ondra.com', changes: ['role', 'name'] },
      });
    });

    it('updateStatus → USER_UPDATED con changes [isActive]', async () => {
      usersService.updateStatus.mockResolvedValue({ ...target, isActive: false });

      await controller.updateStatus('user-1', currentUser, { isActive: false }, req);

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.USER_UPDATED,
          detail: { targetUserId: 'user-1', targetEmail: 'valen@ondra.com', changes: ['isActive'] },
        }),
      );
    });

    it('resetPassword → PASSWORD_CHANGED con byAdmin', async () => {
      usersService.resetPassword.mockResolvedValue({ plainPassword: 'x' });

      await controller.resetPassword('user-1', currentUser, req);

      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.PASSWORD_CHANGED,
        detail: { targetUserId: 'user-1', byAdmin: true },
      });
    });

    it('remove → USER_DELETED', async () => {
      usersService.remove.mockResolvedValue(undefined);

      await controller.remove('user-1', currentUser, req);

      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.USER_DELETED,
        detail: { targetUserId: 'user-1' },
      });
    });

    it('unlock → USER_UNLOCKED', async () => {
      usersService.unlock.mockResolvedValue(target);

      await controller.unlock('user-1', currentUser, req);

      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.USER_UNLOCKED,
        detail: { targetUserId: 'user-1', targetEmail: 'valen@ondra.com' },
      });
    });

    it('revokeSessions → SESSION_REVOKED', async () => {
      usersService.revokeSessions.mockResolvedValue(undefined);

      await controller.revokeSessions('user-1', currentUser, req);

      expect(usersService.revokeSessions).toHaveBeenCalledWith('user-1');
      expect(audit.log).toHaveBeenCalledWith({
        ...base,
        action: AuditAction.SESSION_REVOKED,
        detail: { targetUserId: 'user-1' },
      });
    });

    it('si el service falla no audita', async () => {
      usersService.remove.mockRejectedValue(new Error('x'));

      await expect(controller.remove('user-1', currentUser, req)).rejects.toThrow('x');

      expect(audit.log).not.toHaveBeenCalled();
    });
  });
});

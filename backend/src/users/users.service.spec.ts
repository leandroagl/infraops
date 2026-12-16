import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import * as fileType from 'file-type';
import { QueryFailedError } from 'typeorm';
import * as passwordUtil from '../common/utils/password.util';
import { Technician } from '../technicians/technician.entity';
import { User } from './user.entity';
import { UserRole } from './user-role.enum';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';
import { RefreshTokensService } from '../auth/sessions/refresh-tokens.service';

jest.mock('bcrypt');
jest.mock('file-type');
jest.mock('../common/utils/password.util');

describe('UsersService', () => {
  let service: UsersService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let techRepo: {
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let refreshTokens: { revokeAllForUser: jest.Mock };
  // keep alias for backward compat with existing tests
  let userRepository: typeof repo;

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
    technician: null,
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    avatarPath: null,
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
    createdAt: new Date('2026-01-01'),
  };

  const userResponse = {
    id: 'user-1',
    name: 'Lea Aguilera',
    email: 'lea@ondra.com',
    role: UserRole.TL,
    mustChangePassword: false,
    isActive: true,
    technicianId: null,
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    avatarUrl: null,
    lockedUntil: null,
    createdAt: mockUser.createdAt,
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    techRepo = {
      create: jest.fn().mockReturnValue({}),
      save: jest.fn().mockResolvedValue({ id: 'tech-new', createdAt: new Date() }),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    userRepository = repo;

    refreshTokens = { revokeAllForUser: jest.fn().mockResolvedValue(undefined) };
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repo },
        { provide: getRepositoryToken(Technician), useValue: techRepo },
        { provide: RefreshTokensService, useValue: refreshTokens },
      ],
    }).compile();

    service = module.get(UsersService);
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('devuelve lista de usuarios sin passwordHash ni lastLogoutAt', async () => {
      userRepository.find.mockResolvedValue([mockUser]);

      const result = await service.findAll();

      expect(result).toEqual([userResponse]);
      expect(userRepository.find).toHaveBeenCalledWith({
        order: { createdAt: 'ASC' },
      });
    });

    it('builds avatarUrl from avatarPath', async () => {
      userRepository.find.mockResolvedValue([
        { ...mockUser, avatarPath: 'uuid.jpg' },
      ]);

      const result = await service.findAll();

      expect(result[0].avatarUrl).toBe('/avatars/uuid.jpg');
      expect((result[0] as any).avatarPath).toBeUndefined();
    });

    it('returns null avatarUrl when avatarPath is null', async () => {
      userRepository.find.mockResolvedValue([
        { ...mockUser, avatarPath: null },
      ]);

      const result = await service.findAll();

      expect(result[0].avatarUrl).toBeNull();
    });
  });

  describe('create', () => {
    const dto: CreateUserDto = {
      name: 'Valen López',
      email: 'valen@ondra.com',
      role: UserRole.TECHNICIAN,
    };

    const savedUser: User = {
      ...mockUser,
      id: 'user-2',
      name: 'Valen López',
      email: 'valen@ondra.com',
      role: UserRole.TECHNICIAN,
      passwordHash: 'hashed_plain123',
      mustChangePassword: true,
    };

    it('crea usuario, hashea la contraseña y devuelve plainPassword', async () => {
      userRepository.findOne.mockResolvedValue(null);
      (passwordUtil.generateRandomPassword as jest.Mock).mockReturnValue(
        'plain123',
      );
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_plain123');
      userRepository.create.mockReturnValue(savedUser);
      userRepository.save.mockResolvedValue(savedUser);

      const result = await service.create(dto);

      expect(result.plainPassword).toBe('plain123');
      expect(result.email).toBe('valen@ondra.com');
      expect(result).not.toHaveProperty('passwordHash');
      expect(userRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Valen López',
          email: 'valen@ondra.com',
          role: UserRole.TECHNICIAN,
          passwordHash: 'hashed_plain123',
          mustChangePassword: true,
        }),
      );
    });

    it('auto-crea perfil técnico si el rol es TECHNICIAN', async () => {
      userRepository.findOne.mockResolvedValue(null);
      (passwordUtil.generateRandomPassword as jest.Mock).mockReturnValue('plain123');
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_plain123');
      userRepository.create.mockReturnValue(savedUser);
      userRepository.save.mockResolvedValue(savedUser);
      techRepo.create.mockReturnValue({});
      techRepo.save.mockResolvedValue({ id: 'tech-new' });

      await service.create(dto);

      expect(techRepo.create).toHaveBeenCalled();
      expect(techRepo.save).toHaveBeenCalled();
      expect(userRepository.update).toHaveBeenCalledWith(savedUser.id, { technicianId: 'tech-new' });
    });

    it('no crea perfil técnico si el rol no es TECHNICIAN', async () => {
      const adminDto: CreateUserDto = { ...dto, role: UserRole.ADMIN };
      const adminUser = { ...savedUser, role: UserRole.ADMIN };
      userRepository.findOne.mockResolvedValue(null);
      (passwordUtil.generateRandomPassword as jest.Mock).mockReturnValue('plain123');
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_plain123');
      userRepository.create.mockReturnValue(adminUser);
      userRepository.save.mockResolvedValue(adminUser);

      await service.create(adminDto);

      expect(techRepo.create).not.toHaveBeenCalled();
      expect(techRepo.save).not.toHaveBeenCalled();
    });

    it('lanza ConflictException si el email ya existe', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    const dto: UpdateUserDto = { email: 'nuevo@ondra.com' };

    it('actualiza campos y devuelve usuario sin passwordHash', async () => {
      userRepository.findOne.mockResolvedValueOnce(mockUser);
      userRepository.findOne.mockResolvedValueOnce(null); // sin conflicto de email
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.update('user-1', 'admin-id', dto);

      expect(result).toEqual({ ...userResponse, email: 'nuevo@ondra.com' });
      expect(userRepository.update).toHaveBeenCalledWith('user-1', dto);
    });

    it('lanza ForbiddenException si el id coincide con el usuario actual', async () => {
      await expect(service.update('user-1', 'user-1', dto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('nonexistent', 'admin-id', dto),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza ConflictException si el email ya pertenece a otro usuario', async () => {
      userRepository.findOne.mockResolvedValueOnce(mockUser);
      userRepository.findOne.mockResolvedValueOnce({
        ...mockUser,
        id: 'other-user',
      });

      await expect(service.update('user-1', 'admin-id', dto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('auto-crea perfil técnico si el rol cambia a TECHNICIAN', async () => {
      const userWithoutTech = { ...mockUser, role: UserRole.TL, technicianId: null };
      userRepository.findOne.mockResolvedValueOnce(userWithoutTech);
      userRepository.findOne.mockResolvedValueOnce(null);
      userRepository.update.mockResolvedValue({ affected: 1 });
      techRepo.create.mockReturnValue({});
      techRepo.save.mockResolvedValue({ id: 'tech-new' });

      const result = await service.update('user-1', 'admin-id', { role: UserRole.TECHNICIAN });

      expect(techRepo.save).toHaveBeenCalled();
      expect(userRepository.update).toHaveBeenCalledWith('user-1', { technicianId: 'tech-new' });
      expect(result.technicianId).toBe('tech-new');
    });

    // El perfil técnico tiene historial (schedules, tareas, logs) con FK NO ACTION:
    // borrarlo fallaba a mitad de camino y dejaba al técnico huérfano de su usuario.
    it('conserva el perfil técnico y su vínculo si el rol cambia desde TECHNICIAN', async () => {
      const techUser = { ...mockUser, role: UserRole.TECHNICIAN, technicianId: 'tech-1' };
      userRepository.findOne.mockResolvedValueOnce(techUser);
      userRepository.findOne.mockResolvedValueOnce(null);
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.update('user-1', 'admin-id', { role: UserRole.TL });

      expect(techRepo.delete).not.toHaveBeenCalled();
      expect(userRepository.update).toHaveBeenCalledWith('user-1', { role: UserRole.TL });
      // ninguna actualización desvincula el perfil técnico (la otra es el cierre de sesiones por cambio de rol)
      for (const [, patch] of userRepository.update.mock.calls) {
        expect(patch).not.toHaveProperty('technicianId');
      }
      expect(result.technicianId).toBe('tech-1');
    });

    it('reutiliza el perfil técnico existente si el rol vuelve a TECHNICIAN', async () => {
      const exTech = { ...mockUser, role: UserRole.TL, technicianId: 'tech-1' };
      userRepository.findOne.mockResolvedValueOnce(exTech);
      userRepository.findOne.mockResolvedValueOnce(null);
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.update('user-1', 'admin-id', { role: UserRole.TECHNICIAN });

      expect(techRepo.save).not.toHaveBeenCalled();
      expect(result.technicianId).toBe('tech-1');
    });

    it('no modifica perfil técnico si el rol no cambia a o desde TECHNICIAN', async () => {
      userRepository.findOne.mockResolvedValueOnce(mockUser);
      userRepository.findOne.mockResolvedValueOnce(null);
      userRepository.update.mockResolvedValue({ affected: 1 });

      await service.update('user-1', 'admin-id', { role: UserRole.ADMIN });

      expect(techRepo.create).not.toHaveBeenCalled();
      expect(techRepo.delete).not.toHaveBeenCalled();
    });
  });

  describe('cierre de sesiones', () => {
    const endedSessions = (): void => {
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user-1');
      expect(userRepository.update).toHaveBeenCalledWith('user-1', { lastLogoutAt: expect.any(Date) });
    };

    beforeEach(() => {
      userRepository.update.mockResolvedValue({ affected: 1 });
    });

    it('desactivar cierra todas sus sesiones', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);

      await service.updateStatus('user-1', 'admin-id', false);

      endedSessions();
    });

    it('activar no cierra sesiones', async () => {
      userRepository.findOne.mockResolvedValue({ ...mockUser, isActive: false });

      await service.updateStatus('user-1', 'admin-id', true);

      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('cambiar el rol cierra todas sus sesiones (el JWT lleva el rol)', async () => {
      userRepository.findOne.mockResolvedValueOnce(mockUser).mockResolvedValueOnce(null);

      await service.update('user-1', 'admin-id', { role: UserRole.ADMIN });

      endedSessions();
    });

    it('editar sin cambiar el rol no cierra sesiones', async () => {
      userRepository.findOne.mockResolvedValueOnce(mockUser).mockResolvedValueOnce(null);

      await service.update('user-1', 'admin-id', { name: 'Otro', role: UserRole.TL });

      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('resetear la contraseña cierra todas sus sesiones', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (passwordUtil.generateRandomPassword as jest.Mock).mockReturnValue('Tmp123!');

      await service.resetPassword('user-1', 'admin-id');

      endedSessions();
    });

    it('revokeSessions cierra todas sus sesiones', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);

      await service.revokeSessions('user-1');

      endedSessions();
    });

    it('revokeSessions de un usuario inexistente → NotFoundException', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.revokeSessions('nope')).rejects.toThrow(NotFoundException);
      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
    });
  });

  describe('unlock', () => {
    it('resetea failed_attempts, locked_until y lock_count y devuelve el usuario', async () => {
      const locked = { ...mockUser, failedAttempts: 4, lockedUntil: new Date(Date.now() + 60_000), lockCount: 2 };
      userRepository.findOne.mockResolvedValue(locked);
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.unlock('user-1');

      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        failedAttempts: 0,
        lockedUntil: null,
        lockCount: 0,
      });
      expect(result.lockedUntil).toBeNull();
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.unlock('nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('lockedUntil en la respuesta', () => {
    it('expone lockedUntil (ISO) si el bloqueo está vigente', async () => {
      const until = new Date(Date.now() + 60_000);
      userRepository.find.mockResolvedValue([{ ...mockUser, lockedUntil: until }]);

      const [result] = await service.findAll();

      expect(result.lockedUntil).toBe(until.toISOString());
    });

    it('devuelve lockedUntil null si el bloqueo ya venció', async () => {
      userRepository.find.mockResolvedValue([
        { ...mockUser, lockedUntil: new Date(Date.now() - 1000) },
      ]);

      const [result] = await service.findAll();

      expect(result.lockedUntil).toBeNull();
    });
  });

  describe('updateStatus', () => {
    it('actualiza isActive y devuelve el usuario actualizado', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateStatus('user-1', 'admin-id', false);

      expect(result.isActive).toBe(false);
      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        isActive: false,
      });
    });

    it('lanza ForbiddenException si el id coincide con el usuario actual', async () => {
      await expect(
        service.updateStatus('user-1', 'user-1', false),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateStatus('nonexistent', 'admin-id', false),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('resetPassword', () => {
    it('genera nueva contraseña, setea mustChangePassword y devuelve solo el texto plano', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      (passwordUtil.generateRandomPassword as jest.Mock).mockReturnValue(
        'newplain456',
      );
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed_newplain456');
      userRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.resetPassword('user-1', 'admin-id');

      expect(result).toEqual({ plainPassword: 'newplain456' });
      expect(userRepository.update).toHaveBeenCalledWith('user-1', {
        passwordHash: 'hashed_newplain456',
        mustChangePassword: true,
      });
    });

    it('lanza ForbiddenException si el id coincide con el usuario actual', async () => {
      await expect(service.resetPassword('user-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.resetPassword('nonexistent', 'admin-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    let em: { update: jest.Mock; delete: jest.Mock };

    beforeEach(() => {
      em = {
        update: jest.fn().mockResolvedValue({ affected: 1 }),
        delete: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      (repo as any).manager = {
        transaction: jest.fn((cb: (m: typeof em) => Promise<unknown>) => cb(em)),
      };
    });

    const fkViolation = () =>
      new QueryFailedError('DELETE FROM "technicians"', [], Object.assign(
        new Error('violates foreign key constraint'),
        { code: '23503' },
      ));

    it('elimina el usuario', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);

      await service.remove('user-1', 'admin-id');

      expect(em.delete).toHaveBeenCalledWith(User, 'user-1');
    });

    it('elimina el avatar del usuario si tiene uno', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        avatarPath: 'uuid.jpg',
      });
      const rmSpy = jest
        .spyOn(require('fs/promises'), 'rm')
        .mockResolvedValue(undefined);

      await service.remove('user-1', 'admin-id');

      expect(rmSpy).toHaveBeenCalledWith(
        expect.stringContaining('uuid.jpg'),
        { force: true },
      );
    });

    it('lanza ForbiddenException si el id coincide con el usuario actual', async () => {
      await expect(service.remove('user-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(userRepository.findOne).not.toHaveBeenCalled();
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.remove('nonexistent', 'admin-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('elimina el perfil técnico sin historial junto con el usuario, en una transacción', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        technicianId: 'tech-1',
      });

      await service.remove('user-1', 'admin-id');

      expect(em.update).toHaveBeenCalledWith(User, { technicianId: 'tech-1' }, { technicianId: null });
      expect(em.delete).toHaveBeenCalledWith(Technician, 'tech-1');
      expect(em.delete).toHaveBeenCalledWith(User, 'user-1');
      expect(userRepository.update).not.toHaveBeenCalled();
      expect(techRepo.delete).not.toHaveBeenCalled();
    });

    it('lanza ConflictException si el técnico tiene historial (FK) y no borra el avatar', async () => {
      userRepository.findOne.mockResolvedValue({
        ...mockUser,
        technicianId: 'tech-1',
        avatarPath: 'uuid.jpg',
      });
      em.delete.mockRejectedValueOnce(fkViolation());
      const rmSpy = jest
        .spyOn(require('fs/promises'), 'rm')
        .mockResolvedValue(undefined);

      await expect(service.remove('user-1', 'admin-id')).rejects.toThrow(ConflictException);
      expect(rmSpy).not.toHaveBeenCalled();
    });

    it('propaga otros errores de base sin convertirlos', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      em.delete.mockRejectedValueOnce(new Error('connection lost'));

      await expect(service.remove('user-1', 'admin-id')).rejects.toThrow('connection lost');
    });
  });

  describe('getMe', () => {
    it('retorna UserResponse del usuario autenticado', async () => {
      const mockUser = buildMockUser({ id: 'my-uuid', name: 'Yo', avatarPath: null });
      userRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.getMe('my-uuid');

      expect(result.id).toBe('my-uuid');
      expect(result.name).toBe('Yo');
      expect(result.avatarUrl).toBeNull();
    });

    it('lanza NotFoundException si el usuario no existe', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await expect(service.getMe('no-existe')).rejects.toThrow(NotFoundException);
    });
  });

  describe('uploadAvatar', () => {
    const mockPngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47]); // magic bytes PNG

    it('lanza BadRequestException si el tipo detectado no está en la whitelist', async () => {
      (fileType.fromBuffer as jest.Mock).mockResolvedValue({ mime: 'application/pdf', ext: 'pdf' });

      const file = { buffer: Buffer.from('fake'), originalname: 'doc.pdf' } as Express.Multer.File;

      await expect(service.uploadAvatar('uuid-1', file)).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si file-type no reconoce el archivo', async () => {
      (fileType.fromBuffer as jest.Mock).mockResolvedValue(undefined);

      const file = { buffer: Buffer.from('not-an-image'), originalname: 'x.png' } as Express.Multer.File;

      await expect(service.uploadAvatar('uuid-1', file)).rejects.toThrow(BadRequestException);
    });

    it('guarda el archivo y retorna UserResponse con avatarUrl actualizado', async () => {
      (fileType.fromBuffer as jest.Mock).mockResolvedValue({ mime: 'image/png', ext: 'png' });

      const mockUser = buildMockUser({ id: 'uuid-1', avatarPath: null });
      jest.spyOn(repo, 'findOne').mockResolvedValue(mockUser);
      jest.spyOn(repo, 'update').mockResolvedValue({ affected: 1 } as any);

      jest.spyOn(require('fs/promises'), 'mkdir').mockResolvedValue(undefined);
      jest.spyOn(require('fs/promises'), 'writeFile').mockResolvedValue(undefined);
      jest.spyOn(require('fs/promises'), 'rm').mockResolvedValue(undefined);

      const file = { buffer: mockPngBuffer, originalname: 'photo.png' } as Express.Multer.File;

      const result = await service.uploadAvatar('uuid-1', file);

      expect(result.avatarUrl).toMatch(/^\/avatars\/.+\.png$/);
      expect(repo.update).toHaveBeenCalledWith('uuid-1', expect.objectContaining({ avatarPath: expect.stringMatching(/\.png$/) }));
    });

    it('elimina el avatar anterior antes de guardar el nuevo', async () => {
      (fileType.fromBuffer as jest.Mock).mockResolvedValue({ mime: 'image/jpeg', ext: 'jpg' });

      const mockUser = buildMockUser({ id: 'uuid-1', avatarPath: 'old-uuid.jpg' });
      jest.spyOn(repo, 'findOne').mockResolvedValue(mockUser);
      jest.spyOn(repo, 'update').mockResolvedValue({ affected: 1 } as any);

      const rmSpy = jest.spyOn(require('fs/promises'), 'rm').mockResolvedValue(undefined);
      jest.spyOn(require('fs/promises'), 'mkdir').mockResolvedValue(undefined);
      jest.spyOn(require('fs/promises'), 'writeFile').mockResolvedValue(undefined);

      const file = { buffer: Buffer.from('jpg-data'), originalname: 'new.jpg' } as Express.Multer.File;
      await service.uploadAvatar('uuid-1', file);

      expect(rmSpy).toHaveBeenCalledWith(expect.stringContaining('old-uuid.jpg'), { force: true });
    });
  });

});

function buildMockUser(overrides: Partial<User> = {}): User {
  return {
    id: 'uuid-1',
    name: 'Test User',
    email: 'test@test.com',
    passwordHash: 'hash',
    role: UserRole.ADMIN,
    mustChangePassword: false,
    isActive: true,
    technicianId: null,
    avatarPath: null,
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
    lastLogoutAt: null,
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    createdAt: new Date(),
    technician: null,
    ...overrides,
  } as User;
}


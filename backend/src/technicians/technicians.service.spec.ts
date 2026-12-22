import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull, Not } from 'typeorm';
import { Technician } from './technician.entity';
import { TechniciansService } from './technicians.service';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role.enum';

describe('TechniciansService', () => {
  let service: TechniciansService;
  let userRepository: {
    findOne: jest.Mock;
    find: jest.Mock;
    update: jest.Mock;
  };

  const mockTechnician: Technician = {
    id: 'tech-1',
    user: {} as Technician['user'],
    createdAt: new Date('2026-01-01'),
  };

  const mockUser: User = {
    id: 'user-1',
    name: 'Valen López',
    email: 'valen@ondra.com',
    passwordHash: 'hashed',
    role: UserRole.TECHNICIAN,
    mustChangePassword: false,
    lastLogoutAt: null,
    isActive: true,
    technicianId: null,
    technician: null,
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
    odooUserId: null,
    odooSyncedAt: null,
    odooEmployeeId: null,
    avatarPath: null,
    createdAt: new Date('2026-01-01'),
  };

  beforeEach(async () => {
    userRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      update: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        TechniciansService,
        { provide: getRepositoryToken(User), useValue: userRepository },
      ],
    }).compile();

    service = module.get(TechniciansService);
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('retorna todos los usuarios con perfil técnico sin passwordHash ni technician', async () => {
      const userWithTech = {
        ...mockUser,
        technicianId: 'tech-1',
        technician: mockTechnician,
      };
      userRepository.find.mockResolvedValue([userWithTech]);

      const result = await service.findAll();

      expect(userRepository.find).toHaveBeenCalledWith({
        where: { technicianId: Not(IsNull()) },
        relations: { technician: true },
        order: { name: 'ASC' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tech-1');
      expect(result[0].createdAt).toEqual(mockTechnician.createdAt);
      expect(result[0].user.id).toBe('user-1');
      expect(result[0].user).not.toHaveProperty('passwordHash');
      expect(result[0].user).not.toHaveProperty('technicianId');
      expect(result[0].user).not.toHaveProperty('technician');
    });

    it('incluye avatarUrl en el user del response', async () => {
      const mockUserWithAvatar = {
        ...mockUser,
        technicianId: 'tech-1',
        technician: mockTechnician,
        avatarPath: 'photo.jpg',
      };
      userRepository.find.mockResolvedValue([mockUserWithAvatar]);

      const [result] = await service.findAll();

      expect(result.user.avatarUrl).toBe('/avatars/photo.jpg');
      expect((result.user as any).avatarPath).toBeUndefined();
    });

    it('retorna avatarUrl null cuando avatarPath es null', async () => {
      const mockUserNoAvatar = {
        ...mockUser,
        technicianId: 'tech-1',
        technician: mockTechnician,
        avatarPath: null,
        failedAttempts: 0,
        lockedUntil: null,
        lockCount: 0,
      };
      userRepository.find.mockResolvedValue([mockUserNoAvatar]);

      const [result] = await service.findAll();

      expect(result.user.avatarUrl).toBeNull();
    });
  });
});

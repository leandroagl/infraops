import { Test } from '@nestjs/testing';
import { UserRole } from '../users/user-role.enum';
import { TechniciansController } from './technicians.controller';
import { TechniciansService } from './technicians.service';

describe('TechniciansController', () => {
  let controller: TechniciansController;
  let techniciansService: {
    findAll: jest.Mock;
  };

  const mockResult = {
    id: 'tech-1',
    createdAt: new Date('2026-01-01'),
    user: {
      id: 'user-1',
      name: 'Valen López',
      email: 'valen@ondra.com',
      role: UserRole.TECHNICIAN,
      isActive: true,
      mustChangePassword: false,
      createdAt: new Date('2026-01-01'),
    },
  };

  beforeEach(async () => {
    techniciansService = {
      findAll: jest.fn(),
    };

    const module = await Test.createTestingModule({
      controllers: [TechniciansController],
      providers: [
        { provide: TechniciansService, useValue: techniciansService },
      ],
    }).compile();

    controller = module.get(TechniciansController);
  });

  describe('findAll', () => {
    it('llama a techniciansService.findAll y devuelve el resultado', async () => {
      techniciansService.findAll.mockResolvedValue([mockResult]);

      const result = await controller.findAll();

      expect(techniciansService.findAll).toHaveBeenCalled();
      expect(result).toEqual([mockResult]);
    });
  });
});

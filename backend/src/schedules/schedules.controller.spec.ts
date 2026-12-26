import { BadRequestException } from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import { Test, TestingModule } from '@nestjs/testing';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

const mockService = {
  findAll: jest.fn().mockResolvedValue([]),
  upsert: jest.fn().mockResolvedValue({}),
  getRotationConfig: jest.fn().mockResolvedValue({}),
  saveRotationConfig: jest.fn().mockResolvedValue({}),
  previewRotation: jest.fn().mockResolvedValue({ technicians: [] }),
  getMonthlyPreview: jest.fn().mockResolvedValue({}),
  startGeneration: jest.fn().mockReturnValue({ running: true }),
  getGenerationStatus: jest.fn().mockReturnValue(null),
  getVeeamGaps: jest.fn().mockResolvedValue({ clients: [], unreadable: 0 }),
};

describe('SchedulesController', () => {
  let controller: SchedulesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SchedulesController],
      providers: [{ provide: SchedulesService, useValue: mockService }],
    }).compile();
    controller = module.get<SchedulesController>(SchedulesController);
    jest.clearAllMocks();
  });

  it('findAll calls service.findAll', async () => {
    await controller.findAll();
    expect(mockService.findAll).toHaveBeenCalledTimes(1);
  });

  it('upsert calls service.upsert with clientId and dto', async () => {
    const dto = { scheduleGroup: null, technicianId: null };
    await controller.upsert('abc-uuid', dto);
    expect(mockService.upsert).toHaveBeenCalledWith('abc-uuid', dto);
  });

  it('getRotationConfig calls service.getRotationConfig', async () => {
    await controller.getRotationConfig();
    expect(mockService.getRotationConfig).toHaveBeenCalledTimes(1);
  });

  it('saveRotationConfig calls service.saveRotationConfig', async () => {
    const dto = { isActive: true, frequency: 'EVERY_GENERATION' as any };
    await controller.saveRotationConfig(dto);
    expect(mockService.saveRotationConfig).toHaveBeenCalledWith(dto);
  });

  it('generateMonth arranca la generación en segundo plano a nombre del usuario', () => {
    expect(controller.generateMonth({ year: 2026, month: 8 }, { sub: 'user-1' } as JwtPayload)).toEqual({ running: true });
    expect(mockService.startGeneration).toHaveBeenCalledWith(2026, 8, 'user-1');
  });

  it('getGenerationStatus envuelve el estado (null no es un body JSON válido para el front)', () => {
    expect(controller.getGenerationStatus()).toEqual({ status: null });
  });

  it('getVeeamGaps valida el mes igual que el preview', async () => {
    await controller.getVeeamGaps('8');
    expect(mockService.getVeeamGaps).toHaveBeenCalledWith(8);
    expect(() => controller.getVeeamGaps('13')).toThrow(BadRequestException);
  });

  it('getMonthlyPreview calls service.getMonthlyPreview with parsed ints', async () => {
    await controller.getMonthlyPreview('2026', '8');
    expect(mockService.getMonthlyPreview).toHaveBeenCalledWith(2026, 8);
  });

  it('getMonthlyPreview rechaza año/mes inválidos sin llamar al service (sin mes, el filtro de grupo se perdía)', () => {
    mockService.getMonthlyPreview.mockClear();
    for (const [year, month] of [['2026', 'x'], ['2026', '0'], ['2026', '13'], ['abc', '8'], ['2026', '8.5']]) {
      expect(() => controller.getMonthlyPreview(year, month)).toThrow(BadRequestException);
    }
    expect(mockService.getMonthlyPreview).not.toHaveBeenCalled();
  });
});

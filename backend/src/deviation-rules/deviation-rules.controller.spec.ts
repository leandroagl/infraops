import { Test, TestingModule } from '@nestjs/testing';
import { TaskType } from '../tasks/task-type.enum';
import { UserRole } from '../users/user-role.enum';
import { DeviationRulesController } from './deviation-rules.controller';
import { DeviationRulesService } from './deviation-rules.service';

describe('DeviationRulesController', () => {
  let controller: DeviationRulesController;
  const service = {
    getAvailableSignals: jest.fn(),
    getCatalog: jest.fn(),
    upsertRule: jest.fn(),
    updateTypeTags: jest.fn(),
    createOverride: jest.fn(),
    updateOverride: jest.fn(),
    removeOverride: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DeviationRulesController],
      providers: [{ provide: DeviationRulesService, useValue: service }],
    }).compile();

    controller = module.get(DeviationRulesController);
    jest.clearAllMocks();
  });

  it('GET /deviation-rules/signals delega en el service', () => {
    service.getAvailableSignals.mockReturnValue([
      { taskType: TaskType.QNAP_MAINTENANCE, key: 'maxUsedSpacePct', label: '...', valueType: 'number' },
    ]);
    expect(controller.getAvailableSignals()).toHaveLength(1);
  });

  it('GET catalog delega', async () => {
    service.getCatalog.mockResolvedValue([]);
    expect(await controller.getCatalog()).toEqual([]);
  });

  it('PUT :taskType/:signalKey delega', async () => {
    await controller.upsertRule(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { enabled: true });
    expect(service.upsertRule).toHaveBeenCalledWith(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', { enabled: true });
  });

  it('PUT types/:taskType/tags delega', async () => {
    await controller.updateTypeTags(TaskType.QNAP_MAINTENANCE, { tagIds: [1] });
    expect(service.updateTypeTags).toHaveBeenCalledWith(TaskType.QNAP_MAINTENANCE, [1]);
  });

  it('POST overrides delega', async () => {
    const dto = { clientId: 'c1', enabled: true };
    await controller.createOverride(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', dto);
    expect(service.createOverride).toHaveBeenCalledWith(TaskType.QNAP_MAINTENANCE, 'maxUsedSpacePct', dto);
  });

  it('PATCH y DELETE overrides/:id delegan', async () => {
    await controller.updateOverride('ov-1', { enabled: false });
    expect(service.updateOverride).toHaveBeenCalledWith('ov-1', { enabled: false });
    await controller.removeOverride('ov-1');
    expect(service.removeOverride).toHaveBeenCalledWith('ov-1');
  });

  it('exige rol ADMIN en toda la clase', () => {
    const roles = Reflect.getMetadata('roles', DeviationRulesController);
    expect(roles).toEqual([UserRole.ADMIN]);
  });
});

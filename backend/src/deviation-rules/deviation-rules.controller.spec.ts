import { Test, TestingModule } from '@nestjs/testing';
import { TaskType } from '../tasks/task-type.enum';
import { DeviationRulesController } from './deviation-rules.controller';
import { DeviationRulesService } from './deviation-rules.service';

describe('DeviationRulesController', () => {
  let controller: DeviationRulesController;
  const service = {
    getAvailableSignals: jest.fn(),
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
});

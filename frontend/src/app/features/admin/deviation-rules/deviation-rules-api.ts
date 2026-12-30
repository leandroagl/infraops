import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { TaskType } from '../../../core/models/task.models';
import { SignalRulesApi } from '../signal-rules/signal-rules.models';

/** Adapta DeviationRulesService (por tipo de tarea) a la API genérica de señales. */
export function deviationRulesApi(svc: DeviationRulesService, taskType: TaskType): SignalRulesApi {
  return {
    upsertRule: (key, payload) => svc.upsertRule(taskType, key, payload),
    createOverride: (key, payload) => svc.createOverride(taskType, key, payload),
    updateOverride: (id, payload) => svc.updateOverride(id, payload),
    removeOverride: id => svc.removeOverride(id),
  };
}

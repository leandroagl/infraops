import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { countsForKpis } from '../../monitoring/monitoring-view.utils';

export interface ClientAttention {
  crit: number;
  pending: number;
  /** Tareas y Monitoreo leídos por completo: sin esto, cero no significa "al día". */
  complete: boolean;
}

/** Tareas del ciclo mensual: los vencimientos no son mantenimientos y ya se ven como ticket. */
export function cycleTasks(tasks: Task[]): Task[] {
  return tasks.filter(t => t.type !== 'EXPIRATION_CONTROL');
}

/** `tasks` null = cargando o falló. `monitoringReady` false = alguna fuente cargando o con error. */
export function buildAttention(
  clientId: string, tasks: Task[] | null, items: MonitoringItem[], monitoringReady: boolean,
): ClientAttention {
  return {
    crit: items.filter(i => i.clientId === clientId && i.severity === 'CRIT' && countsForKpis(i)).length,
    pending: cycleTasks(tasks ?? [])
      .filter(t => t.clientId === clientId && (t.status === 'PENDING' || t.status === 'IN_PROGRESS')).length,
    complete: tasks !== null && monitoringReady,
  };
}

import { MaintenancePayload } from '../maintenance-logs/log-item.interface';
import { TaskStatus } from '../tasks/task-status.enum';
import { TaskType } from '../tasks/task-type.enum';
import { Task } from '../tasks/task.entity';
import { SheetDoc, SheetTask, SheetUnchecked, TeamSheetBody } from './team-sheet.types';

export interface TeamSheetInput {
  tasks: Task[];
  /** Log de cada tarea, por id. */
  payloads: Map<string, MaintenancePayload>;
  reasons: Map<string, { docGapReason: string | null; notDoneReason: string | null }>;
  deviationTickets: number;
}

/** Tipos de tarea que controlan la ficha de InfraDoc. */
const DOC_TYPES: TaskType[] = [
  TaskType.SERVER_HOST_MAINTENANCE,
  TaskType.ROUTER_MAINTENANCE,
  TaskType.QNAP_MAINTENANCE,
  TaskType.UPS_CONTROL,
  TaskType.VEEAM_BACKUP,
];
const CLOSED: TaskStatus[] = [TaskStatus.DONE, TaskStatus.ESCALATED];

const byClient = (a: SheetTask, b: SheetTask): number => a.clientName.localeCompare(b.clientName, 'es');

const toSheetTask = (task: Task): SheetTask => ({
  taskId: task.id,
  clientId: task.clientId,
  clientName: task.client?.name ?? '',
  type: task.type,
  expirationType: task.expirationType ?? null,
});

/** Equipos que el técnico marcó como "No se pudo controlar". */
function uncheckedOf(payload: MaintenancePayload | undefined): { equipment: string; reason: string | null }[] {
  if (payload?.type !== 'WINDOWS_DOMAIN_MAINTENANCE' && payload?.type !== 'SERVER_HOST_MAINTENANCE') return [];
  const servers = payload.type === 'WINDOWS_DOMAIN_MAINTENANCE' ? payload.windows?.servers : payload.windowsHosts;
  const bmc = payload.type === 'SERVER_HOST_MAINTENANCE' ? payload.bmc : undefined;
  return [
    ...(servers ?? []).filter((s) => s.notChecked).map((s) => ({ equipment: s.serverName, reason: s.notCheckedReason || null })),
    ...(bmc ?? []).filter((b) => b.notChecked).map((b) => ({ equipment: `BMC de ${b.hostName}`, reason: b.notCheckedReason || null })),
  ];
}

/** Reglas de la ficha mensual: ver docs/superpowers/specs/2026-12-29-equipo-ficha-tecnico-design.md */
export function buildTeamSheet({ tasks, payloads, reasons, deviationTickets }: TeamSheetInput): TeamSheetBody {
  const closed = tasks.filter((t) => CLOSED.includes(t.status));
  const notDoneTasks = tasks.filter((t) => t.status === TaskStatus.NOT_DONE);
  const docTasks = closed.filter((t) => t.docGapCount != null);

  const docs = docTasks
    .map((task): SheetDoc => {
      const start = task.docGapStart ?? null;
      const pending = task.docGapCount ?? 0;
      return {
        ...toSheetTask(task),
        start,
        pending,
        // El máximo cubre un equipo que apareció durante el mes.
        completed: start === null ? null : Math.max(start, pending) - pending,
        reason: reasons.get(task.id)?.docGapReason ?? null,
        docCheck: pending > 0 ? ((payloads.get(task.id) as { docCheck?: unknown } | undefined)?.docCheck ?? null) : null,
      };
    })
    .sort(byClient);
  const notDocumented = docs.filter((d) => d.pending > 0);
  const documented = docs.filter((d) => d.pending === 0 && (d.start ?? 0) > 0);

  const unchecked = closed
    .flatMap((task): SheetUnchecked[] => uncheckedOf(payloads.get(task.id)).map((u) => ({ ...toSheetTask(task), ...u })))
    .sort(byClient);
  const notDone = notDoneTasks
    .map((task) => ({ ...toSheetTask(task), reason: reasons.get(task.id)?.notDoneReason ?? null }))
    .sort(byClient);

  return {
    summary: {
      docControls: docs.length,
      had: notDocumented.length + documented.length,
      documented: documented.length,
      notDocumented: notDocumented.length,
      pendingItems: notDocumented.reduce((sum, d) => sum + d.pending, 0),
      unknownStart: docs.filter((d) => d.start === null && d.pending === 0).length,
      unverified: closed.filter((t) => t.docGapCount == null && DOC_TYPES.includes(t.type)).length,
      total: tasks.length,
      closed: closed.length,
      notDone: notDone.length,
      open: tasks.length - closed.length - notDone.length,
      unchecked: unchecked.length,
      deviationTickets,
    },
    notDocumented,
    documented,
    unchecked,
    notDone,
  };
}

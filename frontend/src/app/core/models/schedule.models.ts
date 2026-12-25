import { TaskType } from './task.models';

export type ScheduleGroup = 'BIMONTHLY_ODD' | 'BIMONTHLY_EVEN' | null;
export type RotationFrequency = 'EVERY_GENERATION' | 'EVERY_TWO_GENERATIONS';

export interface ClientSchedule {
  id: string;
  clientId: string;
  client: { id: string; name: string };
  scheduleGroup: ScheduleGroup;
  technicianId: string | null;
  technician: { id: string; user: { name: string } } | null;
  isActive: boolean;
}

export interface RotationConfig {
  id: string;
  isActive: boolean;
  frequency: RotationFrequency;
  generationsSinceLastRotation: number;
}

export interface MonthlyPreviewClient {
  clientId: string;
  clientName: string;
  technicianId: string | null;
  technicianName: string | null;
}

export interface TaskStats {
  total: number;
  done: number;
  notDone: number;
  clientsWithTasks: number;
}

export interface MonthlyPreview {
  year: number;
  month: number;
  group: 'BIMONTHLY_ODD' | 'BIMONTHLY_EVEN';
  clients: MonthlyPreviewClient[];
  clientsWithoutTechnician: number;
  wasGenerated: boolean;
  taskStats: TaskStats | null;
  taskTypesWithoutTags: TaskType[];
}

/** Tarea del ciclo que no se pudo crear y hay que corregir. taskType null = todo el cliente. */
export interface GenerationIssue {
  clientId: string;
  clientName: string;
  taskType: TaskType | null;
  error: string;
}

/** Avance y resultado de la generación (corre en segundo plano en el backend). */
export interface GenerationStatus {
  year: number;
  month: number;
  running: boolean;
  total: number;
  processed: number;
  tasksCreated: number;
  alreadyExisting: number;
  notApplicable: number;
  issues: GenerationIssue[];
  error: string | null;
  finishedAt: string | null;
}

/** Clientes del mes con NAS y sin Veeam cargado en Admin → Backups. */
export interface VeeamGaps {
  clients: { clientId: string; clientName: string }[];
  unreadable: number;
}

export interface RotationPreview {
  technicians: Array<{
    technicianId: string;
    name: string;
    clientCount: number;
    clients: string[];
  }>;
}


import { TaskType } from '../tasks/task-type.enum';

export interface TeamTechnician {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface SheetTask {
  taskId: string;
  clientId: string;
  clientName: string;
  type: TaskType;
  expirationType: string | null;
}

export interface SheetDoc extends SheetTask {
  /** Faltantes al empezar; null = sin dato. */
  start: number | null;
  /** Faltantes al cerrar. */
  pending: number;
  /** Datos completados durante el control; null = no se sabe. */
  completed: number | null;
  reason: string | null;
  /** docCheck del log para el detalle por equipo; null en las documentadas. */
  docCheck: unknown;
}

export interface SheetUnchecked extends SheetTask {
  equipment: string;
  reason: string | null;
}

export interface SheetNotDone extends SheetTask {
  reason: string | null;
}

export interface TeamSheetSummary {
  /** Controles cerrados con la ficha de InfraDoc revisada. */
  docControls: number;
  had: number;
  documented: number;
  notDocumented: number;
  pendingItems: number;
  /** Cerrados sin faltantes, pero sin saber si había al empezar. */
  unknownStart: number;
  /** Tipos con ficha cerrados sin poder leer InfraDoc. */
  unverified: number;
  total: number;
  closed: number;
  notDone: number;
  open: number;
  unchecked: number;
  deviationTickets: number;
}

export interface TeamSheetBody {
  summary: TeamSheetSummary;
  notDocumented: SheetDoc[];
  documented: SheetDoc[];
  unchecked: SheetUnchecked[];
  notDone: SheetNotDone[];
}

export interface TeamSheet extends TeamSheetBody {
  technician: TeamTechnician;
  year: number;
  month: number;
}

import { TaskType } from './task.models';

// Contrato de GET /team/technicians y /team/technicians/:id/sheet (backend/src/team/team-sheet.types.ts).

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
  pending: number;
  /** Datos completados durante el control; null = no se sabe. */
  completed: number | null;
  reason: string | null;
  docCheck: unknown;
}

export interface SheetUnchecked extends SheetTask { equipment: string; reason: string | null }
export interface SheetNotDone extends SheetTask { reason: string | null }

export interface TeamSheetSummary {
  docControls: number;
  had: number;
  documented: number;
  notDocumented: number;
  pendingItems: number;
  unknownStart: number;
  unverified: number;
  total: number;
  closed: number;
  notDone: number;
  open: number;
  unchecked: number;
  deviationTickets: number;
}

export interface TeamSheet {
  technician: TeamTechnician;
  year: number;
  month: number;
  summary: TeamSheetSummary;
  notDocumented: SheetDoc[];
  documented: SheetDoc[];
  unchecked: SheetUnchecked[];
  notDone: SheetNotDone[];
}

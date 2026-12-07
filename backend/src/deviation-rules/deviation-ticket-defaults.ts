import { TaskType } from '../tasks/task-type.enum';

export const DEFAULT_DEVIATION_TICKET_TITLE = '[{tipo}] {cliente}: {señal} ({valor})';
export const DEFAULT_DEVIATION_TICKET_DESCRIPTION = 'Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).';

/** Etiqueta corta del tipo de tarea para la variable {tipo}. */
export const DEVIATION_TASK_TYPE_LABELS: Partial<Record<TaskType, string>> = {
  [TaskType.QNAP_MAINTENANCE]: 'QNAP',
  [TaskType.VEEAM_BACKUP]: 'Veeam',
  [TaskType.WINDOWS_DOMAIN_MAINTENANCE]: 'Windows',
  [TaskType.UPS_CONTROL]: 'UPS',
  [TaskType.AV_CONTROL]: 'Antivirus',
};

export type DeviationTemplateVars = Record<'cliente' | 'tipo' | 'señal' | 'valor' | 'umbral', string>;

/** Reemplaza {variable} por su valor; las llaves que no son variables conocidas quedan como están. */
export function renderDeviationTemplate(template: string, vars: DeviationTemplateVars): string {
  return template.replace(/\{([^{}]+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? vars[name as keyof DeviationTemplateVars] : match,
  );
}

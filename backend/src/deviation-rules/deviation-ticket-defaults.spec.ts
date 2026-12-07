import { TaskType } from '../tasks/task-type.enum';
import {
  DEFAULT_DEVIATION_TICKET_DESCRIPTION,
  DEFAULT_DEVIATION_TICKET_TITLE,
  DEVIATION_TASK_TYPE_LABELS,
  renderDeviationTemplate,
} from './deviation-ticket-defaults';

describe('deviation ticket defaults', () => {
  const vars = { cliente: 'ACME', tipo: 'QNAP', 'señal': 'Espacio', valor: '93', umbral: '90' };

  it('los defaults son los del spec', () => {
    expect(DEFAULT_DEVIATION_TICKET_TITLE).toBe('[{tipo}] {cliente}: {señal} ({valor})');
    expect(DEFAULT_DEVIATION_TICKET_DESCRIPTION).toBe('Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).');
  });

  it('renderDeviationTemplate reemplaza todas las variables', () => {
    expect(renderDeviationTemplate(DEFAULT_DEVIATION_TICKET_TITLE, vars)).toBe('[QNAP] ACME: Espacio (93)');
  });

  it('reemplaza ocurrencias repetidas y deja intactas llaves desconocidas', () => {
    expect(renderDeviationTemplate('{cliente} {cliente} {otra} {umbral}', vars)).toBe('ACME ACME {otra} 90');
  });

  it('tiene etiqueta para cada tipo con señales', () => {
    for (const t of [TaskType.QNAP_MAINTENANCE, TaskType.VEEAM_BACKUP, TaskType.WINDOWS_DOMAIN_MAINTENANCE, TaskType.UPS_CONTROL, TaskType.AV_CONTROL]) {
      expect(DEVIATION_TASK_TYPE_LABELS[t]).toBeTruthy();
    }
  });
});

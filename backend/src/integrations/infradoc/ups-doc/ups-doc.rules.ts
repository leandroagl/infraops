import { UPS_DOC_FIELDS, UpsDocBase, UpsDocField, UpsDocWarning } from './ups-doc.types';

export function computeUpsMissing(doc: UpsDocBase): UpsDocField[] {
  return UPS_DOC_FIELDS.filter((f) => doc[f] === null || doc[f] === '');
}

/** `today` en formato YYYY-MM-DD. Fechas que no empiezan en ISO se ignoran (sin aviso). */
export function upsWarnings(batteryReplace: string | null, today: string): UpsDocWarning[] {
  if (!batteryReplace || !/^\d{4}-\d{2}-\d{2}/.test(batteryReplace)) return [];
  return batteryReplace.slice(0, 10) <= today ? ['BATTERY_REPLACE_DUE'] : [];
}

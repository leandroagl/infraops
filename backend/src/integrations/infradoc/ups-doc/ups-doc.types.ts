// Campos del mínimo documentable de una UPS. El orden es el que se muestra y el de `missing`.
export const UPS_DOC_FIELDS = [
  'make', 'model', 'serial', 'purchaseDate',
  'va', 'watts', 'outlets',
  'batteryInstalled', 'batteryReplace',
  'ip', 'mac',
] as const;
export type UpsDocField = (typeof UPS_DOC_FIELDS)[number];

/** Fecha de reemplazo de batería cargada y ya cumplida. No cuenta como faltante. */
export type UpsDocWarning = 'BATTERY_REPLACE_DUE';

export interface UpsDocBase {
  make: string | null;
  model: string | null;
  serial: string | null;
  purchaseDate: string | null;
  /** Capacidad (VA). */
  va: number | null;
  /** Output (W). */
  watts: number | null;
  outlets: number | null;
  batteryInstalled: string | null;
  batteryReplace: string | null;
  ip: string | null;
  mac: string | null;
}

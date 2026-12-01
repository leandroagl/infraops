import { UpsControlPayload, UpsUnitEntry } from '../log-item.interface';

function unitsOf(payload: UpsControlPayload): UpsUnitEntry[] {
  return Array.isArray(payload.units) ? payload.units : [];
}

// Recolecta los valores no-null de un campo entre las unidades. Si ninguna unidad
// trae el dato, devuelve null: el evaluador no evalúa la regla (patrón av.signals).
function anyOf<T>(
  payload: UpsControlPayload,
  pick: (unit: UpsUnitEntry) => T | null | undefined,
  match: (value: T) => boolean,
): boolean | null {
  const values = unitsOf(payload)
    .map(pick)
    .filter((v): v is T => v !== null && v !== undefined);
  return values.length === 0 ? null : values.some(match);
}

export function anyBatteryToReplace(payload: UpsControlPayload): boolean | null {
  return anyOf(payload, (u) => u.batteryState, (v) => v === 'replace');
}

export function anyAlarmPresent(payload: UpsControlPayload): boolean | null {
  return anyOf(payload, (u) => u.alarmsPresent, (v) => v === true);
}

export function anyUpsOverloaded(payload: UpsControlPayload): boolean | null {
  return anyOf(payload, (u) => u.loadState, (v) => v === 'overloaded');
}

// 'not_managed' es un dato cargado (UPS sin red), pero nunca cuenta como caída.
export function anyUpsCommDown(payload: UpsControlPayload): boolean | null {
  return anyOf(payload, (u) => u.commState, (v) => v === 'down');
}

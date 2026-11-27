import { AvControlPayload, AvLicenseEntry } from '../log-item.interface';

// El payload es jsonb sin validación estructural: un conteo solo vale si es un
// entero >= 0. Cualquier otra cosa se trata como "no cargado".
function validCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function licensesOf(payload: AvControlPayload): AvLicenseEntry[] {
  return Array.isArray(payload.licenses) ? payload.licenses : [];
}

function usagePct(entry: AvLicenseEntry): number | null {
  const seats = validCount(entry.seats);
  const devices = validCount(entry.devicesInConsole);
  if (!seats || devices === null) return null;
  return Math.round((devices / seats) * 1000) / 10;
}

function usages(payload: AvControlPayload): number[] {
  return licensesOf(payload)
    .map(usagePct)
    .filter((pct): pct is number => pct !== null);
}

// null si ninguna licencia tiene el dato: el evaluador no evalúa la regla.
function sumOf(payload: AvControlPayload, field: keyof AvLicenseEntry): number | null {
  const values = licensesOf(payload)
    .map((entry) => validCount(entry[field]))
    .filter((v): v is number => v !== null);
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0);
}

export function maxLicenseUsagePct(payload: AvControlPayload): number | null {
  const values = usages(payload);
  return values.length === 0 ? null : Math.max(...values);
}

export function minLicenseUsagePct(payload: AvControlPayload): number | null {
  const values = usages(payload);
  return values.length === 0 ? null : Math.min(...values);
}

export function totalOfflineDevices(payload: AvControlPayload): number | null {
  return sumOf(payload, 'offlineDevices');
}

export function totalOutdatedDevices(payload: AvControlPayload): number | null {
  return sumOf(payload, 'outdatedDevices');
}

export function totalActiveDetections(payload: AvControlPayload): number | null {
  return sumOf(payload, 'activeDetections');
}

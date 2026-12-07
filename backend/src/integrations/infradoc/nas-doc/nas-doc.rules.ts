import { parsePort } from '../server-doc/server-doc.rules';
import { NAS_DOC_FIELDS, NAS_PORTS, NasDocBase, NasDocError, NasDocField, NasDocWarning } from './nas-doc.types';

/** Specs numéricos de InfraDoc: llegan como string y a veces con coma decimal ("10,9"). */
export function parsePositiveNumber(v: unknown): number | null {
  if (typeof v === 'number') return v > 0 ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Cantidad de discos desde el texto libre de InfraDoc: un número solo ("4") o grupos "N x tamaño"
 * unidos con "+" ("2 x 1.8 TB + 2x4TB" → 4). Si alguna parte no se interpreta, null (carga manual).
 */
export function parseDriveCount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  if (/^\s*\d+\s*$/.test(v)) return parsePositiveNumber(v);
  let total = 0;
  for (const part of v.split('+')) {
    const m = /^\s*(\d+)\s*[x×]/i.exec(part);
    if (!m || Number(m[1]) <= 0) return null;
    total += Number(m[1]);
  }
  return total;
}

/** Mismo criterio que infrastructure.service: tipo NAS, o marca QNAP (cargas legadas como Server/Other). */
export function isNasAsset(a: { asset_type: string; asset_make: string | null }): boolean {
  return (a.asset_type ?? '').trim().toLowerCase() === 'nas' || (a.asset_make ?? '').trim().toLowerCase() === 'qnap';
}

export function computeNasMissing(doc: NasDocBase): NasDocField[] {
  const present: Record<NasDocField, boolean> = {
    make: !!doc.make,
    model: !!doc.model,
    serial: !!doc.serial,
    os: !!doc.os,
    purchaseDate: !!doc.purchaseDate,
    driveBays: doc.driveBays !== null,
    drives: doc.drives !== null,
    usableTb: doc.usableTb !== null,
    raid: !!doc.raid,
    ports: doc.ports !== null,
    ip: !!doc.ip,
    mac: !!doc.mac,
    network: !!doc.networkName,
    url: !!doc.url,
  };
  return NAS_DOC_FIELDS.filter((f) => !present[f]);
}

export function nasErrors(doc: { driveBays: number | null; drives: number | null }): NasDocError[] {
  return doc.driveBays !== null && doc.drives !== null && doc.drives > doc.driveBays ? ['DRIVES_EXCEED_BAYS'] : [];
}

export function nasWarnings(url: string | null): NasDocWarning[] {
  if (!url?.trim()) return [];
  const port = parsePort(url);
  return port !== null && port >= NAS_PORTS.min && port <= NAS_PORTS.max ? [] : ['URL_PORT_CONVENTION'];
}

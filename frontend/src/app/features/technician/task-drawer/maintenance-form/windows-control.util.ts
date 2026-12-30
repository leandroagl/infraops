import { InfraAsset } from '../../../../core/models/infradoc.models';
import { DcHealthSnapshot, WindowsServerEntry } from '../../../../core/models/maintenance-log.models';

/** Valor de los campos de control de un equipo; null = sin controlar. */
export interface WindowsControlValue {
  updates: WindowsServerEntry['updates'];
  restartScript: WindowsServerEntry['restartScript'];
  notChecked: boolean;
  notCheckedReason: string;
}

export function emptyControlValue(): WindowsControlValue {
  return { updates: null, restartScript: null, notChecked: false, notCheckedReason: '' };
}

/** "No se pudo controlar" descarta los valores cargados y guarda solo el motivo. */
export function toWindowsEntry(asset: InfraAsset, value: WindowsControlValue): WindowsServerEntry {
  return {
    serverId: asset.assetId,
    serverName: asset.name,
    updates: value.notChecked ? null : value.updates,
    restartScript: value.notChecked ? null : value.restartScript,
    ...(value.notChecked ? { notChecked: true, notCheckedReason: (value.notCheckedReason ?? '').trim() } : {}),
  };
}

export function toControlValue(entry: WindowsServerEntry): WindowsControlValue {
  return {
    updates: entry.updates ?? null,
    restartScript: entry.restartScript ?? null,
    notChecked: entry.notChecked ?? false,
    notCheckedReason: entry.notCheckedReason ?? '',
  };
}

/** Chequeos que usan los desvíos: el script siempre los informa (null = no aplica o no se pudo medir). */
const REQUIRED_CHECKS = ['repl_healthy', 'dns_test_pass', 'sysvol_state_ok'] as const;

/** Lee el JSON pegado de Get-DCHealthSnapshot.ps1. Vacío no es error: todavía no se cargó. */
export function parseDcSnapshot(raw: string): { snapshot: DcHealthSnapshot | null; error: string | null } {
  // PowerShell puede anteponer un BOM al guardar en archivo.
  const text = (raw ?? '').replace(/^\uFEFF/, '').trim();
  if (!text) return { snapshot: null, error: null };

  let parsed: Partial<DcHealthSnapshot> | null;
  try {
    parsed = JSON.parse(text) as Partial<DcHealthSnapshot> | null;
  } catch {
    return { snapshot: null, error: 'JSON inválido' };
  }
  if (parsed?.is_dc === false) {
    return { snapshot: null, error: 'Este equipo no es un controlador de dominio' };
  }
  if (parsed?.is_dc !== true) return { snapshot: null, error: 'JSON inválido' };
  const checks = parsed;
  if (REQUIRED_CHECKS.some((key) => checks[key] === undefined)) {
    return { snapshot: null, error: 'JSON incompleto: volver a correr el script' };
  }
  return { snapshot: { ...parsed, warnings: parsed.warnings ?? [] } as DcHealthSnapshot, error: null };
}

/** Compara nombres de equipo sin mayúsculas ni sufijo de dominio (DC01 = dc01.contoso.local). */
export function sameHostName(a: string | null | undefined, b: string | null | undefined): boolean {
  const short = (name: string | null | undefined): string => (name ?? '').trim().toLowerCase().split('.')[0];
  return short(a) !== '' && short(a) === short(b);
}

/**
 * Snapshot guardado que corresponde al DC `index`. Los logs viejos no tienen assetId: se busca por nombre y, si no
 * coincide (InfraDoc puede usar otro), por posición cuando hay un snapshot por DC y ese no es de otro DC.
 */
export function findDcSnapshot(snapshots: DcHealthSnapshot[], dcs: InfraAsset[], index: number): DcHealthSnapshot | null {
  if (snapshots.some((s) => s.assetId != null)) {
    return snapshots.find((s) => s.assetId === dcs[index].assetId) ?? null;
  }
  const byName = snapshots.find((s) => sameHostName(s.dc_name, dcs[index].name));
  if (byName) return byName;
  const samePosition = snapshots.length === dcs.length ? snapshots[index] : null;
  const isFromOtherDc = dcs.some((dc) => sameHostName(samePosition?.dc_name, dc.name));
  return isFromOtherDc ? null : samePosition;
}

/** Severidad de los campos cargados: na = falta controlar · warn incluye "No se pudo controlar". */
export function controlState(value: WindowsControlValue): 'na' | 'ok' | 'warn' | 'crit' {
  if (value.notChecked) return 'warn';
  if (value.updates === 'failed' || value.restartScript === 'error') return 'crit';
  if (value.updates == null || value.restartScript == null) return 'na';
  return value.updates === 'pending' || value.restartScript === 'no_task' ? 'warn' : 'ok';
}

/** Controlado (ambos campos) o "No se pudo controlar" con motivo. No mira el JSON del DC. */
export function isControlComplete(value: WindowsControlValue): boolean {
  if (value.notChecked) return (value.notCheckedReason ?? '').trim() !== '';
  return value.updates != null && value.restartScript != null;
}

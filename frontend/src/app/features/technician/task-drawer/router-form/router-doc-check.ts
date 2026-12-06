import { HaPairDoc, RouterDoc, RouterDocEntry, RouterDocField, RouterProbe } from '../../../../core/models/router-doc.models';
import { RouterDocCheck } from '../../../../core/models/maintenance-log.models';

export const ROUTER_FIELD_LABELS: Record<RouterDocField, string> = {
  make: 'Marca', model: 'Modelo', firmware: 'Firmware', purchase: 'Compra', ip: 'IP', url: 'URL', haPeer: 'Par HA',
};

/** Routers sueltos + master/backup de los pares (sin los lados faltantes). */
export function allRouters(doc: RouterDoc): RouterDocEntry[] {
  const paired = doc.haPairs.flatMap(p => [p.master, p.backup]).filter((r): r is RouterDocEntry => r !== null);
  return [...doc.routers, ...paired];
}

/** Master y backup resuelven a la misma IP: el CNAME de uno no apunta a su router. */
export function haSameIp(pair: HaPairDoc, probes: Map<number, RouterProbe>): boolean {
  if (!pair.master || !pair.backup) return false;
  const a = probes.get(pair.master.assetId)?.resolvedIp ?? null;
  const b = probes.get(pair.backup.assetId)?.resolvedIp ?? null;
  return a !== null && a === b;
}

/**
 * Lo que se guarda del control de ficha de routers y redes: claves + etiquetas con nombres,
 * nunca valores técnicos de InfraDoc (regla 3). Si la red no se pudo leer, solo routers.
 */
export function buildRouterDocCheck(
  doc: RouterDoc,
  probes: Map<number, RouterProbe>,
  checkedAt: string,
): RouterDocCheck {
  const labels: Record<string, string> = {};
  const add = (list: string[], key: string, label: string) => {
    list.push(key);
    labels[key] = label;
  };
  const missing: string[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const routers = allRouters(doc);

  for (const r of routers) {
    for (const f of r.missing) add(missing, `r:${r.assetId}:${f}`, `${r.name} · ${ROUTER_FIELD_LABELS[f]}`);
  }
  for (const pair of doc.haPairs) {
    if (haSameIp(pair, probes)) {
      add(errors, `HA_SAME_IP:${pair.master!.assetId}-${pair.backup!.assetId}`,
        `Par HA ${pair.locationName} · CNAME con la misma IP`);
    }
  }

  if (!doc.networkLoadError) {
    for (const m of doc.networkMissing) add(missing, m.key, m.label);
    // Las etiquetas de red ya vienen con nombres (red, sede, asset); ip/assetNames no se copian.
    for (const e of doc.networkErrors) add(errors, e.key, e.label);
    for (const w of doc.networkWarnings) add(warnings, w.key, w.label);
  }

  for (const r of routers) {
    if (r.warnings.includes('HA_UNTAGGED')) {
      add(warnings, `HA_UNTAGGED:${r.assetId}`, `${r.name} · parece HA pero no tiene tag HA Master/Backup`);
    }
  }

  const check: RouterDocCheck = { missing, errors, warnings, labels, checkedAt };
  if (doc.networkLoadError) check.networkUnavailable = true;
  return check;
}

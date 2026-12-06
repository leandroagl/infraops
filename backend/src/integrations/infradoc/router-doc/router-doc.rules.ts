import { HaPairDoc, RouterDocEntry, RouterDocField, RouterKind } from './router-doc.types';

export function routerKind(make: string | null): RouterKind {
  const value = (make ?? '').trim().toLowerCase();
  if (value === 'mikrotik') return 'mikrotik';
  if (value === 'unifi' || value === 'ubiquiti') return 'unifi';
  return 'other';
}

export function haRole(tags: { tag_name: string }[] | null | undefined): 'master' | 'backup' | null {
  const names = (tags ?? []).map((t) => (t.tag_name ?? '').trim().toLowerCase());
  if (names.includes('ha master')) return 'master';
  if (names.includes('ha backup')) return 'backup';
  return null;
}

function blank(value: string | null): boolean {
  return !value || !value.trim();
}

/** Mínimo documentable: base siempre; URL solo para UniFi (site manager) y HA (CNAME). */
export function computeRouterMissing(e: Omit<RouterDocEntry, 'missing' | 'warnings' | 'infradocUrl'>): RouterDocField[] {
  const missing: RouterDocField[] = [];
  if (blank(e.make)) missing.push('make');
  if (blank(e.model)) missing.push('model');
  if (blank(e.firmware)) missing.push('firmware');
  if (blank(e.purchaseDate)) missing.push('purchase');
  if (blank(e.ip)) missing.push('ip');
  if ((e.kind === 'unifi' || e.haRole) && blank(e.url)) missing.push('url');
  return missing;
}

/** Router que parece HA por descripción pero no tiene el tag. */
export function haWarnings(description: string | null, role: 'master' | 'backup' | null): 'HA_UNTAGGED'[] {
  return role === null && /\bHA\b/i.test(description ?? '') ? ['HA_UNTAGGED'] : [];
}

export function pairHa(
  entries: RouterDocEntry[],
  locationName: (id: number | null) => string,
): { pairs: HaPairDoc[]; singles: RouterDocEntry[] } {
  const singles = entries.filter((e) => !e.haRole);
  const bySite = new Map<number | null, RouterDocEntry[]>();
  for (const e of entries.filter((x) => x.haRole)) {
    bySite.set(e.locationId, [...(bySite.get(e.locationId) ?? []), e]);
  }

  const withPeerMissing = (e: RouterDocEntry | null): RouterDocEntry | null =>
    e && { ...e, missing: [...e.missing, 'haPeer'] };

  const pairs: HaPairDoc[] = [];
  const siteIds = [...bySite.keys()].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  for (const locationId of siteIds) {
    const site = bySite.get(locationId)!.sort((a, b) => a.assetId - b.assetId);
    const masters = site.filter((e) => e.haRole === 'master');
    const backups = site.filter((e) => e.haRole === 'backup');
    for (let i = 0; i < Math.max(masters.length, backups.length); i++) {
      const master = masters[i] ?? null;
      const backup = backups[i] ?? null;
      const complete = master !== null && backup !== null;
      pairs.push({
        locationId,
        locationName: locationName(locationId),
        master: complete ? master : withPeerMissing(master),
        backup: complete ? backup : withPeerMissing(backup),
      });
    }
  }
  return { pairs, singles };
}

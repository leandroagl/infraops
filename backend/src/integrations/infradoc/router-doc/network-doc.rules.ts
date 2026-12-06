import {
  AssetIp,
  DocItem,
  NetworkFinding,
  NetworkFindings,
  NetworkRow,
  NetworkSiteDoc,
  RawInfradocLocation,
  RawInfradocNetwork,
} from './router-doc.types';

/** Tipos de red que cuentan como "red de usuarios" para gateway/DNS. */
const USER_NETWORK_TYPES = ['lan', 'guest', 'wireless', 'voice'];
const NO_LOCATION_NAME = 'Sin sede';
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function ipToNum(ip: string): number | null {
  const m = IPV4.exec(ip.trim());
  if (!m) return null;
  const octets = m.slice(1).map(Number);
  if (octets.some((o) => o > 255)) return null;
  return ((octets[0] * 256 + octets[1]) * 256 + octets[2]) * 256 + octets[3];
}

function maskNum(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

export function maskOf(prefix: number): string {
  const m = maskNum(prefix);
  return [24, 16, 8, 0].map((shift) => (m >>> shift) & 255).join('.');
}

export function parseCidr(cidr: string | null): { start: number; end: number; prefix: number } | null {
  if (!cidr) return null;
  const [ip, prefixText, ...rest] = cidr.trim().split('/');
  if (rest.length || !prefixText || !/^\d{1,2}$/.test(prefixText)) return null;
  const prefix = Number(prefixText);
  const base = ipToNum(ip);
  if (base === null || prefix > 32) return null;
  const mask = maskNum(prefix);
  const start = (base & mask) >>> 0;
  return { start, end: (start | ~mask) >>> 0, prefix };
}

/** Acepta solo `a-b` / `a - b` con IPs completas; cualquier otra forma → null. */
export function parseDhcpRange(range: string | null): [number, number] | null {
  if (!range) return null;
  const parts = range.split('-');
  if (parts.length !== 2) return null;
  const from = ipToNum(parts[0]);
  const to = ipToNum(parts[1]);
  return from === null || to === null ? null : [from, to];
}

function blank(value: string | null | undefined): boolean {
  return !value || !value.trim();
}

function rawLocationId(value: string | number | null | undefined): number | null {
  const n = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(n) || n === 0 ? null : n;
}

interface ComputeInput {
  networks: RawInfradocNetwork[];
  locations: RawInfradocLocation[];
  assets: AssetIp[];
  routerIps: string[];
  hasModem: boolean;
}

interface ParsedNetwork {
  raw: RawInfradocNetwork;
  id: number;
  name: string;
  siteId: number | null;
  /** false = sin sede en un cliente con 2+ sedes: fuera de los cruces. */
  comparable: boolean;
  range: { start: number; end: number; prefix: number } | null;
}

export function computeNetworkFindings(input: ComputeInput): NetworkFindings {
  const locationNames = new Map(input.locations.map((l) => [Number(l.location_id), l.location_name]));
  const multiSite = input.locations.length >= 2;
  const singleSiteId = input.locations.length === 1 ? Number(input.locations[0].location_id) : null;

  const resolveSite = (raw: string | number | null | undefined): number | null =>
    rawLocationId(raw) ?? singleSiteId;
  const siteName = (id: number | null): string =>
    id === null ? NO_LOCATION_NAME : (locationNames.get(id) ?? `Sede ${id}`);

  const missing: DocItem[] = [];
  const errors: NetworkFinding[] = [];
  const warnings: NetworkFinding[] = [];

  const parsed: ParsedNetwork[] = [...input.networks]
    .sort((a, b) => Number(a.network_id) - Number(b.network_id))
    .map((raw) => {
      const siteId = resolveSite(raw.network_location_id);
      return {
        raw,
        id: Number(raw.network_id),
        name: raw.network_name,
        siteId,
        comparable: !(multiSite && siteId === null),
        range: parseCidr(raw.network),
      };
    });

  for (const n of parsed) {
    const type = (n.raw.network_type ?? '').trim().toLowerCase();
    const finding = (code: NetworkFinding['code'], suffix: string): NetworkFinding => ({
      code,
      key: `${code}:net:${n.id}`,
      label: `${n.name} · ${suffix}`,
      locationId: n.siteId,
      networkIds: [n.id],
    });

    if (USER_NETWORK_TYPES.includes(type)) {
      if (blank(n.raw.network_gateway)) missing.push({ key: `net:${n.id}:gateway`, label: `${n.name} · gateway` });
      if (blank(n.raw.network_primary_dns)) missing.push({ key: `net:${n.id}:dns`, label: `${n.name} · DNS` });
    }
    if (!n.comparable) missing.push({ key: `net:${n.id}:location`, label: `${n.name} · sede` });
    if (type === 'lan' && blank(n.raw.network_dhcp_range)) warnings.push(finding('LAN_NO_DHCP', 'LAN sin DHCP'));

    if (!n.range) {
      errors.push(finding('CIDR_INVALID', 'CIDR inválido'));
      continue;
    }
    const { start, end, prefix } = n.range;
    const inside = (ip: number) => ip >= start && ip <= end;

    if (!blank(n.raw.network_subnet) && n.raw.network_subnet!.trim() !== maskOf(prefix)) {
      errors.push(finding('MASK_MISMATCH', 'máscara ≠ CIDR'));
    }
    const gateway = blank(n.raw.network_gateway) ? null : ipToNum(n.raw.network_gateway!);
    if (gateway !== null && !inside(gateway)) errors.push(finding('GATEWAY_OUTSIDE', 'gateway fuera de la red'));
    const dhcp = parseDhcpRange(n.raw.network_dhcp_range);
    if (dhcp && !(inside(dhcp[0]) && inside(dhcp[1]))) errors.push(finding('DHCP_OUTSIDE', 'DHCP fuera de la red'));
  }

  // Cruces entre pares de redes válidas. Las redes tipo VPN quedan afuera: en MikroTik el pool
  // de la VPN vive dentro del rango de la LAN a propósito (decisión 2026-12-06, caso Covema).
  const crossable = parsed.filter(
    (n) => n.range && n.comparable && (n.raw.network_type ?? '').trim().toLowerCase() !== 'vpn',
  );
  for (let i = 0; i < crossable.length; i++) {
    for (let j = i + 1; j < crossable.length; j++) {
      const a = crossable[i];
      const b = crossable[j];
      const pair = `net:${a.id}-${b.id}`;
      if (a.siteId === b.siteId) {
        if (a.range!.start <= b.range!.end && b.range!.start <= a.range!.end) {
          errors.push({
            code: 'NET_OVERLAP',
            key: `NET_OVERLAP:${pair}`,
            label: `Superpuestas · ${a.name} / ${b.name}`,
            locationId: a.siteId,
            networkIds: [a.id, b.id],
          });
        }
      } else if (a.raw.network!.trim() === b.raw.network!.trim()) {
        warnings.push({
          code: 'RANGE_REPEATED_OTHER_SITE',
          key: `RANGE_REPEATED_OTHER_SITE:${pair}`,
          label: `Mismo rango en otra sede · ${a.name} / ${b.name}`,
          locationId: a.siteId,
          networkIds: [a.id, b.id],
        });
      }
    }
  }

  errors.push(...ipDuplicates(input.assets, resolveSite, multiSite, siteName));

  const hasWanNetwork = input.networks.some((n) => (n.network_type ?? '').trim().toLowerCase() === 'wan');
  if (!hasWanNetwork && !input.hasModem) missing.push({ key: 'wan', label: 'WAN / Modem-ONT' });

  return { sites: buildSites(parsed, input.routerIps, siteName), missing, errors, warnings };
}

function ipDuplicates(
  assets: AssetIp[],
  resolveSite: (raw: number | null) => number | null,
  multiSite: boolean,
  siteName: (id: number | null) => string,
): NetworkFinding[] {
  // sede → ip → nombres
  const bySite = new Map<number | null, Map<string, string[]>>();
  for (const asset of assets) {
    if (blank(asset.ip) || ipToNum(asset.ip!) === null) continue;
    const siteId = resolveSite(asset.locationId);
    if (multiSite && siteId === null) continue;
    const ips = bySite.get(siteId) ?? new Map<string, string[]>();
    const ip = asset.ip!.trim();
    ips.set(ip, [...(ips.get(ip) ?? []), asset.name]);
    bySite.set(siteId, ips);
  }

  const findings: NetworkFinding[] = [];
  const siteIds = [...bySite.keys()].sort((a, b) => (a ?? 0) - (b ?? 0));
  for (const siteId of siteIds) {
    const repeated = [...bySite.get(siteId)!.entries()]
      .filter(([, names]) => names.length >= 2)
      .sort(([a], [b]) => ipToNum(a)! - ipToNum(b)!);
    repeated.forEach(([ip, names], idx) => {
      findings.push({
        code: 'IP_DUPLICATE',
        key: `IP_DUPLICATE:loc:${siteId ?? 0}:${idx + 1}`,
        label: `IP repetida · ${siteName(siteId)} · ${names.join(' / ')}`,
        locationId: siteId,
        ip,
        assetNames: names,
      });
    });
  }
  return findings;
}

function buildSites(
  parsed: ParsedNetwork[],
  routerIps: string[],
  siteName: (id: number | null) => string,
): NetworkSiteDoc[] {
  const routerSet = new Set(routerIps.map((ip) => ip.trim()));
  const groups = new Map<number | null, NetworkRow[]>();
  for (const n of parsed) {
    const gateway = blank(n.raw.network_gateway) ? null : n.raw.network_gateway!.trim();
    const rows = groups.get(n.siteId) ?? [];
    rows.push({
      id: n.id,
      name: n.name,
      type: n.raw.network_type ?? '',
      cidr: n.raw.network ?? '',
      vlan: n.raw.network_vlan,
      subnet: n.raw.network_subnet,
      gateway,
      dhcpRange: n.raw.network_dhcp_range,
      dns: n.raw.network_primary_dns,
      gatewayIsRouter: gateway !== null && routerSet.has(gateway),
    });
    groups.set(n.siteId, rows);
  }
  return [...groups.entries()]
    .map(([locationId, networks]) => ({ locationId, locationName: siteName(locationId), networks }))
    .sort((a, b) => {
      if (a.locationId === null) return 1;
      if (b.locationId === null) return -1;
      return a.locationName.localeCompare(b.locationName, 'es');
    });
}

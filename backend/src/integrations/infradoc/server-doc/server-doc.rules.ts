import { RawInfradocInterface } from '../infradoc-assets.service';
import { ClassifiedUrl, DOC_FIELDS, DocField, DocWarning, HostKind, ServerDocDto } from './server-doc.types';

// Convención de NAT de ONDRA: VMware 344–348 y BMC 693–699, en pareja (344↔694, 345↔695…).
const VMWARE_PORTS = { min: 344, max: 348 };
const BMC_PORTS = { min: 693, max: 699 };
const BMC_PORT_OFFSET = 350;
const FIRST_STANDARD_BMC_PORT = 694;

/** InfraDoc a veces guarda la URL sin esquema ("1.2.3.4:694"): se asume https. */
export function withScheme(uri: string): string {
  const t = uri.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
}

export function parsePort(uri: string): number | null {
  if (!uri?.trim()) return null;
  try {
    const port = new URL(withScheme(uri)).port;
    return port ? Number(port) : null;
  } catch {
    return null;
  }
}

const inRange = (port: number, r: { min: number; max: number }) => port >= r.min && port <= r.max;

export function classifyUrls(
  uri1: string | null,
  uri2: string | null,
): { vmwareUrl: ClassifiedUrl | null; bmcUrl: ClassifiedUrl | null; warnings: DocWarning[] } {
  let vmwareUrl: ClassifiedUrl | null = null;
  let bmcUrl: ClassifiedUrl | null = null;
  let vmwareSlot: 1 | 2 | null = null;
  let unclassified = false;

  ([[uri1, 1], [uri2, 2]] as const).forEach(([uri, slot]) => {
    if (!uri?.trim()) return;
    const port = parsePort(uri);
    if (port !== null && inRange(port, VMWARE_PORTS) && !vmwareUrl) {
      vmwareUrl = { url: withScheme(uri), port };
      vmwareSlot = slot;
    } else if (port !== null && inRange(port, BMC_PORTS) && !bmcUrl) {
      bmcUrl = { url: withScheme(uri), port };
    } else {
      unclassified = true;
    }
  });

  const warnings: DocWarning[] = [];
  const vm = vmwareUrl as ClassifiedUrl | null;
  const bmc = bmcUrl as ClassifiedUrl | null;
  if (vm && bmc && vmwareSlot === 1) warnings.push('URL_ORDER');
  if (bmc) {
    const offConvention = vm ? bmc.port !== vm.port + BMC_PORT_OFFSET : bmc.port < FIRST_STANDARD_BMC_PORT;
    if (offConvention) warnings.push('BMC_PORT_CONVENTION');
  }
  if (unclassified) warnings.push('URL_UNCLASSIFIED');

  return { vmwareUrl, bmcUrl, warnings };
}

export function hostKind(os: string | null, tagNames: string[]): HostKind {
  if (!(os ?? '').trim().toLowerCase().startsWith('windows')) return 'esxi';
  return tagNames.some((t) => t.trim().toLowerCase() === 'hyper-v') ? 'hyperv' : 'windows';
}

const BMC_IFACE_NAME = /ilo|idrac|xclarity/i;

/** Interfaz del BMC: la que se llama iLO/iDRAC/xClarity; si ninguna, la primera no primaria. */
export function pickBmcInterface(ifaces: RawInfradocInterface[]): RawInfradocInterface | null {
  const secondary = ifaces.filter((i) => i.interface_primary !== '1');
  return secondary.find((i) => BMC_IFACE_NAME.test(i.interface_name ?? '')) ?? secondary[0] ?? null;
}

export function normalizeBmcType(raw: string | null): string | null {
  const lower = (raw ?? '').toLowerCase();
  if (lower.includes('idrac')) return 'iDRAC';
  if (lower.includes('xclarity')) return 'xClarity';
  if (lower.includes('ilo')) return 'iLO';
  return null;
}

type DocBase = Omit<ServerDocDto, 'missing' | 'warnings' | 'infradocUrl'>;

export function computeMissing(doc: DocBase): DocField[] {
  const present: Record<DocField, boolean> = {
    make: !!doc.make,
    model: !!doc.model,
    os: !!doc.os,
    serial: !!doc.serial,
    cpu: !!doc.cpu,
    ram: !!doc.ramGb,
    storage: !!doc.storage,
    purchaseDate: !!doc.purchaseDate,
    warrantyExpire: !!doc.warrantyExpire,
    primaryIp: !!doc.primaryIp,
    bmcIp: !!doc.bmcIp,
    vmwareUrl: doc.kind !== 'esxi' || !!doc.vmwareUrl,
    bmcUrl: !!doc.bmcUrl,
    linkedVms: doc.kind === 'windows' || doc.linkedVms.length > 0,
  };
  return DOC_FIELDS.filter((f) => !present[f]);
}

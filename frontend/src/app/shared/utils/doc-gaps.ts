import {
  DocCheckEntry, NasDocCheckEntry, RouterDocCheck, UpsDocCheckEntry,
} from '../../core/models/maintenance-log.models';
import { NasDocField } from '../../core/models/nas-doc.models';
import { RouterDocField } from '../../core/models/router-doc.models';
import { DocField } from '../../core/models/server-doc.models';
import { UpsDocField } from '../../core/models/infradoc.models';
import { TaskType } from '../../core/models/task.models';

// Etiquetas de los campos de la ficha de InfraDoc: las usan las cards del drawer, el popup de cierre y Equipo.

export const SERVER_FIELD_LABELS: Record<DocField, string> = {
  make: 'Marca', model: 'Modelo', os: 'SO', serial: 'Serie', cpu: 'CPU', ram: 'RAM', storage: 'Storage',
  purchaseDate: 'Compra', warrantyExpire: 'Garantía', primaryIp: 'IP principal', bmcIp: 'IP BMC',
  vmwareUrl: 'URL VMware', bmcUrl: 'URL BMC', linkedVms: 'VMs vinculadas',
};

export const NAS_FIELD_LABELS: Record<NasDocField, string> = {
  make: 'Marca', model: 'Modelo', serial: 'Serie', os: 'SO', purchaseDate: 'Compra',
  driveBays: 'Bahías', drives: 'Discos', usableTb: 'Capacidad útil', raid: 'RAID', ports: 'Puertos',
  ip: 'IP', mac: 'MAC', network: 'Red vinculada', url: 'URL',
};

export const NAS_ERROR_LABELS: Record<string, string> = { DRIVES_EXCEED_BAYS: 'Discos > bahías' };

export const UPS_FIELD_LABELS: Record<UpsDocField, string> = {
  make: 'Marca', model: 'Modelo', serial: 'Serie', purchaseDate: 'Compra',
  va: 'VA', watts: 'W', outlets: 'Bocas',
  batteryInstalled: 'Batería instalada', batteryReplace: 'Reemplazo de batería',
  ip: 'IP', mac: 'MAC',
};

export const ROUTER_FIELD_LABELS: Record<RouterDocField, string> = {
  make: 'Marca', model: 'Modelo', firmware: 'Firmware', purchase: 'Compra', ip: 'IP', url: 'URL', haPeer: 'Par HA',
};

export function serverGapLabel(key: string): string {
  return key.startsWith('vm:') ? `VM ${key.slice(3)}` : SERVER_FIELD_LABELS[key as DocField] ?? key;
}

export function nasGapLabel(key: string): string {
  return NAS_FIELD_LABELS[key as NasDocField] ?? NAS_ERROR_LABELS[key] ?? key;
}

export function upsGapLabel(key: string): string {
  return UPS_FIELD_LABELS[key as UpsDocField] ?? key;
}

/** Lo que falta en InfraDoc para un equipo (o grupo: redes, VMs). */
export interface DocGapGroup { name: string; items: string[] }
export interface DocCheckSource { type: TaskType; docCheck?: unknown }

const VEEAM_GROUPS: [prefix: string, name: string][] = [
  ['vm-not-in-infradoc:', 'No está en InfraDoc'],
  ['vm-not-in-vmware:', 'No está en VMware'],
];

/** Detalle de faltantes de un docCheck. El total coincide con `docGapCountOf` del backend. */
export function docGapGroups(source: DocCheckSource | null): DocGapGroup[] {
  if (!source?.docCheck) return [];
  const groups = new Map<string, string[]>();
  const add = (name: string, item: string) => groups.set(name, [...(groups.get(name) ?? []), item]);

  switch (source.type) {
    case 'SERVER_HOST_MAINTENANCE':
      for (const h of source.docCheck as DocCheckEntry[]) h.missing.forEach(k => add(h.hostName, serverGapLabel(k)));
      break;
    case 'QNAP_MAINTENANCE':
      for (const n of source.docCheck as NasDocCheckEntry[]) {
        [...n.missing, ...n.errors].forEach(k => add(n.hostName, nasGapLabel(k)));
      }
      break;
    case 'UPS_CONTROL':
      for (const u of source.docCheck as UpsDocCheckEntry[]) u.missing.forEach(k => add(u.name, upsGapLabel(k)));
      break;
    case 'ROUTER_MAINTENANCE': {
      const check = source.docCheck as RouterDocCheck;
      for (const key of [...check.missing, ...check.errors]) {
        const label = check.labels[key] ?? key;
        // Las claves de router llevan "<nombre> · <campo>"; el nombre puede tener su propio " · ".
        const cut = key.startsWith('r:') ? label.lastIndexOf(' · ') : -1;
        if (cut > 0) add(label.slice(0, cut), label.slice(cut + 3));
        else add('Redes y HA', label);
      }
      break;
    }
    case 'VEEAM_BACKUP':
      for (const key of (source.docCheck as { missing: string[] }).missing) {
        const group = VEEAM_GROUPS.find(([prefix]) => key.startsWith(prefix));
        if (group) add(group[1], key.slice(group[0].length));
        else add('Otros', key);
      }
      break;
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}

export function docGapTotal(groups: DocGapGroup[]): number {
  return groups.reduce((sum, g) => sum + g.items.length, 0);
}

import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { AccessProbe, DocField, ServerDoc } from '../../../../../core/models/server-doc.models';
import { DocCheckEntry } from '../../../../../core/models/maintenance-log.models';
import { compareVms } from '../../../utils/vm-compare';

const FIELD_LABELS: Record<DocField, string> = {
  make: 'Marca', model: 'Modelo', os: 'SO', serial: 'Serie', cpu: 'CPU', ram: 'RAM', storage: 'Storage',
  purchaseDate: 'Compra', warrantyExpire: 'Garantía', primaryIp: 'IP principal', bmcIp: 'IP BMC',
  vmwareUrl: 'URL VMware', bmcUrl: 'URL BMC', linkedVms: 'VMs vinculadas',
};

/**
 * Lo que se guarda del control de documentación de un host. Las VMs que corren en ESXi y no
 * están en InfraDoc suman un faltante 'vm:<nombre>'. Sin valores de InfraDoc (regla 3).
 */
export function buildDocCheckEntry(
  doc: ServerDoc,
  esxiVmNames: string[] | null,
  probes: AccessProbe[] | null,
  checkedAt: string,
): DocCheckEntry {
  const cmp = esxiVmNames ? compareVms(doc.linkedVms, esxiVmNames) : null;
  const entry: DocCheckEntry = {
    hostId: doc.assetId,
    hostName: doc.name,
    missing: [...doc.missing, ...(cmp?.undocumented ?? []).map(n => `vm:${n}`)],
    warnings: [...doc.warnings, ...(cmp && cmp.notInEsxi.length ? ['VM_NOT_IN_ESXI'] : [])],
    checkedAt,
  };
  if (probes?.length) entry.probes = probes.map(({ kind, port, reachable }) => ({ kind, port, reachable }));
  return entry;
}

@Component({
    selector: 'app-server-doc-card',
    templateUrl: './server-doc-card.component.html',
    styleUrl: './server-doc-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ServerDocCardComponent implements OnChanges {
  @Input() doc: ServerDoc | null = null;
  @Input() saved: DocCheckEntry | null = null;
  @Input() hostName = '';
  @Input() esxiVmNames: string[] | null = null;
  @Input() probes: AccessProbe[] | null = null;
  @Input() probing = false;
  @Input() loadError = false;
  @Input() readOnly = false;
  @Output() probe = new EventEmitter<void>();

  expanded = false;
  private initialized = false;

  ngOnChanges(changes: SimpleChanges): void {
    // La ficha incompleta arranca abierta; la completa, colapsada. Después decide el técnico.
    if (!this.initialized && (changes['doc'] || changes['saved']) && (this.doc || this.saved)) {
      this.expanded = this.gapCount > 0;
      this.initialized = true;
    }
  }

  /** En vivo, todavía sin ficha ni error: no se puede afirmar nada sobre la documentación. */
  get isLoading(): boolean {
    return !this.isSavedView && !this.loadError && !this.doc;
  }

  get isSavedView(): boolean {
    return this.readOnly && !!this.saved;
  }

  get entry(): DocCheckEntry | null {
    if (this.loadError || !this.doc) return null;
    return buildDocCheckEntry(this.doc, this.esxiVmNames, this.probes, new Date().toISOString());
  }

  get gapCount(): number {
    if (this.isSavedView) return this.saved!.missing.length;
    return this.entry?.missing.length ?? 0;
  }

  get title(): string {
    return this.doc?.name ?? this.saved?.hostName ?? this.hostName;
  }

  get vmCompare(): { undocumented: string[]; notInEsxi: string[] } | null {
    return this.doc && this.esxiVmNames ? compareVms(this.doc.linkedVms, this.esxiVmNames) : null;
  }

  get canProbe(): boolean {
    return !this.probing && !!(this.doc?.vmwareUrl || this.doc?.bmcUrl);
  }

  isMissing(field: DocField): boolean {
    return !!this.doc?.missing.includes(field);
  }

  probeFor(kind: 'vmware' | 'bmc'): AccessProbe | undefined {
    return this.probes?.find(p => p.kind === kind);
  }

  missingLabel(key: string): string {
    return key.startsWith('vm:') ? `VM ${key.slice(3)}` : FIELD_LABELS[key as DocField] ?? key;
  }

  warningText(code: string): string {
    const vm = this.doc?.vmwareUrl?.port;
    const bmc = this.doc?.bmcUrl?.port;
    switch (code) {
      case 'URL_ORDER':
        return 'URLs en orden invertido: URL 1 debería ser BMC y URL 2 VMware';
      case 'BMC_PORT_CONVENTION':
        return bmc
          ? `Puerto BMC ${bmc} fuera de convención${vm ? ` (par de ${vm} → ${vm + 350})` : ''}`
          : 'Puerto BMC fuera de convención';
      case 'URL_UNCLASSIFIED':
        return 'URL con puerto fuera de convención (ni VMware 34x ni BMC 69x)';
      case 'VM_NOT_IN_ESXI': {
        const names = this.vmCompare?.notInEsxi ?? [];
        return names.length
          ? `Documentadas en InfraDoc pero no corren en ESXi: ${names.join(', ')}`
          : 'VMs documentadas que no corren en ESXi';
      }
      default:
        return code;
    }
  }

  get liveWarnings(): string[] {
    return this.entry?.warnings ?? [];
  }
}

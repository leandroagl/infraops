import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { NasDoc, NasDocField, NasProbe } from '../../../../../core/models/nas-doc.models';
import { NasDocCheckEntry } from '../../../../../core/models/maintenance-log.models';

const FIELD_LABELS: Record<NasDocField, string> = {
  make: 'Marca', model: 'Modelo', serial: 'Serie', os: 'SO', purchaseDate: 'Compra',
  driveBays: 'Bahías', drives: 'Discos', usableTb: 'Capacidad útil', raid: 'RAID', ports: 'Puertos',
  ip: 'IP', mac: 'MAC', network: 'Red vinculada', url: 'URL',
};

const ERROR_LABELS: Record<string, string> = { DRIVES_EXCEED_BAYS: 'Discos > bahías' };

/** Lo que se guarda del control de documentación de un NAS. Sin valores de InfraDoc (regla 3). */
export function buildNasDocCheckEntry(doc: NasDoc, probe: NasProbe | null, checkedAt: string): NasDocCheckEntry {
  const entry: NasDocCheckEntry = {
    assetId: doc.assetId,
    hostName: doc.name,
    missing: [...doc.missing],
    errors: [...doc.errors],
    warnings: [...doc.warnings],
    checkedAt,
  };
  if (probe) entry.probe = { port: probe.port, reachable: probe.reachable };
  return entry;
}

/** Ficha InfraDoc de un NAS — ver docs/mockups/nas-doc-check-v1.html. */
@Component({
    selector: 'app-nas-doc-card',
    templateUrl: './nas-doc-card.component.html',
    styleUrl: './nas-doc-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class NasDocCardComponent implements OnChanges {
  @Input() doc: NasDoc | null = null;
  @Input() saved: NasDocCheckEntry | null = null;
  @Input() hostName = '';
  @Input() probe: NasProbe | null = null;
  @Input() probing = false;
  @Input() loadError = false;
  @Input() readOnly = false;
  @Output() probeRequested = new EventEmitter<void>();

  expanded = false;
  private initialized = false;

  ngOnChanges(changes: SimpleChanges): void {
    // La ficha incompleta arranca abierta; la completa, colapsada. Después decide el técnico.
    if (!this.initialized && (changes['doc'] || changes['saved']) && (this.doc || this.isSavedView)) {
      this.expanded = this.gapCount > 0;
      this.initialized = true;
    }
  }

  get isSavedView(): boolean {
    return this.readOnly && !!this.saved;
  }

  get isLoading(): boolean {
    return !this.isSavedView && !this.loadError && !this.doc;
  }

  get gapCount(): number {
    if (this.isSavedView) return this.saved!.missing.length + this.saved!.errors.length;
    return this.doc ? this.doc.missing.length + this.doc.errors.length : 0;
  }

  get title(): string {
    return this.doc?.name ?? this.saved?.hostName ?? this.hostName;
  }

  get canProbe(): boolean {
    return !this.probing && !!this.doc?.url;
  }

  get probePort(): number | null {
    return this.probe?.port ?? null;
  }

  isMissing(field: NasDocField): boolean {
    return !!this.doc?.missing.includes(field);
  }

  label(key: string): string {
    return FIELD_LABELS[key as NasDocField] ?? ERROR_LABELS[key] ?? key;
  }

  errorText(code: string): string {
    if (code === 'DRIVES_EXCEED_BAYS' && this.doc) {
      return `${this.doc.drives} discos en ${this.doc.driveBays} bahías: revisar bahías o discos en InfraDoc`;
    }
    return this.label(code);
  }

  warningText(code: string): string {
    if (code !== 'URL_PORT_CONVENTION') return code;
    const port = this.urlPort;
    return port ? `Puerto ${port} fuera de convención (NAS: 808–809)` : 'URL sin puerto (NAS: 808–809)';
  }

  /** Puerto de la URL tal como está en InfraDoc, solo para el texto del aviso. */
  private get urlPort(): string | null {
    const m = /:(\d+)(?:[/?#]|$)/.exec(this.doc?.url ?? '');
    return m ? m[1] : null;
  }

  get urlHref(): string | null {
    const u = this.doc?.url?.trim();
    if (!u) return null;
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`;
  }
}

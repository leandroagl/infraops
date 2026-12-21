import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { HaPairDoc, RouterDocEntry, RouterDocField, RouterProbe } from '../../../../../core/models/router-doc.models';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';
import { haSameIp } from '../router-doc-check';

/**
 * Ficha InfraDoc de un router suelto (`entry`) o de un par HA MikroTik (`pair`), leída en vivo.
 * En solo lectura muestra las etiquetas guardadas en el docCheck (`savedLabels`).
 */
@Component({
    selector: 'app-router-doc-card',
    templateUrl: './router-doc-card.component.html',
    styleUrl: './router-doc-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RouterDocCardComponent implements OnChanges {
  @Input() entry: RouterDocEntry | null = null;
  @Input() pair: HaPairDoc | null = null;
  @Input() probes: Map<number, RouterProbe> = new Map();
  @Input() probing = false;
  @Input() readOnly = false;
  /** Solo lectura: etiquetas guardadas de este router/par (faltantes + HA_SAME_IP). */
  @Input() savedLabels: string[] | null = null;
  /** Título de respaldo si no hay ficha en vivo (solo lectura de una tarea vieja). */
  @Input() name = '';
  @Output() probe = new EventEmitter<number[]>();

  expanded = false;
  private initialized = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (this.initialized) return;
    if ((changes['entry'] || changes['pair'] || changes['savedLabels']) && (this.entry || this.pair || this.isSavedView)) {
      this.expanded = (this.gapCount ?? 0) > 0;
      this.initialized = true;
    }
  }

  get isSavedView(): boolean {
    return this.readOnly && this.savedLabels !== null;
  }

  get hasLive(): boolean {
    return !!(this.entry || this.pair);
  }

  /** Lados del par en orden; null = lado faltante. */
  get sides(): { role: 'Master' | 'Backup'; router: RouterDocEntry | null }[] {
    return this.pair ? [{ role: 'Master', router: this.pair.master }, { role: 'Backup', router: this.pair.backup }] : [];
  }

  get routers(): RouterDocEntry[] {
    if (this.entry) return [this.entry];
    return this.sides.map(s => s.router).filter((r): r is RouterDocEntry => r !== null);
  }

  get sameIp(): boolean {
    return !!this.pair && haSameIp(this.pair, this.probes);
  }

  get gapCount(): number | null {
    if (this.isSavedView) return this.savedLabels!.length;
    if (!this.hasLive) return null;
    return this.routers.reduce((sum, r) => sum + r.missing.length, 0) + (this.sameIp ? 1 : 0);
  }

  get state(): CardState {
    if (this.pair) return 'ha';
    if (this.gapCount === null) return 'err';
    return this.gapCount === 0 ? 'ok' : 'warn';
  }

  get title(): string {
    if (this.pair) return `Par HA · ${this.pair.locationName}`;
    return this.entry?.name ?? this.name;
  }

  get subtitle(): string | null {
    const r = this.routers[0];
    if (!r) return this.isSavedView ? null : 'Sin ficha InfraDoc';
    const model = [r.make, r.model].filter(Boolean).join(' ') || 'Marca/modelo falta';
    return this.pair ? `${this.routers.length === 2 ? '2× ' : ''}${model} · VRRP` : model;
  }

  get kindBadge(): string | null {
    const kind = this.routers[0]?.kind;
    return kind === 'mikrotik' ? 'MikroTik' : kind === 'unifi' ? 'UniFi' : null;
  }

  get untagged(): RouterDocEntry[] {
    return this.routers.filter(r => r.warnings.includes('HA_UNTAGGED'));
  }

  get probeIds(): number[] {
    return this.routers.filter(r => !!r.url).map(r => r.assetId);
  }

  get canProbe(): boolean {
    return !this.probing && this.probeIds.length > 0;
  }

  isMissing(r: RouterDocEntry, field: RouterDocField): boolean {
    return r.missing.includes(field);
  }

  probeFor(r: RouterDocEntry): RouterProbe | undefined {
    return this.probes.get(r.assetId);
  }

  urlHref(url: string): string {
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
  }

  onProbe(): void {
    this.probe.emit(this.probeIds);
  }
}

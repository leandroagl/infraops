import { Component, Input, OnChanges, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { NetworkFinding, NetworkRow, RouterDoc } from '../../../../../core/models/router-doc.models';
import { RouterDocCheck } from '../../../../../core/models/maintenance-log.models';
import { CardState } from '../../../../../shared/components/card-shell/card-shell.component';

/** Claves del docCheck que no son de la red (routers y par HA). */
const isNetworkKey = (k: string) => !k.startsWith('r:') && !k.startsWith('HA_SAME_IP:') && !k.startsWith('HA_UNTAGGED:');

type NetworkColumn = 'cidr' | 'gateway' | 'dhcp' | 'dns';

/** Qué columna de la tabla marca en rojo cada error de red. */
const ERROR_COLUMN: Partial<Record<NetworkFinding['code'], NetworkColumn>> = {
  MASK_MISMATCH: 'cidr',
  CIDR_INVALID: 'cidr',
  NET_OVERLAP: 'cidr',
  GATEWAY_OUTSIDE: 'gateway',
  DHCP_OUTSIDE: 'dhcp',
};

/**
 * Ficha de redes del cliente por sede (una por tarea de router), leída en vivo de InfraDoc.
 * En solo lectura muestra las etiquetas guardadas en el docCheck.
 */
@Component({
    selector: 'app-network-doc-card',
    templateUrl: './network-doc-card.component.html',
    styleUrl: './network-doc-card.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class NetworkDocCardComponent implements OnChanges {
  @Input() doc: RouterDoc | null = null;
  @Input() saved: RouterDocCheck | null = null;
  @Input() loading = false;
  @Input() loadError = false;
  @Input() readOnly = false;

  readonly columns = ['name', 'cidr', 'gateway', 'dhcp', 'dns'];
  expanded = false;
  private initialized = false;

  ngOnChanges(changes: SimpleChanges): void {
    // Incompleta arranca abierta; completa, colapsada. Después decide el técnico.
    if (!this.initialized && (changes['doc'] || changes['saved']) && (this.doc || this.saved)) {
      this.expanded = (this.gapCount ?? 0) > 0 || this.savedUnavailable;
      this.initialized = true;
    }
  }

  get isSavedView(): boolean {
    return this.readOnly && !!this.saved;
  }

  get failed(): boolean {
    return !this.isSavedView && (this.loadError || !!this.doc?.networkLoadError);
  }

  get isLoading(): boolean {
    return !this.isSavedView && !this.failed && !this.doc;
  }

  /** Al cerrar no se pudieron leer las redes: lo guardado no dice nada de ellas. */
  get savedUnavailable(): boolean {
    return this.isSavedView && !!this.saved!.networkUnavailable;
  }

  get state(): CardState {
    if (this.failed || this.isLoading || this.savedUnavailable) return 'err';
    return this.gapCount === 0 ? 'ok' : 'warn';
  }

  /** Faltantes + errores de red; null = no se puede afirmar nada (cargando / error). */
  get gapCount(): number | null {
    if (this.savedUnavailable) return null;
    if (this.isSavedView) return this.savedMissing.length + this.savedErrors.length;
    if (this.failed || !this.doc) return null;
    return this.doc.networkMissing.length + this.doc.networkErrors.length;
  }

  get title(): string {
    if (!this.doc || this.isSavedView || this.failed) return 'Redes del cliente';
    const n = this.doc.networks.reduce((sum, s) => sum + s.networks.length, 0);
    const m = this.doc.networks.length;
    return `${n} ${n === 1 ? 'red' : 'redes'} · ${m} ${m === 1 ? 'sede' : 'sedes'}`;
  }

  get subtitle(): string {
    if (this.isSavedView) return 'Registrado al cerrar';
    if (this.failed) return 'No se pudo leer las redes de InfraDoc';
    if (this.isLoading) return 'Cargando redes de InfraDoc…';
    return 'gateway, DNS, DHCP, WAN y conflictos de IP';
  }

  get wanMissing(): boolean {
    return !!this.doc?.networkMissing.some(m => m.key === 'wan');
  }

  get savedMissing(): string[] {
    return (this.saved?.missing ?? []).filter(isNetworkKey);
  }

  get savedErrors(): string[] {
    return (this.saved?.errors ?? []).filter(isNetworkKey);
  }

  get savedWarnings(): string[] {
    return (this.saved?.warnings ?? []).filter(isNetworkKey);
  }

  savedLabel(key: string): string {
    return this.saved?.labels[key] ?? key;
  }

  isMissing(net: NetworkRow, field: 'gateway' | 'dns' | 'location'): boolean {
    return !!this.doc?.networkMissing.some(m => m.key === `net:${net.id}:${field}`);
  }

  isBad(net: NetworkRow, column: NetworkColumn): boolean {
    return !!this.doc?.networkErrors.some(e => ERROR_COLUMN[e.code] === column && e.networkIds?.includes(net.id));
  }

  hasNoDhcpWarning(net: NetworkRow): boolean {
    return !!this.doc?.networkWarnings.some(w => w.code === 'LAN_NO_DHCP' && w.networkIds?.includes(net.id));
  }

  /** En vivo, IP_DUPLICATE muestra además la IP (no se guarda: regla 3). */
  errorText(e: NetworkFinding): string {
    return e.code === 'IP_DUPLICATE' && e.ip ? `${e.label} · ${e.ip}` : e.label;
  }

  typeLabel(net: NetworkRow): string {
    return [net.type, net.vlan ? `vlan ${net.vlan}` : null].filter(Boolean).join(' · ');
  }
}

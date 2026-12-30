import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, catchError, concat, from, map, mergeMap, of, switchMap } from 'rxjs';
import {
  BackupSnapshotResult, MonitoringItem, MonitoringSource, MonitoringSourcePath, MonitoringSourceResult,
} from '../models/monitoring.models';
import { MonitoringService } from './monitoring.service';

const ALL_SOURCES: MonitoringSource[] = ['BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];
const SERVICE_SOURCE: Record<MonitoringSource, MonitoringSourcePath> = {
  BACKUP: 'backup', NETWORK: 'network', EXPIRATION: 'expiration', PRTG: 'prtg',
};
/** Lecturas en vivo de clientes de Backups en paralelo (cada una pega a un servidor distinto). */
const BACKUP_CLIENT_CONCURRENCY = 6;
/** Al volver a Monitoreo, una fuente leída hace menos que esto no se vuelve a pedir. */
const FRESH_MS = 30_000;

export interface MonitoringState {
  items: MonitoringItem[];
  loading: Record<MonitoringSource, boolean>;
  sourceErrors: Partial<Record<MonitoringSource, string>>;
  /** Avance de las lecturas en vivo de Backups (null fuera de esa etapa). */
  backupProgress: { done: number; total: number } | null;
  /** Hora de lo guardado que se muestra mientras llegan las lecturas en vivo (solo la primera carga). */
  backupSavedAt: string | null;
  /** PRTG: desde cuándo no responde (null si la última lectura salió bien). */
  prtgFailingSince: string | null;
  /** PRTG se leyó bien al menos una vez: hay "último leído" para mostrar. */
  prtgHasData: boolean;
  /** PRTG configurado pero sin primera lectura desde que arrancó el backend: todavía no se sabe si hay alertas. */
  prtgPending: boolean;
  /** Clientes cuya última lectura en vivo de Backups falló: lo que se ve de ellos es lo anterior. */
  backupFailedClientIds: string[];
}

type BackupLoadEvent =
  | { kind: 'snapshot'; snap: BackupSnapshotResult }
  | { kind: 'client'; clientId: string; result: MonitoringSourceResult | null }
  | { kind: 'full'; result: MonitoringSourceResult | null };

/**
 * Estado de Monitoreo a nivel app: sobrevive a la navegación, así al volver al módulo se ve
 * al instante lo último leído y se actualiza en segundo plano. Solo memoria del navegador.
 */
@Injectable({ providedIn: 'root' })
export class MonitoringStore {
  private readonly subject = new BehaviorSubject<MonitoringState>({
    items: [],
    loading: { BACKUP: false, NETWORK: false, EXPIRATION: false, PRTG: false },
    sourceErrors: {},
    backupProgress: null,
    backupSavedAt: null,
    prtgFailingSince: null,
    prtgHasData: false,
    prtgPending: false,
    backupFailedClientIds: [],
  });
  readonly state$: Observable<MonitoringState> = this.subject.asObservable();

  private readonly subscriptions = new Map<MonitoringSource, Subscription>();
  /** Última vez que arrancó la lectura de cada fuente. */
  private readonly startedAt = new Map<MonitoringSource, number>();
  private hasBackupData = false;
  /**
   * Tickets abiertos desde el drawer, con su hora: una lectura que arrancó antes no los trae
   * todavía y no debe borrarlos; una que arrancó después ya los trae del backend.
   */
  private readonly localTickets = new Map<string, { odooTicketId: number; at: number }>();

  constructor(private readonly monitoring: MonitoringService) {}

  get state(): MonitoringState { return this.subject.value; }

  /** Al entrar al módulo: refresca solo lo que no esté leyéndose ni se haya leído recién. */
  open(): void {
    const now = Date.now();
    for (const source of ALL_SOURCES) {
      if (this.state.loading[source]) continue;
      const started = this.startedAt.get(source);
      if (started !== undefined && now - started < FRESH_MS) continue;
      this.refreshSource(source);
    }
  }

  /** "Actualizar": fuerza la lectura de todas las fuentes. */
  refresh(): void {
    for (const source of ALL_SOURCES) this.refreshSource(source);
  }

  /**
   * Refresco periódico de PRTG mientras Monitoreo está abierto: silencioso (sin spinner) y sin
   * superponerse con una lectura que todavía no terminó.
   */
  pollPrtg(): void {
    const running = this.subscriptions.get('PRTG');
    if (this.state.loading.PRTG || (running && !running.closed)) return;
    this.refreshSource('PRTG', true);
  }

  refreshSource(source: MonitoringSource, silent = false): void {
    this.startedAt.set(source, Date.now());
    if (source === 'BACKUP') {
      this.refreshBackups();
      return;
    }
    if (!silent) this.patch({ loading: { ...this.state.loading, [source]: true } });
    // Una sola request viva por fuente: una respuesta lenta anterior no pisa a la nueva.
    this.subscriptions.get(source)?.unsubscribe();
    this.subscriptions.set(source, this.monitoring.getSource(SERVICE_SOURCE[source]).subscribe({
      next: result => this.applyResult(source, result),
      error: () => (source === 'PRTG' ? this.applyPrtgDown(null) : this.applyFailure(source, 'No se pudo leer la fuente')),
    }));
  }

  /** Ticket recién abierto desde el drawer (uno o varios ítems de Red agrupados): se refleja sin releer la fuente. */
  setTicket(itemIds: string[], odooTicketId: number): void {
    const at = Date.now();
    for (const id of itemIds) this.localTickets.set(id, { odooTicketId, at });
    const ids = new Set(itemIds);
    const items = this.state.items.map(i => (ids.has(i.id) ? { ...i, odooTicketId } : i));
    this.patch({ items });
  }

  /** Sensor silenciado (o con el silencio quitado) desde el drawer: se refleja en memoria sin releer la fuente. */
  setMuted(itemId: string, muted = true): void {
    const items = this.state.items.map(i =>
      (i.id === itemId && i.detail.kind === 'PRTG' ? { ...i, detail: { ...i.detail, muted } } : i));
    this.patch({ items });
  }

  /**
   * Backups en dos etapas: lo guardado (solo si no hay nada en memoria, porque lo de memoria es
   * más nuevo) y después cada cliente en vivo, reemplazando su grupo apenas responde su servidor.
   * Sin snapshot, cae a la lectura completa.
   */
  private refreshBackups(): void {
    this.patch({ loading: { ...this.state.loading, BACKUP: true }, backupProgress: null, backupSavedAt: null });
    this.subscriptions.get('BACKUP')?.unsubscribe();
    const load$: Observable<BackupLoadEvent> = this.monitoring.getBackupSnapshot().pipe(
      catchError(() => of(null)),
      switchMap(snap => {
        if (!snap?.ok) {
          return this.monitoring.getSource('backup').pipe(
            map(result => ({ kind: 'full' as const, result })),
            catchError(() => of({ kind: 'full' as const, result: null })),
          );
        }
        const live$ = from(snap.pendingClientIds).pipe(
          mergeMap(clientId => this.monitoring.getBackupClient(clientId).pipe(
            map(result => ({ kind: 'client' as const, clientId, result })),
            catchError(() => of({ kind: 'client' as const, clientId, result: null })),
          ), BACKUP_CLIENT_CONCURRENCY),
        );
        return concat(of({ kind: 'snapshot' as const, snap }), live$);
      }),
    );
    this.subscriptions.set('BACKUP', load$.subscribe({
      next: ev => this.applyBackupEvent(ev),
      complete: () => this.patch({
        loading: { ...this.state.loading, BACKUP: false }, backupProgress: null, backupSavedAt: null,
      }),
    }));
  }

  private applyBackupEvent(ev: BackupLoadEvent): void {
    switch (ev.kind) {
      case 'full':
        if (ev.result) this.applyResult('BACKUP', ev.result);
        else this.applyFailure('BACKUP', 'No se pudo leer la fuente');
        return;
      case 'snapshot': {
        const total = ev.snap.pendingClientIds.length;
        // Los que ya no hay que leer no pueden quedar marcados como fallidos.
        const pending = new Set(ev.snap.pendingClientIds);
        const backupFailedClientIds = this.state.backupFailedClientIds.filter(id => pending.has(id));
        if (this.hasBackupData) {
          this.patch({ backupProgress: { done: 0, total }, backupFailedClientIds });
          return;
        }
        this.hasBackupData = true;
        this.patch({
          sourceErrors: this.withoutError('BACKUP'),
          backupProgress: { done: 0, total },
          backupFailedClientIds,
          backupSavedAt: latestReadAt(ev.snap.items),
          items: this.replaceSource('BACKUP', ev.snap.items),
        });
        return;
      }
      case 'client': {
        const p = this.state.backupProgress;
        const backupProgress = p ? { ...p, done: p.done + 1 } : null;
        const otherFailed = this.state.backupFailedClientIds.filter(id => id !== ev.clientId);
        // Si la lectura en vivo de un cliente falla se conserva lo que había de ese cliente.
        if (!ev.result?.ok) {
          this.patch({ backupProgress, backupFailedClientIds: [...otherFailed, ev.clientId] });
          return;
        }
        const items = [
          ...this.state.items.filter(i => !(i.source === 'BACKUP' && i.clientId === ev.clientId)),
          ...this.withLocalTickets('BACKUP', ev.result.items),
        ];
        this.patch({ backupProgress, items, backupFailedClientIds: otherFailed });
        return;
      }
    }
  }

  private applyResult(source: MonitoringSource, result: MonitoringSourceResult): void {
    if (source === 'PRTG') {
      // Sin configurar o sin primera lectura todavía: no es una caída, no hay banner.
      if (result.status === 'idle' || result.status === 'pending') {
        this.patch({
          loading: { ...this.state.loading, PRTG: false },
          sourceErrors: this.withoutError('PRTG'),
          prtgFailingSince: null,
          prtgPending: result.status === 'pending',
          items: this.replaceSource('PRTG', result.items),
        });
        return;
      }
      if (!result.ok) {
        this.applyPrtgDown(result.failingSince ?? result.readAt);
        return;
      }
      this.patch({
        loading: { ...this.state.loading, PRTG: false },
        sourceErrors: this.withoutError('PRTG'),
        prtgFailingSince: null,
        prtgHasData: true,
        prtgPending: false,
        items: this.replaceSource('PRTG', result.items),
      });
      return;
    }
    if (!result.ok) {
      this.applyFailure(source, result.error ?? 'Sin lectura');
      return;
    }
    if (source === 'BACKUP') this.hasBackupData = true;
    this.patch({
      loading: { ...this.state.loading, [source]: false },
      sourceErrors: this.withoutError(source),
      ...(source === 'BACKUP' ? { backupFailedClientIds: [] } : {}),
      items: this.replaceSource(source, result.items),
    });
  }

  /**
   * PRTG caído (ok:false o error HTTP): no es "sin lectura", se avisa con banner propio y se
   * conserva lo último leído. Sin hora del backend se usa la de la primera falla de la racha.
   */
  private applyPrtgDown(failingSince: string | null): void {
    this.patch({
      loading: { ...this.state.loading, PRTG: false },
      sourceErrors: this.withoutError('PRTG'),
      prtgPending: false,
      prtgFailingSince: failingSince ?? this.state.prtgFailingSince ?? new Date().toISOString(),
    });
  }

  private applyFailure(source: MonitoringSource, error: string): void {
    this.patch({
      loading: { ...this.state.loading, [source]: false },
      sourceErrors: { ...this.state.sourceErrors, [source]: error },
      items: this.replaceSource(source, []),
    });
  }

  private withoutError(source: MonitoringSource): Partial<Record<MonitoringSource, string>> {
    const { [source]: _removed, ...rest } = this.state.sourceErrors;
    return rest;
  }

  private replaceSource(source: MonitoringSource, items: MonitoringItem[]): MonitoringItem[] {
    return [...this.state.items.filter(i => i.source !== source), ...this.withLocalTickets(source, items)];
  }

  /** Reaplica los tickets abiertos acá sobre una lectura que arrancó antes que ellos. */
  private withLocalTickets(source: MonitoringSource, items: MonitoringItem[]): MonitoringItem[] {
    if (!this.localTickets.size) return items;
    const started = this.startedAt.get(source) ?? 0;
    return items.map(i => {
      const local = this.localTickets.get(i.id);
      if (!local) return i;
      if (started > local.at) {
        this.localTickets.delete(i.id);
        return i;
      }
      return i.odooTicketId === null ? { ...i, odooTicketId: local.odooTicketId } : i;
    });
  }

  private patch(changes: Partial<MonitoringState>): void {
    this.subject.next({ ...this.state, ...changes });
  }
}

/** Lectura más reciente entre los ítems guardados de Backups. */
function latestReadAt(items: MonitoringItem[]): string | null {
  const times = items
    .map(i => (i.detail.kind === 'BACKUP' ? Date.parse(i.detail.lastReadAt) : NaN))
    .filter(t => !Number.isNaN(t));
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

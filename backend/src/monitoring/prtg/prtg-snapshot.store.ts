import { Injectable } from '@nestjs/common';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';

/** idle = PRTG sin configurar · pending = sin lectura desde que arrancó el proceso · ok · down = racha de fallas. */
export type PrtgSourceStatus = 'idle' | 'pending' | 'ok' | 'down';

export interface PrtgSnapshot {
  status: PrtgSourceStatus;
  ok: boolean;
  error: string | null;
  /** Última lectura OK (null si no hubo ninguna). */
  readAt: string | null;
  /** Primera falla de la racha actual (null si la última lectura salió bien). */
  failingSince: string | null;
  items: MonitoringItemDto[];
}

/**
 * Última foto de PRTG en memoria del proceso (la arma el poll de 1 min). /monitoreo lee de acá y nunca le pega
 * a PRTG. Una lectura fallida conserva la última foto: el front la muestra con el aviso de PRTG sin conexión.
 */
@Injectable()
export class PrtgSnapshotStore {
  private items: MonitoringItemDto[] = [];
  private status: PrtgSourceStatus = 'pending';
  private ok = false;
  private error: string | null = 'Todavía sin lectura de PRTG';
  private readAt: string | null = null;
  private failingSince: string | null = null;
  private failures = 0;

  get consecutiveFailures(): number {
    return this.failures;
  }

  set(items: MonitoringItemDto[], readAt: Date): void {
    this.items = items;
    this.status = 'ok';
    this.ok = true;
    this.error = null;
    this.readAt = readAt.toISOString();
    this.failingSince = null;
    this.failures = 0;
  }

  fail(error: string, at: Date): void {
    if (this.failures === 0) this.failingSince = at.toISOString();
    this.failures++;
    this.status = 'down';
    this.ok = false;
    this.error = error;
  }

  /** PRTG sin configurar: no hay foto ni cuenta como caída (no dispara el aviso de PRTG sin conexión). */
  idle(error: string): void {
    this.items = [];
    this.status = 'idle';
    this.ok = false;
    this.error = error;
    this.readAt = null;
    this.failingSince = null;
    this.failures = 0;
  }

  /** Refleja un silencio recién guardado sin esperar al próximo poll. */
  markMuted(sensorObjid: number): void {
    this.items = this.items.map((i) =>
      i.detail.kind === 'PRTG' && i.detail.sensorObjid === sensorObjid ? { ...i, detail: { ...i.detail, muted: true } } : i,
    );
  }

  get(): PrtgSnapshot {
    return {
      status: this.status, ok: this.ok, error: this.error, readAt: this.readAt, failingSince: this.failingSince, items: [...this.items],
    };
  }
}

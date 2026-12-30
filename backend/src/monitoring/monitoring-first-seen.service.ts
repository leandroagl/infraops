import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { MonitoringItemFirstSeen } from './entities/monitoring-item-first-seen.entity';
import { MonitoringSourceSettings } from './entities/monitoring-source-settings.entity';
import type { MonitoringSource } from './dto/monitoring-item.dto';

@Injectable()
export class MonitoringFirstSeenService {
  constructor(
    @InjectRepository(MonitoringItemFirstSeen)
    private readonly repo: Repository<MonitoringItemFirstSeen>,
    @InjectRepository(MonitoringSourceSettings)
    private readonly settingsRepo: Repository<MonitoringSourceSettings>,
  ) {}

  /**
   * Alinea la tabla con los ítems activos de la fuente: inserta los nuevos (firstSeenAt = now),
   * borra los que dejaron de estar activos (si reaparecen cuentan como nuevos) y devuelve las filas activas.
   * Las filas cuyo itemId empieza con un keepPrefix (cliente ilegible en esta corrida) no se borran.
   */
  async sync(
    source: MonitoringSource, activeItemIds: string[], now: Date, keepPrefixes: string[] = [],
  ): Promise<Map<string, MonitoringItemFirstSeen>> {
    const prefix = `${source}:`;
    const settings = await this.settingsRepo.findOne({ where: { source } });
    const previousSync = settings?.lastSyncedAt ?? null;
    const active = new Set(activeItemIds);
    const existing = (await this.repo.find()).filter((r) => r.itemId.startsWith(prefix));

    const stale = existing
      .filter((r) => !active.has(r.itemId) && !keepPrefixes.some((k) => r.itemId.startsWith(k)))
      .map((r) => r.itemId);
    if (stale.length) await this.repo.delete(stale);

    const kept = existing.filter((r) => active.has(r.itemId));
    const known = new Set(kept.map((r) => r.itemId));
    const fresh = [...active]
      .filter((id) => !known.has(id))
      .map((itemId) => Object.assign(new MonitoringItemFirstSeen(), { itemId, firstSeenAt: now, autoTicketedAt: null, windowStartAt: previousSync }));
    if (fresh.length) await this.repo.save(fresh);

    // Solo la columna lastSyncedAt: nunca guardar una fila completa (pisaría un PATCH concurrente de equipo/tags).
    await this.settingsRepo.upsert({ source, lastSyncedAt: now }, ['source']);

    return new Map([...kept, ...fresh].map((r) => [r.itemId, r]));
  }

  /** Filas de esos ids (PRTG: marca "Ticket cerrado · sigue en alarma" sin sincronizar). */
  async findByIds(ids: string[]): Promise<MonitoringItemFirstSeen[]> {
    if (ids.length === 0) return [];
    return this.repo.findBy({ itemId: In(ids) });
  }

  async markTicketed(itemId: string, at: Date): Promise<void> {
    await this.repo.update(itemId, { autoTicketedAt: at });
  }
}

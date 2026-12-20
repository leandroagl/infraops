import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AppNotificationsService } from '../../app-notifications/app-notifications.service';
import { Client } from '../../clients/client.entity';
import { PrtgApiService } from '../../integrations/prtg/prtg-api.service';
import { PrtgMutesService } from '../../prtg/prtg-mutes.service';
import { PrtgProbesService } from '../../prtg/prtg-probes.service';
import { buildPrtgItems } from '../builders/prtg-items.builder';
import type { MonitoringItemDto } from '../dto/monitoring-item.dto';
import { EffectiveMonitoringRules, MonitoringSignalRulesService } from '../monitoring-signal-rules.service';
import { PrtgLifecycleService, PrtgRawAlarms } from './prtg-lifecycle.service';
import { PrtgSnapshotStore } from './prtg-snapshot.store';
import { PrtgTicketingService } from './prtg-ticketing.service';

/** Lecturas fallidas seguidas antes de avisar en la campana que PRTG no responde (nunca abre ticket). */
const UNREACHABLE_AFTER = 3;
const ALARM_STATUSES = [4, 5, 13, 14];

interface PrtgRead {
  /** Todo lo que está en alarma (incluye clientes inactivos): base del ciclo de vida, evita recuperaciones falsas. */
  all: MonitoringItemDto[];
  /** Lo que se muestra y se ticketea: solo clientes activos (sin inactivos ni probes sin asignar). */
  visible: MonitoringItemDto[];
  rules: EffectiveMonitoringRules;
  raw: PrtgRawAlarms;
}

/** Poll de PRTG cada 1 min: arma la foto de /monitoreo, abre tickets y sigue su ciclo de vida. */
@Injectable()
export class PrtgPollCron {
  private readonly logger = new Logger(PrtgPollCron.name);
  private polling = false;
  private releasing = false;

  constructor(
    private readonly api: PrtgApiService,
    private readonly probes: PrtgProbesService,
    private readonly mutes: PrtgMutesService,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly signalRules: MonitoringSignalRulesService,
    private readonly store: PrtgSnapshotStore,
    private readonly ticketing: PrtgTicketingService,
    private readonly lifecycle: PrtgLifecycleService,
    private readonly notifications: AppNotificationsService,
  ) {}

  /** Si la corrida anterior sigue en vuelo (PRTG lento), esta sale sin hacer nada. */
  @Cron('* * * * *')
  async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      await this.runPoll(new Date());
    } finally {
      this.polling = false;
    }
  }

  @Cron('*/15 * * * *')
  async releaseClosed(): Promise<void> {
    if (this.releasing) return;
    this.releasing = true;
    try {
      await this.lifecycle.releaseClosed(new Date());
    } catch (err) {
      this.logError('Chequeo de tickets PRTG cerrados FAIL', err);
    } finally {
      this.releasing = false;
    }
  }

  private async runPoll(now: Date): Promise<void> {
    let read: PrtgRead;
    try {
      read = await this.read();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // PRTG sin configurar (getPrtgDecrypted → 400) no es una caída.
      if (err instanceof BadRequestException) {
        this.store.idle(message);
        return;
      }
      // Lectura fallida: ni first-seen, ni aperturas, ni notas (una caída no puede recuperar ni reabrir nada).
      this.store.fail(message, now);
      await this.notifyIfUnreachable();
      return;
    }

    this.store.set(read.visible, now);
    try {
      await this.ticketing.openTickets(read.visible, read.rules, now);
    } catch (err) {
      this.logError('Tickets automáticos PRTG FAIL', err);
    }
    try {
      await this.lifecycle.process(read.all, read.raw, now);
    } catch (err) {
      this.logError('Ciclo de vida de tickets PRTG FAIL', err);
    }
  }

  private async read(): Promise<PrtgRead> {
    const [sensors, probes, mapping, muted, rules, urlTemplate] = await Promise.all([
      this.api.getAlarmSensors(),
      this.api.getProbes(),
      this.probes.clientByProbe(),
      this.mutes.mutedIds(),
      this.signalRules.getEffective(),
      // La URL base se resuelve una vez por corrida: el builder necesita un armado sincrónico.
      this.api.sensorUrl(0),
    ]);

    const clientIds = [...new Set([...mapping.values()].map((m) => m.clientId))];
    const clients = clientIds.length
      ? await this.clientRepo.find({ where: { id: In(clientIds) }, select: { id: true, name: true, isActive: true } })
      : [];
    const byId = new Map(clients.map((c) => [c.id, c]));
    const clientByProbe = new Map<number, { clientId: string; clientName: string }>();
    for (const [probeObjid, m] of mapping) {
      const client = byId.get(m.clientId);
      if (client) clientByProbe.set(probeObjid, { clientId: client.id, clientName: client.name });
    }

    const all = buildPrtgItems({
      sensors, probes, clientByProbe, muted, resolve: rules.resolve,
      sensorUrl: (objid) => urlTemplate.replace(/=0$/, `=${objid}`),
    });
    const visible = all.filter((i) => i.clientId !== null && byId.get(i.clientId)?.isActive === true);
    const alarming = sensors.filter((s) => ALARM_STATUSES.includes(s.statusRaw));
    const raw: PrtgRawAlarms = {
      sensorObjids: new Set(alarming.map((s) => s.objid)),
      deviceObjids: new Set(alarming.map((s) => s.deviceObjid)),
      disconnectedProbeObjids: new Set(probes.filter((p) => !p.connected).map((p) => p.objid)),
    };
    return { all, visible, rules, raw };
  }

  /** Una sola notificación por racha: exactamente al llegar a la 3ª falla seguida. */
  private async notifyIfUnreachable(): Promise<void> {
    if (this.store.consecutiveFailures !== UNREACHABLE_AFTER) return;
    try {
      await this.notifications.create('PRTG_UNREACHABLE', { since: this.store.get().failingSince });
    } catch (err) {
      this.logError('No se pudo crear el aviso de PRTG sin conexión', err);
    }
  }

  private logError(message: string, err: unknown): void {
    this.logger.error(`${message}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

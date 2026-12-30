import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import * as https from 'https';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { PrtgAlarmSensor, PrtgProbe } from './prtg.types';

const ALARM_STATUSES = [4, 5, 13, 14];
const TIMEOUT_MS = 15000;
const SENSOR_COLUMNS = 'objid,name,device,parentid,group,probe,status,status_raw,message,lastvalue,downtimesince,tags';

interface RawSensor {
  objid: number;
  name: string;
  device: string;
  parentid: number;
  group: string;
  probe: string;
  status_raw: number;
  message?: string | null;
  lastvalue?: string | null;
  /** Segundos en Down (número); `downtimesince` es solo el texto "76 d". */
  downtimesince_raw?: number | string | null;
  tags?: string | null;
}

interface RawProbe { objid: number; name: string; condition?: string | null }

/** `downtimesince_raw` (segundos en Down) → fecha ISO de inicio; vacío o no numérico → null. */
function downSinceIso(raw: number | string | null | undefined, now: number): string | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return new Date(now - seconds * 1000).toISOString();
}

/** Solo lectura (GET) contra la API de PRTG. Ver docs/prtg/api.md. */
@Injectable()
export class PrtgApiService {
  private readonly logger = new Logger(PrtgApiService.name);

  constructor(private readonly cfg: IntegrationConfigService) {}

  async getAlarmSensors(): Promise<PrtgAlarmSensor[]> {
    const [probes, raw] = await Promise.all([
      this.getProbes(),
      this.table<RawSensor>('sensors', SENSOR_COLUMNS, ALARM_STATUSES.map((s) => ['filter_status', String(s)] as [string, string])),
    ]);
    // Los sensores solo traen el NOMBRE de la probe: el objid se resuelve por nombre (ver docs/prtg/api.md).
    const probeByName = new Map(probes.map((p) => [p.name, p.objid]));
    const alarming = raw.filter((r) => ALARM_STATUSES.includes(Number(r.status_raw)));
    const unknown = [...new Set(alarming.map((r) => r.probe).filter((name) => !probeByName.has(name)))];
    if (unknown.length) {
      this.logger.warn(`Sensores con probe desconocida (quedan con probeObjid 0): ${unknown.join(', ')}`);
    }
    const now = Date.now();
    return alarming
      .map((r) => ({
        objid: r.objid,
        name: r.name,
        deviceObjid: r.parentid,
        deviceName: r.device,
        group: r.group,
        probeObjid: probeByName.get(r.probe) ?? 0,
        probeName: r.probe,
        statusRaw: Number(r.status_raw),
        message: stripHtml(r.message),
        lastValue: r.lastvalue ?? '',
        downSince: downSinceIso(r.downtimesince_raw, now),
        tags: (r.tags ?? '').split(/\s+/).filter(Boolean),
      }));
  }

  async getProbes(): Promise<PrtgProbe[]> {
    // content=probes devuelve todo el árbol (grupos, devices, sensores, nodos internos):
    // las probes reales son las únicas filas con "condition" (Connected / Disconnected).
    const raw = await this.table<RawProbe>('probes', 'objid,name,condition');
    return raw
      .filter((p) => (p.condition ?? '').trim() !== '')
      .map((p) => ({ objid: p.objid, name: p.name, connected: !/disconnect/i.test(p.condition ?? '') }));
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      const probes = await this.getProbes();
      return { ok: true, message: `Conexión exitosa (${probes.length} probes)` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'Error desconocido' };
    }
  }

  async sensorUrl(objid: number): Promise<string> {
    const { url } = await this.cfg.getPrtgDecrypted();
    return `${url.replace(/\/+$/, '')}/sensor.htm?id=${objid}`;
  }

  private async table<T>(content: string, columns: string, extra: Array<[string, string]> = []): Promise<T[]> {
    let rows: unknown;
    const { url, apiToken, rejectUnauthorized } = await this.cfg.getPrtgDecrypted();
    const params = new URLSearchParams([['content', content], ['columns', columns], ['count', '*'], ...extra]);
    params.set('apitoken', apiToken);
    try {
      const res = await axios.get(`${url.replace(/\/+$/, '')}/api/table.json`, {
        params,
        httpsAgent: new https.Agent({ rejectUnauthorized }),
        timeout: TIMEOUT_MS,
      });
      rows = res.data?.[content];
    } catch (e) {
      const err = e as { message?: string; response?: { status?: number } };
      const status = err.response?.status;
      const msg = String(err.message ?? 'error de conexión').split(apiToken).join('***');
      throw new Error(status ? `PRTG respondió HTTP ${status}` : `No se pudo conectar con PRTG: ${msg}`);
    }
    // Un 200 sin la tabla (página de login, proxy) es una lectura fallida, nunca "sin alarmas".
    if (!Array.isArray(rows)) throw new Error(`PRTG devolvió una respuesta inesperada (sin "${content}")`);
    return rows as T[];
  }
}

function stripHtml(s: string | null | undefined): string {
  return (s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

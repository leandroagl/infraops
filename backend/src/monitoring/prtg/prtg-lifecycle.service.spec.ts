import { PrtgLifecycleService, PrtgRawAlarms } from './prtg-lifecycle.service';
import type { MonitoringItemDto, PrtgItemDetail, PrtgTicketLabel } from '../dto/monitoring-item.dto';
import type { MonitoringTicket } from '../entities/monitoring-ticket.entity';

// 17:05 UTC = 14:05 en Argentina (UTC-3, sin horario de verano).
const NOW = new Date('2026-12-20T17:05:00Z');
const minAgo = (m: number): Date => new Date(NOW.getTime() - m * 60_000);
const CLIENT = 'client-1';

function sensor(objid: number, signalKey = 'prtg.sensor_down', over: Partial<PrtgItemDetail> = {}): MonitoringItemDto {
  return {
    id: `PRTG:${CLIENT}:sensor:${objid}`, source: 'PRTG', signalKey, provider: 'PRTG',
    severity: signalKey === 'prtg.sensor_warning' ? 'WARN' : 'CRIT', clientId: CLIENT, clientName: 'Atalaya',
    title: `Sensor ${objid} · SRV01`, subtitle: 'Timeout', count: 1, since: null, odooTicketId: null,
    detail: {
      kind: 'PRTG', level: 'sensor', probeObjid: 100, probeName: 'Probe A', deviceObjid: 10, deviceName: 'SRV01',
      sensorObjid: objid, sensorName: `Sensor ${objid}`, group: 'G', message: 'Timeout', lastValue: null, prtgUrl: null,
      acknowledged: false, muted: false, absorbed: [], absorbedItemIds: [], state: 'ACTIVE', recoveredAt: null, ...over,
    },
  };
}

function device(absorbedItemIds: string[]): MonitoringItemDto {
  const base = sensor(0);
  return {
    ...base, id: `PRTG:${CLIENT}:device:10`, signalKey: 'prtg.device_down', title: 'Device SRV01 caído',
    detail: { ...(base.detail as PrtgItemDetail), level: 'device', sensorObjid: null, sensorName: null, absorbedItemIds },
  };
}

function label(over: Partial<PrtgTicketLabel> = {}): PrtgTicketLabel {
  return {
    clientName: 'Atalaya', probeName: 'Probe A', deviceName: 'SRV01', sensorName: 'Sensor 1', message: 'Timeout',
    signalKey: 'prtg.sensor_down', level: 'sensor', absorbedItemIds: [], probeObjid: 100, deviceObjid: 10, ...over,
  };
}

function row(itemId: string, odooTicketId: number, over: Partial<MonitoringTicket> = {}): MonitoringTicket {
  return {
    id: `row-${itemId}`, itemId, clientId: CLIENT, odooTicketId, createdAt: minAgo(42), resolvedAt: null,
    recoveredAt: null, label: label(), ...over,
  } as MonitoringTicket;
}

/** Alarmas crudas de PRTG en la lectura (sensores 4/5/13/14, sus devices, probes desconectadas). */
function raw(over: { sensors?: number[]; devices?: number[]; probes?: number[] } = {}): PrtgRawAlarms {
  return {
    sensorObjids: new Set(over.sensors ?? []),
    deviceObjids: new Set(over.devices ?? []),
    disconnectedProbeObjids: new Set(over.probes ?? []),
  };
}
const NONE = raw();

describe('PrtgLifecycleService', () => {
  let tickets: {
    findOpenByPrefix: jest.Mock; setRecovered: jest.Mock; updateLabel: jest.Mock; resolveByOdooTicket: jest.Mock;
  };
  let odoo: { postSystemNote: jest.Mock; getClosedTicketIds: jest.Mock };
  let rows: MonitoringTicket[];
  let service: PrtgLifecycleService;

  beforeEach(() => {
    rows = [];
    tickets = {
      findOpenByPrefix: jest.fn(async () => rows),
      setRecovered: jest.fn(async () => undefined),
      updateLabel: jest.fn(async () => undefined),
      resolveByOdooTicket: jest.fn(async () => undefined),
    };
    odoo = { postSystemNote: jest.fn(async () => undefined), getClosedTicketIds: jest.fn(async () => []) };
    service = new PrtgLifecycleService(tickets as never, odoo as never);
  });

  it('(4) el sensor desaparece de PRTG → setRecovered(now) y una nota de recuperación', async () => {
    rows = [row(sensor(1).id, 77)];

    await service.process([], NONE, NOW);

    expect(tickets.setRecovered).toHaveBeenCalledWith([`row-${sensor(1).id}`], NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledTimes(1);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Recuperado 14:05 · estuvo en alarma 42 min — Sensor 1 · SRV01');
  });

  it('(4b) la duración se mide desde que la corrida vio la alarma por primera vez, no desde el ticket', async () => {
    const s = sensor(1);
    await service.process([], NONE, minAgo(60)); // primera corrida del proceso: lo ya activo no tiene inicio conocido
    await service.process([s], NONE, minAgo(20)); // aparece ahora
    rows = [row(s.id, 77)];

    await service.process([], NONE, NOW);

    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, expect.stringContaining('estuvo en alarma 20 min'));
  });

  it('(5) sensor absorbido por un device presente → no se recupera ni se anota', async () => {
    const s = sensor(1);
    rows = [row(s.id, 77)];

    await service.process([device([s.id])], raw({ sensors: [1], devices: [10] }), NOW);

    expect(tickets.setRecovered).not.toHaveBeenCalledWith(expect.arrayContaining([`row-${s.id}`]), NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
  });

  describe('recuperación solo si la alarma cruda ya no está en PRTG', () => {
    it('señal desactivada (el builder no emite el ítem) pero el sensor sigue en alarma → sin recuperación', async () => {
      rows = [row(sensor(1).id, 77)];
      await service.process([], raw({ sensors: [1], devices: [10] }), NOW);
      expect(tickets.setRecovered).not.toHaveBeenCalledWith(expect.arrayContaining([`row-${sensor(1).id}`]), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
    });

    it('probe desmapeada (el id pasa a PRTG:none:…) con el sensor en alarma → sin recuperación', async () => {
      rows = [row(sensor(1).id, 77)];
      const unmapped = { ...sensor(1), id: 'PRTG:none:sensor:1', clientId: null };
      await service.process([unmapped], raw({ sensors: [1], devices: [10] }), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
    });

    it('probe desconectada sobre una fila de device → sin recuperación', async () => {
      rows = [row(`PRTG:${CLIENT}:device:10`, 77, { label: label({ level: 'device', sensorName: null }) })];
      await service.process([], raw({ probes: [100] }), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
    });

    it('probe desconectada con sus sensores en Unknown (fuera de la lista de alarmas) → sin recuperación', async () => {
      rows = [row(sensor(1).id, 77)];
      await service.process([], raw({ probes: [100] }), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
    });

    it('device con algún sensor en alarma → la fila del device no se recupera; sin alarmas sí', async () => {
      rows = [row(`PRTG:${CLIENT}:device:10`, 77, { label: label({ level: 'device', sensorName: null }) })];
      await service.process([], raw({ sensors: [5], devices: [10] }), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
      await service.process([], NONE, NOW);
      expect(odoo.postSystemNote).toHaveBeenCalledWith(77, expect.stringContaining('Recuperado 14:05'));
    });

    it('probe reconectada → la fila de probe se recupera', async () => {
      rows = [row(`PRTG:${CLIENT}:probe:100`, 77, { label: label({ level: 'probe', deviceName: null, sensorName: null }) })];
      await service.process([], raw({ probes: [100] }), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
      await service.process([], raw({ sensors: [9] }), NOW);
      expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Recuperado 14:05 · estuvo en alarma 42 min — Probe Probe A sin conexión');
    });

    it('recuperación genuina (otro sensor sigue en alarma) sí anota', async () => {
      rows = [row(sensor(1).id, 77)];
      await service.process([sensor(2)], raw({ sensors: [2], devices: [10] }), NOW);
      expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Recuperado 14:05 · estuvo en alarma 42 min — Sensor 1 · SRV01');
    });
  });

  it('si updateLabel falla, no postea "Pasó a Down" (reintenta la próxima corrida) y la corrida sigue', async () => {
    const s = sensor(1, 'prtg.sensor_down');
    rows = [row(s.id, 77, { label: label({ signalKey: 'prtg.sensor_warning' }) }), row(sensor(2).id, 78)];
    tickets.updateLabel.mockRejectedValueOnce(new Error('DB'));

    await expect(service.process([s], raw({ sensors: [1], devices: [10] }), NOW)).resolves.toBeUndefined();

    expect(odoo.postSystemNote).not.toHaveBeenCalledWith(77, expect.anything());
    expect(odoo.postSystemNote).toHaveBeenCalledWith(78, expect.stringContaining('Recuperado'));

    await service.process([s], raw({ sensors: [1], devices: [10] }), NOW);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Pasó a Down — Sensor 1 · SRV01');
  });

  describe('recuperación masiva sospechosa', () => {
    it('3 de 5 filas recuperadas en una corrida (≥3 y más de la mitad) → no marca ni anota ninguna', async () => {
      rows = [1, 2, 3, 4, 5].map((n) => row(sensor(n).id, 70 + n));
      await service.process([sensor(4), sensor(5)], raw({ sensors: [4, 5], devices: [10] }), NOW);
      expect(tickets.setRecovered).not.toHaveBeenCalledWith(expect.arrayContaining([expect.any(String)]), NOW);
      expect(odoo.postSystemNote).not.toHaveBeenCalled();
    });

    it('3 de 6 (no más de la mitad) → se recuperan normalmente', async () => {
      rows = [1, 2, 3, 4, 5, 6].map((n) => row(sensor(n).id, 70 + n));
      await service.process([4, 5, 6].map((n) => sensor(n)), raw({ sensors: [4, 5, 6], devices: [10] }), NOW);
      expect(tickets.setRecovered).toHaveBeenCalledWith([1, 2, 3].map((n) => `row-${sensor(n).id}`), NOW);
      expect(odoo.postSystemNote).toHaveBeenCalledTimes(3);
    });

    it('2 de 2 (menos de 3) → se recuperan normalmente', async () => {
      rows = [1, 2].map((n) => row(sensor(n).id, 70 + n));
      await service.process([], NONE, NOW);
      expect(tickets.setRecovered).toHaveBeenCalledWith([1, 2].map((n) => `row-${sensor(n).id}`), NOW);
      expect(odoo.postSystemNote).toHaveBeenCalledTimes(2);
    });
  });

  it('(6) un recuperado vuelve a alarma → setRecovered(null) y nota de rebote', async () => {
    const s = sensor(1);
    rows = [row(s.id, 77, { recoveredAt: minAgo(5) })];

    await service.process([s], NONE, NOW);

    expect(tickets.setRecovered).toHaveBeenCalledWith([`row-${s.id}`], null);
    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Volvió a alarma 14:05 — Sensor 1 · SRV01');
  });

  it('un recuperado que sigue ausente no recibe otra nota', async () => {
    rows = [row(sensor(1).id, 77, { recoveredAt: minAgo(5) })];
    await service.process([], NONE, NOW);
    expect(odoo.postSystemNote).not.toHaveBeenCalled();
    expect(tickets.setRecovered).not.toHaveBeenCalledWith(expect.arrayContaining([`row-${sensor(1).id}`]), expect.anything());
  });

  it('(7) Warning → Down con fila abierta → nota "Pasó a Down" y etiqueta actualizada', async () => {
    const s = sensor(1, 'prtg.sensor_down');
    rows = [row(s.id, 77, { label: label({ signalKey: 'prtg.sensor_warning' }) })];

    await service.process([s], NONE, NOW);

    expect(odoo.postSystemNote).toHaveBeenCalledWith(77, 'Pasó a Down — Sensor 1 · SRV01');
    expect(tickets.updateLabel).toHaveBeenCalledWith(`row-${s.id}`, expect.objectContaining({ signalKey: 'prtg.sensor_down' }));
  });

  it('(8) dos recuperaciones del mismo ticket agrupado → una sola nota con ambas', async () => {
    const a = sensor(1);
    const b = sensor(2);
    rows = [
      row(`PRTG:${CLIENT}:group:${minAgo(30).getTime()}`, 88, { label: label({ level: 'group', absorbedItemIds: [a.id, b.id] }) }),
      row(a.id, 88),
      row(b.id, 88, { label: label({ sensorName: 'Sensor 2' }) }),
    ];

    await service.process([], NONE, NOW);

    expect(odoo.postSystemNote).toHaveBeenCalledTimes(1);
    const [ticketId, note] = odoo.postSystemNote.mock.calls[0];
    expect(ticketId).toBe(88);
    expect(note.split('\n')).toEqual([
      'Recuperado 14:05 · estuvo en alarma 42 min — Sensor 1 · SRV01',
      'Recuperado 14:05 · estuvo en alarma 42 min — Sensor 2 · SRV01',
    ]);
    // La fila sintética del grupo nunca se da por recuperada.
    expect(tickets.setRecovered).toHaveBeenCalledWith([`row-${a.id}`, `row-${b.id}`], NOW);
  });

  it('una nota que falla no corta la corrida', async () => {
    rows = [row(sensor(1).id, 77), row(sensor(2).id, 78)];
    odoo.postSystemNote.mockRejectedValueOnce(new Error('Odoo caído'));

    await expect(service.process([], NONE, NOW)).resolves.toBeUndefined();
    expect(odoo.postSystemNote).toHaveBeenCalledTimes(2);
  });

  it('(9) releaseClosed resuelve las filas del ticket cerrado en Odoo', async () => {
    rows = [row(sensor(1).id, 77), row(sensor(2).id, 77), row(sensor(3).id, 78)];
    odoo.getClosedTicketIds.mockResolvedValue([77]);

    await service.releaseClosed(NOW);

    expect(odoo.getClosedTicketIds).toHaveBeenCalledWith([77, 78]);
    expect(tickets.resolveByOdooTicket).toHaveBeenCalledWith([77], NOW);
  });

  it('(9b) releaseClosed con Odoo caído no resuelve nada', async () => {
    rows = [row(sensor(1).id, 77)];
    odoo.getClosedTicketIds.mockRejectedValue(new Error('Odoo caído'));

    await expect(service.releaseClosed(NOW)).resolves.toBeUndefined();
    expect(tickets.resolveByOdooTicket).not.toHaveBeenCalled();
  });
});

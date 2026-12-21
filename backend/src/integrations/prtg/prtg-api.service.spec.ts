import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import axios from 'axios';
import { PrtgApiService } from './prtg-api.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

jest.mock('axios');
const mockedGet = axios.get as jest.Mock;

const CREDS = { url: 'https://prtg.test/', apiToken: 'SECRET-TOKEN', rejectUnauthorized: false };

const row = (over: Record<string, unknown> = {}) => ({
  objid: 100, name: 'Ping', device: 'SRV01', parentid: 50, group: 'Servers', probe: 'Probe A',
  status: 'Down', status_raw: 5, message: '<div class="status">Timeout</div>', lastvalue: '-',
  downtimesince: '5 d', downtimesince_raw: 432000, tags: 'pingsensor  snmp ', ...over,
});

describe('PrtgApiService', () => {
  let service: PrtgApiService;

  beforeAll(() => jest.useFakeTimers({ now: new Date('2026-12-20T12:00:00.000Z'), doNotFake: ['nextTick', 'setImmediate'] }));
  afterAll(() => jest.useRealTimers());

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        PrtgApiService,
        { provide: IntegrationConfigService, useValue: { getPrtgDecrypted: jest.fn().mockResolvedValue(CREDS) } },
      ],
    }).compile();
    service = module.get(PrtgApiService);
  });

  const route = (probes: unknown[], sensors: unknown[]) =>
    mockedGet.mockImplementation((_url: string, cfg: { params: URLSearchParams }) => {
      const content = cfg.params.get('content');
      return Promise.resolve({ data: content === 'probes' ? { probes } : { sensors } });
    });

  describe('getAlarmSensors', () => {
    it('maps rows, resolves probe objid by name, strips html and splits tags', async () => {
      route([
        { objid: 7, name: 'Probe A', status_raw: 3, condition: 'Connected' },
        { objid: 3130, name: 'Probe A', status_raw: '', condition: '' },
      ], [row()]);
      const [s] = await service.getAlarmSensors();
      expect(s).toEqual({
        objid: 100, name: 'Ping', deviceObjid: 50, deviceName: 'SRV01', group: 'Servers',
        probeObjid: 7, probeName: 'Probe A', statusRaw: 5, message: 'Timeout', lastValue: '-',
        downSince: '2026-12-15T12:00:00.000Z', tags: ['pingsensor', 'snmp'],
      });
    });

    it('requests alarm statuses, high count, apitoken, 15s timeout, url without trailing slash', async () => {
      route([], []);
      await service.getAlarmSensors();
      const [url, cfg] = mockedGet.mock.calls.find(([, c]) => c.params.get('content') === 'sensors');
      expect(url).toBe('https://prtg.test/api/table.json');
      expect(cfg.params.getAll('filter_status')).toEqual(['4', '5', '13', '14']);
      expect(cfg.params.get('count')).toBe('*');
      expect(cfg.params.get('apitoken')).toBe('SECRET-TOKEN');
      expect(cfg.timeout).toBe(15000);
    });

    // downtimesince es texto ("5 d"); la fecha sale de downtimesince_raw (segundos) restado a ahora.
    it('maps empty or non-numeric downtimesince_raw to null', async () => {
      route([], [
        row({ downtimesince: '', downtimesince_raw: '' }),
        row({ objid: 101, downtimesince: '-', downtimesince_raw: '-' }),
        row({ objid: 102, downtimesince: null, downtimesince_raw: null }),
      ]);
      const res = await service.getAlarmSensors();
      expect(res.map((s) => s.downSince)).toEqual([null, null, null]);
    });

    it('drops statuses outside 4, 5, 13, 14', async () => {
      route([], [row({ status_raw: 3 }), row({ objid: 2, status_raw: 14 }), row({ objid: 3, status_raw: 7 })]);
      const res = await service.getAlarmSensors();
      expect(res.map((s) => s.objid)).toEqual([2]);
    });

    it('uses probeObjid 0 when the probe name is unknown', async () => {
      route([], [row()]);
      const [s] = await service.getAlarmSensors();
      expect(s.probeObjid).toBe(0);
    });

    it('warns once per read listing the unknown probe names', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      route([{ objid: 1, name: 'Probe A', status_raw: 3, condition: 'Connected' }], [
        row({ objid: 1, probe: 'Probe X' }), row({ objid: 2, probe: 'Probe X' }), row({ objid: 3, probe: 'Probe Y' }),
        row({ objid: 4, probe: 'Probe A' }),
      ]);
      await service.getAlarmSensors();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('Probe X, Probe Y');
      warn.mockRestore();
    });

    it('does not warn when every probe name matches', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      route([{ objid: 1, name: 'Probe A', status_raw: 3, condition: 'Connected' }], [row()]);
      await service.getAlarmSensors();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('handles empty tags', async () => {
      route([], [row({ tags: '' })]);
      const [s] = await service.getAlarmSensors();
      expect(s.tags).toEqual([]);
    });
  });

  describe('getProbes', () => {
    // content=probes devuelve TODO el árbol (grupos, devices, sensores, nodos internos);
    // las probes reales son las únicas filas con "condition" (verificado con prtg:explore).
    it('keeps only rows with condition and maps connected from it', async () => {
      route([
        { objid: -10, name: 'momoroot', status_raw: '', condition: '' },
        { objid: 1, name: 'ONDRA', status_raw: 3, condition: 'Connected' },
        { objid: 2398, name: 'ONDRA', status_raw: '', condition: '' },
        { objid: 2380, name: 'Uptime', status_raw: 5, condition: '' },
        { objid: 2857, name: 'Atalaya', status_raw: 5, condition: 'Disconnected' },
      ], []);
      expect(await service.getProbes()).toEqual([
        { objid: 1, name: 'ONDRA', connected: true },
        { objid: 2857, name: 'Atalaya', connected: false },
      ]);
    });

    it('requests the condition column', async () => {
      route([], []);
      await service.getProbes();
      const [, cfg] = mockedGet.mock.calls.find(([, c]) => c.params.get('content') === 'probes');
      expect(cfg.params.get('columns')).toContain('condition');
    });
  });

  describe('errors', () => {
    it('rejects with readable message on HTTP error without leaking the token', async () => {
      mockedGet.mockRejectedValue({ message: 'Request failed with SECRET-TOKEN', response: { status: 401 } });
      const err = (await service.getProbes().catch((e: unknown) => e)) as Error;
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toContain('401');
      expect(err.message).not.toContain('SECRET-TOKEN');
    });
  });

  describe('unexpected body', () => {
    it('rejects when a 200 response has no array (login/proxy page): never read as "no alarms"', async () => {
      mockedGet.mockResolvedValue({ data: '<html>Login</html>' });
      await expect(service.getProbes()).rejects.toThrow('respuesta inesperada');
      mockedGet.mockResolvedValue({ data: { prtgversion: '24' } });
      await expect(service.getAlarmSensors()).rejects.toThrow('respuesta inesperada');
    });
  });

  describe('testConnection', () => {
    it('returns ok when probes are readable', async () => {
      route([{ objid: 1, name: 'A', status_raw: 3, condition: 'Connected' }], []);
      const r = await service.testConnection();
      expect(r.ok).toBe(true);
    });

    it('never throws: returns ok false with message', async () => {
      mockedGet.mockRejectedValue({ message: 'ECONNREFUSED' });
      const r = await service.testConnection();
      expect(r.ok).toBe(false);
      expect(r.message).toContain('ECONNREFUSED');
    });

    it('returns ok false when not configured', async () => {
      (service as unknown as { cfg: { getPrtgDecrypted: jest.Mock } }).cfg.getPrtgDecrypted.mockRejectedValue(new Error('PRTG no configurado'));
      const r = await service.testConnection();
      expect(r).toEqual({ ok: false, message: 'PRTG no configurado' });
    });
  });

  it('sensorUrl builds the sensor page url', async () => {
    expect(await service.sensorUrl(42)).toBe('https://prtg.test/sensor.htm?id=42');
  });
});

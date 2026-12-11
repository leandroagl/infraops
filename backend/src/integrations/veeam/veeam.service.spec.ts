// backend/src/integrations/veeam/veeam.service.spec.ts
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { AxiosResponse } from 'axios';
import { VeeamService } from './veeam.service';

const mockHttpService = { post: jest.fn(), get: jest.fn() };

describe('VeeamService', () => {
  let svc: VeeamService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        VeeamService,
        { provide: HttpService, useValue: mockHttpService },
      ],
    }).compile();
    svc = module.get(VeeamService);
    jest.clearAllMocks();
  });

  const mockAxios = <T>(data: T): AxiosResponse<T> =>
    ({ data, status: 200, statusText: 'OK', headers: {}, config: {} as any });

  const mockAxiosError = (status: number) =>
    throwError(() => ({ response: { status, data: {} } }));

  describe('authenticate', () => {
    it('debería autenticar con primera versión candidata y devolver token y versión', async () => {
      mockHttpService.post.mockReturnValue(of(mockAxios({ access_token: 'tok123' })));
      const result = await (svc as any).authenticate('host', 9419, 'user', 'pass');
      expect(result.token).toBe('tok123');
      expect(result.version).toBe('1.1-rev2');
      expect(mockHttpService.post).toHaveBeenCalledTimes(1);
    });

    it('debería reintentar con versión anterior si recibe 400', async () => {
      mockHttpService.post
        .mockReturnValueOnce(mockAxiosError(400))
        .mockReturnValueOnce(of(mockAxios({ access_token: 'tok456' })));
      const result = await (svc as any).authenticate('host', 9419, 'user', 'pass');
      expect(result.token).toBe('tok456');
      expect(result.version).toBe('1.1-rev1');
      expect(mockHttpService.post).toHaveBeenCalledTimes(2);
    });

    it('debería lanzar error si todas las versiones fallan con 400', async () => {
      mockHttpService.post.mockReturnValue(mockAxiosError(400));
      await expect((svc as any).authenticate('host', 9419, 'user', 'pass'))
        .rejects.toThrow('No se encontró versión de API compatible');
    });

    it('debería lanzar error inmediatamente ante error no-400 sin reintentar', async () => {
      mockHttpService.post.mockReturnValue(mockAxiosError(401));
      try {
        await (svc as any).authenticate('host', 9419, 'user', 'bad');
        fail('debería haber lanzado error');
      } catch (err: any) {
        expect(err?.response?.status).toBe(401);
      }
      expect(mockHttpService.post).toHaveBeenCalledTimes(1);
    });

    it('debería lanzar Authentication failed si el servidor responde sin access_token', async () => {
      mockHttpService.post.mockReturnValue(of(mockAxios({ error: 'invalid_grant' })));
      await expect((svc as any).authenticate('host', 9419, 'user', 'bad'))
        .rejects.toThrow('Authentication failed');
    });
  });

  describe('getJobStatuses', () => {
    const job = (id: string, name: string) => ({ id, name, type: 'Backup', isDisabled: false });
    const session = (jobId: string, sessionType: string, hoursAgo = 1) => {
      const t = new Date(Date.now() - hoursAgo * 3600000).toISOString();
      return { sessionType, jobId, state: 'Stopped', creationTime: t, endTime: t, result: { result: 'Success', message: 'ok' } };
    };

    const mockVeeam = (jobs: unknown[], sessions: unknown[]) => {
      mockHttpService.post.mockReturnValue(of(mockAxios({ access_token: 'tok' })));
      mockHttpService.get.mockImplementation((url: string) =>
        of(mockAxios({ data: url.endsWith('/jobs') ? jobs : sessions })));
    };

    it('toma la sesión de un job aunque el sessionType no sea BackupJob (API 1.0 usa "Job")', async () => {
      mockVeeam([job('j1', 'DC')], [session('j1', 'Job')]);
      const [status] = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(status.lastResult).toBe('Success');
      expect(status.hoursAgo).not.toBeNull();
    });

    it('API 1.0: la sesión trae jobId null → se asocia por nombre del job', async () => {
      const t = new Date(Date.now() - 5 * 3600000).toISOString();
      const sinJobId = (name: string) => ({
        sessionType: 'Job', jobId: null, name, state: 'Stopped', creationTime: t, endTime: t,
        result: { result: 'Success', message: 'ok' },
      });
      mockVeeam([job('j1', '1.- DC'), job('j2', '2.- DC2')], [sinJobId('2.- DC2'), sinJobId('1.- DC')]);
      const result = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(result.map(r => r.lastResult)).toEqual(['Success', 'Success']);
      expect(result[0].hoursAgo).toBeGreaterThan(4);
    });

    it('con jobId null toma la sesión más reciente del nombre', async () => {
      const mk = (hoursAgo: number, result: string) => {
        const t = new Date(Date.now() - hoursAgo * 3600000).toISOString();
        return { sessionType: 'Job', jobId: null, name: '1.- DC', state: 'Stopped', creationTime: t, endTime: t, result: { result, message: '' } };
      };
      mockVeeam([job('j1', '1.- DC')], [mk(2, 'Failed'), mk(26, 'Success')]);
      const [status] = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(status.lastResult).toBe('Failed');
    });

    it('con jobId null ignora sesiones cuyo nombre no es de ningún job', async () => {
      const t = new Date().toISOString();
      mockVeeam([job('j1', '1.- DC')], [
        { sessionType: 'Infrastructure', jobId: null, name: 'Rescan', state: 'Stopped', creationTime: t, endTime: t, result: { result: 'Success', message: '' } },
      ]);
      const [status] = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(status.lastResult).toBeNull();
    });

    it('ignora sesiones que no pertenecen a ningún job (infraestructura, retención)', async () => {
      mockVeeam(
        [job('j1', 'DC')],
        [session('infra-1', 'Infrastructure', 0.1), session('j1', 'BackupJob', 5)],
      );
      const result = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(result).toHaveLength(1);
      expect(result[0].jobId).toBe('j1');
      expect(result[0].hoursAgo).toBeGreaterThan(4);
    });

    it('usa la sesión más reciente de cada job', async () => {
      const newest = session('j1', 'BackupJob', 1);
      const older = { ...session('j1', 'BackupJob', 30), result: { result: 'Failed', message: 'x' } };
      mockVeeam([job('j1', 'DC')], [newest, older]);
      const [status] = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(status.lastResult).toBe('Success');
    });

    it('loguea un warn con los sessionType vistos cuando un job queda sin sesión', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      mockVeeam([job('j1', 'DC'), job('j2', 'DC2')], [session('j1', 'Job')]);
      const result = await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(result[1].lastResult).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      const msg = String(warn.mock.calls[0][0]);
      expect(msg).toContain('host:9419');
      expect(msg).toContain('DC2');
      expect(msg).toContain('Job');
      warn.mockRestore();
    });

    describe('paginado de sesiones', () => {
      const PAGE = 500;
      const malware = (n: number) => Array.from({ length: n }, () => session('mw', 'MalwareDetection', 0.5));

      // pages[i] = respuesta para skip = i * PAGE
      const mockPaged = (jobs: unknown[], pages: unknown[][]) => {
        mockHttpService.post.mockReturnValue(of(mockAxios({ access_token: 'tok' })));
        mockHttpService.get.mockImplementation((url: string, cfg: { params?: { skip?: number } }) => {
          if (url.endsWith('/jobs')) return of(mockAxios({ data: jobs }));
          const idx = (cfg?.params?.skip ?? 0) / PAGE;
          return of(mockAxios({ data: pages[idx] ?? [] }));
        });
      };
      const sessionCalls = () => mockHttpService.get.mock.calls.filter(([url]) => String(url).endsWith('/sessions'));

      it('si la primera página viene llena y falta un job, pide la siguiente con skip', async () => {
        mockPaged([job('j1', 'DC'), job('j2', 'Semanal')], [
          [session('j1', 'BackupJob'), ...malware(PAGE - 1)],
          [session('j2', 'BackupJob', 150)],
        ]);
        const result = await svc.getJobStatuses('host', 9419, 'u', 'p');
        expect(result.map(r => r.lastResult)).toEqual(['Success', 'Success']);
        expect(sessionCalls().map(([, cfg]) => cfg.params.skip)).toEqual([0, PAGE]);
      });

      it('no pide más páginas si todos los jobs ya tienen sesión', async () => {
        mockPaged([job('j1', 'DC')], [[session('j1', 'BackupJob'), ...malware(PAGE - 1)]]);
        await svc.getJobStatuses('host', 9419, 'u', 'p');
        expect(sessionCalls()).toHaveLength(1);
      });

      it('deja de paginar cuando una página viene incompleta', async () => {
        const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        mockPaged([job('j1', 'DC'), job('j2', 'Nunca')], [
          [session('j1', 'BackupJob'), ...malware(PAGE - 1)],
          malware(10),
        ]);
        const result = await svc.getJobStatuses('host', 9419, 'u', 'p');
        expect(result[1].lastResult).toBeNull();
        expect(sessionCalls()).toHaveLength(2);
        warn.mockRestore();
      });

      it('corta en 10 páginas aunque sigan viniendo llenas', async () => {
        const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        mockPaged([job('j1', 'Nunca')], Array.from({ length: 20 }, () => malware(PAGE)));
        await svc.getJobStatuses('host', 9419, 'u', 'p');
        expect(sessionCalls()).toHaveLength(10);
        warn.mockRestore();
      });
    });

    it('no loguea warn si todos los jobs tienen sesión', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      mockVeeam([job('j1', 'DC')], [session('j1', 'BackupJob')]);
      await svc.getJobStatuses('host', 9419, 'u', 'p');
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });
  });

  it('un job sin ninguna sesión registrada queda isStale (hay que revisarlo o depurarlo)', () => {
    const status = (svc as any).buildJobStatus({ id: 'j1', name: 'IIS2', type: 'Backup', isDisabled: false }, null);
    expect(status.lastResult).toBeNull();
    expect(status.hoursAgo).toBeNull();
    expect(status.isStale).toBe(true);
  });

  it('no marca isStale con 40 h (umbral 48 h)', () => {
    const t = new Date(Date.now() - 40 * 3600000).toISOString();
    const status = (svc as any).buildJobStatus(
      { id: 'j1', name: 'DC', type: 'Backup', isDisabled: false },
      { sessionType: 'BackupJob', jobId: 'j1', state: 'Stopped', endTime: t, creationTime: t, result: { result: 'Success', message: '' } },
    );
    expect(status.isStale).toBe(false);
  });

  it('debería marcar isStale cuando hoursAgo > 48', () => {
    const thirtyTwoHoursAgo = new Date(Date.now() - 50 * 3600000).toISOString();
    const status = (svc as any).buildJobStatus(
      { id: 'j1', name: 'DC', type: 'Backup', isDisabled: false },
      { sessionType: 'BackupJob', jobId: 'j1', state: 'Stopped', endTime: thirtyTwoHoursAgo, creationTime: thirtyTwoHoursAgo, result: { result: 'Success', message: '' } },
    );
    expect(status.isStale).toBe(true);
    expect(status.hoursAgo).toBeGreaterThan(30);
  });

  it('job con endTime null (corriendo) → isRunning true, hoursAgo desde creationTime', () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600000).toISOString();
    const status = (svc as any).buildJobStatus(
      { id: 'j1', name: 'DC', type: 'Backup', isDisabled: false },
      { sessionType: 'BackupJob', jobId: 'j1', state: 'Working', endTime: null, creationTime: twoHoursAgo, result: { result: 'Success', message: '' } },
    );
    expect(status.isRunning).toBe(true);
    expect(status.hoursAgo).toBeGreaterThan(1.5);
  });

  describe('getCoverage', () => {
    const monthStart = new Date('2026-12-01T00:00:00-03:00');
    const page = <T>(data: T[]) => of(mockAxios({ data }));

    function routeGets(routes: Record<string, (params: any) => any>) {
      mockHttpService.get.mockImplementation((url: string, cfg: { params?: any }) => {
        const key = Object.keys(routes).find((k) => url.endsWith(k));
        if (!key) throw new Error(`GET inesperado ${url}`);
        return routes[key](cfg?.params);
      });
    }

    beforeEach(() => {
      mockHttpService.post.mockReturnValue(of(mockAxios({ access_token: 'tok' })));
    });

    it('lee jobs, backups, objetos y puntos y arma la cobertura con la versión del VBR', async () => {
      routeGets({
        '/api/v1/serverInfo': () => of(mockAxios({ buildVersion: '12.3.0.310' })),
        '/api/v1/jobs': () => page([{ id: 'j1', name: '01 DC', type: 'Backup', isDisabled: false,
          storage: { retentionPolicy: { type: 'Days', quantity: 4 } } }]),
        '/api/v1/backups': () => page([{ id: 'b1', jobId: 'j1' }]),
        '/api/v1/backupObjects': () => page([{ id: 'o1', name: 'DC' }]),
        '/api/v1/backupObjects/o1/restorePoints': () => page([
          { type: 'Increment', creationTime: '2026-12-09T00:01:00-03:00', backupId: 'b1' },
          { type: 'Full', creationTime: '2026-12-05T00:01:00-03:00', backupId: 'b1' },
          { type: 'Full', creationTime: '2026-11-28T00:01:00-03:00', backupId: 'b1' },
        ]),
      });
      const cov = await svc.getCoverage('h', 9419, 'u', 'p', monthStart);
      expect(cov.version).toBe('12.3.0.310');
      expect(cov.jobs).toEqual([{
        id: 'j1', name: '01 DC', kind: 'backup', disabled: false,
        retention: { type: 'Days', quantity: 4 },
        vms: [{ name: 'DC', fullsInMonth: 1, lastPointAt: '2026-12-09T00:01:00-03:00' }],
      }]);
    });

    it('pide los puntos ordenados por fecha desc y pagina hasta salir del mes', async () => {
      const inMonth = Array.from({ length: 2 }, (_, i) => ({ type: 'Full', creationTime: `2026-12-0${i + 2}T00:00:00-03:00`, backupId: 'b1' }));
      const rpParams: any[] = [];
      routeGets({
        '/api/v1/serverInfo': () => of(mockAxios({ buildVersion: '12' })),
        '/api/v1/jobs': () => page([{ id: 'j1', name: 'J', type: 'Backup', isDisabled: false }]),
        '/api/v1/backups': () => page([{ id: 'b1', jobId: 'j1' }]),
        '/api/v1/backupObjects': () => page([{ id: 'o1', name: 'DC' }]),
        '/api/v1/backupObjects/o1/restorePoints': (params) => {
          rpParams.push(params);
          return params.skip === 0
            ? page(inMonth)
            : page([{ type: 'Full', creationTime: '2026-11-30T00:00:00-03:00', backupId: 'b1' }]);
        },
      });
      (svc as any).RESTORE_POINTS_PAGE = 2;
      const cov = await svc.getCoverage('h', 9419, 'u', 'p', monthStart);
      expect(rpParams[0]).toMatchObject({ orderColumn: 'CreationTime', orderAsc: false, skip: 0, limit: 2 });
      expect(rpParams).toHaveLength(2);
      expect(cov.jobs[0].vms[0].fullsInMonth).toBe(2);
    });

    it('version null si serverInfo falla', async () => {
      routeGets({
        '/api/v1/serverInfo': () => mockAxiosError(500),
        '/api/v1/jobs': () => page([]),
        '/api/v1/backups': () => page([]),
        '/api/v1/backupObjects': () => page([]),
      });
      const cov = await svc.getCoverage('h', 9419, 'u', 'p', monthStart);
      expect(cov).toEqual({ version: null, jobs: [] });
    });
  });
});

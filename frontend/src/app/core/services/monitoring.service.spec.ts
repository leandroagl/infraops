import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MonitoringService } from './monitoring.service';
import { environment } from '../../../environments/environment';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('MonitoringService', () => {
  let service: MonitoringService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/monitoring`;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [MonitoringService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(MonitoringService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('getSource hace GET a /monitoring/sources/backup', () => {
    const mock = { source: 'BACKUP', ok: true, error: null, readAt: '2026-12-08T00:00:00Z', items: [] };
    service.getSource('backup').subscribe(r => expect(r).toEqual(mock as never));
    const req = http.expectOne(`${base}/sources/backup`);
    expect(req.request.method).toBe('GET');
    req.flush(mock);
  });

  it('createTicket hace POST a /monitoring/tickets con { itemId }', () => {
    const res = { odooTicketId: 42, itemIds: ['BACKUP:c1:x'], joined: false };
    service.createTicket('BACKUP:c1:x').subscribe(r => expect(r).toEqual(res));
    const req = http.expectOne(`${base}/tickets`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ itemId: 'BACKUP:c1:x' });
    req.flush(res);
  });

  it('getAutoTicketSchedules hace GET a /monitoring/settings/schedules', () => {
    const mock = [{ source: 'NETWORK', label: 'cada 10 min L–V 9–18', lastSyncedAt: null }];
    service.getAutoTicketSchedules().subscribe(r => expect(r).toEqual(mock as never));
    const req = http.expectOne(`${base}/settings/schedules`);
    expect(req.request.method).toBe('GET');
    req.flush(mock);
  });

  it('getSettings hace GET a /monitoring/settings/backup', () => {
    const mock = { source: 'BACKUP', helpdeskTeamId: 3, tagIds: [1, 2] };
    service.getSettings('backup').subscribe(r => expect(r).toEqual(mock as never));
    const req = http.expectOne(`${base}/settings/backup`);
    expect(req.request.method).toBe('GET');
    req.flush(mock);
  });

  it('patchSettings hace PATCH a /monitoring/settings/backup con el dto', () => {
    const mock = { source: 'BACKUP', helpdeskTeamId: 5, tagIds: [] };
    service.patchSettings('backup', { helpdeskTeamId: 5 }).subscribe(r => expect(r).toEqual(mock as never));
    const req = http.expectOne(`${base}/settings/backup`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ helpdeskTeamId: 5 });
    req.flush(mock);
  });

  it('getSource acepta prtg: GET a /monitoring/sources/prtg', () => {
    service.getSource('prtg').subscribe();
    const req = http.expectOne(`${base}/sources/prtg`);
    expect(req.request.method).toBe('GET');
    req.flush({ source: 'PRTG', ok: true, error: null, readAt: '2026-12-08T00:00:00Z', items: [] });
  });

  it('mutePrtgSensor hace POST a /monitoring/prtg/mutes con el dto', () => {
    const dto = { sensorObjid: 7, sensorName: 'Ping', deviceName: 'SW1' };
    service.mutePrtgSensor(dto).subscribe();
    const req = http.expectOne(`${base}/prtg/mutes`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush(null);
  });
});

import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NotificationsService } from './notifications.service';
import { environment } from '../../../environments/environment';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/notifications`;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [], providers: [NotificationsService, provideHttpClient(withXhr(), withInterceptorsFromDi()), provideHttpClientTesting()] });
    service = TestBed.inject(NotificationsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('getExpirationByTaskId hace GET a /notifications/expiration-tickets/by-task/:taskId', () => {
    service.getExpirationByTaskId('task-1').subscribe();
    const req = http.expectOne(`${base}/expiration-tickets/by-task/task-1`);
    expect(req.request.method).toBe('GET');
    req.flush(null);
  });

  it('getTypeConfigs hace GET a /notifications/config', () => {
    let rows: unknown;
    service.getTypeConfigs().subscribe(r => (rows = r));
    const req = http.expectOne(`${base}/config`);
    expect(req.request.method).toBe('GET');
    req.flush([{ type: 'domain' }]);
    expect(rows).toEqual([{ type: 'domain' }]);
  });

  it('ya no expone los métodos de Tickets urgentes', () => {
    const api = service as unknown as Record<string, unknown>;
    expect(api['getUrgentBacklogPreview']).toBeUndefined();
    expect(api['createUrgentBacklogTickets']).toBeUndefined();
  });

  it('patchTypeConfig hace PATCH a /notifications/config/:type con la entrada completa', () => {
    const entry = {
      enabled: true, helpdeskTeamId: 9, daysAhead: 30, tagIds: [],
      taskName: 'Dominio', defaultTimeMinutes: 20,
      ticketDescription: null, timesheetDescription: null,
    };
    service.patchTypeConfig('domain', entry).subscribe();
    const req = http.expectOne(`${base}/config/domain`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual(entry);
    req.flush({});
  });
});

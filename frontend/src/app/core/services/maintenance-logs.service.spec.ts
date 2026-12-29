import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MaintenanceLogsService } from './maintenance-logs.service';

describe('MaintenanceLogsService', () => {
  it('recordDocStart informa lo que faltaba al abrir la tarea', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    let start: number | null = null;
    TestBed.inject(MaintenanceLogsService)
      .recordDocStart('task-1', { type: 'UPS_CONTROL', docCheck: [] })
      .subscribe(r => { start = r.docGapStart; });
    const req = http.expectOne(r => r.url.endsWith('/tasks/task-1/doc-start'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ type: 'UPS_CONTROL', docCheck: [] });
    req.flush({ docGapStart: 5 });
    expect(start as number | null).toBe(5);
    http.verify();
  });
});

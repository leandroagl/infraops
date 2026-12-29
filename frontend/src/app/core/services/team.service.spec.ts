import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TeamService } from './team.service';

describe('TeamService', () => {
  it('pide los técnicos y la ficha del mes', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(TeamService);
    const got: unknown[] = [];
    service.technicians(2027, 1).subscribe(r => got.push(r));
    service.sheet('t1', 2027, 1).subscribe(r => got.push(r));
    http.expectOne(r => r.method === 'GET' && r.urlWithParams.endsWith('/team/technicians?year=2027&month=1')).flush([]);
    http.expectOne(r => r.method === 'GET' && r.urlWithParams.endsWith('/team/technicians/t1/sheet?year=2027&month=1')).flush({});
    http.verify();
    expect(got).toEqual([[], {}] as unknown[]);
  });
});

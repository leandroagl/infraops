import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { BackupJobsTableComponent } from './backup-jobs-table.component';
import type { BackupJobStatus, BackupJobResult, BackupSource } from '../../../core/models/backup.models';

describe('BackupJobsTableComponent', () => {
  let fixture: ComponentFixture<BackupJobsTableComponent>;
  let comp: BackupJobsTableComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [BackupJobsTableComponent],
      imports: [NoopAnimationsModule, CommonModule],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(BackupJobsTableComponent);
    comp = fixture.componentInstance;
  });

  const mkJob = (
    provider: BackupJobStatus['provider'],
    over: Partial<BackupJobStatus> = {},
  ): BackupJobStatus => ({
    provider, jobId: provider, jobName: `job-${provider}`, jobType: 'Backup', isRunning: false,
    lastResult: 'Success', lastMessage: null, lastRunAt: null, hoursAgo: 1, isStale: false, ...over,
  });
  const render = (jobs: BackupJobStatus[], highlightJobIds?: string[], showSummary = false) => {
    comp.jobs = jobs;
    comp.showSummary = showSummary;
    if (highlightJobIds) comp.highlightJobIds = highlightJobIds;
    fixture.detectChanges();
  };
  const rows = () => fixture.nativeElement.querySelectorAll('.sr-row') as NodeListOf<HTMLElement>;
  const q = (sel: string) => fixture.nativeElement.querySelectorAll(sel) as NodeListOf<HTMLElement>;

  describe('agrupado por servidor / origen', () => {
    const src = (key: string, over: Partial<BackupSource> = {}): BackupSource => ({
      key, provider: key.startsWith('VEEAM') ? 'VEEAM' : (key as BackupSource['provider']),
      host: key.startsWith('VEEAM') ? '47street.ondravirtual.com.ar' : null,
      port: key === 'VEEAM:v2' ? 9420 : key.startsWith('VEEAM') ? 9419 : null,
      reachable: true, error: null, errorKind: null, ...over,
    });
    const groups = () => Array.from(q('app-backup-source-group'));

    it('un grupo por fuente, en el orden de las fuentes, con sus jobs', () => {
      comp.sources = [src('VEEAM:v1'), src('JETBACKUP')];
      render([
        mkJob('JETBACKUP', { jobId: 'j', sourceKey: 'JETBACKUP' }),
        mkJob('VEEAM', { jobId: 'a', sourceKey: 'VEEAM:v1' }),
        mkJob('VEEAM', { jobId: 'b', sourceKey: 'VEEAM:v1' }),
      ]);
      expect(comp.groups.map(g => [g.title, g.subtitle, g.jobs.map(j => j.jobId)])).toEqual([
        ['Veeam', '47street.ondravirtual.com.ar:9419', ['a', 'b']],
        ['JetBackup', 'WHM de ONDRA', ['j']],
      ]);
      expect(groups().length).toBe(2);
      expect(q('.provider-chip').length).toBe(0);
    });

    it('servidor que no respondió: grupo en crit, "no responde" y el aviso de revisar configuración', () => {
      comp.sources = [src('VEEAM:v1'), src('VEEAM:v2', { reachable: false, error: 'timeout of 15000ms exceeded', errorKind: 'timeout' })];
      render([mkJob('VEEAM', { jobId: 'a', sourceKey: 'VEEAM:v1' })], undefined, true);
      const down = comp.groups[1];
      expect(down.state).toBe('crit');
      expect(down.badge).toBe('no responde');
      expect(down.troubleshoot?.title).toBe('El servidor no responde');
      expect(down.troubleshoot?.checks.join(' ')).toContain('9420');
      expect(down.jobs).toEqual([]);
      expect(Array.from(q('.sr-pill')).map(p => p.textContent?.trim())).toContain('1 servidor sin respuesta');
    });

    it('JetBackup caído: aviso genérico sin checklist de Veeam', () => {
      comp.sources = [src('JETBACKUP', { reachable: false, error: 'ECONNREFUSED' })];
      render([]);
      expect(comp.groups[0].troubleshoot).toBeNull();
      expect(comp.groups[0].error).toBe('ECONNREFUSED');
    });

    it('sin fuentes (snapshot viejo): agrupa por proveedor', () => {
      render([mkJob('VEEAM', { jobId: 'a' }), mkJob('ACRONIS', { jobId: 'b' }), mkJob('VEEAM', { jobId: 'c' })]);
      expect(comp.groups.map(g => [g.title, g.jobs.map(j => j.jobId)])).toEqual([['Veeam', ['a', 'c']], ['Acronis', ['b']]]);
    });
  });

  it('estado de cada job en OK / Warning / Error', () => {
    render([
      mkJob('VEEAM', { jobId: 'a', lastResult: 'Success' }),
      mkJob('VEEAM', { jobId: 'b', lastResult: 'Warning' }),
      mkJob('VEEAM', { jobId: 'c', lastResult: 'Failed' }),
    ]);
    expect(Array.from(q('.result-chip')).map(c => c.textContent?.trim())).toEqual(['OK', 'Warning', 'Error']);
  });

  describe('expandir error de job', () => {
    const mk = (jobId: string, lastResult: BackupJobResult | null, lastMessage: string | null): BackupJobStatus =>
      mkJob('VEEAM', { jobId, jobName: `job-${jobId}`, lastResult, lastMessage });
    const longMsg = 'Error: línea 1\nlínea 2\nlínea 3\nlínea 4';
    const detail = () => fixture.nativeElement.querySelector('.job-msg-full') as HTMLElement | null;

    it('click en job Failed muestra el mensaje completo', () => {
      render([mk('1', 'Failed', longMsg)]);
      expect(detail()).toBeNull();
      rows()[0].click();
      fixture.detectChanges();
      expect(detail()?.textContent).toContain('línea 4');
    });

    it('click en job Warning muestra el mensaje completo', () => {
      render([mk('1', 'Warning', longMsg)]);
      rows()[0].click();
      fixture.detectChanges();
      expect(detail()?.textContent).toContain('línea 4');
    });

    it('segundo click colapsa el mensaje', () => {
      render([mk('1', 'Failed', longMsg)]);
      rows()[0].click();
      fixture.detectChanges();
      rows()[0].click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
    });

    it('click en job Success no expande nada', () => {
      render([mk('1', 'Success', 'ok')]);
      rows()[0].click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
    });

    it('click en job sin mensaje no expande nada', () => {
      render([mk('1', 'Failed', null)]);
      rows()[0].click();
      fixture.detectChanges();
      expect(detail()).toBeNull();
    });

    it('expandir otro job colapsa el anterior', () => {
      render([mk('1', 'Failed', 'msg-uno'), mk('2', 'Warning', 'msg-dos')]);
      rows()[0].click();
      fixture.detectChanges();
      rows()[1].click();
      fixture.detectChanges();
      const open = q('.job-msg-full');
      expect(open.length).toBe(1);
      expect(open[0].textContent).toContain('msg-dos');
    });
  });

  describe('detalle por recurso (Acronis)', () => {
    const acronisJob = (over: Partial<BackupJobStatus> = {}): BackupJobStatus =>
      mkJob('ACRONIS', { jobId: 'pol-1', jobName: 'Plan Demo', jobType: 'Acronis', hoursAgo: 2, ...over });
    const item = (name: string, result: BackupJobResult, lastCode: string, hoursSinceOk: number) => ({
      itemId: name, name, type: 'machine', result, hoursSinceOk, lastCode, lastRunAt: null,
    });

    it('un plan ok con items se puede expandir y lista cada recurso', () => {
      render([acronisJob({ items: [item('VM-01', 'Success', 'ok', 2), item('VM-02', 'Warning', 'warning', 3)] })]);
      expect(q('.job-item').length).toBe(0);
      rows()[0].click();
      fixture.detectChanges();
      expect(Array.from(q('.job-item-name')).map(e => e.textContent?.trim())).toEqual(['VM-01', 'VM-02']);
      expect(q('.job-msg-full').length).toBe(0);
    });

    it('un recurso con fallo duro muestra el código en vez de la antigüedad centinela', () => {
      render([acronisJob({ lastResult: 'Failed', items: [item('VM-03', 'Failed', 'error', 49), item('VM-04', 'Success', 'ok', 5.5)] })]);
      rows()[0].click();
      fixture.detectChanges();
      expect(Array.from(q('.job-item-meta')).map(e => e.textContent?.trim())).toEqual(['error', '5.5h']);
    });

    it('muestra el agregado M365 con conteos y los peores nombres', () => {
      render([acronisJob({
        lastResult: 'Failed', lastMessage: '1 de 3 recurso(s) con problema: Buzón 3',
        aggregate: { total: 3, okCount: 2, warnCount: 0, critCount: 1, worst: ['Buzón 3'] },
      })]);
      rows()[0].click();
      fixture.detectChanges();
      const text = (q('.job-agg')[0].textContent ?? '').replace(/\s+/g, ' ');
      expect(text).toContain('3 recursos');
      expect(text).toContain('2 ok');
      expect(text).toContain('1 fail');
      expect(text).toContain('Buzón 3');
    });

    it('un job sin detalle ni mensaje sigue sin expandirse', () => {
      render([acronisJob()]);
      rows()[0].click();
      fixture.detectChanges();
      expect(q('.job-detail').length).toBe(0);
    });
  });

  describe('highlightJobIds', () => {
    it('resalta las filas de highlightJobIds', () => {
      render([mkJob('VEEAM', { jobId: 'a' }), mkJob('ACRONIS', { jobId: 'b' })], ['b']);
      const flags = Array.from(rows()).map(r => r.classList.contains('j-highlight'));
      expect(flags).toEqual([false, true]);
    });

    it('sin highlightJobIds ninguna fila se resalta', () => {
      render([mkJob('VEEAM', { jobId: 'a' })]);
      expect(q('.j-highlight').length).toBe(0);
    });
  });

  describe('diseño de filas (mismo que el mantenimiento Veeam)', () => {
    it('cada job es una fila con clase de estado según el resultado, sin franja lateral', () => {
      render([
        mkJob('VEEAM', { jobId: 'a', lastResult: 'Success' }),
        mkJob('VEEAM', { jobId: 'b', lastResult: 'Warning' }),
        mkJob('VEEAM', { jobId: 'c', lastResult: 'Failed' }),
        mkJob('VEEAM', { jobId: 'd', isRunning: true }),
        mkJob('VEEAM', { jobId: 'e', lastResult: null }),
      ]);
      const states = Array.from(rows()).map(r => Array.from(r.classList).find(c => c.startsWith('st-')));
      expect(states).toEqual(['st-ok', 'st-warn', 'st-no', 'st-run', 'st-neutral']);
      expect(q('.sr-row .sr-stripe').length).toBe(0);
      expect(q('table').length).toBe(0);
    });

    it('muestra encabezado de columnas (uno por grupo)', () => {
      render([mkJob('VEEAM'), mkJob('ACRONIS')]);
      expect(q('.sr-col-hdr').length).toBe(2);
    });

    it('sin showSummary no muestra pills de resumen', () => {
      render([mkJob('VEEAM')]);
      expect(q('.sr-pill').length).toBe(0);
    });

    it('con showSummary muestra las 3 pills con conteo, coloreadas solo si hay jobs', () => {
      render([
        mkJob('VEEAM', { jobId: 'a', lastResult: 'Success' }),
        mkJob('VEEAM', { jobId: 'b', lastResult: 'Success' }),
        mkJob('VEEAM', { jobId: 'c', lastResult: 'Failed' }),
      ], undefined, true);
      const pills = Array.from(q('.sr-pill'));
      expect(pills.map(p => p.textContent?.trim())).toEqual(['2 OK', '0 Warning', '1 Error']);
      expect(pills.map(p => p.classList.contains('p-ok') || p.classList.contains('p-warn') || p.classList.contains('p-crit')))
        .toEqual([true, false, true]);
    });
  });
});

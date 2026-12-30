import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { Observable, of, throwError } from 'rxjs';
import { VeeamFormComponent } from './veeam-form.component';
import { BackupSourceGroupComponent } from '../../../../shared/components/backup-source-group/backup-source-group.component';
import { VeeamBackupPayload } from '../../../../core/models/maintenance-log.models';
import { VeeamControl, VeeamControlJob, VeeamControlVm } from '../../../../core/models/veeam-control.models';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

const vm = (vmName: string, over: Partial<VeeamControlVm> = {}): VeeamControlVm => ({
  vmName, fullsInMonth: 4, lastPointAt: hoursAgo(9), inInfradoc: true, inVmware: true, state: 'ok', hint: null, ...over,
});

const job = (name: string, vms: VeeamControlVm[], over: Partial<VeeamControlJob> = {}): VeeamControlJob => ({
  name, kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 14 },
  lastPointAt: hoursAgo(9), vms, state: 'ok', ...over,
});

function control(over: Partial<VeeamControl> = {}): VeeamControl {
  return {
    servers: [{ key: 'VEEAM:v1', host: '192.168.1.15', port: 9419, version: '12.3', reachable: true, error: null, errorKind: null }],
    vmwareAvailable: true,
    hosts: [],
    infradocVms: [],
    restore: { cycle: 1, tested: [], last: null },
    jobs: [
      job('01 DC', [vm('DC')]),
      job('03 SQL', [vm('SQL', { fullsInMonth: 1, state: 'warn', hint: 'verificar cadena' })], { state: 'warn', retention: { type: 'RestorePoints', quantity: 30 } }),
      job('04 NEO RETAIL', [vm('NEO_DB'), vm('NEO_APP', { state: 'crit', hint: 'último punto hace 3 días' }), vm('Neoretail', { inInfradoc: false })], { state: 'crit' }),
      job('06 QA', [vm('QA', { state: 'off' })], { disabled: true, state: 'off' }),
      job('Replicas', [vm('DC', { fullsInMonth: null })], { kind: 'replica', retention: null, lastPointAt: hoursAgo(1) }),
    ],
    outsideVms: [
      { vmName: 'TS01', inInfradoc: true, inVmware: true, previousCoverage: 'agent', previousExcludedReason: null },
      { vmName: 'TEST-W11', inInfradoc: true, inVmware: true, previousCoverage: 'excluded', previousExcludedReason: 'lab de pruebas' },
      { vmName: 'APP-NEW', inInfradoc: false, inVmware: true, previousCoverage: null, previousExcludedReason: null },
    ],
    docMissing: ['vm-not-in-infradoc:Neoretail', 'vm-not-in-infradoc:APP-NEW', 'vm-not-in-vmware:FS-2019'],
    ...over,
  };
}

const INFRA_VMS = [{ name: 'DC', os: 'W2022' }, { name: 'TS01', os: 'W2019' }];

describe('VeeamFormComponent', () => {
  let component: VeeamFormComponent;
  let fixture: ComponentFixture<VeeamFormComponent>;
  let el: HTMLElement;

  function init(opts: { control?: VeeamControl | null; vms?: { name: string; os: string }[]; payload?: VeeamBackupPayload; readOnly?: boolean; loading?: boolean }) {
    component.control = opts.control ?? null;
    component.controlLoading = opts.loading ?? false;
    component.vms = opts.vms ?? INFRA_VMS;
    component.existingPayload = opts.payload;
    component.readOnly = opts.readOnly ?? false;
    component.ngOnChanges();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const rowByName = (name: string) =>
    Array.from(el.querySelectorAll<HTMLElement>('.vc-row, .vc-sub')).find((r) => r.querySelector('.vc-name')?.textContent?.trim().startsWith(name));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [VeeamFormComponent, BackupSourceGroupComponent],
      imports: [ReactiveFormsModule, NoopAnimationsModule, MatFormFieldModule, MatSelectModule, MatInputModule, MatButtonModule, MatButtonToggleModule, MatDatepickerModule, MatNativeDateModule],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
    fixture = TestBed.createComponent(VeeamFormComponent);
    component = fixture.componentInstance;
  });

  describe('aviso de Veeam sin configurar', () => {
    const notice = () => el.querySelector<HTMLElement>('.vc-not-configured');

    it('cliente sin servidores en Admin → Backups: muestra el aviso', () => {
      init({ control: control({ servers: [], jobs: [] }) });
      expect(component.notConfigured).toBeTrue();
      expect(notice()).toBeTruthy();
      expect(notice()!.textContent).toContain('Admin → Backups');
    });

    it('con servidor configurado no se muestra', () => {
      init({ control: control() });
      expect(notice()).toBeNull();
    });

    it('con servidor configurado pero caído no se muestra (tiene su propio aviso)', () => {
      init({ control: control({ servers: [{ key: 'VEEAM:v1', host: 'h', port: 9419, version: null, reachable: false, error: 'timeout', errorKind: 'timeout' }], jobs: [] }) });
      expect(notice()).toBeNull();
    });

    it('sin respuesta del endpoint (control null) no se muestra', () => {
      init({ control: null });
      expect(notice()).toBeNull();
    });

    it('mientras carga no se muestra', () => {
      init({ control: null, loading: true });
      expect(notice()).toBeNull();
    });

    it('en solo lectura no se muestra', () => {
      init({ control: control({ servers: [], jobs: [] }), readOnly: true });
      expect(notice()).toBeNull();
    });
  });

  describe('con Veeam conectado', () => {
    it('card del servidor: conectado en ok y sin mención a ficha InfraDoc', () => {
      init({ control: control() });
      expect(el.textContent).toContain('conectado');
      expect(el.textContent).not.toContain('ficha InfraDoc');
      expect(el.textContent).not.toContain('Servidor Veeam sin ficha');
    });

    it("renderiza una fila por job de backup con fulls, último punto y retención '14 días'", () => {
      init({ control: control() });
      const dc = rowByName('01 DC')!;
      expect(dc.querySelector('.vc-fulls')?.textContent).toContain('4');
      expect(dc.querySelector('.vc-ago')?.textContent?.trim()).toBe('hace 9 h');
      expect(dc.querySelector('.vc-ret')?.textContent?.trim()).toBe('14 días');
      expect(rowByName('03 SQL')!.querySelector('.vc-ret')?.textContent?.trim()).toBe('30 puntos');
    });

    it('job multi-VM con una VM crit se muestra expandido con 3 sub-filas', () => {
      init({ control: control() });
      const grp = el.querySelector<HTMLElement>('[data-job="04 NEO RETAIL"]')!;
      expect(grp.querySelectorAll('.vc-sub').length).toBe(3);
    });

    it('job multi-VM todo ok → cerrado, muestra peor fulls y punto más viejo', () => {
      const ok = control({ jobs: [job('NEO', [vm('A', { fullsInMonth: 4 }), vm('B', { fullsInMonth: 3 })], { lastPointAt: hoursAgo(20) })] });
      init({ control: ok });
      const grp = el.querySelector<HTMLElement>('[data-job="NEO"]')!;
      expect(grp.querySelectorAll('.vc-sub').length).toBe(0);
      expect(grp.querySelector('.vc-fulls')?.textContent).toContain('3');
      expect(grp.querySelector('.vc-ago')?.textContent?.trim()).toBe('hace 20 h');
    });

    it('réplica en su sección sin columna de fulls', () => {
      init({ control: control() });
      const rep = el.querySelector<HTMLElement>('.vc-replicas [data-job="Replicas"]')!;
      expect(rep).toBeTruthy();
      expect(rep.querySelector('.vc-fulls')?.textContent?.trim()).toBe('–');
      expect(rep.querySelector('.vc-ago')?.textContent?.trim()).toBe('hace 1 h');
    });

    it('réplica con varias VMs se despliega al tocar el chevron', () => {
      const vms = ['DC', 'FS', 'TS'].map((n) => vm(n, { fullsInMonth: null, lastPointAt: hoursAgo(1) }));
      init({ control: control({ jobs: [job('Replicas', vms, { kind: 'replica', retention: null, lastPointAt: hoursAgo(1) })] }) });
      const rep = el.querySelector<HTMLElement>('.vc-replicas [data-job="Replicas"]')!;
      expect(rep.querySelectorAll('.vc-sub').length).toBe(0);
      rep.querySelector<HTMLElement>('.vc-chev')!.click();
      fixture.detectChanges();
      const subs = rep.querySelectorAll('.vc-sub');
      expect(subs.length).toBe(3);
      expect(subs[0].querySelector('.vc-fulls')?.textContent?.trim()).toBe('–');
    });

    it('pills de jobs en inglés: OK · Warning · Error', () => {
      init({ control: control() });
      const pills = Array.from(el.querySelectorAll('.sr-pill')).map((p) => p.textContent?.trim());
      expect(pills).toContain('1 Warning');
      expect(pills).toContain('1 Error');
      expect(el.textContent).not.toContain('Adv.');
      expect(el.textContent).not.toContain('Críticos');
    });

    it('job deshabilitado con clase de estado off', () => {
      init({ control: control() });
      expect(el.querySelector('[data-job="06 QA"] .vc-row')?.classList).toContain('st-off');
    });

    it('VM fuera de jobs precarga la cobertura del arrastre y pide motivo si es Excluida', () => {
      init({ control: control() });
      const rows = component.outsideRows;
      expect(rows.at(0).value).toEqual(jasmine.objectContaining({ coverage: 'agent' }));
      expect(rows.at(1).value).toEqual(jasmine.objectContaining({ coverage: 'excluded', excludedReason: 'lab de pruebas' }));
      expect(rows.at(2).value).toEqual(jasmine.objectContaining({ coverage: 'no_backup' }));
      expect(component.needsReason(1)).toBeTrue();
      expect(component.needsReason(0)).toBeFalse();
      expect(component.canSubmit).toBeTrue();
      rows.at(1).patchValue({ excludedReason: '' });
      expect(component.canSubmit).toBeFalse();
    });

    it('no completa si una VM Excluida no tiene motivo y marca el campo', () => {
      init({ control: control() });
      component.outsideRows.at(1).patchValue({ excludedReason: '  ' });
      let emitted = false;
      component.saved.subscribe(() => (emitted = true));
      component.submit();
      expect(emitted).toBeFalse();
      expect(component.outsideRows.at(1).get('excludedReason')?.touched).toBeTrue();
      expect(component.outsideRows.at(1).get('excludedReason')?.hasError('required')).toBeTrue();
    });

    it('muestra los faltantes de doc agrupados', () => {
      init({ control: control() });
      const doc = el.querySelector('.vc-doc')!.textContent!;
      expect(doc).toContain('Neoretail · APP-NEW');
      expect(doc).toContain('FS-2019');
    });

    it("submit emite payload con vms (coverage 'job', source 'veeam', jobName, lastPointAt), jobs, server y docCheck", () => {
      init({ control: control() });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.form.patchValue({ notes: '  ok  ' });
      component.outsideRows.at(0).patchValue({ fulls: 2 });
      component.submit();
      const p = emitted!;
      expect(p.type).toBe('VEEAM_BACKUP');
      expect(p.notes).toBe('ok');
      expect(p.vms.find((v) => v.vmName === 'SQL')).toEqual(jasmine.objectContaining({
        coverage: 'job', source: 'veeam', jobName: '03 SQL', fullsInMonth: 1, inInfradoc: true, inVmware: true,
      }));
      expect(p.vms.find((v) => v.vmName === 'TS01')).toEqual(jasmine.objectContaining({ coverage: 'agent', source: 'manual', fullsInMonth: 2 }));
      expect(p.vms.find((v) => v.vmName === 'TEST-W11')).toEqual(jasmine.objectContaining({ coverage: 'excluded', excludedReason: 'lab de pruebas', fullsInMonth: null }));
      expect(p.vms.filter((v) => v.vmName === 'DC').length).toBe(1); // la réplica no duplica la VM
      expect(p.jobs?.map((j) => j.name)).toEqual(['01 DC', '03 SQL', '04 NEO RETAIL', '06 QA', 'Replicas']);
      expect(p.jobs?.[2].vmNames).toEqual(['NEO_DB', 'NEO_APP', 'Neoretail']);
      expect(p.servers).toEqual([{ key: 'VEEAM:v1', host: '192.168.1.15', port: 9419, version: '12.3', reachable: true }]);
      expect(p.docCheck).toEqual({ missing: control().docMissing });
    });
  });

  describe('agents', () => {
    const agent = (name: string, vmName: string, over: Partial<VeeamControlJob> = {}): VeeamControlJob =>
      job(name, [vm(vmName, { fullsInMonth: 2, inVmware: null })], { kind: 'agent', retention: null, host: 'FS.atalaya.local · 192.168.16.238', ...over });

    it('sección Agents con nombre del backup, host y fulls', () => {
      init({ control: control({ jobs: [job('01 DC', [vm('DC')]), agent('FS_Disco_E', 'FS')] }) });
      const row = el.querySelector<HTMLElement>('.vc-agents [data-job="FS_Disco_E"]')!;
      expect(row).toBeTruthy();
      expect(row.textContent).toContain('FS.atalaya.local · 192.168.16.238');
      expect(row.querySelector('.vc-fulls')?.textContent).toContain('2');
      expect(el.querySelector('.vc-agents [data-job="01 DC"]')).toBeNull();
    });

    it('un agent en Error suma a la pill de Error', () => {
      const bad = agent('SAS_E', '192.168.2.59', { state: 'crit' });
      init({ control: control({ jobs: [job('01 DC', [vm('DC')]), bad] }) });
      const pills = Array.from(el.querySelectorAll('.sr-pill')).map((p) => p.textContent?.trim());
      expect(pills).toContain('1 Error');
    });

    it("payload: la VM del agent va con coverage 'agent', jobName y source 'veeam'; el job con kind 'agent'", () => {
      init({ control: control({ jobs: [agent('FS_Disco_E', 'FS')], outsideVms: [] }) });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.submit();
      expect(emitted!.vms).toEqual([jasmine.objectContaining({ vmName: 'FS', coverage: 'agent', jobName: 'FS_Disco_E', source: 'veeam', fullsInMonth: 2 })]);
      expect(emitted!.jobs).toEqual([jasmine.objectContaining({ name: 'FS_Disco_E', kind: 'agent', vmNames: ['FS'] })]);
    });

    it('solo lectura: reconstruye el agent guardado en su sección', () => {
      init({
        readOnly: true,
        payload: {
          type: 'VEEAM_BACKUP', notes: null,
          jobs: [{ name: 'FS_Disco_E', kind: 'agent', disabled: false, retention: null, vmNames: ['FS'] }],
          vms: [{ vmName: 'FS', coverage: 'agent', fullsInMonth: 2, jobName: 'FS_Disco_E', lastPointAt: hoursAgo(9), source: 'veeam' }],
        },
      });
      expect(el.querySelector('.vc-agents [data-job="FS_Disco_E"]')).toBeTruthy();
      expect(component.outsideRows.length).toBe(0);
    });
  });

  describe('cobertura', () => {
    const cov = () => control({
      jobs: [
        job('01 DC', [vm('DC')]),
        job('FS_Disco_E', [vm('FS', { inVmware: null })], { kind: 'agent', retention: null, host: 'FS.acme.local · 10.0.0.5' }),
      ],
      outsideVms: [
        { vmName: 'TEST-W11', inInfradoc: true, inVmware: true, previousCoverage: 'excluded', previousExcludedReason: 'lab' },
        { vmName: 'APP', inInfradoc: true, inVmware: true, previousCoverage: null, previousExcludedReason: null },
      ],
      hosts: [
        { name: 'esxi01', source: 'live', at: hoursAgo(0), vms: ['DC', 'TEST-W11'] },
        { name: 'esxi02', source: 'log', at: '2026-12-03T10:00:00.000Z', vms: ['APP'] },
      ],
      infradocVms: ['DC', 'FS', 'TEST-W11', 'APP'],
    });
    const card = () => el.querySelector<HTMLElement>('.vc-cov')!;
    const hostBlock = (name: string) =>
      Array.from(card().querySelectorAll<HTMLElement>('.vc-cov-host')).find((h) => h.querySelector('.vc-cov-host__name')?.textContent?.trim() === name)!;

    it('agrupa las VMs de InfraDoc por host con su cobertura', () => {
      init({ control: cov() });
      expect(hostBlock('esxi01').textContent).toContain('Job');
      expect(hostBlock('esxi01').textContent).toContain('DC');
      expect(hostBlock('esxi01').textContent).toContain('Excluida');
      expect(hostBlock('esxi02').textContent).toContain('Sin backup');
      expect(hostBlock('Sin host VMware').textContent).toContain('Agent');
      expect(hostBlock('Sin host VMware').textContent).toContain('FS');
    });

    it('host leído del último mantenimiento muestra la fecha', () => {
      init({ control: cov() });
      expect(hostBlock('esxi01').textContent).toContain('en vivo');
      expect(hostBlock('esxi02').textContent).toContain('03/12');
    });

    it('título con conteos y estado crit si hay VMs sin backup', () => {
      init({ control: cov() });
      expect(component.coverageTitle).toBe('4 VMs · 2 respaldadas · 1 sin backup · 1 excluida');
      expect(component.coverageState).toBe('crit');
    });

    it('cambiar la cobertura de una VM fuera de jobs actualiza la card', () => {
      init({ control: cov() });
      component.outsideRows.at(1).patchValue({ coverage: 'agent' });
      fixture.detectChanges();
      expect(component.coverageTitle).toBe('4 VMs · 3 respaldadas · 0 sin backup · 1 excluida');
      expect(component.coverageState).toBe('ok');
    });

    it('payload guarda los hosts con sus VMs', () => {
      init({ control: cov() });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.outsideRows.at(1).patchValue({ coverage: 'no_backup' });
      component.submit();
      expect(emitted!.hosts).toEqual([
        { name: 'esxi01', source: 'live', at: jasmine.any(String), vms: ['DC', 'TEST-W11'] },
        { name: 'esxi02', source: 'log', at: '2026-12-03T10:00:00.000Z', vms: ['APP'] },
      ]);
    });
  });

  describe('prueba de restore', () => {
    // VMs respaldadas: DC, SQL (jobs), NEO_* (multi), TS01 (agent fuera de jobs). 06 QA deshabilitado no entra.
    const withCycle = (tested: { vmName: string; at: string }[]) =>
      control({ restore: { cycle: 2, tested, last: tested[0] ? { vmName: tested[0].vmName, at: tested[0].at, result: 'ok', type: 'files' } : null } });
    const rt = () => el.querySelector<HTMLElement>('.vc-restore')!;
    const emit = () => {
      let p: VeeamBackupPayload | undefined;
      component.saved.subscribe((x) => (p = x));
      component.submit();
      return p;
    };

    it('muestra el ciclo, las VMs probadas y sugiere la primera pendiente', () => {
      init({ control: withCycle([{ vmName: 'DC', at: '2026-10-01' }]) });
      expect(component.restoreEligible).toEqual(['DC', 'SQL', 'NEO_DB', 'NEO_APP', 'Neoretail', 'TS01']);
      expect(component.restoreSuggested).toBe('SQL');
      expect(rt().textContent).toContain('Ciclo 2 · 1 de 6 VMs probadas');
      expect(component.restoreTitle).toBe('Sin prueba este mes');
    });

    it('sin registrar → payload marca que no se hizo, con el ciclo', () => {
      init({ control: withCycle([]) });
      expect(emit()!.restoreTest).toEqual({ done: false, cycle: 2 });
    });

    it('registrar precarga la VM sugerida y emite la prueba hecha', () => {
      init({ control: withCycle([{ vmName: 'DC', at: '2026-10-01' }]) });
      component.startRestore();
      fixture.detectChanges();
      expect(component.restoreForm.get('vmName')?.value).toBe('SQL');
      component.restoreForm.patchValue({ what: ' D:\Datos ', pointDate: new Date(2026, 11, 11), durationMin: 8, result: 'ok' });
      expect(emit()!.restoreTest).toEqual({
        done: true, cycle: 2, vmName: 'SQL', type: 'files', what: 'D:\Datos', pointDate: '2026-12-11',
        durationMin: 8, result: 'ok', note: null, completesCycle: false,
      });
    });

    it('la última VM pendiente probada OK completa el ciclo', () => {
      const tested = ['DC', 'SQL', 'NEO_DB', 'NEO_APP', 'Neoretail'].map((vmName) => ({ vmName, at: '2026-10-01' }));
      init({ control: withCycle(tested) });
      component.startRestore();
      component.restoreForm.patchValue({ result: 'ok' });
      expect(emit()!.restoreTest).toEqual(jasmine.objectContaining({ vmName: 'TS01', completesCycle: true }));
    });

    it('Warning o Error sin nota no deja completar; con nota sí', () => {
      init({ control: withCycle([]) });
      component.startRestore();
      component.restoreForm.patchValue({ result: 'error' });
      expect(component.canSubmit).toBeFalse();
      expect(emit()).toBeUndefined();
      component.restoreForm.patchValue({ note: 'no bootea' });
      expect(component.canSubmit).toBeTrue();
      expect(emit()!.restoreTest).toEqual(jasmine.objectContaining({ result: 'error', note: 'no bootea', completesCycle: false }));
    });

    it('sin resultado elegido no deja completar', () => {
      init({ control: withCycle([]) });
      component.startRestore();
      expect(component.canSubmit).toBeFalse();
    });

    it('cancelar vuelve a "sin prueba"', () => {
      init({ control: withCycle([]) });
      component.startRestore();
      component.cancelRestore();
      expect(emit()!.restoreTest).toEqual({ done: false, cycle: 2 });
    });

    it('progreso guardado con prueba: la repone en edición', () => {
      init({
        control: withCycle([]),
        payload: { type: 'VEEAM_BACKUP', notes: null, vms: [], restoreTest: {
          done: true, cycle: 2, vmName: 'SQL', type: 'instant_recovery', what: null, pointDate: '2026-12-10',
          durationMin: 20, result: 'ok', note: null, completesCycle: false } },
      });
      expect(component.restoring).toBeTrue();
      expect(component.restoreForm.get('type')?.value).toBe('instant_recovery');
    });

    it('solo lectura muestra la prueba registrada', () => {
      init({
        readOnly: true,
        payload: { type: 'VEEAM_BACKUP', notes: null, vms: [], restoreTest: {
          done: true, cycle: 1, vmName: 'SQL', type: 'files', what: null, pointDate: '2026-12-10',
          durationMin: 8, result: 'warning', note: 'lento', completesCycle: false } },
      });
      expect(rt().textContent).toContain('SQL');
      expect(component.restoreTitle).toBe('Prueba registrada · Warning');
    });
  });

  describe('orden', () => {
    it('la card de Documentación va arriba de todo', () => {
      init({ control: control() });
      const labels = Array.from(el.querySelectorAll('.sec-label')).map((l) => l.textContent?.trim());
      expect(labels[0]).toBe('Documentación');
    });
  });

  describe('varios servidores', () => {
    const s1 = { key: 'VEEAM:v1', host: 'h', port: 9419, version: '12.3', reachable: true, error: null, errorKind: null };
    const s2 = { key: 'VEEAM:v2', host: 'h', port: 9420, version: '12.1', reachable: true, error: null, errorKind: null };
    const two = () => control({
      servers: [s1, s2],
      jobs: [
        job('01 DC', [vm('DC')], { serverKey: 'VEEAM:v1' }),
        job('05 SQL', [vm('SQL', { state: 'crit', fullsInMonth: 0, hint: 'sin full en el mes' })], { serverKey: 'VEEAM:v2', state: 'crit' }),
        job('FS agent', [vm('FS')], { kind: 'agent', serverKey: 'VEEAM:v2', host: 'FS.acme.local · 10.0.0.5' }),
        job('Replicas', [vm('DC', { fullsInMonth: null })], { kind: 'replica', retention: null, serverKey: 'VEEAM:v1' }),
      ],
      outsideVms: [],
    });

    it('un grupo por servidor con sus backups, agents y réplicas', () => {
      init({ control: two() });
      const g = component.serverGroups;
      expect(g.map((x) => [x.subtitle, x.backup.map((j) => j.name), x.agents.map((j) => j.name), x.replicas.map((j) => j.name)])).toEqual([
        ['h:9419 · VBR 12.3', ['01 DC'], [], ['Replicas']],
        ['h:9420 · VBR 12.1', ['05 SQL'], ['FS agent'], []],
      ]);
      expect(el.querySelectorAll('app-backup-source-group').length).toBe(2);
      expect(el.querySelectorAll('app-backup-source-group')[1].textContent).toContain('Agents');
    });

    it('el payload guarda los servidores y el servidor de cada job', () => {
      init({ control: two() });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.submit();
      expect(emitted!.servers?.map((x) => x.key)).toEqual(['VEEAM:v1', 'VEEAM:v2']);
      expect(emitted!.jobs?.map((j) => j.serverKey)).toEqual(['VEEAM:v1', 'VEEAM:v2', 'VEEAM:v2', 'VEEAM:v1']);
    });

    it('solo lectura: reagrupa por servidor desde lo guardado', () => {
      init({ control: two() });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.submit();
      init({ readOnly: true, payload: emitted });
      expect(component.serverGroups.map((x) => x.backup.map((j) => j.name))).toEqual([['01 DC'], ['05 SQL']]);
    });

    describe('uno no responde', () => {
      const partial = () => control({
        servers: [s1, { ...s2, version: null, reachable: false, error: 'getaddrinfo ENOTFOUND h', errorKind: 'dns' }],
        jobs: [job('01 DC', [vm('DC')], { serverKey: 'VEEAM:v1' })],
        outsideVms: [
          { vmName: 'SQL', inInfradoc: true, inVmware: true, previousCoverage: 'job', previousExcludedReason: null },
          { vmName: 'TS01', inInfradoc: true, inVmware: true, previousCoverage: null, previousExcludedReason: null },
        ],
      });

      it('sigue automático; el caído muestra su aviso y la pill de servidor sin respuesta', () => {
        init({ control: partial() });
        expect(component.manual).toBeFalse();
        expect(component.serverGroups[1]).toEqual(jasmine.objectContaining({ state: 'crit', badge: 'no responde' }));
        expect(component.serverGroups[1].troubleshoot?.title).toBe('El nombre no resuelve');
        const pills = Array.from(el.querySelectorAll('.sr-pill')).map((p) => p.textContent?.trim());
        expect(pills).toContain('1 servidor sin respuesta');
      });

      it('fuera de jobs: opción Job habilitada, arrastra "job" y pide fulls', () => {
        init({ control: partial() });
        expect(component.jobAllowed).toBeTrue();
        expect(component.outsideRows.at(0).value.coverage).toBe('job');
        expect(component.showFulls(0)).toBeTrue();
        expect(component.outsideRows.at(1).value.coverage).toBe('no_backup');
        component.outsideRows.at(0).patchValue({ fulls: 2 });
        let emitted: VeeamBackupPayload | undefined;
        component.saved.subscribe((p) => (emitted = p));
        component.submit();
        expect(emitted!.vms.find((v) => v.vmName === 'SQL')).toEqual(jasmine.objectContaining({ coverage: 'job', fullsInMonth: 2, source: 'manual' }));
        expect(component.restoreEligible).toContain('SQL');
      });

      it('todos los servidores con respuesta: Job no se ofrece fuera de jobs', () => {
        init({ control: control() });
        expect(component.jobAllowed).toBeFalse();
      });
    });
  });

  describe('leyendo Veeam', () => {
    it('no muestra filas editables ni notas hasta que llega el control', () => {
      init({ control: null, loading: true });
      expect(el.textContent).toContain('Leyendo Veeam');
      expect(el.querySelectorAll('.vc-out').length).toBe(0);
      expect(el.querySelector('textarea')).toBeNull();
    });
  });

  describe('modo manual', () => {
    const down = () => control({
      servers: [{ key: 'VEEAM:v1', host: '192.168.1.15', port: 9419, version: null, reachable: false, error: 'timeout', errorKind: 'timeout' }],
      jobs: [],
      outsideVms: [
        { vmName: 'DC', inInfradoc: true, inVmware: true, previousCoverage: null, previousExcludedReason: null },
        { vmName: 'TS01', inInfradoc: true, inVmware: true, previousCoverage: 'agent', previousExcludedReason: null },
      ],
    });

    it('control con reachable=false → todas las VMs con cobertura y botonera de fulls', () => {
      init({ control: down() });
      expect(component.manual).toBeTrue();
      expect(component.outsideRows.length).toBe(2);
      expect(component.outsideRows.at(0).value.coverage).toBe('job');
      expect(component.showFulls(0)).toBeTrue();
      expect(el.textContent).toContain('Sin datos de Veeam');
    });

    describe('aviso "Revisar configuración"', () => {
      const withKind = (errorKind: any, error: string | null = 'x') =>
        control({ ...down(), servers: [{ key: 'VEEAM:v1', host: 'acme.ondravirtual.com.ar', port: 9420, version: null, reachable: false, error, errorKind }] });

      it('timeout: NAT, firewall, IP de ONDRA y equipo encendido, con el puerto del servidor', () => {
        init({ control: withKind('timeout', 'timeout of 30000ms exceeded') });
        const t = component.serverGroups[0].troubleshoot!;
        expect(t.title).toBe('El servidor no responde');
        expect(t.checks.join(' ')).toContain('NAT del puerto 9420');
        expect(t.checks.join(' ')).toContain('Firewall de Windows');
        expect(el.querySelector('.bsg-trouble')?.textContent).toContain('Revisar configuración');
        expect(el.querySelector('.bsg-trouble')?.textContent).toContain('timeout of 30000ms exceeded');
      });

      it('cada tipo de error tiene su título y sus causas', () => {
        const titles: Record<string, string> = {
          dns: 'El nombre no resuelve',
          refused: 'La conexión fue rechazada',
          auth: 'Credenciales rechazadas',
          version: 'Versión de Veeam sin API REST compatible',
          other: 'No se pudo conectar',
        };
        for (const [kind, title] of Object.entries(titles)) {
          init({ control: withKind(kind) });
          expect(component.serverGroups[0].troubleshoot?.title).withContext(kind).toBe(title);
          expect(component.serverGroups[0].troubleshoot?.checks.length).withContext(kind).toBeGreaterThan(0);
        }
        init({ control: withKind('dns') });
        expect(component.serverGroups[0].troubleshoot?.checks.join(' ')).toContain('acme.ondravirtual.com.ar');
        init({ control: withKind('refused') });
        expect(component.serverGroups[0].troubleshoot?.checks.join(' ')).toContain('Veeam Backup RESTful API');
      });

      it('deshabilitado en Admin: badge "deshabilitado" y cómo reactivarlo, sin mensaje de error', () => {
        init({ control: withKind('disabled', null) });
        expect(component.serverGroups[0].troubleshoot?.title).toBe('Deshabilitado en Admin');
        expect(component.serverGroups[0].troubleshoot?.checks.join(' ')).toContain('Admin → Backups');
        expect(component.serverGroups[0].badge).toBe('deshabilitado');
        expect(component.serverGroups[0].state).toBe('warn');
      });

      it('servidor OK: sin aviso', () => {
        init({ control: control() });
        expect(component.serverGroups[0].troubleshoot).toBeNull();
        expect(component.serverGroups[0].badge).toBe('conectado');
        expect(el.querySelector('.bsg-trouble')).toBeNull();
      });
    });

    it('sin control (endpoint falló) usa las VMs de InfraDoc', () => {
      init({ control: null });
      expect(component.manual).toBeTrue();
      expect(component.outsideRows.length).toBe(2);
    });

    it("submit en modo manual emite source 'manual' y sin docCheck", () => {
      init({ control: down() });
      component.outsideRows.at(0).patchValue({ fulls: 1 });
      let emitted: VeeamBackupPayload | undefined;
      component.saved.subscribe((p) => (emitted = p));
      component.submit();
      expect(emitted!.vms[0]).toEqual(jasmine.objectContaining({ vmName: 'DC', coverage: 'job', fullsInMonth: 1, source: 'manual' }));
      expect(emitted!.docCheck).toBeUndefined();
      expect(emitted!.servers?.[0].reachable).toBeFalse();
    });

    it('existingPayload repone cobertura, fulls y notas', () => {
      init({ control: down(), payload: { type: 'VEEAM_BACKUP', notes: 'nota', vms: [{ vmName: 'dc', coverage: 'job', fullsInMonth: 4 }] } });
      expect(component.outsideRows.at(0).value).toEqual(jasmine.objectContaining({ coverage: 'job', fulls: 2 }));
      expect(component.form.value.notes).toBe('nota');
    });
  });

  describe('solo lectura', () => {
    it('payload viejo (solo vmName/coverage/fullsInMonth) muestra las VMs sin errores', () => {
      init({
        readOnly: true,
        payload: { type: 'VEEAM_BACKUP', notes: null, vms: [
          { vmName: 'SRV-FILE', coverage: 'job', fullsInMonth: 3 },
          { vmName: 'APP-01', coverage: 'excluded', fullsInMonth: null },
        ] },
      });
      expect(component.outsideRows.length).toBe(2);
      expect(component.form.disabled).toBeTrue();
      expect(el.textContent).toContain('SRV-FILE');
      expect(el.textContent).toContain('APP-01');
    });

    it('payload nuevo reconstruye los jobs guardados', () => {
      init({
        readOnly: true,
        payload: {
          type: 'VEEAM_BACKUP', notes: null,
          jobs: [{ name: '01 DC', kind: 'backup', disabled: false, retention: { type: 'Days', quantity: 4 }, vmNames: ['DC'] }],
          vms: [
            { vmName: 'DC', coverage: 'job', fullsInMonth: 4, jobName: '01 DC', lastPointAt: hoursAgo(9), source: 'veeam' },
            { vmName: 'TS01', coverage: 'agent', fullsInMonth: 2, source: 'manual' },
          ],
        },
      });
      expect(rowByName('01 DC')!.querySelector('.vc-ret')?.textContent?.trim()).toBe('4 días');
      expect(component.outsideRows.length).toBe(1);
    });
  });

  describe('avisar y releer el control de VMs', () => {
    const refresh = (control$: Observable<VeeamControl>): any => {
      let result: unknown = 'sin emitir';
      component.refreshDocCheck(control$).subscribe(r => { result = r; });
      return result;
    };
    const down = () => control({ servers: control().servers.map(s => ({ ...s, reachable: false })), docMissing: [] });

    it('avisa una vez lo que faltaba al leer Veeam', () => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      const c = control();
      init({ control: c });
      init({ control: c });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.calls.mostRecent().args[0].missing.length).toBe(3);
    });

    it('no avisa en modo manual, cargando ni en solo lectura', () => {
      const spy = jasmine.createSpy('docLoaded');
      component.docLoaded.subscribe(spy);
      init({ control: null });
      init({ control: down() });
      init({ control: control(), loading: true });
      init({ control: control(), readOnly: true });
      expect(spy).not.toHaveBeenCalled();
    });

    it('al releer solo cambia los faltantes', () => {
      init({ control: control() });
      component.outsideRows.at(1).patchValue({ excludedReason: 'otro motivo' });
      const before = component.form.getRawValue();
      const jobs = component.jobs;
      expect(refresh(of(control({ docMissing: ['vm-not-in-vmware:FS-2019'], jobs: [] })))).toEqual({ missing: ['vm-not-in-vmware:FS-2019'] });
      expect(component.docMissing).toEqual(['vm-not-in-vmware:FS-2019']);
      expect(component.jobs).toBe(jobs);
      expect(component.form.getRawValue()).toEqual(before);
    });

    it('con error, en modo manual o si un servidor dejó de responder devuelve null', () => {
      init({ control: control() });
      expect(refresh(throwError(() => new Error('down')))).toBeNull();
      expect(refresh(of(down()))).toBeNull();
      expect(refresh(of(control({ servers: [] })))).toBeNull();
      expect(component.docMissing.length).toBe(3);
      init({ control: null });
      expect(refresh(of(control()))).toBeNull();
    });
  });
});

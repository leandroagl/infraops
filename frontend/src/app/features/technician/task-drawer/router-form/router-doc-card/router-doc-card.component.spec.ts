import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { HaPairDoc, RouterDocEntry, RouterProbe } from '../../../../../core/models/router-doc.models';
import { DocCardShellComponent } from '../../../../../shared/components/doc-card-shell/doc-card-shell.component';
import { RouterDocCardComponent } from './router-doc-card.component';

const router = (o: Partial<RouterDocEntry> = {}): RouterDocEntry => ({
  assetId: 10, name: 'RT-01', kind: 'mikrotik', make: 'Mikrotik', model: 'RB4011', firmware: '7.16',
  purchaseDate: '2024-01-01', ip: '192.168.1.1', url: null, locationId: 3, missing: [], warnings: [],
  infradocUrl: 'https://doc/x', ...o,
});

const pair = (o: Partial<HaPairDoc> = {}): HaPairDoc => ({
  locationId: 3, locationName: 'Sede Central',
  master: router({ assetId: 15, name: 'RT-MASTER', haRole: 'master', url: 'cli-master.ddns.net' }),
  backup: router({ assetId: 16, name: 'RT-BACKUP', haRole: 'backup', url: 'cli-backup.ddns.net', missing: ['firmware'], firmware: null }),
  ...o,
});

const probe = (assetId: number, resolvedIp: string | null, reachable = true): RouterProbe =>
  ({ assetId, reachable, ms: reachable ? 85 : null, resolvedIp, ...(reachable ? {} : { error: 'timeout' as const }) });

describe('RouterDocCardComponent', () => {
  let fixture: ComponentFixture<RouterDocCardComponent>;
  let component: RouterDocCardComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const q = (sel: string) => el().querySelector(sel) as HTMLElement | null;

  const render = (inputs: Partial<RouterDocCardComponent>) => {
    Object.assign(component, inputs);
    component.ngOnChanges({ entry: {} as never, pair: {} as never, savedLabels: {} as never });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [RouterDocCardComponent, DocCardShellComponent],
      imports: [NoopAnimationsModule, MatButtonModule],
    }).compileComponents();
    fixture = TestBed.createComponent(RouterDocCardComponent);
    component = fixture.componentInstance;
  });

  describe('router suelto', () => {
    it('MikroTik completo: badge, "doc completa", colapsada', () => {
      render({ entry: router() });
      expect(text()).toContain('RT-01');
      expect(text()).toContain('MikroTik');
      expect(text()).toContain('doc completa');
      expect(component.expanded).toBe(false);
    });

    it('faltante: chip con conteo, arranca abierta y marca "falta"', () => {
      render({ entry: router({ purchaseDate: null, missing: ['purchase'] }) });
      expect(text()).toContain('doc incompleta · 1');
      expect(q('.kv-v.miss')!.textContent).toContain('falta');
    });

    it('UniFi muestra el link del site', () => {
      render({ entry: router({ kind: 'unifi', make: 'Unifi', url: 'https://unifi.ui.com/consoles/x', missing: ['purchase'], purchaseDate: null }) });
      expect(text()).toContain('UniFi');
      const link = q('a.acc-url') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('https://unifi.ui.com/consoles/x');
    });

    it('UniFi sin URL → "URL falta"', () => {
      render({ entry: router({ kind: 'unifi', make: 'Unifi', url: null, missing: ['url'] }) });
      expect(text()).toContain('URL falta');
    });

    it('HA_UNTAGGED → aviso en notas', () => {
      render({ entry: router({ warnings: ['HA_UNTAGGED'] }) });
      component.expanded = true;
      fixture.detectChanges();
      expect(q('.fi-notes')!.textContent).toContain('HA');
    });

    it('router suelto no tiene botón de probar', () => {
      render({ entry: router({ missing: ['ip'], ip: null }) });
      expect(q('.fi-probe-btn')).toBeNull();
    });
  });

  describe('par HA', () => {
    it('título con la sede y badge HA', () => {
      render({ pair: pair() });
      expect(text()).toContain('Par HA · Sede Central');
      expect(q('.badge--ha')).not.toBeNull();
    });

    it('IPs resueltas iguales → "misma IP" y el chip suma 1', () => {
      const probes = new Map([[15, probe(15, '181.1.1.10')], [16, probe(16, '181.1.1.10')]]);
      render({ pair: pair(), probes });
      expect(q('.fi-errs')!.textContent).toContain('misma IP');
      expect(text()).toContain('doc incompleta · 2');
    });

    it('resultado del probe: responde con IP y ms / no responde', () => {
      const probes = new Map([[15, probe(15, '181.1.1.10')], [16, probe(16, '181.1.1.11', false)]]);
      render({ pair: pair(), probes });
      expect(text()).toContain('responde · 181.1.1.10 · 85 ms');
      expect(text()).toContain('no responde');
    });

    it('click en Probar accesos emite los dos ids', () => {
      let emitted: number[] | null = null;
      component.probe.subscribe((ids: number[]) => (emitted = ids));
      render({ pair: pair() });

      q('.fi-probe-btn')!.click();

      expect(emitted!).toEqual([15, 16]);
    });

    it('deshabilita Probar accesos mientras prueba', () => {
      render({ pair: pair(), probing: true });
      expect((q('.fi-probe-btn') as HTMLButtonElement).disabled).toBe(true);
      expect(text()).toContain('Probando…');
    });

    it('par incompleto: muestra el lado faltante y no permite probar sin URLs', () => {
      render({ pair: pair({ backup: null, master: router({ assetId: 15, haRole: 'master', url: null, missing: ['url', 'haPeer'] }) }) });
      expect(text()).toContain('Backup');
      expect(text()).toContain('falta');
      expect((q('.fi-probe-btn') as HTMLButtonElement).disabled).toBe(true);
    });
  });

  describe('solo lectura', () => {
    it('muestra las etiquetas guardadas como chips, sin botón', () => {
      render({ readOnly: true, pair: pair(), savedLabels: ['RT-BACKUP · Firmware', 'Par HA Sede Central · CNAME con la misma IP'] });
      expect(text()).toContain('Solo lectura');
      expect(text()).toContain('doc incompleta · 2');
      expect(text()).toContain('RT-BACKUP · Firmware');
      expect(q('.fi-probe-btn')).toBeNull();
    });

    it('sin ficha en vivo usa el nombre de respaldo', () => {
      render({ readOnly: true, name: 'RT-VIEJO', savedLabels: [] });
      expect(text()).toContain('RT-VIEJO');
      expect(text()).toContain('doc completa');
    });
  });
});

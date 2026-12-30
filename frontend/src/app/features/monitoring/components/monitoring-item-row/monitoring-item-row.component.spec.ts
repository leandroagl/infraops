import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MonitoringItem } from '../../../../core/models/monitoring.models';
import { MonitoringItemRowComponent } from './monitoring-item-row.component';

function makeItem(overrides: Partial<MonitoringItem> = {}): MonitoringItem {
  return {
    id: 'BACKUP:c1:failed', source: 'BACKUP', signalKey: 'failed', provider: 'Veeam', severity: 'CRIT',
    clientId: 'c1', clientName: 'Acme', title: 'Backup fallido', subtitle: 'FS · SQL01 — Failed',
    count: 1, since: null, odooTicketId: null,
    detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-08T07:00:00Z' },
    ...overrides,
  };
}

describe('MonitoringItemRowComponent', () => {
  let fixture: ComponentFixture<MonitoringItemRowComponent>;
  const el = (): HTMLElement => fixture.nativeElement;

  function render(item: MonitoringItem, extra: Partial<MonitoringItemRowComponent> = {}): void {
    fixture = TestBed.createComponent(MonitoringItemRowComponent);
    fixture.componentInstance.item = item;
    Object.assign(fixture.componentInstance, extra);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ declarations: [MonitoringItemRowComponent] }).compileComponents();
  });

  it('muestra ×N si count > 1', () => {
    render(makeItem({ count: 2 }));
    expect(el().querySelector('.mult')?.textContent).toContain('×2');
  });

  it('no muestra ×N si count es 1', () => {
    render(makeItem({ count: 1 }));
    expect(el().querySelector('.mult')).toBeNull();
  });

  it('muestra "sin ticket" si es activo sin odooTicketId', () => {
    render(makeItem({ severity: 'WARN', odooTicketId: null }));
    expect(el().querySelector('.ticket')?.textContent).toContain('sin ticket');
  });

  it('muestra "#18342" si tiene ticket', () => {
    render(makeItem({ odooTicketId: 18342 }));
    expect(el().querySelector('.ticket')?.textContent).toContain('#18342');
  });

  it('muestra "—" en ticket si no es activo y no tiene ticket', () => {
    render(makeItem({ severity: 'UPCOMING' }));
    expect(el().querySelector('.ticket')?.textContent?.trim()).toBe('—');
  });

  it('muestra la columna Cliente solo con showClient', () => {
    render(makeItem());
    expect(el().querySelector('.l-client')).toBeNull();
    render(makeItem(), { showClient: true });
    expect(el().querySelector('.l-client')?.textContent).toContain('Acme');
  });

  it('muestra la etiqueta de severidad', () => {
    render(makeItem({ severity: 'CRIT' }));
    expect(el().querySelector('.badge--crit')?.textContent).toContain('Crítico');
    render(makeItem({ severity: 'UPCOMING' }));
    expect(el().querySelector('.badge--info')?.textContent).toContain('Próximo');
  });

  it('marca la fila seleccionada', () => {
    render(makeItem(), { selected: true });
    expect(el().querySelector('.irow.sel')).toBeTruthy();
  });

  it('emite itemSelected al hacer click', () => {
    const item = makeItem();
    render(item);
    const emitted: MonitoringItem[] = [];
    fixture.componentInstance.itemSelected.subscribe(i => emitted.push(i));
    (el().querySelector('.irow') as HTMLElement).click();
    expect(emitted).toEqual([item]);
  });

  it('muestra antigüedad "hace Nh" desde since', () => {
    const since = new Date(Date.now() - 15 * 3600_000).toISOString();
    render(makeItem({ since }));
    expect(el().querySelector('.irow__since')?.textContent?.trim()).toBe('hace 15h');
  });

  it('muestra "vence DD/MM" para vencimientos futuros', () => {
    render(makeItem({
      source: 'EXPIRATION', severity: 'WARN', since: null,
      detail: { kind: 'EXPIRATION', type: 'domain', itemName: 'a.com', expireDate: '2026-12-12', daysUntil: 4, thresholdDays: 15 },
    }));
    expect(el().querySelector('.irow__since')?.textContent?.trim()).toBe('vence 12/12');
  });

  it('PRTG recuperado con ticket abierto: badge "Recuperado" y chip de fuente PRTG', () => {
    render(makeItem({
      source: 'PRTG', provider: 'PRTG', severity: 'OK', odooTicketId: 9,
      detail: {
        kind: 'PRTG', level: 'sensor', probeObjid: 1, probeName: 'P', deviceObjid: 2, deviceName: 'D', sensorObjid: 3,
        sensorName: 'S', group: null, message: '', lastValue: null, prtgUrl: null, acknowledged: false, muted: false,
        absorbed: [], absorbedItemIds: [], state: 'RECOVERED', recoveredAt: null,
      },
    }));
    expect(el().querySelector('.badge')?.textContent?.trim()).toBe('Recuperado');
    expect(el().querySelector('.src--prtg')).not.toBeNull();
  });
});

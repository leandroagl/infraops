import { localDateKey, shouldSendNow, SlaDigestConfig } from './sla-digest-schedule';

const cfg = (over: Partial<SlaDigestConfig> = {}): SlaDigestConfig => ({
  enabled: true,
  sendTime: '09:00',
  weekdays: [1, 2, 3, 4, 5],
  teamIds: [1, 2, 3],
  lastSentOn: null,
  ...over,
});

// Local AR = UTC-3. 2026-12-18 es viernes, 2026-12-19 sábado.
describe('shouldSendNow', () => {
  it('envía a la hora configurada un día habilitado', () => {
    expect(shouldSendNow(cfg(), new Date('2026-12-18T12:00:00Z'))).toBe(true);
  });

  it('no envía antes de la hora', () => {
    expect(shouldSendNow(cfg(), new Date('2026-12-18T11:59:00Z'))).toBe(false);
  });

  it('envía pasada la hora si el último envío fue otro día (reinicio después de la hora)', () => {
    expect(shouldSendNow(cfg({ lastSentOn: '2026-12-17' }), new Date('2026-12-18T12:05:00Z'))).toBe(true);
  });

  it('no envía dos veces el mismo día', () => {
    expect(shouldSendNow(cfg({ lastSentOn: '2026-12-18' }), new Date('2026-12-18T12:05:00Z'))).toBe(false);
  });

  it('respeta los días de la semana', () => {
    const saturday = new Date('2026-12-19T12:00:00Z');
    expect(shouldSendNow(cfg(), saturday)).toBe(false);
    expect(shouldSendNow(cfg({ weekdays: [6] }), saturday)).toBe(true);
  });

  it('apagado no envía', () => {
    expect(shouldSendNow(cfg({ enabled: false }), new Date('2026-12-18T12:00:00Z'))).toBe(false);
  });

  it('sin equipos no envía', () => {
    expect(shouldSendNow(cfg({ teamIds: [] }), new Date('2026-12-18T12:00:00Z'))).toBe(false);
  });

  it('usa el día local, no el UTC', () => {
    // 2026-12-19 02:00Z = viernes 18 23:00 local
    const now = new Date('2026-12-19T02:00:00Z');
    expect(shouldSendNow(cfg({ sendTime: '22:30', lastSentOn: '2026-12-17' }), now)).toBe(true);
  });
});

describe('localDateKey', () => {
  it('devuelve la fecha local AR', () => {
    expect(localDateKey(new Date('2026-12-19T02:00:00Z'))).toBe('2026-12-18');
  });
});

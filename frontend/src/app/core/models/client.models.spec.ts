import { hoursZone } from './client.models';

/** Diciembre: 31 días y 31 h contratadas → se espera 1 h por día. */
const DEC = { year: 2026, month: 12 };
const NOV = { year: 2026, month: 11 };

describe('hoursZone', () => {
  const zone = (delivered: number, day: number, period = DEC) =>
    hoursZone({ contracted: 31, delivered }, period, new Date(2026, 11, day));

  it('0 h hasta el día 10 es normal', () => expect(zone(0, 10)).toBe('ok'));
  it('0 h desde el día 11 es sin actividad', () => expect(zone(0, 11)).toBe('crit'));
  it('menos del 60 % de lo esperado es uso bajo', () => expect(zone(5.9, 10)).toBe('low'));
  it('60 % exacto de lo esperado es normal', () => expect(zone(6, 10)).toBe('ok'));
  it('todo lo contratado es normal', () => expect(zone(31, 5)).toBe('ok'));
  it('más de lo contratado es excedente', () => expect(zone(31.5, 5)).toBe('warn'));
  it('mes cerrado: se espera el 100 %', () => {
    expect(zone(0, 5, NOV)).toBe('crit');
    expect(zone(18, 5, NOV)).toBe('low');
    expect(zone(19, 5, NOV)).toBe('ok');
  });
});

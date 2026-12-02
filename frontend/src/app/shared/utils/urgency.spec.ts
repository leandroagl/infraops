import { daysUntilCycleClose, urgencyLabel, urgencyClass, daysUntilLabel, daysUntilLevel } from './urgency';

describe('urgency utils', () => {

  describe('urgencyLabel()', () => {
    it('days === 0 → "cierra hoy"', () => {
      expect(urgencyLabel(0)).toBe('cierra hoy');
    });

    it('days === 7 → "cierra en 7d"', () => {
      expect(urgencyLabel(7)).toBe('cierra en 7d');
    });

    it('days > 7 → "Nd para el cierre"', () => {
      expect(urgencyLabel(15)).toBe('15d para el cierre');
    });
  });

  describe('urgencyClass()', () => {
    it('days === 0 → "urg-warn"', () => {
      expect(urgencyClass(0)).toBe('urg-warn');
    });

    it('days === 7 → "urg-warn"', () => {
      expect(urgencyClass(7)).toBe('urg-warn');
    });

    it('days > 7 → "urg-ok"', () => {
      expect(urgencyClass(8)).toBe('urg-ok');
    });
  });

  describe('daysUntilCycleClose()', () => {
    it('retorna los días restantes hasta el último día del mes actual', () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      lastDay.setHours(0, 0, 0, 0);
      const expected = Math.round((lastDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      expect(daysUntilCycleClose()).toBe(expected);
    });

    it('nunca es negativo dentro del mes actual', () => {
      expect(daysUntilCycleClose()).toBeGreaterThanOrEqual(0);
    });
  });

  describe('daysUntilLabel()', () => {
    it('días negativos → "Vencido hace Nd"', () => {
      expect(daysUntilLabel(-5)).toBe('Vencido hace 5d');
    });

    it('días === 0 → "Vence hoy"', () => {
      expect(daysUntilLabel(0)).toBe('Vence hoy');
    });

    it('días positivos → "Nd"', () => {
      expect(daysUntilLabel(22)).toBe('22d');
    });
  });

  describe('daysUntilLevel()', () => {
    it('días negativos → "crit"', () => {
      expect(daysUntilLevel(-1)).toBe('crit');
    });

    it('días === 0 → "crit"', () => {
      expect(daysUntilLevel(0)).toBe('crit');
    });

    it('días === 3 → "warn"', () => {
      expect(daysUntilLevel(3)).toBe('warn');
    });

    it('días > 3 → "ok"', () => {
      expect(daysUntilLevel(4)).toBe('ok');
    });
  });

});

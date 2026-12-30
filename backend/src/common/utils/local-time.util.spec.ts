import { hhmmArt } from './local-time.util';

describe('hhmmArt', () => {
  it('formatea HH:MM en hora argentina (UTC-3, 24 h)', () => {
    expect(hhmmArt(new Date('2026-12-23T12:05:00Z'))).toBe('09:05');
    expect(hhmmArt(new Date('2026-12-23T02:30:00Z'))).toBe('23:30');
  });
});

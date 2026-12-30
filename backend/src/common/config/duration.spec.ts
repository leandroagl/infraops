import { parseDurationMs } from './duration';

describe('parseDurationMs', () => {
  it.each([
    ['60s', 60_000],
    ['15m', 900_000],
    ['24h', 86_400_000],
    ['7d', 604_800_000],
  ])('%s → %d ms', (input, ms) => {
    expect(parseDurationMs(input)).toBe(ms);
  });

  it.each(['', '7', '7w', 'd7', '1.5h'])('tira con formato inválido: "%s"', (input) => {
    expect(() => parseDurationMs(input)).toThrow(/duración/);
  });
});

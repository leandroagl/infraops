const UNIT_MS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** "60s" | "15m" | "24h" | "7d" → milisegundos (mismo formato que expiresIn de JWT). */
export function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) {
    throw new Error(`Formato de duración inválido: "${duration}" (usar 60s, 15m, 24h o 7d)`);
  }
  return parseInt(match[1], 10) * UNIT_MS[match[2]];
}

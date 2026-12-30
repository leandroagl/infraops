export interface UnifiInternetIssue {
  index: number; // bucket de 5 min desde epoch (inicio de la racha)
  count?: number; // cantidad de buckets de la racha; si falta, es 1
  wanDowntime?: boolean;
  wan2FailoverActive?: boolean;
  highLatency?: boolean;
  latencyAvgMs?: number;
  latencyMaxMs?: number;
  notReported?: boolean;
}

export interface WanIssue {
  type: 'wan_down' | 'wan_failover';
  startIndex: number;
  lastSeen: string; // ISO, fin de la racha
  /** La racha llega hasta "ahora" (con tolerancia por la demora de UniFi): la caída/failover sigue. */
  ongoing: boolean;
}

const BUCKET_MS = 5 * 60 * 1000;
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Una racha que terminó hace menos de esto se considera en curso (2 bloques de 5 min). */
export const WAN_ONGOING_TOLERANCE_MS = 2 * BUCKET_MS;

interface Streak { type: WanIssue['type']; startIndex: number; endIndex: number }

// internetIssues es un historial de rachas (puede incluir entradas de semanas atrás):
// solo se alertan caídas/failover cuya racha terminó dentro de maxAgeMs.
// Rachas contiguas del mismo tipo (una misma caída partida en dos entradas) se unen en una.
export function extractWanIssues(
  issues: UnifiInternetIssue[] | null | undefined,
  nowMs: number,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
): WanIssue[] {
  const streaks: Streak[] = [];
  const sorted = (issues ?? [])
    .filter((issue) => typeof issue?.index === 'number')
    .sort((a, b) => a.index - b.index);

  for (const issue of sorted) {
    const type = issue.wanDowntime ? 'wan_down' : issue.wan2FailoverActive ? 'wan_failover' : null;
    if (!type) continue;
    const endIndex = issue.index + (issue.count ?? 1);
    const prev = [...streaks].reverse().find((s) => s.type === type);
    if (prev && prev.endIndex >= issue.index) {
      prev.endIndex = Math.max(prev.endIndex, endIndex);
      continue;
    }
    streaks.push({ type, startIndex: issue.index, endIndex });
  }

  return streaks
    .filter((s) => nowMs - s.endIndex * BUCKET_MS <= maxAgeMs)
    .map((s) => {
      const endMs = s.endIndex * BUCKET_MS;
      return {
        type: s.type,
        startIndex: s.startIndex,
        lastSeen: new Date(endMs).toISOString(),
        ongoing: nowMs - endMs <= WAN_ONGOING_TOLERANCE_MS,
      };
    });
}

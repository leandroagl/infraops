import type { CookieOptions, Response } from 'express';

export const REFRESH_COOKIE = 'refresh_token';

const TEN_YEARS_MS = 10 * 365 * 24 * 3_600_000;

/**
 * Flags de la cookie del refresh. path limitado a los endpoints de auth (en prod /api/auth, vía
 * COOKIE_PATH), así el navegador no la manda en cada request de la API.
 */
function baseOptions(env: NodeJS.ProcessEnv): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE === 'true',
    sameSite: env.NODE_ENV === 'production' ? 'strict' : 'lax',
    path: env.COOKIE_PATH ?? '/auth',
  };
}

export function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date | null,
  env: NodeJS.ProcessEnv = process.env,
): void {
  // Sin vencimiento (DISPLAY): persistente igual, para que sobreviva a reiniciar el navegador de la tele.
  const lifetime = expiresAt ? { expires: expiresAt } : { maxAge: TEN_YEARS_MS };
  res.cookie(REFRESH_COOKIE, token, { ...baseOptions(env), ...lifetime });
}

export function clearRefreshCookie(res: Response, env: NodeJS.ProcessEnv = process.env): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions(env));
}

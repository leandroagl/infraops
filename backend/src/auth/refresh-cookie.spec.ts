import { Response } from 'express';
import { clearRefreshCookie, REFRESH_COOKIE, setRefreshCookie } from './refresh-cookie';

describe('refresh cookie', () => {
  let res: { cookie: jest.Mock; clearCookie: jest.Mock };
  const expires = new Date('2026-12-23T12:00:00Z');

  beforeEach(() => {
    res = { cookie: jest.fn(), clearCookie: jest.fn() };
  });

  it('dev: HttpOnly, SameSite lax, no Secure, path /auth, vence con el token', () => {
    setRefreshCookie(res as unknown as Response, 'tok', expires, { NODE_ENV: 'development' });

    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE, 'tok', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/auth',
      expires,
    });
  });

  it('prod: SameSite strict, Secure y path de COOKIE_PATH', () => {
    setRefreshCookie(res as unknown as Response, 'tok', expires, {
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
      COOKIE_PATH: '/api/auth',
    });

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE,
      'tok',
      expect.objectContaining({ secure: true, sameSite: 'strict', path: '/api/auth' }),
    );
  });

  it('sin vencimiento (DISPLAY): cookie persistente de 10 años, no de sesión', () => {
    setRefreshCookie(res as unknown as Response, 'tok', null, {});

    const opts = res.cookie.mock.calls[0][2] as { maxAge?: number; expires?: Date };
    expect(opts.expires).toBeUndefined();
    expect(opts.maxAge).toBe(10 * 365 * 24 * 3_600_000);
  });

  it('clear usa los mismos path/flags (si no, el navegador no la borra)', () => {
    clearRefreshCookie(res as unknown as Response, { NODE_ENV: 'production', COOKIE_PATH: '/api/auth' });

    expect(res.clearCookie).toHaveBeenCalledWith(REFRESH_COOKIE, {
      httpOnly: true,
      secure: false,
      sameSite: 'strict',
      path: '/api/auth',
    });
  });
});

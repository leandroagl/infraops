import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const ACCESS = 'a'.repeat(32);
  const REFRESH = 'b'.repeat(32);
  const KEY = 'c'.repeat(64);
  const BASE = { INTEGRATIONS_ENCRYPT_KEY: KEY };

  it('falla si JWT_SECRET falta', () => {
    expect(() => validateEnv({ ...BASE, JWT_REFRESH_SECRET: REFRESH })).toThrow(/JWT_SECRET/);
  });

  it('falla si JWT_SECRET tiene menos de 32 caracteres', () => {
    expect(() =>
      validateEnv({ ...BASE, JWT_SECRET: 'corto', JWT_REFRESH_SECRET: REFRESH }),
    ).toThrow(/JWT_SECRET.*32/);
  });

  it('falla si JWT_SECRET es el placeholder de .env.example', () => {
    expect(() =>
      validateEnv({ ...BASE,
        JWT_SECRET: 'changeme_usa_una_cadena_larga_y_aleatoria',
        JWT_REFRESH_SECRET: REFRESH,
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET falta', () => {
    expect(() => validateEnv({ ...BASE, JWT_SECRET: ACCESS })).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET es corto', () => {
    expect(() =>
      validateEnv({ ...BASE, JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: 'x' }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET es el placeholder de .env.example', () => {
    expect(() =>
      validateEnv({ ...BASE,
        JWT_SECRET: ACCESS,
        JWT_REFRESH_SECRET: 'changeme_refresh_cadena_larga_y_aleatoria',
      }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_SECRET y JWT_REFRESH_SECRET son iguales', () => {
    expect(() =>
      validateEnv({ ...BASE, JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: ACCESS }),
    ).toThrow(/distintos/);
  });

  it('pasa con dos secretos distintos de 32+ caracteres', () => {
    expect(() =>
      validateEnv({ ...BASE, JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH }),
    ).not.toThrow();
  });

  it('falla si INTEGRATIONS_ENCRYPT_KEY falta', () => {
    expect(() => validateEnv({ JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH })).toThrow(/INTEGRATIONS_ENCRYPT_KEY/);
  });

  it('falla si INTEGRATIONS_ENCRYPT_KEY no son 64 caracteres hex', () => {
    expect(() =>
      validateEnv({ JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH, INTEGRATIONS_ENCRYPT_KEY: 'your_64_char_hex_key_here' }),
    ).toThrow(/INTEGRATIONS_ENCRYPT_KEY/);
  });

  describe('en producción', () => {
    const PROD = { ...BASE, JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH, NODE_ENV: 'production' };

    it('falla si COOKIE_SECURE no es "true" (el refresh viajaría sin HTTPS)', () => {
      expect(() => validateEnv({ ...PROD, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
      expect(() => validateEnv(PROD)).toThrow(/COOKIE_SECURE/);
    });

    it('pasa con COOKIE_SECURE=true', () => {
      expect(() => validateEnv({ ...PROD, COOKIE_SECURE: 'true' })).not.toThrow();
    });
  });

  it('fuera de producción no exige COOKIE_SECURE (dev corre en http)', () => {
    expect(() =>
      validateEnv({ ...BASE, JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH, NODE_ENV: 'development', COOKIE_SECURE: 'false' }),
    ).not.toThrow();
  });
});

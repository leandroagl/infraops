import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const ACCESS = 'a'.repeat(32);
  const REFRESH = 'b'.repeat(32);

  it('falla si JWT_SECRET falta', () => {
    expect(() => validateEnv({ JWT_REFRESH_SECRET: REFRESH })).toThrow(/JWT_SECRET/);
  });

  it('falla si JWT_SECRET tiene menos de 32 caracteres', () => {
    expect(() =>
      validateEnv({ JWT_SECRET: 'corto', JWT_REFRESH_SECRET: REFRESH }),
    ).toThrow(/JWT_SECRET.*32/);
  });

  it('falla si JWT_SECRET es el placeholder de .env.example', () => {
    expect(() =>
      validateEnv({
        JWT_SECRET: 'changeme_usa_una_cadena_larga_y_aleatoria',
        JWT_REFRESH_SECRET: REFRESH,
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET falta', () => {
    expect(() => validateEnv({ JWT_SECRET: ACCESS })).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET es corto', () => {
    expect(() =>
      validateEnv({ JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: 'x' }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_REFRESH_SECRET es el placeholder de .env.example', () => {
    expect(() =>
      validateEnv({
        JWT_SECRET: ACCESS,
        JWT_REFRESH_SECRET: 'changeme_refresh_cadena_larga_y_aleatoria',
      }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('falla si JWT_SECRET y JWT_REFRESH_SECRET son iguales', () => {
    expect(() =>
      validateEnv({ JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: ACCESS }),
    ).toThrow(/distintos/);
  });

  it('pasa con dos secretos distintos de 32+ caracteres', () => {
    expect(() =>
      validateEnv({ JWT_SECRET: ACCESS, JWT_REFRESH_SECRET: REFRESH }),
    ).not.toThrow();
  });
});

// Validación de variables sensibles al arrancar: si algo falla, el backend no levanta.

const MIN_SECRET_LENGTH = 32;

// Valores de ejemplo de .env.example: nunca deben llegar a un entorno real.
const PLACEHOLDER_SECRETS = [
  'changeme_usa_una_cadena_larga_y_aleatoria',
  'changeme_refresh_cadena_larga_y_aleatoria',
];

function requireSecret(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Variable de entorno requerida no encontrada: ${name}`);
  }
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(`${name} debe tener al menos ${MIN_SECRET_LENGTH} caracteres`);
  }
  if (PLACEHOLDER_SECRETS.includes(value)) {
    throw new Error(`${name} tiene el valor de ejemplo de .env.example: generá uno propio`);
  }
  return value;
}

export function validateEnv(env: NodeJS.ProcessEnv): void {
  const access = requireSecret(env, 'JWT_SECRET');
  const refresh = requireSecret(env, 'JWT_REFRESH_SECRET');
  if (access === refresh) {
    throw new Error('JWT_SECRET y JWT_REFRESH_SECRET deben ser distintos');
  }
  // Sin esto, una clave faltante o mal copiada recién explota al primer descifrado de una credencial.
  if (!/^[0-9a-fA-F]{64}$/.test(env.INTEGRATIONS_ENCRYPT_KEY ?? '')) {
    throw new Error('INTEGRATIONS_ENCRYPT_KEY debe tener 64 caracteres hex (32 bytes)');
  }
  // En prod el refresh solo puede viajar por HTTPS.
  if (env.NODE_ENV === 'production' && env.COOKIE_SECURE !== 'true') {
    throw new Error('En producción COOKIE_SECURE debe ser "true"');
  }
}

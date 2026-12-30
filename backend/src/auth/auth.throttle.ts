// Límites de rate limiting por endpoint de auth (por IP). El límite global vive en AppModule.
export const LOGIN_THROTTLE = { default: { limit: 10, ttl: 600_000 } };
export const REFRESH_THROTTLE = { default: { limit: 60, ttl: 900_000 } };

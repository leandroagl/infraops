import { SetMetadata } from '@nestjs/common';

export const DISPLAY_ALLOWED_KEY = 'displayAllowed';

// Habilita el endpoint para el rol DISPLAY (pantallas). Sin esta marca,
// JwtAuthGuard rechaza a DISPLAY con 403: el acceso es cerrado por defecto.
export const DisplayAllowed = (): ReturnType<typeof SetMetadata> =>
  SetMetadata(DISPLAY_ALLOWED_KEY, true);

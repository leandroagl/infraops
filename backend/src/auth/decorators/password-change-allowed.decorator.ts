import { SetMetadata } from '@nestjs/common';

export const PASSWORD_CHANGE_ALLOWED_KEY = 'passwordChangeAllowed';

// Habilita el endpoint para un usuario con mustChangePassword. Sin esta marca, JwtAuthGuard
// responde 403 PASSWORD_CHANGE_REQUIRED: hasta cambiar la contraseña solo puede cambiarla.
export const PasswordChangeAllowed = (): ReturnType<typeof SetMetadata> =>
  SetMetadata(PASSWORD_CHANGE_ALLOWED_KEY, true);

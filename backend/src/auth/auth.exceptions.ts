import { HttpException, UnauthorizedException } from '@nestjs/common';

// Excepciones de login. auditUserId permite registrar el intento fallido contra el usuario real
// sin exponerlo en la respuesta.

export class InvalidCredentialsException extends UnauthorizedException {
  constructor(
    remainingAttempts: number | null,
    readonly auditUserId?: string,
  ) {
    super({
      statusCode: 401,
      message: 'Credenciales inválidas',
      ...(remainingAttempts !== null ? { remainingAttempts } : {}),
    });
  }
}

export class AccountLockedException extends HttpException {
  constructor(
    lockedUntil: Date,
    readonly auditUserId?: string,
  ) {
    super(
      {
        statusCode: 423,
        message: 'Cuenta bloqueada temporalmente',
        lockedUntil: lockedUntil.toISOString(),
      },
      423,
    );
  }
}

/** Se presentó un refresh revocado fuera de la gracia: posible robo. Ya se revocaron todas sus sesiones. */
export class RefreshReuseException extends UnauthorizedException {
  constructor(
    readonly auditUserId: string,
    readonly auditEmail: string | null,
  ) {
    super('Sesión expirada');
  }
}

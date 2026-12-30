import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

/**
 * Herramientas de prueba del ciclo: solo en desarrollo. Pide las dos variables, así una sola mal
 * configurada en un servidor no alcanza; si falta alguna, el endpoint responde como si no existiera.
 */
@Injectable()
export class DevCycleGuard implements CanActivate {
  canActivate(): boolean {
    if (
      process.env.NODE_ENV === 'development' &&
      process.env.ALLOW_TASK_RESET === 'true'
    )
      return true;
    throw new NotFoundException();
  }
}

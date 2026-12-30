import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { UserRole } from '../../users/user-role.enum';
import { JwtPayload } from '../auth.types';
import { DISPLAY_ALLOWED_KEY } from '../decorators/display-allowed.decorator';
import { PASSWORD_CHANGE_ALLOWED_KEY } from '../decorators/password-change-allowed.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = (await super.canActivate(context)) as boolean;
    if (!authenticated) return false;

    const { user } = context.switchToHttp().getRequest<{ user: JwtPayload }>();

    // 403 y no 401: el token sigue siendo válido, solo no tiene acceso a este endpoint
    if (user.mustChangePassword && !this.isMarked(context, PASSWORD_CHANGE_ALLOWED_KEY)) {
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Tenés que cambiar la contraseña antes de continuar',
      });
    }
    if (user.role === UserRole.DISPLAY && !this.isMarked(context, DISPLAY_ALLOWED_KEY)) {
      throw new ForbiddenException();
    }
    return true;
  }

  private isMarked(context: ExecutionContext, key: string): boolean {
    return !!this.reflector.getAllAndOverride<boolean | undefined>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }
}

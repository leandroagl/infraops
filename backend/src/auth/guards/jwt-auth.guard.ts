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

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = (await super.canActivate(context)) as boolean;
    if (!authenticated) return false;

    const { user } = context.switchToHttp().getRequest<{ user: JwtPayload }>();
    if (user.role !== UserRole.DISPLAY) return true;

    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(
      DISPLAY_ALLOWED_KEY,
      [context.getHandler(), context.getClass()],
    );
    // 403 y no 401: el token sigue siendo válido, solo no tiene acceso a este endpoint
    if (!allowed) throw new ForbiddenException();
    return true;
  }
}

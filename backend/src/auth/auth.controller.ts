import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';
import { getClientIp } from '../audit/client-ip';
import { AccountLockedException, InvalidCredentialsException, RefreshReuseException } from './auth.exceptions';
import { AuthService } from './auth.service';
import { LOGIN_THROTTLE, REFRESH_THROTTLE } from './auth.throttle';
import { clearRefreshCookie, REFRESH_COOKIE, setRefreshCookie } from './refresh-cookie';
import type { JwtPayload } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { DisplayAllowed } from './decorators/display-allowed.decorator';
import { PasswordChangeAllowed } from './decorators/password-change-allowed.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Throttle(LOGIN_THROTTLE)
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const ip = getClientIp(req);
    try {
      const { refresh, ...body } = await this.authService.login(dto);
      // El refresh nunca va en el body: solo en la cookie HttpOnly.
      setRefreshCookie(res, refresh.token, refresh.expiresAt);
      this.audit.log({
        userId: body.user.id,
        email: body.user.email,
        action: AuditAction.LOGIN,
        result: AuditResult.OK,
        ip,
      });
      return body;
    } catch (err) {
      // Solo fallos de credenciales/bloqueo: un error de infraestructura no es un intento fallido.
      if (err instanceof AccountLockedException) {
        this.audit.log({
          userId: err.auditUserId ?? null,
          email: dto.email,
          action: AuditAction.LOGIN_LOCKED,
          result: AuditResult.LOCKED,
          ip,
        });
      } else if (err instanceof InvalidCredentialsException) {
        this.audit.log({
          userId: err.auditUserId ?? null,
          email: dto.email,
          action: AuditAction.LOGIN_FAILED,
          result: AuditResult.UNAUTHORIZED,
          ip,
        });
      }
      throw err;
    }
  }

  /** Nuevo access a partir de la cookie. Sin JwtAuthGuard: se usa justamente cuando el access venció. */
  @Throttle(REFRESH_THROTTLE)
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const token = readRefreshCookie(req);
    if (!token) throw new UnauthorizedException('Sesión expirada');

    try {
      const { response, refresh } = await this.authService.refresh(token);
      if (refresh) setRefreshCookie(res, refresh.token, refresh.expiresAt);
      return response;
    } catch (err) {
      clearRefreshCookie(res);
      if (err instanceof RefreshReuseException) {
        this.audit.log({
          userId: err.auditUserId,
          email: err.auditEmail,
          action: AuditAction.TOKEN_REUSE,
          result: AuditResult.UNAUTHORIZED,
          ip: getClientIp(req),
        });
      }
      throw err;
    }
  }

  /** Cierra la sesión de este dispositivo. Funciona aunque el access haya vencido (solo usa la cookie). */
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const user = await this.authService.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    if (user) {
      this.audit.log({
        userId: user.id,
        email: user.email,
        action: AuditAction.LOGOUT,
        result: AuditResult.OK,
        ip: getClientIp(req),
      });
    }
  }

  /** Cambia la contraseña: cierra las demás sesiones y devuelve una nueva para este dispositivo. */
  @UseGuards(JwtAuthGuard)
  @DisplayAllowed()
  @PasswordChangeAllowed()
  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const base = { userId: user.sub, email: user.email, action: AuditAction.PASSWORD_CHANGED, ip: getClientIp(req) };
    try {
      const { response, refresh } = await this.authService.changePassword(user.sub, dto);
      if (refresh) setRefreshCookie(res, refresh.token, refresh.expiresAt);
      this.audit.log({ ...base, result: AuditResult.OK });
      return response;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        this.audit.log({ ...base, result: AuditResult.UNAUTHORIZED });
      }
      throw err;
    }
  }
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.[REFRESH_COOKIE];
}

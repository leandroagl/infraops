import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';
import { getClientIp } from '../audit/client-ip';
import { AccountLockedException, InvalidCredentialsException } from './auth.exceptions';
import { AuthService } from './auth.service';
import { LOGIN_THROTTLE } from './auth.throttle';
import type { JwtPayload } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { DisplayAllowed } from './decorators/display-allowed.decorator';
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
  async login(@Body() dto: LoginDto, @Req() req: Request): Promise<LoginResponseDto> {
    const ip = getClientIp(req);
    try {
      const res = await this.authService.login(dto);
      this.audit.log({
        userId: res.user.id,
        email: res.user.email,
        action: AuditAction.LOGIN,
        result: AuditResult.OK,
        ip,
      });
      return res;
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

  @UseGuards(JwtAuthGuard)
  @DisplayAllowed()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  async logout(@CurrentUser() user: JwtPayload, @Req() req: Request): Promise<void> {
    await this.authService.logout(user.sub);
    this.audit.log({
      userId: user.sub,
      email: user.email,
      action: AuditAction.LOGOUT,
      result: AuditResult.OK,
      ip: getClientIp(req),
    });
  }

  @UseGuards(JwtAuthGuard)
  @DisplayAllowed()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ): Promise<void> {
    const base = { userId: user.sub, email: user.email, action: AuditAction.PASSWORD_CHANGED, ip: getClientIp(req) };
    try {
      await this.authService.changePassword(user.sub, dto);
      this.audit.log({ ...base, result: AuditResult.OK });
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        this.audit.log({ ...base, result: AuditResult.UNAUTHORIZED });
      }
      throw err;
    }
  }
}

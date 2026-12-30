import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import { AuditAction, AuditResult } from '../audit/audit-action.enum';
import { AuditService } from '../audit/audit.service';
import { getClientIp } from '../audit/client-ip';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { JwtPayload } from '../auth/auth.types';
import { UserRole } from './user-role.enum';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import {
  CreateUserResponse,
  UserResponse,
  UsersService,
} from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  @Roles(UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR, UserRole.TECHNICIAN)
  getMe(@CurrentUser() currentUser: JwtPayload): Promise<UserResponse> {
    return this.usersService.getMe(currentUser.sub);
  }

  @Post('me/avatar')
  @Roles(UserRole.ADMIN, UserRole.TL, UserRole.COORDINATOR, UserRole.TECHNICIAN)
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp'];
      if (!allowed.includes(file.mimetype)) {
        return cb(new BadRequestException('Tipo de archivo no permitido'), false);
      }
      cb(null, true);
    },
  }))
  uploadAvatar(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<UserResponse> {
    return this.usersService.uploadAvatar(currentUser.sub, file);
  }

  @Get()
  findAll(): Promise<UserResponse[]> {
    return this.usersService.findAll();
  }

  @Post()
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ): Promise<CreateUserResponse> {
    const created = await this.usersService.create(dto);
    this.logAudit(currentUser, req, AuditAction.USER_CREATED, {
      targetUserId: created.id,
      targetEmail: created.email,
    });
    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: UpdateUserDto,
    @Req() req: Request,
  ): Promise<UserResponse> {
    const updated = await this.usersService.update(id, currentUser.sub, dto);
    // Solo nombres de campo: nunca valores (puede venir una contraseña).
    this.logAudit(currentUser, req, AuditAction.USER_UPDATED, {
      targetUserId: id,
      targetEmail: updated.email,
      changes: Object.keys(dto),
    });
    return updated;
  }

  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request,
  ): Promise<UserResponse> {
    const updated = await this.usersService.updateStatus(id, currentUser.sub, dto.isActive);
    this.logAudit(currentUser, req, AuditAction.USER_UPDATED, {
      targetUserId: id,
      targetEmail: updated.email,
      changes: ['isActive'],
    });
    return updated;
  }

  @Post(':id/unlock')
  async unlock(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ): Promise<UserResponse> {
    const updated = await this.usersService.unlock(id);
    this.logAudit(currentUser, req, AuditAction.USER_UNLOCKED, {
      targetUserId: id,
      targetEmail: updated.email,
    });
    return updated;
  }

  @Post(':id/revoke-sessions')
  @HttpCode(204)
  async revokeSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ): Promise<void> {
    await this.usersService.revokeSessions(id);
    this.logAudit(currentUser, req, AuditAction.SESSION_REVOKED, { targetUserId: id });
  }

  @Post(':id/reset-password')
  async resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ): Promise<{ plainPassword: string }> {
    const res = await this.usersService.resetPassword(id, currentUser.sub);
    this.logAudit(currentUser, req, AuditAction.PASSWORD_CHANGED, { targetUserId: id, byAdmin: true });
    return res;
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ): Promise<{ ok: true }> {
    await this.usersService.remove(id, currentUser.sub);
    this.logAudit(currentUser, req, AuditAction.USER_DELETED, { targetUserId: id });
    return { ok: true };
  }

  private logAudit(
    actor: JwtPayload,
    req: Request,
    action: AuditAction,
    detail: Record<string, unknown>,
  ): void {
    this.audit.log({
      userId: actor.sub,
      email: actor.email,
      action,
      result: AuditResult.OK,
      ip: getClientIp(req),
      detail,
    });
  }

}

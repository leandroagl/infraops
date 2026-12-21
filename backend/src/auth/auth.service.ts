import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Raw, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { AccountLockedException, InvalidCredentialsException, RefreshReuseException } from './auth.exceptions';
import { JwtPayload } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { IssuedRefresh, RefreshTokensService } from './sessions/refresh-tokens.service';

/** Sesión emitida: la respuesta va en el body; el refresh, si hay, va en la cookie. */
export interface SessionResult {
  response: LoginResponseDto;
  refresh?: IssuedRefresh;
}

export type LoginResult = LoginResponseDto & { refresh: IssuedRefresh };

const MAX_FAILED_ATTEMPTS = 10;

// Hash de una contraseña que nadie usa: bcrypt contra esto cuesta lo mismo que contra uno real.
const DUMMY_HASH = bcrypt.hashSync('__dummy_never_used__', 10);

/** Duración del bloqueo según cuántos bloqueos previos tuvo la cuenta: 5 min, 15 min, 1 h. */
export function lockoutDurationMs(lockCount: number): number {
  if (lockCount === 0) return 5 * 60_000;
  if (lockCount === 1) return 15 * 60_000;
  return 60 * 60_000;
}

/**
 * Reglas de la contraseña nueva que dependen del usuario (el largo y los tipos de caracteres los
 * valida ChangePasswordDto). Se llama con la actual ya verificada, por eso se compara en texto plano.
 */
function assertPasswordPolicy(dto: ChangePasswordDto, email: string): void {
  if (dto.newPassword === dto.currentPassword) {
    throw new BadRequestException('La contraseña nueva tiene que ser distinta de la actual');
  }
  const username = email.split('@')[0].toLowerCase();
  if (username.length >= 3 && dto.newPassword.toLowerCase().includes(username)) {
    throw new BadRequestException('La contraseña no puede contener tu usuario');
  }
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly refreshTokens: RefreshTokensService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResult> {
    const email = dto.email.trim().toLowerCase();
    // LOWER(): usuarios creados antes de normalizar pueden tener mayúsculas guardadas.
    const user = await this.userRepository.findOne({
      where: { email: Raw((alias) => `LOWER(${alias}) = :email`, { email }) },
    });

    // Inexistente o inactivo: bcrypt igual (contra el dummy) para que el tiempo de respuesta
    // no revele si el email existe.
    if (!user || !user.isActive) {
      await bcrypt.compare(dto.password, DUMMY_HASH);
      throw new InvalidCredentialsException(null);
    }

    // Bloqueado: se corta antes de bcrypt (el estado ya no depende de la contraseña).
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new AccountLockedException(user.lockedUntil, user.id);
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.registerFailedAttempt(user.id);
    }

    await this.userRepository.update(user.id, { failedAttempts: 0, lockedUntil: null });

    const refresh = await this.refreshTokens.issue(user);
    return { ...this.buildResponse(user), refresh };
  }

  /** Access token corto (JWT_ACCESS_EXPIRES_IN) + datos del usuario. Igual para todos los roles. */
  private buildResponse(user: User): LoginResponseDto {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      mustChangePassword: user.mustChangePassword,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        technicianId: user.technicianId ?? null,
        avatarUrl: user.avatarPath ? `/avatars/${user.avatarPath}` : null,
      },
    };
  }

  /**
   * Nuevo access a partir del refresh de la cookie. Lee el usuario de la DB, así un cambio de rol
   * o un usuario desactivado se refleja en el próximo refresh.
   */
  async refresh(token: string): Promise<SessionResult> {
    const outcome = await this.refreshTokens.rotateOrReuse(token);
    if (!outcome) throw new UnauthorizedException('Sesión expirada');

    const user = await this.userRepository.findOne({ where: { id: outcome.userId } });
    if (outcome.kind === 'reuse') {
      await this.refreshTokens.revokeAllForUser(outcome.userId);
      throw new RefreshReuseException(outcome.userId, user?.email ?? null);
    }
    if (!user || !user.isActive) throw new UnauthorizedException('Sesión expirada');

    const response = this.buildResponse(user);
    return outcome.kind === 'rotated'
      ? { response, refresh: { token: outcome.token, expiresAt: outcome.expiresAt } }
      : { response };
  }

  // Incremento atómico en SQL (evita perder intentos con requests concurrentes). Siempre tira.
  private async registerFailedAttempt(userId: string): Promise<never> {
    const [rows] = (await this.userRepository.query(
      `UPDATE "users" SET "failed_attempts" = "failed_attempts" + 1 WHERE "id" = $1
       RETURNING "failed_attempts", "lock_count"`,
      [userId],
    )) as [{ failed_attempts: number; lock_count: number }[], number];
    const { failed_attempts: attempts, lock_count: lockCount } = rows[0];

    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + lockoutDurationMs(lockCount));
      await this.userRepository.update(userId, {
        failedAttempts: 0,
        lockedUntil,
        lockCount: lockCount + 1,
      });
      throw new AccountLockedException(lockedUntil, userId);
    }

    // Recién se avisa cuando quedan menos de 5, para no darle info al que prueba a ciegas.
    const remaining = MAX_FAILED_ATTEMPTS - attempts;
    throw new InvalidCredentialsException(remaining < 5 ? remaining : null, userId);
  }

  /**
   * Cierra la sesión de este dispositivo revocando su refresh. No toca lastLogoutAt: las otras
   * sesiones del usuario (ej. otra tele) siguen. Devuelve el usuario para auditar.
   */
  async logout(token: string | undefined): Promise<{ id: string; email: string } | null> {
    if (!token) return null;
    const userId = await this.refreshTokens.revoke(token);
    if (!userId) return null;
    const user = await this.userRepository.findOne({ where: { id: userId } });
    return user ? { id: user.id, email: user.email } : null;
  }

  /** Cambia la contraseña, cierra todas las sesiones y devuelve una nueva para este dispositivo. */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<SessionResult> {
    const user = await this.userRepository.findOne({ where: { id: userId } });

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const passwordValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!passwordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    assertPasswordPolicy(dto, user.email);

    const newHash = await bcrypt.hash(dto.newPassword, 10);

    await this.userRepository.update(userId, {
      passwordHash: newHash,
      mustChangePassword: false,
      // Invalida los access de todos los dispositivos; el de esta respuesta se firma en el mismo segundo
      // y pasa (JwtStrategy compara por segundo).
      lastLogoutAt: new Date(),
    });
    await this.refreshTokens.revokeAllForUser(userId);

    const updated = { ...user, passwordHash: newHash, mustChangePassword: false };
    const refresh = await this.refreshTokens.issue(updated);
    return { response: this.buildResponse(updated), refresh };
  }
}

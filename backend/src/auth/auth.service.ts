import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Raw, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role.enum';
import { AccountLockedException, InvalidCredentialsException } from './auth.exceptions';
import { JwtPayload } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';

const DISPLAY_TOKEN_TTL = '365d';
const MAX_FAILED_ATTEMPTS = 10;

// Hash de una contraseña que nadie usa: bcrypt contra esto cuesta lo mismo que contra uno real.
const DUMMY_HASH = bcrypt.hashSync('__dummy_never_used__', 10);

/** Duración del bloqueo según cuántos bloqueos previos tuvo la cuenta: 5 min, 15 min, 1 h. */
export function lockoutDurationMs(lockCount: number): number {
  if (lockCount === 0) return 5 * 60_000;
  if (lockCount === 1) return 15 * 60_000;
  return 60 * 60_000;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResponseDto> {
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

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };

    // Las pantallas (tele) no deben desloguearse a diario; se revocan desactivando el usuario
    const accessToken =
      user.role === UserRole.DISPLAY
        ? this.jwtService.sign(payload, { expiresIn: DISPLAY_TOKEN_TTL })
        : this.jwtService.sign(payload);

    return {
      accessToken,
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

  async logout(userId: string): Promise<void> {
    await this.userRepository.update(userId, { lastLogoutAt: new Date() });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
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

    const newHash = await bcrypt.hash(dto.newPassword, 10);

    await this.userRepository.update(userId, {
      passwordHash: newHash,
      mustChangePassword: false,
    });
  }
}

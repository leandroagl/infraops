import { Injectable } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { parseDurationMs } from '../../common/config/duration';
import { UserRole } from '../../users/user-role.enum';
import { User } from '../../users/user.entity';
import { RefreshToken } from './refresh-token.entity';

/** Si quedan menos de esto, el refresh rota (evita que la sesión venza en medio del uso). */
const ROTATE_BEFORE_MS = 24 * 3_600_000;
/** Un token recién rotado se acepta este tiempo: cubre dos pestañas refrescando a la vez. */
const ROTATION_GRACE_MS = 30_000;

export type RefreshOutcome =
  | { kind: 'valid'; userId: string }
  | { kind: 'rotated'; userId: string; token: string; expiresAt: Date | null }
  /** Rotado hace < 30 s: emitir access, pero no tocar la cookie (ya tiene el nuevo). */
  | { kind: 'grace'; userId: string }
  /** Rotado hace más: posible robo → el caller revoca todo y audita. */
  | { kind: 'reuse'; userId: string }
  | null;

export interface IssuedRefresh {
  token: string;
  expiresAt: Date | null;
}

@Injectable()
export class RefreshTokensService {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly repo: Repository<RefreshToken>,
    private readonly jwt: JwtService,
  ) {}

  private get secret(): string {
    return process.env.JWT_REFRESH_SECRET ?? '';
  }

  private get expiresIn(): string {
    return process.env.JWT_REFRESH_EXPIRES_IN ?? '7d';
  }

  /** Emite un refresh para el usuario. DISPLAY no vence (se corta revocando o desactivando). */
  async issue(user: Pick<User, 'id' | 'role'>): Promise<IssuedRefresh> {
    const display = user.role === UserRole.DISPLAY;
    // jti: dos tokens emitidos en el mismo segundo no pueden dar el mismo hash.
    const payload = { sub: user.id, jti: randomUUID() };
    const token = display
      ? this.jwt.sign(payload, { secret: this.secret })
      : this.jwt.sign(payload, { secret: this.secret, expiresIn: this.expiresIn as JwtSignOptions['expiresIn'] });
    const expiresAt = display ? null : new Date(Date.now() + parseDurationMs(this.expiresIn));

    await this.repo.insert({ userId: user.id, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  async rotateOrReuse(token: string): Promise<RefreshOutcome> {
    let sub: string;
    try {
      ({ sub } = this.jwt.verify<{ sub: string }>(token, { secret: this.secret, algorithms: ['HS256'] }));
    } catch {
      return null;
    }

    const record = await this.repo.findOne({ where: { tokenHash: hashToken(token), userId: sub } });
    if (!record) return null;

    const now = Date.now();
    if (record.revokedAt) {
      // Revocado a mano (logout, Cerrar sesiones, desactivar): sesión terminada, no es un robo.
      if (!record.rotated) return null;
      return now - record.revokedAt.getTime() < ROTATION_GRACE_MS
        ? { kind: 'grace', userId: sub }
        : { kind: 'reuse', userId: sub };
    }
    if (record.expiresAt && record.expiresAt.getTime() <= now) return null;

    if (record.expiresAt && record.expiresAt.getTime() - now < ROTATE_BEFORE_MS) {
      await this.repo.update({ id: record.id }, { revokedAt: new Date(now), rotated: true });
      // Solo rotan los que vencen: nunca DISPLAY.
      const issued = await this.issue({ id: sub, role: UserRole.TECHNICIAN });
      return { kind: 'rotated', userId: sub, ...issued };
    }
    return { kind: 'valid', userId: sub };
  }

  /** Revoca un token puntual (logout). Devuelve el dueño, o null si el token no existe. */
  async revoke(token: string): Promise<string | null> {
    const tokenHash = hashToken(token);
    const record = await this.repo.findOne({ where: { tokenHash } });
    if (!record) return null;
    await this.repo.update({ tokenHash, revokedAt: IsNull() }, { revokedAt: new Date() });
    return record.userId;
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.repo.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

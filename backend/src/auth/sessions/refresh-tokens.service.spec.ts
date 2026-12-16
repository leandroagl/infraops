import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { IsNull } from 'typeorm';
import { UserRole } from '../../users/user-role.enum';
import { RefreshToken } from './refresh-token.entity';
import { RefreshTokensService } from './refresh-tokens.service';

const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const H = 3_600_000;

describe('RefreshTokensService', () => {
  let service: RefreshTokensService;
  let repo: { insert: jest.Mock; findOne: jest.Mock; update: jest.Mock };
  let jwt: { sign: jest.Mock; verify: jest.Mock };
  const NOW = new Date('2026-12-16T12:00:00Z');

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    process.env.JWT_REFRESH_SECRET = 'r'.repeat(32);
    delete process.env.JWT_REFRESH_EXPIRES_IN;
    repo = { insert: jest.fn().mockResolvedValue({}), findOne: jest.fn(), update: jest.fn().mockResolvedValue({}) };
    jwt = { sign: jest.fn().mockReturnValue('new-token'), verify: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        RefreshTokensService,
        { provide: getRepositoryToken(RefreshToken), useValue: repo },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = module.get(RefreshTokensService);
  });

  afterEach(() => jest.useRealTimers());

  describe('issue', () => {
    it('firma con JWT_REFRESH_SECRET, 7d, guarda el hash (no el token) y vence en 7 días', async () => {
      const res = await service.issue({ id: 'u1', role: UserRole.TL });

      expect(res).toEqual({ token: 'new-token', expiresAt: new Date(NOW.getTime() + 7 * 24 * H) });
      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 'u1', jti: expect.any(String) }),
        { secret: 'r'.repeat(32), expiresIn: '7d' },
      );
      expect(repo.insert).toHaveBeenCalledWith({
        userId: 'u1',
        tokenHash: sha('new-token'),
        expiresAt: new Date(NOW.getTime() + 7 * 24 * H),
      });
    });

    it('DISPLAY: sin vencimiento (ni en el JWT ni en la DB)', async () => {
      const res = await service.issue({ id: 'u1', role: UserRole.DISPLAY });

      expect(res.expiresAt).toBeNull();
      expect(jwt.sign).toHaveBeenCalledWith(expect.anything(), { secret: 'r'.repeat(32) });
      expect(repo.insert).toHaveBeenCalledWith(expect.objectContaining({ expiresAt: null }));
    });

    it('cada token lleva un jti distinto', async () => {
      await service.issue({ id: 'u1', role: UserRole.TL });
      await service.issue({ id: 'u1', role: UserRole.TL });

      expect(jwt.sign.mock.calls[0][0].jti).not.toBe(jwt.sign.mock.calls[1][0].jti);
    });
  });

  describe('rotateOrReuse', () => {
    const record = (over: Partial<RefreshToken>): RefreshToken =>
      ({ id: 'rt1', userId: 'u1', tokenHash: sha('old'), expiresAt: null, revokedAt: null, ...over }) as RefreshToken;

    beforeEach(() => {
      jwt.verify.mockReturnValue({ sub: 'u1' });
    });

    it('firma inválida → null', async () => {
      jwt.verify.mockImplementation(() => {
        throw new Error('invalid signature');
      });

      expect(await service.rotateOrReuse('old')).toBeNull();
      expect(jwt.verify).toHaveBeenCalledWith('old', { secret: 'r'.repeat(32), algorithms: ['HS256'] });
    });

    it('no está en la DB → null', async () => {
      repo.findOne.mockResolvedValue(null);

      expect(await service.rotateOrReuse('old')).toBeNull();
      expect(repo.findOne).toHaveBeenCalledWith({ where: { tokenHash: sha('old'), userId: 'u1' } });
    });

    it('vencido → null', async () => {
      repo.findOne.mockResolvedValue(record({ expiresAt: new Date(NOW.getTime() - 1000) }));

      expect(await service.rotateOrReuse('old')).toBeNull();
    });

    it('con más de 24 h de vida → valid, sin rotar', async () => {
      repo.findOne.mockResolvedValue(record({ expiresAt: new Date(NOW.getTime() + 48 * H) }));

      expect(await service.rotateOrReuse('old')).toEqual({ kind: 'valid', userId: 'u1' });
      expect(repo.insert).not.toHaveBeenCalled();
    });

    it('con menos de 24 h → revoca el viejo y emite uno nuevo', async () => {
      repo.findOne.mockResolvedValue(record({ expiresAt: new Date(NOW.getTime() + 2 * H) }));

      const res = await service.rotateOrReuse('old');

      expect(res).toEqual({
        kind: 'rotated',
        userId: 'u1',
        token: 'new-token',
        expiresAt: new Date(NOW.getTime() + 7 * 24 * H),
      });
      expect(repo.update).toHaveBeenCalledWith({ id: 'rt1' }, { revokedAt: NOW, rotated: true });
      expect(repo.insert).toHaveBeenCalled();
    });

    it('DISPLAY (sin vencimiento) nunca rota', async () => {
      repo.findOne.mockResolvedValue(record({ expiresAt: null }));

      expect(await service.rotateOrReuse('old')).toEqual({ kind: 'valid', userId: 'u1' });
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('rotado hace 10 s (otra pestaña rotó) → grace', async () => {
      repo.findOne.mockResolvedValue(record({ revokedAt: new Date(NOW.getTime() - 10_000), rotated: true }));

      expect(await service.rotateOrReuse('old')).toEqual({ kind: 'grace', userId: 'u1' });
      expect(repo.insert).not.toHaveBeenCalled();
    });

    it('rotado hace 31 s → reuse', async () => {
      repo.findOne.mockResolvedValue(record({ revokedAt: new Date(NOW.getTime() - 31_000), rotated: true }));

      expect(await service.rotateOrReuse('old')).toEqual({ kind: 'reuse', userId: 'u1' });
    });

    it('revocado a mano (logout, Cerrar sesiones, desactivar) → null, no es reuso', async () => {
      repo.findOne.mockResolvedValue(record({ revokedAt: new Date(NOW.getTime() - 3_600_000), rotated: false }));

      expect(await service.rotateOrReuse('old')).toBeNull();
    });
  });

  it('revoke marca revocado el token (si no lo estaba) y devuelve el userId', async () => {
    repo.findOne.mockResolvedValue({ id: 'rt1', userId: 'u1' });

    const userId = await service.revoke('old');

    expect(repo.findOne).toHaveBeenCalledWith({ where: { tokenHash: sha('old') } });
    expect(repo.update).toHaveBeenCalledWith({ tokenHash: sha('old'), revokedAt: IsNull() }, { revokedAt: NOW });
    expect(userId).toBe('u1');
  });

  it('revoke de un token desconocido devuelve null sin tocar nada', async () => {
    repo.findOne.mockResolvedValue(null);

    expect(await service.revoke('x')).toBeNull();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('revokeAllForUser solo toca los no revocados del usuario', async () => {
    await service.revokeAllForUser('u1');

    expect(repo.update).toHaveBeenCalledWith({ userId: 'u1', revokedAt: IsNull() }, { revokedAt: NOW });
  });
});

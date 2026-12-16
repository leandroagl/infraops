import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import { join } from 'path';
import { Not, QueryFailedError, Repository } from 'typeorm';
import { generateRandomPassword } from '../common/utils/password.util';
import { RefreshTokensService } from '../auth/sessions/refresh-tokens.service';
import { Technician } from '../technicians/technician.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserRole } from './user-role.enum';
import { User } from './user.entity';

export type UserResponse = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  isActive: boolean;
  technicianId: string | null;
  odooUserId: number | null;
  odooSyncedAt: Date | null;
  odooEmployeeId: number | null;
  avatarUrl: string | null;
  /** ISO; solo si el bloqueo de login sigue vigente, si no null. */
  lockedUntil: string | null;
  createdAt: Date;
};

export type CreateUserResponse = UserResponse & { plainPassword: string };

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Technician)
    private readonly technicianRepository: Repository<Technician>,
    private readonly refreshTokens: RefreshTokensService,
  ) {}

  async findAll(): Promise<UserResponse[]> {
    const users = await this.userRepository.find({
      order: { createdAt: 'ASC' },
    });
    return users.map((u) => this.toResponse(u));
  }

  async create(dto: CreateUserDto): Promise<CreateUserResponse> {
    const existing = await this.userRepository.findOne({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('El email ya está en uso');
    }

    const plainPassword = generateRandomPassword();
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const user = this.userRepository.create({
      name: dto.name,
      email: dto.email,
      role: dto.role,
      passwordHash,
      mustChangePassword: true,
    });

    const saved = await this.userRepository.save(user);

    if (dto.role === UserRole.TECHNICIAN) {
      const technician = await this.technicianRepository.save(
        this.technicianRepository.create(),
      );
      await this.userRepository.update(saved.id, { technicianId: technician.id });
      saved.technicianId = technician.id;
    }

    return { ...this.toResponse(saved), plainPassword };
  }

  async update(
    id: string,
    currentUserId: string,
    dto: UpdateUserDto,
  ): Promise<UserResponse> {
    if (id === currentUserId) {
      throw new ForbiddenException('No podés editar tu propio usuario');
    }

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (dto.email) {
      const conflict = await this.userRepository.findOne({
        where: { email: dto.email, id: Not(id) },
      });
      if (conflict) {
        throw new ConflictException('El email ya está en uso');
      }
    }

    await this.userRepository.update(id, dto);
    const updated: User = { ...user, ...dto };

    // El rol viaja en el JWT: cambiarlo obliga a re-loguear para que tome efecto.
    if (dto.role && dto.role !== user.role) {
      await this.endSessions(id);
    }

    // Al dejar de ser TECHNICIAN el perfil técnico se conserva vinculado: tiene
    // historial (schedules, tareas, logs) y se reutiliza si el rol vuelve.
    if (
      dto.role === UserRole.TECHNICIAN &&
      dto.role !== user.role &&
      !user.technicianId
    ) {
      const technician = await this.technicianRepository.save(
        this.technicianRepository.create(),
      );
      await this.userRepository.update(id, { technicianId: technician.id });
      updated.technicianId = technician.id;
    }

    return this.toResponse(updated);
  }

  async updateStatus(
    id: string,
    currentUserId: string,
    isActive: boolean,
  ): Promise<UserResponse> {
    if (id === currentUserId) {
      throw new ForbiddenException('No podés editar tu propio usuario');
    }

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    await this.userRepository.update(id, { isActive });
    if (!isActive) {
      await this.endSessions(id);
    }
    return this.toResponse({ ...user, isActive });
  }

  /** Desbloqueo manual: también resetea lock_count, así el próximo bloqueo vuelve a ser de 5 min. */
  async unlock(id: string): Promise<UserResponse> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const reset = { failedAttempts: 0, lockedUntil: null, lockCount: 0 };
    await this.userRepository.update(id, reset);
    return this.toResponse({ ...user, ...reset });
  }

  async resetPassword(
    id: string,
    currentUserId: string,
  ): Promise<{ plainPassword: string }> {
    if (id === currentUserId) {
      throw new ForbiddenException('No podés editar tu propio usuario');
    }

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const plainPassword = generateRandomPassword();
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    await this.userRepository.update(id, {
      passwordHash,
      mustChangePassword: true,
    });
    await this.endSessions(id);
    return { plainPassword };
  }

  /** "Cerrar sesiones" desde Admin: corta todos los dispositivos del usuario (ej. una tele). */
  async revokeSessions(id: string): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    await this.endSessions(id);
  }

  /**
   * Corta todas las sesiones del usuario: revoca sus refresh (no puede renovar) y setea
   * lastLogoutAt (los access ya emitidos dejan de valer, ver JwtStrategy).
   */
  private async endSessions(id: string): Promise<void> {
    await this.refreshTokens.revokeAllForUser(id);
    await this.userRepository.update(id, { lastLogoutAt: new Date() });
  }

  async remove(id: string, currentUserId: string): Promise<void> {
    if (id === currentUserId) {
      throw new ForbiddenException('No podés eliminar tu propio usuario');
    }

    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const technicianId = user.technicianId;
    try {
      await this.userRepository.manager.transaction(async (em) => {
        if (technicianId) {
          await em.update(User, { technicianId }, { technicianId: null });
          await em.delete(Technician, technicianId);
        }
        await em.delete(User, id);
      });
    } catch (err) {
      // FK NO ACTION: el perfil técnico tiene historial (schedules, tareas, logs).
      // La transacción ya revirtió todo; el usuario queda intacto.
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23503') {
        throw new ConflictException(
          'El usuario tiene historial como técnico: desactivalo en lugar de eliminarlo',
        );
      }
      throw err;
    }

    if (user.avatarPath) {
      await fs.rm(
        join(process.cwd(), 'uploads', 'avatars', user.avatarPath),
        { force: true },
      );
    }
  }

  async getMe(userId: string): Promise<UserResponse> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return this.toResponse(user);
  }

  async uploadAvatar(userId: string, file: Express.Multer.File): Promise<UserResponse> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { fromBuffer } = require('file-type');
    const detected = await fromBuffer(file.buffer);
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];

    if (!detected || !allowedMimes.includes(detected.mime)) {
      throw new BadRequestException('Tipo de archivo no permitido');
    }

    const filename = `${randomUUID()}.${detected.ext}`;
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    if (user.avatarPath) {
      await fs.rm(
        join(process.cwd(), 'uploads', 'avatars', user.avatarPath),
        { force: true },
      );
    }

    const dir = join(process.cwd(), 'uploads', 'avatars');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(join(dir, filename), file.buffer);
    await this.userRepository.update(userId, { avatarPath: filename });

    return this.toResponse({ ...user, avatarPath: filename });
  }

  private toResponse(user: User): UserResponse {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      isActive: user.isActive,
      technicianId: user.technicianId,
      odooUserId: user.odooUserId,
      odooSyncedAt: user.odooSyncedAt,
      odooEmployeeId: user.odooEmployeeId,
      avatarUrl: user.avatarPath ? `/avatars/${user.avatarPath}` : null,
      lockedUntil:
        user.lockedUntil && user.lockedUntil.getTime() > Date.now()
          ? user.lockedUntil.toISOString()
          : null,
      createdAt: user.createdAt,
    };
  }
}

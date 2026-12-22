import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { User } from '../users/user.entity';

export type TechnicianUserResponse = {
  id: string;
  createdAt: Date;
  user: Omit<
    User,
    'passwordHash' | 'lastLogoutAt' | 'technician' | 'technicianId' | 'avatarPath'
  > & { avatarUrl: string | null };
};

@Injectable()
export class TechniciansService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async findAll(): Promise<TechnicianUserResponse[]> {
    const users = await this.userRepository.find({
      where: { technicianId: Not(IsNull()) },
      relations: {
        technician: true,
      },
      order: { name: 'ASC' },
    });
    return users.map((u) => this.toResponse(u));
  }

  private toResponse(user: User): TechnicianUserResponse {
    const {
      passwordHash,
      lastLogoutAt,
      technician,
      technicianId,
      avatarPath,
      ...userFields
    } = user;
    return {
      id: technicianId!,
      createdAt: technician!.createdAt,
      user: {
        ...userFields,
        avatarUrl: avatarPath ? `/avatars/${avatarPath}` : null,
      },
    };
  }
}

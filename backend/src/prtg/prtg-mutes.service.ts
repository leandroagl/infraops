import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PrtgMutedSensor } from './entities/prtg-muted-sensor.entity';

@Injectable()
export class PrtgMutesService {
  constructor(
    @InjectRepository(PrtgMutedSensor)
    private readonly repo: Repository<PrtgMutedSensor>,
  ) {}

  findAll(): Promise<PrtgMutedSensor[]> {
    return this.repo.find();
  }

  async mute(
    sensorObjid: number,
    sensorName: string,
    deviceName: string,
    reason: string | undefined | null,
    userId: string,
  ): Promise<PrtgMutedSensor> {
    const existing = await this.repo.findOne({ where: { sensorObjid } });
    if (existing) {
      existing.sensorName = sensorName;
      existing.deviceName = deviceName;
      existing.reason = reason ?? null;
      existing.mutedBy = userId;
      return this.repo.save(existing);
    }
    return this.repo.save(
      this.repo.create({ sensorObjid, sensorName, deviceName, reason: reason ?? null, mutedBy: userId }),
    );
  }

  async unmute(sensorObjid: number): Promise<void> {
    await this.repo.delete({ sensorObjid });
  }

  async mutedIds(): Promise<Set<number>> {
    const rows = await this.repo.find();
    return new Set(rows.map((r) => r.sensorObjid));
  }
}

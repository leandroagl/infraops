import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('prtg_muted_sensors')
export class PrtgMutedSensor {
  @PrimaryColumn({ name: 'sensor_objid', type: 'int' })
  sensorObjid: number;

  @Column({ name: 'sensor_name', type: 'varchar' })
  sensorName: string;

  @Column({ name: 'device_name', type: 'varchar' })
  deviceName: string;

  @Column({ type: 'varchar', nullable: true })
  reason: string | null;

  @Column({ name: 'muted_by', type: 'uuid' })
  mutedBy: string;

  @Column({ name: 'muted_at', type: 'timestamptz', default: () => 'now()' })
  mutedAt: Date;
}

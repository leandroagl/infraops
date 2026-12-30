import { Column, Entity, ForeignKey, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { AppNotification } from './app-notification.entity';
import { User } from '../users/user.entity';

@Entity('user_notification_reads')
@Unique('UQ_user_notification_reads', ['userId', 'notificationId'])
export class UserNotificationRead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ForeignKey(() => User, { name: 'FK_unr_user', onDelete: 'CASCADE' })

  @Column({ type: 'uuid' })
  userId: string;

  @ForeignKey(() => AppNotification, { name: 'FK_unr_notification', onDelete: 'CASCADE' })

  @Column({ type: 'uuid' })
  notificationId: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  readAt: Date;
}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExpirationTypeSetting } from './expiration-type-setting.entity';
import { ExpirationSettingsService } from './expiration-settings.service';

@Module({
  imports: [TypeOrmModule.forFeature([ExpirationTypeSetting])],
  providers: [ExpirationSettingsService],
  exports: [ExpirationSettingsService],
})
export class ExpirationSettingsModule {}

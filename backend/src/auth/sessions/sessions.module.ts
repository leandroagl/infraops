import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RefreshToken } from './refresh-token.entity';
import { RefreshTokensService } from './refresh-tokens.service';

// Módulo aparte para que Auth y Users (revocar al desactivar/cambiar rol) lo usen sin depender entre sí.
// El secreto del refresh se pasa en cada sign/verify (JWT_REFRESH_SECRET), no acá.
@Module({
  imports: [TypeOrmModule.forFeature([RefreshToken]), JwtModule.register({})],
  providers: [RefreshTokensService],
  exports: [RefreshTokensService],
})
export class SessionsModule {}

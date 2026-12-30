// backend/src/integrations/jetbackup/jetbackup.module.ts
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { JetbackupService } from './jetbackup.service';

// TLS por request: tlsAgent(conn.rejectUnauthorized), configurable en Admin → Integraciones.
@Module({
  imports: [HttpModule],
  providers: [JetbackupService],
  exports: [JetbackupService],
})
export class JetbackupModule {}

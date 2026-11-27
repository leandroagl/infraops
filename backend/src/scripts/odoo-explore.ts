import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IntegrationConfigModule } from '../integration-config/integration-config.module';
import { OdooSystemRpcService } from '../integrations/odoo/odoo-system-rpc.service';
import { runExplore, summarizeError } from './odoo-explore.runner';

// Herramienta de exploración de Odoo. Solo lectura: el parser únicamente genera
// fields_get, search_count y search_read. Uso: npm run odoo:explore -- <comando> <modelo> ...
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: parseInt(process.env.DB_PORT ?? '5432', 10),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME ?? 'infraops',
      entities: [__dirname + '/../**/*.entity{.ts,.js}'],
      synchronize: false,
    }),
    IntegrationConfigModule,
  ],
  providers: [OdooSystemRpcService],
})
class OdooExploreModule {}

const USAGE = `Uso: npm run odoo:explore -- <comando> <modelo> [opciones]
  fields <modelo>                                   campos del modelo (tipo, relación, selection)
  count  <modelo> [dominio]                         cantidad de registros
  sample <modelo> [dominio] [--limit N] [--fields a,b]   registros de ejemplo (por defecto 3)
Dominio: JSON, ej. '[["user_id","=",false]]'`;

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help') {
    console.log(USAGE);
    return;
  }

  const app = await NestFactory.createApplicationContext(OdooExploreModule, { logger: false });
  try {
    const rpc = app.get(OdooSystemRpcService);
    const output = await runExplore(argv, (model, method, args, kwargs) => rpc.callKw(model, method, args, kwargs));
    console.log(output);
  } finally {
    await app.close();
  }
}

main().catch((err: Error) => {
  console.error(`Error: ${summarizeError(err)}`);
  process.exit(1);
});

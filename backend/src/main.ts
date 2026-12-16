import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './common/bootstrap/configure-app';
import { validateEnv } from './common/config/env.validation';

async function bootstrap(): Promise<void> {
  validateEnv(process.env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app, process.env);
  await app.listen(parseInt(process.env.PORT ?? '3000', 10));
}

void bootstrap();

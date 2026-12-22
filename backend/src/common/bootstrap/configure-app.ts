import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { UpstreamHttpErrorFilter } from '../filters/upstream-http-error.filter';

// Middleware y seguridad HTTP comunes a toda la app. Separado de main.ts para poder testearlo.
export function configureApp(app: NestExpressApplication, env: NodeJS.ProcessEnv): void {
  // En prod hay nginx adelante: req.ip debe salir de X-Forwarded-For (rate limit y auditoría por IP real).
  // Fuera de prod no se activa para que nadie pueda falsear su IP con el header.
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  // same-site (no same-origin): en dev el front (:4200) carga avatares de /avatars del backend (:3000).
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());

  app.enableCors({
    origin: env.CORS_ORIGIN ?? 'http://localhost:4200',
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Error de axios sin atrapar (integración caída o credencial rechazada) → 502, no 500.
  app.useGlobalFilters(new UpstreamHttpErrorFilter());
}

import { NestExpressApplication } from '@nestjs/platform-express';
import { UpstreamHttpErrorFilter } from '../filters/upstream-http-error.filter';
import { configureApp } from './configure-app';

describe('configureApp', () => {
  let app: {
    use: jest.Mock;
    set: jest.Mock;
    enableCors: jest.Mock;
    useGlobalPipes: jest.Mock;
    useGlobalFilters: jest.Mock;
  };

  const run = (env: NodeJS.ProcessEnv): void =>
    configureApp(app as unknown as NestExpressApplication, env);

  beforeEach(() => {
    app = {
      use: jest.fn(),
      set: jest.fn(),
      enableCors: jest.fn(),
      useGlobalPipes: jest.fn(),
      useGlobalFilters: jest.fn(),
    };
  });

  it('setea trust proxy en producción', () => {
    run({ NODE_ENV: 'production' });
    expect(app.set).toHaveBeenCalledWith('trust proxy', 1);
  });

  it('no setea trust proxy fuera de producción', () => {
    run({ NODE_ENV: 'development' });
    expect(app.set).not.toHaveBeenCalledWith('trust proxy', expect.anything());
  });

  it('CORS toma CORS_ORIGIN con credentials', () => {
    run({ CORS_ORIGIN: 'https://infraops.ondra.com.ar:1443' });
    expect(app.enableCors).toHaveBeenCalledWith({
      origin: 'https://infraops.ondra.com.ar:1443',
      credentials: true,
    });
  });

  it('CORS cae a localhost:4200 si no hay CORS_ORIGIN', () => {
    run({});
    expect(app.enableCors).toHaveBeenCalledWith({
      origin: 'http://localhost:4200',
      credentials: true,
    });
  });

  it('registra helmet y cookie-parser', () => {
    run({});
    expect(app.use).toHaveBeenCalledTimes(2);
  });

  it('registra el ValidationPipe global', () => {
    run({});
    expect(app.useGlobalPipes).toHaveBeenCalledTimes(1);
  });

  it('registra el filtro global de errores de integraciones (axios → 502)', () => {
    run({});
    expect(app.useGlobalFilters).toHaveBeenCalledWith(expect.any(UpstreamHttpErrorFilter));
  });
});

import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { AuditService } from '../audit/audit.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('Rate limit de login', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 900_000, limit: 1000 }])],
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: {
          login: jest.fn().mockResolvedValue({
            user: { id: 'u1', email: 'lea@ondra.com' },
            refresh: { token: 'rt', expiresAt: null },
          }),
        } },
        { provide: AuditService, useValue: { log: jest.fn() } },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('permite 10 logins por IP en 10 minutos y el 11º devuelve 429', async () => {
    const body = { email: 'lea@ondra.com', password: 'x' };
    for (let i = 0; i < 10; i++) {
      const res = await request(app.getHttpServer()).post('/auth/login').send(body);
      expect(res.status).not.toBe(429);
    }
    const blocked = await request(app.getHttpServer()).post('/auth/login').send(body);
    expect(blocked.status).toBe(429);
  });
});

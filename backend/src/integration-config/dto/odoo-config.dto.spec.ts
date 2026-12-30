import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PatchOdooConfigDto, OdooConfigResponseDto } from './odoo-config.dto';

describe('PatchOdooConfigDto — sin config de vencimientos', () => {
  it('rechaza expirationsTypeConfigs: la config de Vencimientos vive en /notifications/config', async () => {
    const dto = plainToInstance(PatchOdooConfigDto, { expirationsTypeConfigs: { domain: { enabled: true } } });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.map((e) => e.property)).toEqual(['expirationsTypeConfigs']);
  });
});

describe('supportHelpdeskTeamId', () => {
  it('PatchOdooConfigDto acepta supportHelpdeskTeamId como número entero positivo', async () => {
    const dto = plainToInstance(PatchOdooConfigDto, { supportHelpdeskTeamId: 2 });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors).toHaveLength(0);
    expect(dto.supportHelpdeskTeamId).toBe(2);
  });

  it('PatchOdooConfigDto acepta supportHelpdeskTeamId ausente (campo opcional)', async () => {
    const dto = plainToInstance(PatchOdooConfigDto, {});
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors).toHaveLength(0);
    expect(dto.supportHelpdeskTeamId).toBeUndefined();
  });

  it('OdooConfigResponseDto incluye supportHelpdeskTeamId como number | null', () => {
    const response = new OdooConfigResponseDto();
    expect('supportHelpdeskTeamId' in response).toBe(true);
  });
});

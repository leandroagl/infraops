import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PatchSlaDigestConfigDto } from './patch-sla-digest-config.dto';

const errorsOf = async (body: object): Promise<string[]> => {
  const dto = plainToInstance(PatchSlaDigestConfigDto, body);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.map(e => e.property);
};

describe('PatchSlaDigestConfigDto', () => {
  it('acepta horas en punto o y media', async () => {
    expect(await errorsOf({ sendTime: '09:30' })).toEqual([]);
    expect(await errorsOf({ sendTime: '23:00' })).toEqual([]);
  });

  it('rechaza minutos distintos de 00/30 y horas mal formadas', async () => {
    expect(await errorsOf({ sendTime: '09:15' })).toEqual(['sendTime']);
    expect(await errorsOf({ sendTime: '24:00' })).toEqual(['sendTime']);
    expect(await errorsOf({ sendTime: '9:00' })).toEqual(['sendTime']);
  });

  it('días ISO 1 a 7', async () => {
    expect(await errorsOf({ weekdays: [1, 7] })).toEqual([]);
    expect(await errorsOf({ weekdays: [0] })).toEqual(['weekdays']);
    expect(await errorsOf({ weekdays: [8] })).toEqual(['weekdays']);
  });

  it('equipos enteros sin repetir', async () => {
    expect(await errorsOf({ teamIds: [1, 2] })).toEqual([]);
    expect(await errorsOf({ teamIds: [1, 1] })).toEqual(['teamIds']);
  });

  it('todo opcional; rechaza campos desconocidos', async () => {
    expect(await errorsOf({ enabled: false })).toEqual([]);
    expect(await errorsOf({ lastSentOn: '2026-12-18' })).toEqual(['lastSentOn']);
  });
});

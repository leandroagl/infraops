import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';

const errorsFor = async (newPassword: string): Promise<string[]> => {
  const dto = plainToInstance(ChangePasswordDto, { currentPassword: 'actual', newPassword });
  const errors = await validate(dto);
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
};

describe('ChangePasswordDto — política de contraseña', () => {
  it('acepta 10 caracteres con al menos una letra y un número', async () => {
    expect(await errorsFor('abcdefghi1')).toEqual([]);
  });

  it('rechaza menos de 10 caracteres', async () => {
    expect(await errorsFor('abcdefgh1')).toContain('La contraseña debe tener al menos 10 caracteres');
  });

  it('rechaza una contraseña sin números', async () => {
    expect(await errorsFor('abcdefghijk')).toContain('La contraseña debe tener al menos una letra y un número');
  });

  it('rechaza una contraseña sin letras', async () => {
    expect(await errorsFor('12345678901')).toContain('La contraseña debe tener al menos una letra y un número');
  });

  it('cuenta letras acentuadas y ñ como letras', async () => {
    expect(await errorsFor('ñandú12345')).toEqual([]);
  });
});

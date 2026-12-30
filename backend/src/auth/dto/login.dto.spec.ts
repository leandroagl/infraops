import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoginDto } from './login.dto';

describe('LoginDto', () => {
  it('acepta un email con espacios alrededor y lo recorta', async () => {
    const dto = plainToInstance(LoginDto, { email: '  Lea@Ondra.com ', password: 'x' });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.email).toBe('Lea@Ondra.com');
  });
});

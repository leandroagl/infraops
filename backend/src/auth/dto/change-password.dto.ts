import { IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  // Política: 10+ caracteres con al menos una letra (incluye acentos/ñ) y un número.
  // "Distinta de la actual" y "sin el usuario del email" se validan en AuthService.
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'La contraseña debe tener al menos 10 caracteres' })
  @Matches(/^(?=.*\p{L})(?=.*\d)/u, { message: 'La contraseña debe tener al menos una letra y un número' })
  newPassword: string;
}

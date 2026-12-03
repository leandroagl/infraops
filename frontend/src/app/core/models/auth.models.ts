// DISPLAY: cuenta de pantalla (tele), solo ve el dashboard
export type UserRole = 'ADMIN' | 'TL' | 'TECHNICIAN' | 'COORDINATOR' | 'DISPLAY';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  technicianId?: string | null;
  avatarUrl: string | null;
}

export interface LoginResponse {
  accessToken: string;
  mustChangePassword: boolean;
  user: AuthUser;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  technicianId?: string | null;
  iat: number;
  exp: number;
}

import { Request } from 'express';

/** IP del cliente. req.ip ya considera X-Forwarded-For según trust proxy (solo en prod, ver configureApp). */
export function getClientIp(req: Request): string {
  return req.ip ?? req.socket?.remoteAddress ?? '0.0.0.0';
}

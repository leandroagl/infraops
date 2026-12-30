import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { AxiosError } from 'axios';
import type { Response } from 'express';

/**
 * Red de seguridad para llamadas a integraciones (UniFi, InfraDoc, Veeam...): un error de axios que
 * ningún service atrapó llegaba al cliente como 500 genérico. Acá se responde 502 con el status de
 * origen, sin URL ni headers (pueden llevar tokens); el host queda en el log para diagnosticar.
 * Los services que quieran un mensaje propio siguen lanzando su HttpException antes de llegar acá.
 */
@Catch(AxiosError)
export class UpstreamHttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('UpstreamHttpError');

  catch(exception: AxiosError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const status = exception.response?.status;

    this.logger.warn(
      `${upstreamHost(exception)} → ${status ? `HTTP ${status}` : (exception.code ?? 'sin respuesta')}`,
    );

    res.status(HttpStatus.BAD_GATEWAY).json({
      statusCode: HttpStatus.BAD_GATEWAY,
      error: 'Bad Gateway',
      message: status
        ? `Un servicio externo respondió HTTP ${status}`
        : 'Un servicio externo no responde',
    });
  }
}

function upstreamHost(err: AxiosError): string {
  try {
    return (
      new URL(err.config?.url ?? '', err.config?.baseURL).host || 'desconocido'
    );
  } catch {
    return 'desconocido';
  }
}

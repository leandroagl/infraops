import { ArgumentsHost, Logger } from '@nestjs/common';
import { AxiosError, AxiosHeaders, AxiosResponse } from 'axios';
import { UpstreamHttpErrorFilter } from './upstream-http-error.filter';

function hostWithResponse() {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const host = {
    switchToHttp: () => ({ getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

function axiosError(opts: {
  status?: number;
  code?: string;
  url?: string;
}): AxiosError {
  const config = {
    url: opts.url ?? 'https://api.ui.com/ea/sites?token=secreto',
    headers: new AxiosHeaders(),
  };
  const response = opts.status
    ? ({
        status: opts.status,
        data: {},
        headers: {},
        statusText: '',
        config,
      } as AxiosResponse)
    : undefined;
  return new AxiosError('boom', opts.code, config, undefined, response);
}

describe('UpstreamHttpErrorFilter', () => {
  const filter = new UpstreamHttpErrorFilter();

  beforeEach(() =>
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
  );
  afterEach(() => jest.restoreAllMocks());

  it('un error HTTP de un servicio externo se responde 502 con el status de origen', () => {
    const { host, res } = hostWithResponse();
    filter.catch(axiosError({ status: 401 }), host);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 502,
      error: 'Bad Gateway',
      message: 'Un servicio externo respondió HTTP 401',
    });
  });

  it('sin respuesta (timeout, conexión rechazada) informa que no responde', () => {
    const { host, res } = hostWithResponse();
    filter.catch(axiosError({ code: 'ECONNABORTED' }), host);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Un servicio externo no responde' }),
    );
  });

  it('no filtra la URL ni el query string al cliente, y loguea solo el host', () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { host, res } = hostWithResponse();
    filter.catch(axiosError({ status: 500 }), host);

    expect(JSON.stringify(res.json.mock.calls)).not.toContain('api.ui.com');
    const logged = warn.mock.calls.map((c) => String(c[0])).join(' ');
    expect(logged).toContain('api.ui.com');
    expect(logged).not.toContain('secreto');
  });
});

import { rpcCall } from './odoo-rpc.helpers';

// Error tal como lo arma la lib xmlrpc cuando Odoo responde HTML (ej. 429): el parser
// falla con "Unknown XML-RPC tag 'TITLE'" y la respuesta HTTP queda en err.res.
function htmlError(statusCode: number): Error {
  const err = new Error("Unknown XML-RPC tag 'TITLE'");
  Object.defineProperty(err, 'res', { value: { statusCode } });
  return err;
}

function clientWith(...outcomes: Array<Error | unknown>) {
  const methodCall = jest.fn();
  for (const o of outcomes) {
    methodCall.mockImplementationOnce((_m: string, _p: unknown[], cb: (e: unknown, v?: unknown) => void) =>
      o instanceof Error ? cb(o) : cb(null, o));
  }
  return { client: { methodCall } as never, methodCall };
}

describe('rpcCall', () => {
  const opts = { retryDelaysMs: [0, 0, 0] };

  it('devuelve el valor cuando la llamada sale bien', async () => {
    const { client } = clientWith(42);
    await expect(rpcCall<number>(client, 'm', [], opts)).resolves.toBe(42);
  });

  it('reintenta ante HTTP 429 y devuelve el valor cuando Odoo vuelve a responder', async () => {
    const { client, methodCall } = clientWith(htmlError(429), htmlError(429), 'ok');
    await expect(rpcCall<string>(client, 'm', [], opts)).resolves.toBe('ok');
    expect(methodCall).toHaveBeenCalledTimes(3);
  });

  it('agotados los reintentos, falla con un mensaje claro de rate limit', async () => {
    const { client, methodCall } = clientWith(htmlError(429), htmlError(429), htmlError(429), htmlError(429));
    await expect(rpcCall(client, 'm', [], opts)).rejects.toThrow('Odoo rate limit (HTTP 429)');
    expect(methodCall).toHaveBeenCalledTimes(4); // 1 + 3 reintentos
  });

  it('no reintenta errores que no son rate limit', async () => {
    const fault = new Error('XML-RPC fault: AccessError');
    const { client, methodCall } = clientWith(fault);
    await expect(rpcCall(client, 'm', [], opts)).rejects.toBe(fault);
    expect(methodCall).toHaveBeenCalledTimes(1);
  });

  it('respuesta HTML con otro status: informa el status HTTP en vez del error de parseo', async () => {
    const { client, methodCall } = clientWith(htmlError(502));
    await expect(rpcCall(client, 'm', [], opts)).rejects.toThrow('Odoo respondió HTTP 502');
    expect(methodCall).toHaveBeenCalledTimes(1);
  });
});

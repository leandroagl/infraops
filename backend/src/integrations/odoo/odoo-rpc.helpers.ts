import * as xmlrpc from 'xmlrpc';

export function buildOdooClient(baseUrl: string, path: string): xmlrpc.Client {
  const parsed = new URL(baseUrl);
  const opts = {
    host: parsed.hostname,
    port: parsed.port ? parseInt(parsed.port, 10) : undefined,
    path,
  };
  return parsed.protocol === 'https:'
    ? xmlrpc.createSecureClient(opts)
    : xmlrpc.createClient(opts);
}

export interface RpcCallOptions {
  /** Espera antes de cada reintento ante HTTP 429; su largo es la cantidad de reintentos. */
  retryDelaysMs?: number[];
  /** Tiempo máximo de espera de cada intento; sin respuesta se corta para no colgar el request. */
  timeoutMs?: number;
}

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000];
const DEFAULT_TIMEOUT_MS = 30_000;

// La lib xmlrpc solo trata el 404 como error HTTP: cualquier otra respuesta HTML (ej. el 429
// "Rate limit exceeded" de Odoo SaaS) la intenta parsear y falla con "Unknown XML-RPC tag 'TITLE'".
// El status queda en err.res.statusCode.
function httpStatusOf(err: unknown): number | undefined {
  const status = (err as { res?: { statusCode?: number } })?.res?.statusCode;
  return typeof status === 'number' && status !== 200 ? status : undefined;
}

function singleCall<T>(client: xmlrpc.Client, method: string, params: unknown[], timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Odoo RPC '${method}' sin respuesta tras ${timeoutMs} ms`)),
      timeoutMs,
    );
    client.methodCall(method, params as any[], (err: any, value: unknown) => {
      clearTimeout(timer);
      // El error de xmlrpc (fault de Odoo) se propaga tal cual: los callers leen faultString/faultCode.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      if (err) reject(err);
      else resolve(value as T);
    });
  });
}

export async function rpcCall<T>(
  client: xmlrpc.Client, method: string, params: unknown[], options: RpcCallOptions = {},
): Promise<T> {
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      return await singleCall<T>(client, method, params, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    } catch (err) {
      const status = httpStatusOf(err);
      if (status === 429) {
        if (attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
          continue;
        }
        throw new Error(`Odoo rate limit (HTTP 429) tras ${delays.length} reintentos`);
      }
      if (status !== undefined) throw new Error(`Odoo respondió HTTP ${status}`);
      throw err;
    }
  }
}

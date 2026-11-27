export type OdooDomain = unknown[];

export type ExploreCommand =
  | { command: 'fields'; model: string }
  | { command: 'count'; model: string; domain: OdooDomain }
  | { command: 'sample'; model: string; domain: OdooDomain; limit: number; fields: string[] | undefined };

export interface OdooCall {
  model: string;
  method: ReadOnlyMethod;
  args: unknown[];
  kwargs: Record<string, unknown>;
}

export const READ_ONLY_METHODS = ['fields_get', 'search_count', 'search_read'] as const;
export type ReadOnlyMethod = (typeof READ_ONLY_METHODS)[number];

const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 50;
const MODEL_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
const FIELD_ATTRIBUTES = ['string', 'type', 'relation', 'selection', 'searchable', 'required', 'readonly', 'store'];

function parseDomain(raw: string | undefined): OdooDomain {
  if (raw === undefined) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Dominio inválido: no es JSON');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Dominio inválido: debe ser un array');
  }
  return parsed;
}

function extractOption(args: string[], name: string): { value: string | undefined; rest: string[] } {
  const idx = args.indexOf(name);
  if (idx === -1) return { value: undefined, rest: args };
  return { value: args[idx + 1], rest: [...args.slice(0, idx), ...args.slice(idx + 2)] };
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) {
    throw new Error(`Límite inválido: debe ser un entero entre 1 y ${MAX_LIMIT}`);
  }
  return n;
}

export function parseExploreArgs(argv: string[]): ExploreCommand {
  const [command, model, ...rest] = argv;

  if (command !== 'fields' && command !== 'count' && command !== 'sample') {
    throw new Error(`Comando desconocido: "${command ?? ''}". Usar: fields | count | sample`);
  }
  if (!model || !MODEL_PATTERN.test(model)) {
    throw new Error(`Modelo inválido o faltante: "${model ?? ''}" (ej: helpdesk.ticket)`);
  }

  if (command === 'fields') return { command, model };

  if (command === 'count') {
    return { command, model, domain: parseDomain(rest[0]) };
  }

  const limitOpt = extractOption(rest, '--limit');
  const fieldsOpt = extractOption(limitOpt.rest, '--fields');
  return {
    command,
    model,
    domain: parseDomain(fieldsOpt.rest[0]),
    limit: parseLimit(limitOpt.value),
    fields: fieldsOpt.value ? fieldsOpt.value.split(',').map(f => f.trim()).filter(Boolean) : undefined,
  };
}

export function buildOdooCall(cmd: ExploreCommand): OdooCall {
  switch (cmd.command) {
    case 'fields':
      return { model: cmd.model, method: 'fields_get', args: [[]], kwargs: { attributes: FIELD_ATTRIBUTES } };
    case 'count':
      return { model: cmd.model, method: 'search_count', args: [cmd.domain], kwargs: {} };
    case 'sample': {
      const kwargs: Record<string, unknown> = { limit: cmd.limit };
      if (cmd.fields) kwargs.fields = cmd.fields;
      return { model: cmd.model, method: 'search_read', args: [cmd.domain], kwargs };
    }
  }
}

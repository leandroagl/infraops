import { buildOdooCall, parseExploreArgs } from './odoo-explore.parser';

export type CallKw = (
  model: string,
  method: string,
  args: unknown[],
  kwargs: Record<string, unknown>,
) => Promise<unknown>;

interface FieldMeta {
  string?: string;
  type?: string;
  relation?: string;
  selection?: Array<[string, string]>;
  searchable?: boolean;
  required?: boolean;
}

function formatField(name: string, meta: FieldMeta): string {
  const type = meta.relation ? `${meta.type} → ${meta.relation}` : String(meta.type);
  const parts = [name, type, meta.string ?? ''];
  if (Array.isArray(meta.selection)) {
    parts.push(`selection: ${meta.selection.map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  if (meta.required) parts.push('requerido');
  if (meta.searchable === false) parts.push('no buscable');
  return parts.join(' | ');
}

function formatFields(fields: Record<string, FieldMeta>): string {
  return Object.keys(fields)
    .sort()
    .map(name => formatField(name, fields[name]))
    .join('\n');
}

// Odoo devuelve el traceback Python completo; lo útil es el modelo.método y la última línea.
export function summarizeError(err: Error): string {
  const lines = err.message.split('\n').map(l => l.trimEnd()).filter(l => l.trim() !== '');
  if (lines.length <= 1) return err.message;
  const head = lines[0].split(': XML-RPC fault')[0];
  return `${head}: ${lines[lines.length - 1]}`;
}

export async function runExplore(argv: string[], callKw: CallKw): Promise<string> {
  const call = buildOdooCall(parseExploreArgs(argv));
  const result = await callKw(call.model, call.method, call.args, call.kwargs);

  if (call.method === 'fields_get') return formatFields(result as Record<string, FieldMeta>);
  if (call.method === 'search_count') return String(result);
  return JSON.stringify(result, null, 2);
}

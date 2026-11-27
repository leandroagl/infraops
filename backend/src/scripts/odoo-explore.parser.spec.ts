import { buildOdooCall, parseExploreArgs, READ_ONLY_METHODS } from './odoo-explore.parser';

describe('parseExploreArgs', () => {
  it('parsea "fields <model>"', () => {
    expect(parseExploreArgs(['fields', 'helpdesk.ticket'])).toEqual({
      command: 'fields',
      model: 'helpdesk.ticket',
    });
  });

  it('parsea "count <model> <domain>"', () => {
    expect(parseExploreArgs(['count', 'helpdesk.ticket', '[["user_id","=",false]]'])).toEqual({
      command: 'count',
      model: 'helpdesk.ticket',
      domain: [['user_id', '=', false]],
    });
  });

  it('usa dominio vacío por defecto en count y sample', () => {
    expect(parseExploreArgs(['count', 'res.partner'])).toMatchObject({ domain: [] });
    expect(parseExploreArgs(['sample', 'res.partner'])).toMatchObject({ domain: [] });
  });

  it('parsea "sample" con límite y campos', () => {
    expect(
      parseExploreArgs(['sample', 'helpdesk.ticket', '[["id",">",0]]', '--limit', '5', '--fields', 'name,user_id']),
    ).toEqual({
      command: 'sample',
      model: 'helpdesk.ticket',
      domain: [['id', '>', 0]],
      limit: 5,
      fields: ['name', 'user_id'],
    });
  });

  it('sample usa límite 3 por defecto y sin campos', () => {
    expect(parseExploreArgs(['sample', 'res.partner'])).toEqual({
      command: 'sample',
      model: 'res.partner',
      domain: [],
      limit: 3,
      fields: undefined,
    });
  });

  it('rechaza un comando desconocido', () => {
    expect(() => parseExploreArgs(['write', 'res.partner'])).toThrow(/comando/i);
  });

  it('rechaza si falta el modelo', () => {
    expect(() => parseExploreArgs(['fields'])).toThrow(/modelo/i);
  });

  it('rechaza un modelo con formato inválido', () => {
    expect(() => parseExploreArgs(['fields', 'res.partner; drop'])).toThrow(/modelo/i);
  });

  it('rechaza un dominio que no es JSON', () => {
    expect(() => parseExploreArgs(['count', 'res.partner', '[[oops'])).toThrow(/dominio/i);
  });

  it('rechaza un dominio que no es un array', () => {
    expect(() => parseExploreArgs(['count', 'res.partner', '{"a":1}'])).toThrow(/dominio/i);
  });

  it('rechaza un límite inválido o mayor a 50', () => {
    expect(() => parseExploreArgs(['sample', 'res.partner', '[]', '--limit', 'abc'])).toThrow(/límite/i);
    expect(() => parseExploreArgs(['sample', 'res.partner', '[]', '--limit', '51'])).toThrow(/límite/i);
    expect(() => parseExploreArgs(['sample', 'res.partner', '[]', '--limit', '0'])).toThrow(/límite/i);
  });
});

describe('buildOdooCall', () => {
  it('fields → fields_get con atributos acotados', () => {
    const call = buildOdooCall({ command: 'fields', model: 'helpdesk.ticket' });
    expect(call.model).toBe('helpdesk.ticket');
    expect(call.method).toBe('fields_get');
    expect(call.args).toEqual([[]]);
    expect(call.kwargs.attributes).toEqual(
      expect.arrayContaining(['string', 'type', 'relation', 'selection', 'searchable', 'required']),
    );
  });

  it('count → search_count con el dominio', () => {
    const call = buildOdooCall({ command: 'count', model: 'res.partner', domain: [['active', '=', true]] });
    expect(call).toEqual({
      model: 'res.partner',
      method: 'search_count',
      args: [[['active', '=', true]]],
      kwargs: {},
    });
  });

  it('sample → search_read con límite y campos', () => {
    const call = buildOdooCall({
      command: 'sample',
      model: 'res.partner',
      domain: [],
      limit: 3,
      fields: ['name'],
    });
    expect(call).toEqual({
      model: 'res.partner',
      method: 'search_read',
      args: [[]],
      kwargs: { limit: 3, fields: ['name'] },
    });
  });

  it('sample sin campos no envía la clave fields', () => {
    const call = buildOdooCall({ command: 'sample', model: 'res.partner', domain: [], limit: 3, fields: undefined });
    expect(call.kwargs).toEqual({ limit: 3 });
  });

  it('solo genera métodos de lectura', () => {
    expect([...READ_ONLY_METHODS].sort()).toEqual(['fields_get', 'search_count', 'search_read']);
    const calls = [
      buildOdooCall({ command: 'fields', model: 'a.b' }),
      buildOdooCall({ command: 'count', model: 'a.b', domain: [] }),
      buildOdooCall({ command: 'sample', model: 'a.b', domain: [], limit: 1, fields: undefined }),
    ];
    for (const c of calls) expect(READ_ONLY_METHODS).toContain(c.method);
  });
});

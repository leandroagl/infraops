import { runExplore, summarizeError } from './odoo-explore.runner';

describe('summarizeError', () => {
  it('reduce un traceback de Odoo al modelo/método y la última línea', () => {
    const err = new Error(
      [
        'Odoo RPC helpdesk.sla.status.search_count: XML-RPC fault: Traceback (most recent call last):',
        '  File "/home/odoo/src/odoo/19.0/odoo/service/model.py", line 97, in call_kw',
        '    result = method(recs, *args, **kwargs)',
        "ValueError: Failed to cast True into a datetime",
        '',
      ].join('\n'),
    );

    expect(summarizeError(err)).toBe(
      'Odoo RPC helpdesk.sla.status.search_count: ValueError: Failed to cast True into a datetime',
    );
  });

  it('deja intacto un mensaje de una sola línea', () => {
    expect(summarizeError(new Error('Comando desconocido: "write"'))).toBe('Comando desconocido: "write"');
  });
});

describe('runExplore', () => {
  const callKw = jest.fn();

  beforeEach(() => callKw.mockReset());

  it('count: llama a search_count y devuelve el número como texto', async () => {
    callKw.mockResolvedValue(42);

    const out = await runExplore(['count', 'helpdesk.ticket', '[["user_id","=",false]]'], callKw);

    expect(callKw).toHaveBeenCalledTimes(1);
    expect(callKw).toHaveBeenCalledWith('helpdesk.ticket', 'search_count', [[['user_id', '=', false]]], {});
    expect(out).toBe('42');
  });

  it('sample: devuelve los registros como JSON indentado', async () => {
    callKw.mockResolvedValue([{ id: 1, user_id: [7, 'Pepe'] }]);

    const out = await runExplore(['sample', 'helpdesk.ticket', '[]', '--limit', '1'], callKw);

    expect(callKw).toHaveBeenCalledWith('helpdesk.ticket', 'search_read', [[]], { limit: 1 });
    expect(JSON.parse(out)).toEqual([{ id: 1, user_id: [7, 'Pepe'] }]);
    expect(out).toContain('\n');
  });

  it('fields: lista un campo por línea, ordenados por nombre', async () => {
    callKw.mockResolvedValue({
      user_id: { string: 'Assigned to', type: 'many2one', relation: 'res.users', searchable: true, required: false },
      stage_id: { string: 'Stage', type: 'many2one', relation: 'helpdesk.stage', searchable: true, required: true },
    });

    const out = await runExplore(['fields', 'helpdesk.ticket'], callKw);

    const lines = out.split('\n');
    expect(lines).toHaveLength(2);
    expect(out.indexOf('stage_id')).toBeLessThan(out.indexOf('user_id'));
    expect(lines[0]).toContain('many2one → helpdesk.stage');
    expect(lines[0]).toContain('requerido');
    expect(lines[1]).toContain('Assigned to');
  });

  it('fields: muestra los valores de un selection', async () => {
    callKw.mockResolvedValue({
      priority: {
        string: 'Priority',
        type: 'selection',
        selection: [['0', 'Low'], ['1', 'High']],
        searchable: true,
        required: false,
      },
    });

    const out = await runExplore(['fields', 'helpdesk.ticket'], callKw);

    expect(out).toContain('0=Low');
    expect(out).toContain('1=High');
  });

  it('fields: marca los campos que no se pueden buscar', async () => {
    callKw.mockResolvedValue({
      sla_status_ids: { string: 'SLA', type: 'one2many', relation: 'helpdesk.sla.status', searchable: false, required: false },
    });

    const out = await runExplore(['fields', 'helpdesk.ticket'], callKw);

    expect(out).toContain('no buscable');
  });

  it('propaga el error de argumentos sin llamar a Odoo', async () => {
    await expect(runExplore(['write', 'res.partner'], callKw)).rejects.toThrow(/comando/i);
    expect(callKw).not.toHaveBeenCalled();
  });

  it('propaga el error de Odoo', async () => {
    callKw.mockRejectedValue(new Error('Odoo RPC res.partner.search_count: boom'));

    await expect(runExplore(['count', 'res.partner'], callKw)).rejects.toThrow(/boom/);
  });
});

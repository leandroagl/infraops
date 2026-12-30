import { escapeCsvCell, toCsv } from './audit-csv';

describe('escapeCsvCell', () => {
  it.each(['=SUM(A1)', '+1', '-1', '@x'])('prefija con comilla simple lo que Excel tomaría como fórmula: %s', (v) => {
    expect(escapeCsvCell(v)).toBe(`"'${v}"`);
  });

  it('serializa objetos como JSON (no [object Object])', () => {
    expect(escapeCsvCell({ a: 1 })).toBe('"{""a"":1}"');
  });

  it('duplica las comillas dobles', () => {
    expect(escapeCsvCell('a "b" c')).toBe('"a ""b"" c"');
  });

  it('null/undefined → celda vacía', () => {
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
  });
});

describe('toCsv', () => {
  it('arma encabezado en español y una fila por registro', () => {
    const csv = toCsv([
      {
        createdAt: new Date('2026-12-16T12:00:00.000Z'),
        action: 'LOGIN_FAILED',
        result: 'UNAUTHORIZED',
        email: 'lea@ondra.com',
        userName: null,
        ip: '10.0.0.5',
      },
    ]);

    const [header, row] = csv.split('\n');
    expect(header).toBe('fecha,accion,resultado,email,usuario,ip');
    expect(row).toBe('"2026-12-16T12:00:00.000Z","LOGIN_FAILED","UNAUTHORIZED","lea@ondra.com","","10.0.0.5"');
  });
});

import { matchesSearch } from './search';

describe('matchesSearch', () => {
  it('una búsqueda vacía o solo espacios matchea todo', () => {
    expect(matchesSearch('', 'ACME')).toBe(true);
    expect(matchesSearch('   ', 'ACME')).toBe(true);
  });

  it('ignora mayúsculas y acentos', () => {
    expect(matchesSearch('perez', 'Estudio Pérez')).toBe(true);
    expect(matchesSearch('PÉREZ', 'estudio perez')).toBe(true);
  });

  it('matchea si cualquiera de los campos contiene el texto', () => {
    expect(matchesSearch('9419', 'ACME', 'acme.local:9419')).toBe(true);
    expect(matchesSearch('zzz', 'ACME', 'acme.local')).toBe(false);
  });

  it('ignora campos nulos o indefinidos', () => {
    expect(matchesSearch('acme', null, undefined, 'ACME')).toBe(true);
    expect(matchesSearch('acme', null, undefined)).toBe(false);
  });
});

import { ListPrefs, sortByName } from './list-prefs';

describe('sortByName', () => {
  const items = [{ n: 'zeta' }, { n: 'Álamo' }, { n: 'beta' }];

  it('ordena A→Z sin distinguir mayúsculas ni acentos', () => {
    expect(sortByName(items, i => i.n, 'asc').map(i => i.n)).toEqual(['Álamo', 'beta', 'zeta']);
  });

  it('ordena Z→A', () => {
    expect(sortByName(items, i => i.n, 'desc').map(i => i.n)).toEqual(['zeta', 'beta', 'Álamo']);
  });

  it('no muta el array original', () => {
    sortByName(items, i => i.n, 'asc');
    expect(items[0].n).toBe('zeta');
  });
});

describe('ListPrefs', () => {
  const KEY = 'infraops.test.list';

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => localStorage.removeItem(KEY));

  it('arranca en A→Z y sin grupos colapsados', () => {
    const p = new ListPrefs(KEY);
    expect(p.sortDir).toBe('asc');
    expect(p.isCollapsed('A')).toBe(false);
  });

  it('cambia el orden y lo persiste', () => {
    new ListPrefs(KEY).setSort('desc');
    expect(new ListPrefs(KEY).sortDir).toBe('desc');
  });

  it('alterna el colapso de un grupo y lo persiste', () => {
    const p = new ListPrefs(KEY);
    p.toggleCollapsed('A');
    expect(p.isCollapsed('A')).toBe(true);
    expect(new ListPrefs(KEY).isCollapsed('A')).toBe(true);
    p.toggleCollapsed('A');
    expect(new ListPrefs(KEY).isCollapsed('A')).toBe(false);
  });

  it('ignora un valor guardado inválido', () => {
    localStorage.setItem(KEY, '{no json');
    const p = new ListPrefs(KEY);
    expect(p.sortDir).toBe('asc');
    expect(p.isCollapsed('A')).toBe(false);
  });

  it('ignora un sortDir desconocido', () => {
    localStorage.setItem(KEY, JSON.stringify({ sortDir: 'x', collapsed: ['A'] }));
    const p = new ListPrefs(KEY);
    expect(p.sortDir).toBe('asc');
    expect(p.isCollapsed('A')).toBe(true);
  });
});

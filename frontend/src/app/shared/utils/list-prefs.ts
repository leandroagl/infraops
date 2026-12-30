export type SortDir = 'asc' | 'desc';

/** Copia ordenada por nombre (sin distinguir mayúsculas ni acentos). */
export function sortByName<T>(items: readonly T[], name: (item: T) => string, dir: SortDir): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => sign * name(a).localeCompare(name(b), 'es', { sensitivity: 'base' }));
}

interface StoredPrefs {
  sortDir?: unknown;
  collapsed?: unknown;
}

/**
 * Preferencias de una lista agrupada (orden por nombre + grupos colapsados), persistidas en
 * localStorage bajo `key`. Usado por las listas de Admin y por /tasks.
 */
export class ListPrefs {
  sortDir: SortDir = 'asc';
  private collapsed = new Set<string>();

  constructor(private readonly key: string) {
    this.restore();
  }

  isCollapsed(groupKey: string): boolean {
    return this.collapsed.has(groupKey);
  }

  toggleCollapsed(groupKey: string): void {
    if (this.collapsed.has(groupKey)) this.collapsed.delete(groupKey);
    else this.collapsed.add(groupKey);
    this.persist();
  }

  setSort(dir: SortDir): void {
    this.sortDir = dir;
    this.persist();
  }

  private restore(): void {
    let stored: StoredPrefs | null = null;
    try {
      stored = JSON.parse(localStorage.getItem(this.key) ?? 'null') as StoredPrefs | null;
    } catch {
      return;
    }
    if (!stored) return;
    if (stored.sortDir === 'asc' || stored.sortDir === 'desc') this.sortDir = stored.sortDir;
    if (Array.isArray(stored.collapsed)) {
      this.collapsed = new Set(stored.collapsed.filter((k): k is string => typeof k === 'string'));
    }
  }

  private persist(): void {
    localStorage.setItem(this.key, JSON.stringify({ sortDir: this.sortDir, collapsed: [...this.collapsed] }));
  }
}

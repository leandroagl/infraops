/** Texto en minúsculas y sin acentos, para comparar búsquedas. */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Buscador de las listas de Admin: true si la búsqueda está vacía o si algún campo la contiene
 * (sin distinguir mayúsculas ni acentos).
 */
export function matchesSearch(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = normalize(query.trim());
  if (!q) return true;
  return fields.some(f => f != null && normalize(f).includes(q));
}

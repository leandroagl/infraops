import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { tabIndexFromQuery, writeTabToQuery } from './query-tabs';

describe('query-tabs', () => {
  const TABS = ['a', 'b', 'c'] as const;
  const route = (tab: string | null): ActivatedRoute =>
    ({ snapshot: { queryParamMap: convertToParamMap(tab ? { tab } : {}) } }) as unknown as ActivatedRoute;

  describe('tabIndexFromQuery', () => {
    it('devuelve el índice del ?tab= conocido', () => {
      expect(tabIndexFromQuery(route('c'), TABS)).toBe(2);
    });

    it('sin ?tab= o con uno desconocido abre el primero', () => {
      expect(tabIndexFromQuery(route(null), TABS)).toBe(0);
      expect(tabIndexFromQuery(route('zzz'), TABS)).toBe(0);
    });
  });

  describe('writeTabToQuery', () => {
    it('navega al mismo route con ?tab= reemplazando la URL', () => {
      const router = jasmine.createSpyObj<Router>('Router', ['navigate']);
      const r = route(null);
      writeTabToQuery(router, r, TABS, 1);
      expect(router.navigate).toHaveBeenCalledWith([], { relativeTo: r, queryParams: { tab: 'b' }, replaceUrl: true });
    });
  });
});

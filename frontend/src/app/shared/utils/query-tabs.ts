import { ActivatedRoute, Router } from '@angular/router';

/** Índice del tab indicado por `?tab=`; sin param o desconocido → 0. */
export function tabIndexFromQuery(route: ActivatedRoute, tabs: readonly string[]): number {
  const tab = route.snapshot.queryParamMap.get('tab');
  return Math.max(0, tab ? tabs.indexOf(tab) : 0);
}

/** Refleja el tab activo en `?tab=` sin sumar entradas al historial. */
export function writeTabToQuery(router: Router, route: ActivatedRoute, tabs: readonly string[], index: number): void {
  router.navigate([], { relativeTo: route, queryParams: { tab: tabs[index] }, replaceUrl: true });
}

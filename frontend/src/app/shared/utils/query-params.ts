import { HttpParams } from '@angular/common/http';

/** Filtros de una lista → query params; omite undefined, null y strings vacíos. */
export function toQueryParams(filters: object): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  }
  return params;
}

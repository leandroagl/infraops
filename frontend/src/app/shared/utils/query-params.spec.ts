import { toQueryParams } from './query-params';

describe('toQueryParams', () => {
  it('pasa los filtros a HttpParams omitiendo undefined, null y vacíos', () => {
    const params = toQueryParams({ source: 'BACKUP', clientId: undefined, userId: null, trigger: '', page: 2 });

    expect(params.get('source')).toBe('BACKUP');
    expect(params.get('page')).toBe('2');
    expect(params.has('clientId')).toBeFalse();
    expect(params.has('userId')).toBeFalse();
    expect(params.has('trigger')).toBeFalse();
  });
});

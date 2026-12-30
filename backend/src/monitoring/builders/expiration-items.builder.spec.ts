import { ExpirationItemDto, ExpirationType } from '../../notifications/dto/expiration-item.dto';
import { buildExpirationItems } from './expiration-items.builder';

const thresholds: Record<ExpirationType, number> = {
  asset_warranty: 15,
  certificate: 15,
  domain: 15,
  software: 15,
  service_review: 15,
};
const clients = new Map<number, string>([[7, 'c-uuid']]);

function exp(over: Partial<ExpirationItemDto> = {}): ExpirationItemDto {
  return {
    sourceId: '99',
    type: 'domain',
    clientId: 7,
    clientName: 'Cliente Uno',
    itemName: 'ejemplo.com.ar',
    expireDate: '2026-12-20',
    daysUntil: 5,
    ...over,
  };
}

describe('buildExpirationItems', () => {
  it('expired -> expiration.expired CRIT "{Tipo} vencido"', () => {
    const [item] = buildExpirationItems([exp({ daysUntil: -4 })], thresholds, clients);
    expect(item.signalKey).toBe('expiration.expired');
    expect(item.severity).toBe('CRIT');
    expect(item.title).toBe('Dominio vencido');
    expect(item.provider).toBe('Dominio');
  });

  it('service_review: vencida "Revisión de servicio vencida", dentro de umbral su propia señal', () => {
    const [expired] = buildExpirationItems([exp({ type: 'service_review', daysUntil: -2 })], thresholds, clients);
    expect(expired.title).toBe('Revisión de servicio vencida');
    expect(expired.provider).toBe('Revisión de servicio');
    const [due] = buildExpirationItems([exp({ type: 'service_review', daysUntil: 5 })], thresholds, clients);
    expect(due.signalKey).toBe('expiration.service_review');
    expect(due.severity).toBe('WARN');
  });

  it('within threshold -> type signal WARN "Vence en N días"', () => {
    const [item] = buildExpirationItems([exp({ daysUntil: 5 })], thresholds, clients);
    expect(item.signalKey).toBe('expiration.domain');
    expect(item.severity).toBe('WARN');
    expect(item.title).toBe('Vence en 5 días');
    expect(item.subtitle).toBe('ejemplo.com.ar');
    expect(item.id).toBe('EXPIRATION:domain:99:2026-12-20');
  });

  it('beyond threshold up to 45 -> UPCOMING; over 45 excluded', () => {
    const items = buildExpirationItems(
      [exp({ sourceId: '1', daysUntil: 45 }), exp({ sourceId: '2', daysUntil: 46 })],
      thresholds,
      clients,
    );
    expect(items).toHaveLength(1);
    expect(items[0].severity).toBe('UPCOMING');
    expect(items[0].signalKey).toBe('expiration.domain');
  });

  it('un tipo con más de 45 días de anticipación incluye sus ítems hasta su umbral, como WARN', () => {
    const wide = { ...thresholds, software: 90 };
    const items = buildExpirationItems(
      [exp({ type: 'software', daysUntil: 60 }), exp({ type: 'domain', daysUntil: 60 })], wide, clients,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ signalKey: 'expiration.software', severity: 'WARN' });
  });

  it('threshold boundary is WARN; missing threshold defaults to 15', () => {
    const [a] = buildExpirationItems([exp({ daysUntil: 15 })], thresholds, clients);
    expect(a.severity).toBe('WARN');
    const [b] = buildExpirationItems([exp({ daysUntil: 16 })], {} as Record<ExpirationType, number>, clients);
    expect(b.severity).toBe('UPCOMING');
    expect(b.detail).toMatchObject({ thresholdDays: 15 });
  });

  it('maps clientId by InfraDoc id', () => {
    const [item] = buildExpirationItems([exp()], thresholds, clients);
    expect(item.clientId).toBe('c-uuid');
    expect(item.clientName).toBe('Cliente Uno');
  });

  it('unmatched InfraDoc client -> clientId null, InfraDoc name kept', () => {
    const [item] = buildExpirationItems([exp({ clientId: 500, clientName: 'Huérfano' })], thresholds, clients);
    expect(item.clientId).toBeNull();
    expect(item.clientName).toBe('Huérfano');
  });

  it('since = expireDate, thresholdDays per type, ticket copied, labels per type', () => {
    const [item] = buildExpirationItems(
      [exp({ type: 'asset_warranty', odooTicketId: 55 })],
      { ...thresholds, asset_warranty: 30 },
      clients,
    );
    expect(item.since).toBe('2026-12-20');
    expect(item.odooTicketId).toBe(55);
    expect(item.provider).toBe('Garantía');
    expect(item.detail).toEqual({
      kind: 'EXPIRATION',
      type: 'asset_warranty',
      itemName: 'ejemplo.com.ar',
      expireDate: '2026-12-20',
      daysUntil: 5,
      thresholdDays: 30,
    });
  });
});

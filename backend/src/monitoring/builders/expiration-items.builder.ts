import type { ExpirationItemDto, ExpirationType } from '../../notifications/dto/expiration-item.dto';
import type { MonitoringItemDto, MonitoringSeverity } from '../dto/monitoring-item.dto';
import {
  EXPIRATION_DEFAULT_THRESHOLD_DAYS, EXPIRATION_HORIZON_DAYS, getMonitoringSignal,
} from '../monitoring-signals.registry';

const TYPE_LABEL: Record<ExpirationType, string> = {
  asset_warranty: 'Garantía',
  certificate: 'Certificado',
  domain: 'Dominio',
  software: 'Licencia',
  service_review: 'Revisión de servicio',
};


function dueTitle(daysUntil: number): string {
  if (daysUntil === 0) return 'Vence hoy';
  if (daysUntil === 1) return 'Vence en 1 día';
  return `Vence en ${daysUntil} días`;
}

export function buildExpirationItems(
  items: ExpirationItemDto[],
  thresholdsByType: Record<ExpirationType, number>,
  clientIdByInfradocId: Map<number, string>,
): MonitoringItemDto[] {
  const result: MonitoringItemDto[] = [];

  for (const item of items) {
    const threshold = thresholdsByType[item.type] ?? EXPIRATION_DEFAULT_THRESHOLD_DAYS;
    // Horizonte por tipo: 45 días, o el umbral del tipo si es mayor (su ticket se abre antes).
    if (item.daysUntil > Math.max(EXPIRATION_HORIZON_DAYS, threshold)) continue;

    const label = TYPE_LABEL[item.type];
    const expired = item.daysUntil < 0;
    const signal = getMonitoringSignal(expired ? 'expiration.expired' : `expiration.${item.type}`);
    const severity: MonitoringSeverity = expired
      ? 'CRIT'
      : item.daysUntil <= threshold
        ? 'WARN'
        : 'UPCOMING';

    result.push({
      id: `EXPIRATION:${item.type}:${item.sourceId}:${item.expireDate}`,
      source: 'EXPIRATION',
      signalKey: signal.key,
      provider: label,
      severity,
      clientId: clientIdByInfradocId.get(item.clientId) ?? null,
      clientName: item.clientName,
      title: expired ? `${label} ${item.type === 'service_review' ? 'vencida' : 'vencido'}` : dueTitle(item.daysUntil),
      subtitle: item.itemName,
      count: 1,
      since: item.expireDate,
      odooTicketId: item.odooTicketId ?? null,
      detail: {
        kind: 'EXPIRATION',
        type: item.type,
        itemName: item.itemName,
        expireDate: item.expireDate,
        daysUntil: item.daysUntil,
        thresholdDays: threshold,
      },
    });
  }

  return result;
}

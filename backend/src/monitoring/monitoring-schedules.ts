/**
 * Cuándo corren los tickets automáticos de Monitoreo: una sola fuente de verdad para los @Cron y para lo que
 * muestra Admin → Monitoreo. PRTG no está: lo abre su propio poll de 1 min.
 */
export const MONITORING_AUTO_TICKET_SCHEDULES = {
  BACKUP: { cron: '30 7 * * *', label: 'diario 07:30' },
  // Última corrida 17:50.
  NETWORK: { cron: '*/10 9-17 * * 1-5', label: 'cada 10 min L–V 9–18' },
  EXPIRATION: { cron: '0 8 * * *', label: 'diario 08:00' },
} as const;

export type ScheduledSource = keyof typeof MONITORING_AUTO_TICKET_SCHEDULES;

export const MONITORING_CRON_TIME_ZONE = 'America/Argentina/Buenos_Aires';

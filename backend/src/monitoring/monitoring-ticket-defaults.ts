/** Textos default del ticket por fuente. Variables: {cliente}, {señal}, {detalle}. */
export const MONITORING_TICKET_DEFAULTS: Record<'BACKUP' | 'NETWORK' | 'PRTG', { title: string; description: string }> = {
  BACKUP: { title: '[Backup] {cliente}: {señal}', description: '{detalle}' },
  NETWORK: { title: '[UniFi] {cliente}: {señal}', description: '{detalle}' },
  PRTG: { title: '[PRTG] {cliente}: {señal}', description: '{detalle}' },
};

export type BackupProvider = 'VEEAM' | 'JETBACKUP' | 'ACRONIS';

/** Horas sin ejecutar a partir de las que un job de backup se considera desactualizado (warning). */
export const BACKUP_STALE_HOURS = 48;

import type { VeeamErrorKind } from '../../core/models/veeam-control.models';

export interface VeeamTroubleshoot {
  title: string;
  checks: string[];
}

/** Causas a revisar cuando no se puede leer un servidor Veeam, según el tipo de falla (la más probable primero). */
export function veeamTroubleshoot(kind: VeeamErrorKind, host: string, port: number): VeeamTroubleshoot {
  switch (kind) {
    case 'dns':
      return {
        title: 'El nombre no resuelve',
        checks: [
          `Que el registro DNS ${host} exista`,
          'Que apunte a la IP pública actual del cliente (si cambió, actualizar el registro)',
        ],
      };
    case 'timeout':
      return {
        title: 'El servidor no responde',
        checks: [
          `NAT del puerto ${port} en el router del cliente hacia la IP del servidor Veeam`,
          `Firewall del router y Firewall de Windows del servidor: que permitan el puerto ${port}`,
          'Que la IP pública de ONDRA esté permitida en el firewall',
          'Que el servidor o la VM de Veeam esté encendido',
        ],
      };
    case 'refused':
      return {
        title: 'La conexión fue rechazada',
        checks: [
          'Servicio "Veeam Backup RESTful API Service" iniciado en el servidor',
          `Que el puerto de la API REST configurado en Veeam sea ${port}`,
          'Que el NAT apunte a la IP actual del servidor (puede haber cambiado)',
        ],
      };
    case 'auth':
      return {
        title: 'Credenciales rechazadas',
        checks: [
          'Que el usuario de Admin → Integraciones → Veeam exista en este servidor',
          'Que la contraseña no haya cambiado ni vencido, y que el usuario no esté bloqueado',
          'Que el usuario (de Windows) esté agregado en Veeam con el rol Veeam Backup Viewer (solo lectura)',
        ],
      };
    case 'version':
      return {
        title: 'Versión de Veeam sin API REST compatible',
        checks: [
          'La API REST existe desde Veeam B&R v11: revisar la versión instalada',
          'Si es anterior, actualizar Veeam',
        ],
      };
    case 'disabled':
      return {
        title: 'Deshabilitado en Admin',
        checks: ['Habilitarlo en Admin → Backups cuando el acceso esté reparado'],
      };
    default:
      return {
        title: 'No se pudo conectar',
        checks: [
          `DNS de ${host} y NAT del puerto ${port} hacia el servidor Veeam`,
          'Servicio "Veeam Backup RESTful API Service" iniciado',
          'Usuario y contraseña de Admin → Integraciones → Veeam',
        ],
      };
  }
}

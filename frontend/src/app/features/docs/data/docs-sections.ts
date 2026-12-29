import { UserRole } from '../../../core/models/auth.models';

export type DocRole = UserRole | '*';

export interface DocSection {
  id: string;
  title: string;
  file: string;
  group: string;
  roles: DocRole[];
}

export const DOCS_SECTIONS: DocSection[] = [
  { id: 'que-es',              title: '¿Qué es InfraOps?',      file: '01-que-es-infraops.md',     group: 'General',       roles: ['*'] },
  { id: 'acceso',              title: 'Primer acceso',          file: '02-primer-acceso.md',       group: 'General',       roles: ['*'] },
  { id: 'panel-lateral',       title: 'Panel lateral',          file: '03-panel-lateral.md',       group: 'General',       roles: ['*'] },
  { id: 'perfil',              title: 'Perfil de usuario',      file: '04-perfil.md',              group: 'General',       roles: ['*'] },
  { id: 'notif-app',           title: 'Notificaciones',         file: '05-notificaciones.md',      group: 'General',       roles: ['*'] },
  { id: 'faq',                 title: 'Preguntas frecuentes',   file: '06-preguntas-frecuentes.md', group: 'General',       roles: ['*'] },
  { id: 'tareas',              title: 'Vista de tareas',        file: '10-vista-tareas.md',        group: 'Tareas',        roles: ['*'] },
  { id: 'ejecucion',           title: 'Ejecutar una tarea',     file: '11-ejecutar-tarea.md',      group: 'Tareas',        roles: ['*'] },
  { id: 'estados',             title: 'Estados de tarea',       file: '12-estados-tarea.md',       group: 'Tareas',        roles: ['*'] },
  { id: 'tipo-servidores',     title: 'Servidores (ESXi)',      file: '20-tipo-servidores.md',     group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-dominio',        title: 'Dominio Windows',        file: '21-tipo-dominio.md',        group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-nas',            title: 'NAS / QNAP',             file: '22-tipo-nas.md',            group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-veeam',          title: 'Veeam Backup',           file: '23-tipo-veeam.md',          group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-router',         title: 'Router y redes',         file: '24-tipo-router.md',         group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-av',             title: 'Antivirus',              file: '25-tipo-antivirus.md',      group: 'Tipos de tarea', roles: ['*'] },
  { id: 'tipo-ups',            title: 'UPS',                    file: '26-tipo-ups.md',            group: 'Tipos de tarea', roles: ['*'] },
  { id: 'monitoreo',           title: 'Monitoreo',              file: '30-monitoreo.md',           group: 'Módulos',       roles: ['*'] },
  { id: 'clientes',            title: 'Clientes',               file: '32-clientes.md',            group: 'Módulos',       roles: ['*'] },
  { id: 'equipo',              title: 'Equipo',                 file: '33-equipo.md',              group: 'Módulos',       roles: ['TL', 'COORDINATOR', 'ADMIN'] },
  { id: 'asignacion',          title: 'Asignación de técnicos', file: '40-asignacion-tecnicos.md', group: 'Coordinación',  roles: ['TL', 'ADMIN'] },
  { id: 'tickets-odoo',        title: 'Registro de tickets Odoo', file: '41-tickets-odoo.md',     group: 'Coordinación',  roles: ['TL', 'COORDINATOR', 'ADMIN'] },
  { id: 'usuarios',            title: 'Usuarios y pantallas',   file: '50-admin-usuarios.md',      group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-mantenimientos',title: 'Mantenimientos',         file: '51-admin-mantenimientos.md', group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-monitoreo',     title: 'Monitoreo (config)',     file: '52-admin-monitoreo.md',     group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-backups',       title: 'Backups por cliente',    file: '53-admin-backups.md',       group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-unifi',         title: 'Sites UniFi',            file: '54-admin-sites-unifi.md',   group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-prtg',          title: 'PRTG',                   file: '57-admin-prtg.md',          group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-integraciones', title: 'Integraciones',          file: '55-admin-integraciones.md', group: 'Administración', roles: ['ADMIN'] },
  { id: 'admin-resumen-sla',   title: 'Resumen SLA',            file: '56-admin-resumen-sla.md',   group: 'Administración', roles: ['ADMIN'] },
  { id: 'int-intro',           title: 'Cómo leer esta guía',   file: '60-conectividad-intro.md',   group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-veeam',           title: 'Veeam',                 file: '61-int-veeam.md',            group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-vmware',          title: 'VMware ESXi',           file: '62-int-vmware.md',           group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-accesos',         title: 'Accesos BMC, NAS y URLs', file: '63-int-accesos.md',          group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-jetbackup',       title: 'JetBackup',             file: '64-int-jetbackup.md',        group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-acronis',         title: 'Acronis',               file: '65-int-acronis.md',          group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-unifi',           title: 'UniFi',                 file: '66-int-unifi.md',            group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-prtg',            title: 'PRTG',                  file: '69-int-prtg.md',             group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-odoo',            title: 'Odoo',                  file: '67-int-odoo.md',             group: 'Integraciones y conectividad', roles: ['*'] },
  { id: 'int-infradoc',        title: 'InfraDoc',              file: '68-int-infradoc.md',         group: 'Integraciones y conectividad', roles: ['*'] },
];

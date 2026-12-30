# Control Veeam: fulls automáticos + retención + doc — diseño

Fecha: 2026-12-10 · Mockup: `docs/mockups/veeam-control-v4.html` · Reemplaza el form de `docs/superpowers/specs/2026-06-26-veeam-form-v2-design.md`.

## Intención

El mantenimiento `VEEAM_BACKUP` controla que los backups se estén haciendo y que cada VM tenga los fulls del mes,
"tal como venimos siguiendo". Hoy el técnico carga a mano, VM por VM, la cobertura y los fulls que ve en la consola de
Veeam. El objetivo es que **InfraOps lea esos datos de Veeam**, sume el **control de documentación** (como servidores,
routers y NAS) y muestre la **retención** de cada job. El técnico sigue entrando al repositorio a revisar la cadena:
InfraOps no reemplaza esa revisión.

## Objetivos

- Fulls del mes por VM leídos de Veeam (puntos de restauración tipo Full), con la regla de color de hoy.
- Último punto de restauración por VM, para ver de un vistazo si un job dejó de correr.
- Retención de cada job (informativa).
- Organización por job: una fila por job; el job con varias VMs es la excepción y se abre en sub-filas.
- Réplicas en una sección aparte. Jobs deshabilitados visibles en gris y sin contar.
- Control de doc: VMs que faltan en InfraDoc o sobran ahí, y servidor Veeam documentado en InfraDoc.
- Si Veeam no responde, el form sigue funcionando a mano como hoy.

## No objetivos / anti-objetivos

- **No** interpretar el schedule de los jobs (cadenas "después de", fulls sintéticos/activos por día, versiones de API).
  Se evaluó y se descartó por frágil y por sobreingeniería: generaría falsas alarmas y el técnico igual revisa la cadena.
- **No** tira de días ni "fulls esperados vs reales".
- **No** leer sesiones ni resultado por VM de cada corrida.
- **No** guardar inventario de Veeam/InfraDoc fuera del log del mes (regla 3; el log ya es el historial del control).
- Fracaso aunque funcione: un form más lento o con más texto que el de hoy, o rojos que el técnico no puede explicar.

## Enfoques considerados

1. **Calcular lo esperado desde el schedule de Veeam** (cadenas, días de full, tira del mes). Detecta jobs mal
   configurados, pero depende de interpretar configuración que cambia de forma entre versiones de VBR (verificado:
   Sarkany usa `synthenticFulls.days`, 47Street `synthenticFulls.weekly.days`) y casi todos los jobs están encadenados.
   Descartado.
2. **Hechos de Veeam + regla de hoy** (elegido). Solo se leen jobs y puntos de restauración, que vienen igual en todas
   las versiones probadas. La regla ≥2 / 1 / 0 ya la conoce el equipo.
3. **Dejar el form manual y sumar solo doc.** Mínimo cambio, pero no ahorra la carga manual. Descartado.

## Diseño

### Datos que se leen de Veeam (verificado contra 6 VBR, API 1.1-rev2 / 1.2-rev0)

- `GET /api/v1/jobs`: por job `name`, `type` (`Backup` | `VSphereReplica` | otros), `isDisabled`,
  `virtualMachines.includes[].name` (en VBR viejos puede venir `null`: ver "VMs del job" abajo),
  `storage.retentionPolicy` `{ type: 'Days' | 'RestorePoints', quantity }`.
- `GET /api/v1/backups`: `id`, `jobId` (backups huérfanos traen `jobId` = `0000…`: se ignoran).
- `GET /api/v1/backupObjects` + `GET /api/v1/backupObjects/{id}/restorePoints`: por VM, puntos con `type`
  (`Full` | `Increment`), `creationTime`, `backupId`. `backupId → backups.jobId` vincula cada VM con su job.
- `GET /api/v1/serverInfo`: versión de VBR (para mostrar).

**VMs del job:** se toman de los puntos de restauración (`backupObject` cuyo `backupId` pertenece al job). Si el job
trae `includes[].name`, se suman las VMs incluidas que todavía no tengan puntos (aparecen con 0 fulls y sin último punto).

**Mes evaluado:** el mes del ciclo de la tarea (`scheduledDate`), desde el día 1 hasta el momento de la lectura.

### Reglas de estado

- **Fulls del mes** (por VM): ≥2 OK · 1 advertencia "verificar cadena" · 0 crítico "sin full en el mes". Es la regla
  actual del form.
- **Último punto** (por VM): crítico si tiene más de 36 h. *(Umbral: decisión de diseño, ajustable.)*
- **Job** = peor estado de sus VMs. **Job multi-VM**: abierto si alguna VM no está OK; cerrado muestra el peor valor.
- **Deshabilitado**: gris, no cuenta en los contadores ni en señales.
- **Réplica**: sin fulls; solo último punto y retención.
- **Retención**: informativa, nunca da color.

### Cobertura y VMs fuera de jobs

Lista base = VMs de jobs de Veeam (B) ∪ VMs de InfraDoc (I, como hoy: `windowsVMs + domainControllers + linuxVMs`).
Emparejado por nombre normalizado (mayúsculas, espacios recortados).

- VM en un job de backup → cobertura **Job**, automática (no se elige).
- VM de InfraDoc sin job → el técnico elige **Agent / Excluida / Sin backup** (Excluida pide motivo). La elección se
  arrastra del último log del cliente. Agent lleva la botonera 0 · 1 · 2+ para los fulls.

### Control de documentación

- **VMs:** en Veeam y no en InfraDoc (falta documentar) · en InfraDoc y no en Veeam ni en VMware (¿baja o renombre?).
- **VMware (V):** se toma de `vms.names` del último log `SERVER_HOST_MAINTENANCE` del cliente (ya existe, opcional en
  logs viejos). No se ejecuta un health check desde el form Veeam. Si no hay log con nombres, V aparece "no aplica".
- **Servidor Veeam:** el host de Admin → Backups (`veeam_client_configs.host`) se busca entre los assets del cliente en
  InfraDoc por IP principal. Sin coincidencia → 1 faltante. (El hostname de Windows del servidor no se usa: nunca
  coincide con el nombre de la VM.) Si el host es un FQDN, se resuelve a IP antes de comparar.
- Suma a `tasks.doc_gap_count` (nueva rama `VEEAM_BACKUP` en `docGapCountOf`) → chip "doc incompleta · N". No bloquea.
- Hyper-V (sin VMware): igual, con V "no aplica".

### Veeam no responde

Card del servidor en crítico; el form vuelve al modo manual de hoy: lista de VMs de InfraDoc + VMs del último log,
cobertura arrastrada y botonera de fulls para todas. Los datos guardados marcan `source: 'manual'`.

### Payload (`VeeamBackupPayload`, compatible hacia atrás)

```ts
interface VeeamVmEntry {
  vmName: string;
  coverage: 'job' | 'agent' | 'excluded' | 'no_backup';
  fullsInMonth: number | null;
  // nuevos, opcionales (logs viejos no los tienen)
  jobName?: string | null;
  lastPointAt?: string | null;      // ISO
  source?: 'veeam' | 'manual';
  excludedReason?: string | null;
  inInfradoc?: boolean;
  inVmware?: boolean | null;        // null = no aplica / sin dato
}
interface VeeamJobEntry {           // nuevo
  name: string;
  kind: 'backup' | 'replica';
  disabled: boolean;
  retention: { type: 'Days' | 'RestorePoints'; quantity: number } | null;
  vmNames: string[];
}
interface VeeamBackupPayload {
  type: 'VEEAM_BACKUP';
  vms: VeeamVmEntry[];
  jobs?: VeeamJobEntry[];
  server?: { host: string; version: string | null; reachable: boolean; infradocAssetId: number | null };
  docCheck?: { missing: string[] };  // claves/nombres, misma excepción acotada que servidores/NAS
  notes: string | null;
}
```

La señal de desvío existente `anyVmWithoutBackup` no cambia.

### Backend

- `VeeamService`: métodos nuevos de lectura (jobs con retención, backups, backupObjects + restorePoints del mes,
  serverInfo), reusando auth y negociación de versión existentes.
- Endpoint de lectura para el drawer (ej. `GET /tasks/:id/veeam-control`) que arma: jobs, VMs por job con fulls del mes
  y último punto, servidor (+ match InfraDoc por IP) y presencia V/B/I. El cálculo de estado vive en el service.
- `docGapCountOf`: rama `VEEAM_BACKUP` = `docCheck.missing.length`.

### Frontend

- `veeam-form`: reescritura según el mockup v4 (filas por job, sub-filas multi-VM, réplicas, VMs fuera de jobs, card
  de doc con `app-card-shell`). Angular Material, sin standalone.

## Queda para el builder

- Paginación de `restorePoints` (pedir solo los del mes si la API filtra por fecha; si no, paginar hasta salir del mes).
- Performance: un `restorePoints` por VM; 47Street tiene ~15 objetos. Paralelizar con límite.
- Ubicación del endpoint (tasks vs integrations/veeam) siguiendo el patrón de los doc-checks existentes.
- Guardar el script de exploración como `npm run veeam:explore` (como `odoo:explore`) y documentar la API en
  `docs/veeam/api.md`.

## Pendiente de verificar

- Hoy 5 de 6 VBR no respondieron desde la PC de desarrollo (timeouts / ECONNREFUSED) aunque horas antes sí: confirmar
  conectividad desde el servidor de producción.
- APG Global devolvió 401 en una corrida anterior: revisar credenciales.

# API REST de Veeam B&R usada por InfraOps

Verificada contra los VBR de clientes (dic-2026): API `1.0-rev*` a `1.2-rev0`. Explorar en vivo, solo lectura:

```bash
cd backend && npm run veeam:explore -- [cliente o host]
```

Los JSON completos quedan en `%TEMP%/infraops-veeam-explore/`.

## Autenticación

`POST /api/oauth2/token` (`grant_type=password`, form-urlencoded) con header `x-api-version`. Un 400 = versión no
soportada: se prueba la siguiente (`VeeamService.VERSION_CANDIDATES`). Credenciales globales (Integraciones); host y
puerto por cliente (Admin → Backups, `veeam_client_configs`).

## Endpoints

| Endpoint | Uso | Campos que usa InfraOps |
|---|---|---|
| `GET /api/v1/serverInfo` | versión del VBR | `buildVersion` |
| `GET /api/v1/jobs` | jobs del servidor | `id`, `name`, `type`, `isDisabled`, `virtualMachines.includes[].name`, `storage.retentionPolicy` |
| `GET /api/v1/backups` | backup → job | `id`, `jobId` |
| `GET /api/v1/backupObjects` | VMs con puntos | `id`, `name`, `type` |
| `GET /api/v1/backupObjects/{id}/restorePoints` | puntos por VM | `type` (`Full`/`Increment`), `creationTime`, `backupId` |
| `GET /api/v1/sessions` | última corrida por job (Monitoreo, réplicas) | `jobId`, `name`, `state`, `result.result`, `creationTime`, `endTime` |

VM → job: `restorePoint.backupId` → `backup.jobId` → `job`.

## Trampas verificadas

- **`restorePoint.type` (Full/Increment) solo viene con `x-api-version: 1.2-rev0`.** Con 1.1 el campo no
  existe y los fulls daban 0 (Atalaya y 47Street, dic-2026). `VERSION_CANDIDATES` arranca por 1.2-rev0; si un VBR
  viejo no la soporta, los fulls quedan `null` ("–", no disponible) en vez de 0.
- **Réplicas:** no tienen `backupObjects` ni restore points; sus VMs salen de `includes` y el último punto de la
  última corrida del job.
- **Agents:** no aparecen en `/jobs` ni en `/jobs/states` (1.2). Sí en `/backups` (`platformName = WindowsPhysical`,
  nombre "Job - IP") y en `/backupObjects` (`type = Directory`, nombre = IP); el restore point trae el FQDN del host.
  Solo cuentan los que traen un `jobId` real: con `jobId` en ceros son "Disk (Imported)" en la consola (47Street:
  6 backups de 192.168.2.59 sin job) y se ignoran, igual que los huérfanos de VMware.
- **`includes[].name` puede venir `null`** en VBR viejos (Sarkany): la lista de VMs de un job se toma de los puntos.
- **Backups huérfanos** (job borrado, VM movida): `backup.jobId = 00000000-0000-0000-0000-000000000000`. Se ignoran;
  la misma VM puede aparecer además en su backup actual (47Street: `47FS`).
- **El VBR no expone su propia IP:** en `backupInfrastructure/managedServers` figura como `WindowsHost` "Backup server"
  con el hostname de Windows (`WIN-…`), sin IP; `serverInfo` puede dar 403. Como nos conectamos por FQDN, el servidor
  Veeam no se puede cruzar con InfraDoc (ni por IP ni por nombre): el control no lo intenta.
- **Jobs encadenados:** casi todos usan `schedule.afterThisJob`; solo el primero de la cadena tiene `daily`.
- **Forma distinta por versión:** fulls sintéticos en `storage.advancedSettings.synthenticFulls.weekly.days` (1.2) vs
  `synthenticFulls.days` (versiones anteriores). InfraOps **no** interpreta el schedule por esto.
- **Resultado del job ≠ resultado por VM:** en 47Street los jobs terminan "Warning" a diario con la VM en "Success".
- **Retención:** `retentionPolicy.type` = `Days` o `RestorePoints`. GFS (`storage.gfsPolicy`) apagado en todos los
  clientes al dic-2026.
- **Réplicas:** `type = VSphereReplica`, sin fulls; su retención no está en `storage`.
- **Sesiones:** VBR 12.1+ genera muchas `MalwareDetection`/`ConfigurationBackup`: paginar para encontrar las del job.
- Desde la red de desarrollo varios VBR dan timeout/ECONNREFUSED aunque desde otra red respondan.

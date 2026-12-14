# JetBackup (WHM de ONDRA)

## Qué lee InfraOps

Los jobs de backup de hosting de **JetBackup 5** y el resultado de su última ejecución, desde el **WHM de ONDRA** (uno solo para todos los clientes). Lo usa `/monitoreo`. Solo lectura.

## Qué tiene que existir

- **API token en WHM** (Manage API Tokens) del usuario que se configure (por defecto `root`), con acceso a JetBackup.
- **Acceso desde el servidor de InfraOps al puerto de WHM** (por defecto **2087**, HTTPS).
- Los jobs creados en JetBackup. El job "JetBackup Config" (copia de la propia configuración) se ignora.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| URL del WHM con puerto, usuario y token (globales) | Admin → Integraciones → JetBackup |
| Qué jobs corresponden a cada cliente | Admin → Por cliente → Backups (tipo JetBackup) |

"Probar conexión" en Integraciones pide la lista de jobs, así que verifica URL, usuario y token a la vez.

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| Error al probar conexión | URL sin ruta de API y con el puerto · token vigente y del usuario configurado |
| "El job ya no existe en JetBackup" | El job se borró o se recreó en JetBackup: reasignar el nuevo en Admin → Backups |
| Job desactualizado (más de 48 h) | El job dejó de correr: revisar su schedule y la cola de JetBackup en el WHM |

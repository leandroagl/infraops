# Veeam Backup & Replication

## Qué lee InfraOps

Jobs, resultados, retención y puntos de restauración de cada servidor Veeam de cliente, a través de la **API REST** de Veeam. Lo usan `/monitoreo` (estado de backups) y el mantenimiento **Veeam Backup** (fulls del mes, último punto, cobertura). Solo lectura: InfraOps nunca ejecuta ni modifica jobs.

## Qué tiene que existir

- **Veeam B&R v11 o superior** (antes no hay API REST). Algunos datos, como el tipo de punto (full / incremental), solo vienen en versiones más nuevas; si no, se ve "–".
- **Servicio "Veeam Backup RESTful API Service"** iniciado en el servidor Veeam, escuchando en su puerto (por defecto **9419**).
- **Usuario de Windows** (local o de dominio) en el servidor Veeam, **agregado en Veeam con el rol Veeam Backup Viewer** (solo lectura). No necesita ser administrador ni de Windows ni de Veeam. Es el mismo usuario y contraseña en todos los clientes.
- **Acceso desde ONDRA:** un nombre DNS que apunte a la IP pública del cliente, **NAT** del puerto de la API hacia el servidor Veeam y el puerto permitido en el firewall del router y en el Firewall de Windows del servidor, idealmente solo para la IP pública de ONDRA.
- El certificado puede ser el autofirmado de Veeam: InfraOps no lo valida.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| Usuario y contraseña (globales) | Admin → Integraciones → Veeam |
| Host (nombre DNS) y puerto de cada servidor del cliente | Admin → Por cliente → Backups (una fila por servidor; un cliente puede tener varios) |

"Probar conexión" en la fila de Backups verifica DNS, NAT, servicio y credenciales de ese servidor de una vez.

## Síntoma → qué revisar

| Lo que muestra InfraOps | Qué revisar |
|---|---|
| El nombre no resuelve | Que el registro DNS exista y apunte a la IP pública actual del cliente |
| El servidor no responde (timeout) | NAT del puerto hacia el servidor Veeam · firewall del router y de Windows · IP de ONDRA permitida · servidor encendido |
| Conexión rechazada | Servicio RESTful API iniciado · puerto configurado en Veeam igual al de Admin → Backups · NAT apuntando a la IP actual del servidor |
| Credenciales rechazadas | Usuario existente en ese servidor, contraseña vigente, usuario no bloqueado y agregado en Veeam como Veeam Backup Viewer |
| Versión sin API REST | Veeam anterior a v11: actualizar |
| Deshabilitado | Se apagó en Admin → Backups; habilitarlo cuando el acceso esté reparado |

Si un servidor no responde, el mantenimiento Veeam sigue con los demás y pasa a carga manual solo para ese servidor.

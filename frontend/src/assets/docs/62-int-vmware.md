# VMware ESXi

## Qué lee InfraOps

Estado de cada host ESXi del cliente: VMs encendidas, apagadas y con snapshots, datastores y alertas. Lo usan el mantenimiento de **Servidores** y la **cobertura** del control Veeam (qué VMs corren en cada host). Solo lectura.

## Qué tiene que existir

- **Usuario de solo lectura en cada host ESXi** (rol de solo lectura asignado en el host). Es el mismo usuario y contraseña en todos los hosts monitoreados.
- **Acceso desde ONDRA a la interfaz de gestión del host** (HTTPS, puerto 443 del ESXi): NAT desde un puerto publicado hacia el ESXi y firewall que lo permita, idealmente solo para la IP pública de ONDRA.
- **URL de VMware cargada en InfraDoc** en el asset del servidor, con el puerto publicado. Por convención los puertos de VMware son **344–348** (ver página **Accesos BMC, NAS y URLs**).
- El certificado autofirmado del ESXi está bien: InfraOps no lo valida.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| Usuario y contraseña de lectura (globales) | Admin → Integraciones → VMware ESXi |
| URL de cada host | En **InfraDoc**, en el asset del servidor (no en InfraOps) |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| "El host ESXi no respondió" | NAT del puerto publicado hacia el ESXi · firewall · IP de ONDRA permitida · host encendido |
| Error de credenciales | Que el usuario exista **en ese host** con el rol de solo lectura y la contraseña sea la de Integraciones |
| El host no aparece en el mantenimiento | Que el asset sea de tipo `Server` en InfraDoc |
| El host aparece sin datos de VMware | Falta la URL de VMware en el asset (figura como faltante en la ficha) |
| Cobertura Veeam "del mantenimiento del dd/mm" | El host no respondió en vivo (10 s): se usaron las VMs del último mantenimiento de servidores. Revisar acceso como arriba |

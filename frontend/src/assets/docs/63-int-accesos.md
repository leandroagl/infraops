# Accesos BMC, NAS y URLs

## Qué lee InfraOps

En las fichas InfraDoc de **Servidores**, **NAS** y **routers en HA**, el botón **Probar accesos** comprueba desde el servidor de InfraOps si cada URL documentada responde. **No inicia sesión** en ningún equipo: solo mide si el acceso está publicado y contesta. InfraOps toma las URLs de InfraDoc por asset; nunca se le pasa una URL a mano.

## Qué tiene que existir

- **La URL cargada en InfraDoc** en el asset, con el puerto publicado.
- **NAT y firewall** en el router del cliente desde ese puerto hacia la interfaz del equipo, permitiendo la IP pública de ONDRA.
- **Convención de puertos** (InfraOps reconoce cada URL por su puerto):

| Acceso | Puertos | Nota |
|---|---|---|
| VMware (ESXi) | 344–348 | URL 2 del servidor |
| BMC (iLO / iDRAC / XClarity) | 693–699 | URL 1 del servidor; par del de VMware: BMC = VMware + 350 (344 ↔ 694) |
| NAS | 808–809 | Fuera de rango → aviso amarillo |
| Router en HA (MikroTik) | — | Un nombre (CNAME) por router; master y backup no pueden resolver a la misma IP |
| Router UniFi | — | URL del site en el Site Manager: solo se documenta, no se prueba |

## Qué se carga en InfraOps

Nada: todo vive en InfraDoc. Las credenciales de BMC, NAS y routers no las usa InfraOps.

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| "No responde · revisar NAT" | NAT del puerto hacia el equipo · firewall · IP de ONDRA permitida · equipo encendido |
| Aviso de URLs invertidas o puerto BMC que no es el par | Orden de las URLs en InfraDoc (URL 1 = BMC, URL 2 = VMware) y puertos según la tabla |
| Error de nombre (DNS) | Que el registro DNS exista y apunte a la IP pública actual |
| Par HA: master y backup resuelven a la misma IP | El CNAME de uno de los routers apunta al otro: corregir el registro DNS |

Un acceso que no responde **no** cuenta como faltante de documentación, pero indica que el acceso externo está roto.

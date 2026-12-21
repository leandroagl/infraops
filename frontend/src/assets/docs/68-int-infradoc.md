# InfraDoc

## Qué lee InfraOps

**Todo el inventario:** clientes, servidores, VMs, NAS, routers, redes, UPS, licencias y vencimientos. Se lee **en vivo** al abrir una tarea o una vista; InfraOps no guarda copia. Los clientes se sincronizan solos cada 4 horas.

## Qué tiene que existir

- **API key de InfraDoc** (se manda en el encabezado `X-API-Key`).
- **Acceso desde el servidor de InfraOps** a la URL de la API.
- **Certificado HTTPS:** si InfraDoc tiene uno válido, destildar **Aceptar certificado autofirmado** en Integraciones para que se verifique (protege la API key). Viene tildado para no cortar instalaciones con certificado autofirmado.
- **Los datos bien cargados.** Es la causa más común de que "algo no aparezca": si un campo clave está vacío o en el lugar equivocado, el equipo se omite **sin error visible**. Por ejemplo:
  - El tipo de asset tiene que ser el correcto (`Server`, `Virtual Machine`…).
  - El sistema operativo de una VM Windows va en el campo **Operating System**, no en otro campo.
  - Las URLs de acceso con los puertos de la convención (ver **Accesos BMC, NAS y URLs**).
  - Los tags que usa InfraOps: `Hyper-V`, `HA Master`, `HA Backup`.
  - El campo **Host** de cada VM, para vincularla a su servidor.

La lista completa de campos que InfraOps necesita por tipo de equipo está en el repositorio, en `docs/dependencias-datos-externos.md`.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| URL de la API y API key | Admin → Integraciones → InfraDoc |
| Forzar sincronización de clientes | Admin → Integraciones → InfraDoc → Sincronizar ahora |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| Error al probar conexión | URL (con el puerto si corresponde) y API key |
| Error de certificado al probar conexión (`self-signed`, `unable to verify`) | El certificado no es válido para esa URL: renovarlo o volver a tildar **Aceptar certificado autofirmado** |
| Un cliente nuevo no aparece | Esperar el sync de 4 h o usar **Sincronizar ahora** |
| Un equipo no aparece en su tarea | Tipo de asset, SO y campos obligatorios en InfraDoc |
| Chip "doc incompleta · N" | No es un error de conexión: a la ficha le faltan datos; el drawer dice cuáles |

# API de InfraDoc (ITFlow 26.12)

Referencia de la API REST de ITFlow tal como la usa InfraOps. InfraOps solo usa el módulo
**Documentation** de ITFlow (assets, networks, domains, certificates, licencias, documents, etc.),
**y solo en modo lectura**.

- Doc oficial: https://docs.itflow.org/ (la versión vigente dice "ITFlow 26.12")
- Última validación contra una instancia real: **2026-11-16**, ITFlow 26.11, solo GET.
- Comparado contra la doc oficial 26.12 el **2026-12-01** (sin re-validar en vivo todavía).
- Reescrito el 2026-11-16: la versión anterior era una copia de la doc previa a 26.08 y estaba desactualizada.

**Cambios clave de 26.12 (ver detalle en cada sección):**
- La key va en el header **`X-API-Key`** (reads y writes). `?api_key=` en la query sigue funcionando
  por compatibilidad pero está **deprecado** y una instancia nueva lo rechaza con 401 (sección 1).
- `client_id=0` ya no es "sin filtro": significa "registros sin cliente" (sección 7).
- `software`/licencias, `certificates`, `networks` y `vendors` ganaron endpoints de escritura/borrado
  (irrelevante para InfraOps read-only, pero el .md decía que no existían).
- `assets/read` ahora trae `asset_rmm` (estado del device en el RMM). **ONDRA no usa RMM en ITFlow:
  fuera de scope.**
- Errores nuevos: 403 (permisos), 500 (error ITFlow), 400 (solo invoice_items) — sección 8.

---

## 1. Autenticación y permisos (header `X-API-Key` desde 26.12; permisos cambiaron en 26.08)

- Base: `https://<host>/api/v1/{módulo}/{función}.php`
- **La key va en el header `X-API-Key`**, tanto en reads (GET) como en writes (POST). Es lo recomendado
  desde 26.12 para todas las integraciones.
- **`?api_key=KEY` en la query sigue funcionando pero está deprecado.** Queda en texto plano en el
  access log de Apache y de cualquier proxy adelante; **Admin > API Keys marca** las keys usadas así.
  Un admin puede prohibir keys por query en **Security**, y **una instancia ITFlow nueva ya no las
  acepta (401)**. `api_key` en el body JSON también sigue aceptándose. Los headers no se loguean.
  → InfraOps debe usar el header (ver sección 6). Si una key viajó por query, rotarla: los logs viejos
  ya la tienen.
- **Las keys pertenecen a un agente** (usuario de ITFlow) y heredan su rol, módulos y clientes visibles.
  Ya no existe el scope "All Clients" con `client_id = 0`. Se crean en **Admin > API Keys**
  (nombre, vencimiento, agente) y se muestran una sola vez.
- La actualización a 26.08 **borró todas las keys anteriores**.
- Los endpoints de este documento exigen el área **Support** del rol del agente. Credentials exige el
  área **Credentials** (aparte).
- Si el agente solo ve algunos clientes, la API devuelve solo esos, **sin dar error**.
- Los errores de permisos (26.11) nombran el nivel requerido y el que tiene la key.
- `api_key_decrypt_password` (solo credentials) va en el **body**, nunca en la query (cambio de 26.08).

### Configuración recomendada para InfraOps

- Un agente dedicado a InfraOps (así se puede deshabilitar sin afectar otras integraciones y queda
  trazable en el audit log).
- Rol con **Support en lectura**, acceso a **todos los clientes**.
- **Sin Credentials.** InfraOps no usa ese módulo. Como la key puede escribir según el rol, mantenerla
  de solo lectura.

## 2. Formato de respuesta

```json
{ "success": "True", "count": 1, "data": [ { "...": "..." } ] }
```

- `success` es el **string** `"True"` / `"False"`, no un booleano.
- Los valores numéricos llegan como string (`"asset_id": "1"`).
- Crear devuelve `data: [{ "insert_id": 123 }]`.
- Sin resultados puede venir sin `data` ni `count` y con `message`. Tratar ausencia como lista vacía.

## 3. Paginación

- `limit` y `offset` (verificado en vivo en `clients` y `assets`).
- **Sin `limit` devuelve 50 filas.** Si se supera el límite pedido, se trunca sin avisar.
- Nuestros valores: clients/locations `limit: 200` (hoy 55 clientes y 89 locations), assets `limit: 500`
  (máximo actual 66 assets por cliente).

## 4. Registros archivados — regla crítica para InfraOps

Un registro archivado equivale a eliminado y **nunca** debe aparecer en vistas ni en detección de tareas.

| Módulo | ¿La lectura devuelve archivados? | Qué hace InfraOps |
|---|---|---|
| clients | **Sí** (`client_archived_at`) | Filtra (`isActive`) |
| assets | **Sí** (`asset_archived_at`) | Filtra en `InfradocAssetsService` |
| certificates | **Sí** (`certificate_archived_at`) | Filtra |
| credentials | Sí (no los usamos) | — |
| networks, domains, locations, documents, software, vendors | **No** desde 26.10, ni siquiera por ID | El filtro es redundante pero inocuo |
| services | No por defecto; `archived=1` los incluye | — |

- Verificado contra la doc 26.12: la tabla de archivados coincide con la nuestra. Los que **incluyen**
  archivados (clients, contacts, assets, credentials, certificates, racks, notas, files, contracts,
  tickets, invoices, etc.) se distinguen por `..._archived_at`. Los de arriba los dejan afuera.
- Desde 26.10 la API no permite listar archivados. Para desarchivar hay que conocer el ID.
- Verificado 2026-11-16: 7 de 55 clientes, 17 assets y 5 certificados vienen archivados.

## 5. Módulos

Todos los `read.php` aceptan `client_id` (filtra a ese cliente, solo reduce lo que la key ya ve), `limit` y
`offset`. Los POST de escritura se limitan por el `client_id` enviado.

### Assets `/assets/`

| Endpoint | Hace |
|---|---|
| `GET read.php` | Lista o busca |
| `POST create.php` | Crea (`client_id`, `asset_name` obligatorios) |
| `POST update.php` | Modifica (`asset_id` + `client_id` obligatorios) |
| `POST delete.php` | Elimina (`asset_id` + `client_id`; requiere Full en Support; borra sus interfaces y lo saca del rack) |

Filtros de lectura: `asset_id`, `asset_type`, `asset_name`, `asset_serial`, `asset_mac` (MAC de la interfaz
primaria), `asset_uri`, `asset_uri_2`.

- La lista y `asset_mac` incluyen la **interfaz primaria** aplanada (`interface_ip`, `interface_mac`,
  `interface_network_id`, etc.). **Una fila por asset**, sin duplicados (verificado: 868 filas, 868 IDs).
  Los otros filtros devuelven el asset sin interfaz.
- **Las interfaces no primarias (ej. la del BMC) no llegan por `assets/read`.** InfraOps las lee con
  `GET asset_interfaces/read.php?asset_id=X` (26.12): devuelve todas con `interface_primary` ("1"/"0"),
  `interface_name` e `interface_ip`. Convención ONDRA: la primaria es la de VMware/host (ej. `vmk0`) y la
  otra es la del BMC (nombre `ILO` / `iDRAC` / `XClarity`). Verificado 2026-12-06.
- Campos: `asset_id`, `asset_type`, `asset_name`, `asset_description`, `asset_make`, `asset_model`,
  `asset_serial`, `asset_os`, `asset_uri`, `asset_uri_2`, `asset_uri_client`, `asset_status`,
  `asset_purchase_reference`, `asset_purchase_date`, `asset_warranty_expire`, `asset_install_date`,
  `asset_photo`, `asset_physical_location`, `asset_notes`, `asset_favorite`, `asset_vendor_id`,
  `asset_location_id`, `asset_contact_id`, `asset_client_id`, `asset_product_id`, `asset_invoice_id`,
  `asset_invoice_item_id`, `asset_created_at`, `asset_updated_at`, `asset_archived_at`,
  `asset_accessed_at`, `tags`, `asset_specs` y los `interface_*`.
- **Tipos válidos al crear:** Laptop, Desktop, Server, NAS, Virtual Machine, Firewall/Router, Switch,
  Access Point, Modem/ONT, UPS, PDU, Printer, Phone, Mobile Phone, Tablet, Display, Camera, NVR/DVR, Other.
  En la instancia hay tipos legados que no están en esa lista (por ejemplo "Otro").

#### `asset_specs` (nuevo)

Objeto con detalles propios de cada tipo (`{}` si no tiene). Claves por tipo:

| Tipo | Claves |
|---|---|
| Laptop, Desktop, Server | `cpu`, `ram_gb`, `storage` |
| Virtual Machine | `vm_host` (id o nombre de un server/NAS del cliente), `vcpus`, `ram_gb`, `storage` |
| NAS | `drive_bays`, `drives`, `raw_tb`, `usable_tb`, `raid`, `ports` |
| Firewall/Router | `ports`, `sfp_ports` |
| Switch | `ports`, `sfp_ports`, `poe_watts`, `managed` |
| Access Point | `wifi` |
| Modem/ONT | `circuit_id`, `isp_account`, `ports` |
| UPS | `va`, `watts`, `runtime_min`, `outlets`, `battery_installed`, `battery_replace` (fechas YYYY-MM-DD) |
| PDU | `pdu_type`, `outlets`, `power_input` |
| Printer | `color`, `supplies` |
| Phone | `extension` |
| Mobile Phone, Tablet | `phone_number`, `carrier`, `imei` |
| Display | `size_in`, `resolution` |
| Camera | `resolution` |
| NVR/DVR | `channels`, `storage`, `ports` |

Confirmado 2026-12-01: los assets de tipo **UPS** ya vienen registrados con su propio tipo en la
instancia. Desde esta actualización los **NAS** también vienen con su propio `asset_type=NAS`
(antes se cargaban como Server u Other con `asset_make=QNAP`). InfraOps los detecta por tipo en
`infrastructure.service.ts` (`type === 'nas' || make === 'qnap'`), así que la migración no rompe la
generación de tareas QNAP_MAINTENANCE/VEEAM_BACKUP. Solo **PDU** puede seguir cargándose como Other.

#### Campos que usa la ficha de servidores

- `tags`: array de objetos (`tag_name`, `tag_color`, …). El tag **`Hyper-V`** marca un Windows bare-metal
  que corre VMs (cargado en 3 servers del cliente 56 al 2026-12-06).
- Tags **`HA Master`** / **`HA Backup`** (sin distinguir mayúsculas) en routers MikroTik de la misma sede
  (`asset_location_id`) arman el par HA del mantenimiento de router. Su `asset_uri` es el CNAME (no-ip) de cada router.
- `asset_specs.vm_host` de las VMs: id **o** nombre del host. Al 2026-12-06 solo 31 de 213 VMs lo tienen.
- `asset_specs.cpu/ram_gb/storage` de los servers: cargados en 3 de 52 al 2026-12-06.
- `asset_uri` / `asset_uri_2`: acceso externo NATeado (BMC 69x / VMware 34x).
- Link a un asset en la UI de ITFlow: `/agent/asset.php?client_id=X&asset_id=Y`.

#### Campos que usa la ficha de NAS

- NAS = `asset_type` NAS **o** `asset_make` QNAP (cargas legadas como Server/Other).
- `asset_specs.drive_bays`, `raw_tb`, `usable_tb` (TB), `ports`: números (a veces como string, con coma
  decimal: se aceptan). `raw_tb` (bruto) es solo informativo, no entra en el mínimo documentable.
- `asset_specs.drives`: texto libre. Se muestra tal cual y la cantidad de discos se interpreta: número solo
  (`"4"`) o grupos `N x tamaño` unidos con `+`, con o sin espacios (`"2 x 1.8 TB + 2x4TB"` → 4). Si no se
  interpreta, `drives` cuenta como faltante y el control mensual pide la cantidad a mano. `asset_specs.raid`: texto (ej. "RAID 5").
- Interfaz primaria: `interface_ip`, `interface_mac`, `interface_network_id` (id de `networks/read`; `0` o vacío = sin red).
- `asset_uri`: acceso web NATeado del NAS, convención de puertos **808–809** (constante `NAS_PORTS`, va a cambiar).

#### Campos que usa la ficha de UPS

- UPS = `asset_type` UPS. Identificación: `asset_make`, `asset_model`, `asset_serial` + `interface_ip`.
- Mínimo documentable: `asset_make`, `asset_model`, `asset_serial`, `asset_purchase_date`, `asset_specs.va` (capacidad),
  `.watts` (output), `.outlets`, `.battery_installed`, `.battery_replace`, `interface_ip`, `interface_mac`.
- `va`/`watts`/`outlets`: número > 0 (acepta string y coma decimal); `0` o vacío = falta. `runtime_min` no se usa.
- `battery_replace` (YYYY-MM-DD) ≤ hoy → aviso "reemplazo de batería vencido" (no cuenta como faltante).

#### `asset_rmm` (nuevo en 26.12) — fuera de scope

La lista y el filtro `asset_mac` traen `asset_rmm`: array con el estado del device en cada proveedor
de RMM (Tactical RMM, etc.) — `status` (online/offline/overdue/removed), `last_seen_at`, `boot_at`,
`logged_user`, `public_ip`, `local_ips`, `needs_reboot`, `patches_pending`, `checks_failing`,
`agent_version`, `synced_at`. Es solo lectura (lo que dijo el RMM en el último sync).
**ONDRA no tiene RMM enganchado a ITFlow, así que llega `[]` y InfraOps lo ignora.** Si algún día se
integra un RMM, acá hay señales en vivo (equipo caído, parches pendientes, reboot requerido) que
podrían alimentar el dashboard o la detección de tareas — pero hoy no se mapea.

### Networks `/networks/`

`GET read.php` (filtros `network_id`, `network_name`), `POST create.php`, `update.php`, `archive.php`,
`unarchive.php`, `delete.php` (26.12, requiere archivar primero). Solo se pueden modificar redes activas.
26.12 agrega el submódulo `network_ips/` (plan de direcciones IP de una red), no usado por InfraOps.
Create: `client_id`, `network_name` y `network` (por ejemplo `192.168.30.0/24`) obligatorios.
Campos de lectura: `network_id`, `network_name`, `network`, `network_vlan`, `network_gateway`,
`network_primary_dns`, `network_secondary_dns`, `network_dhcp_range`, `network_subnet`, `network_type`,
`network_location_id`, `network_vendor_id`, `network_client_id`, `tags`, fechas.

#### Campos que usa la ficha de redes (mantenimiento de router)

- `network_type`: cuentan como **red de usuarios** (gateway y DNS obligatorios) `LAN`, `Guest`, `Wireless` y
  `Voice`, comparación exacta sin mayúsculas. "Default" es un nombre, no un tipo. `LAN_NO_DHCP` solo en `LAN`.
- `network`: CIDR IPv4 (`192.168.10.0/24`); si no parsea, la red queda como `CIDR_INVALID` y no se cruza.
- `network_dhcp_range`: solo se valida `a-b` / `a - b` con IPs completas; formatos abreviados (`.100-.200`) se ignoran.
- `network_type = VPN` queda fuera de `NET_OVERLAP` y `RANGE_REPEATED_OTHER_SITE` (el pool MikroTik vive dentro
  de la LAN; ej. Covema VPN 192.168.16.0/24 dentro de VLAN STAFF). Los chequeos propios de la red sí aplican.
- `network_location_id` vacío o `0` = sin sede (al 2026-12-06: 65 de 164 redes).
- Una red tipo `WAN` **o** un asset tipo `Modem/ONT` documentan la salida a internet del cliente.

### Licencias (se llaman `software` en la API) `/software/`

`GET read.php` (filtros `software_id`, `software_key`), `POST create.php`, `update.php`, `archive.php`,
`unarchive.php`, `delete.php` (archivar primero), más `seats.php`, `renew.php` y el submódulo
`software_keys/` — **todos nuevos en 26.12** (el .md anterior decía "no hay create ni update").
InfraOps solo lee. Los archivados no se devuelven. Archivar por API solo setea
`software_archived_at`; **no** elimina los vínculos con assets y contactos (la web sí).
Campos: `software_id`, `software_name`, `software_description`, `software_version`, `software_type`,
`software_license_type`, `software_key`, `software_seats`, `software_purchase_reference`,
`software_purchase`, `software_expire`, `software_notes`, `software_vendor_id`, `software_client_id`,
`software_template_id`, `tags`, fechas.

- Verificado: 55 filas de 30 clientes. `software_type` son 19 Security Software, 10 SaaS, 9 Other,
  8 System Software, 4 Desktop Application, 2 Web Application, 2 Operating System y 1 con el valor
  "Aplicación de escritorio". `software_license_type` son 22 User, 19 Device y 14 vacío. No asumir valores
  fijos (la doc oficial muestra "Subscription", que acá no existe).
- 37 de 55 tienen `software_expire`. `software_template_id` es 0 en todas.
- **`software_key` llega en texto plano.** InfraOps no debe mapearla, guardarla ni loguear respuestas
  crudas de este endpoint.

### Domains `/domains/`

`GET read.php` (`domain_id`, `domain_name`), `POST create.php`, `update.php`, `archive.php`,
`unarchive.php`. No hay delete. Los archivados no se devuelven.
Crear o actualizar hace **consultas DNS y WHOIS en vivo**: completa IP, name servers, MX, TXT, DMARC, DKIM
y reemplaza `domain_expire` con el de WHOIS si lo encuentra.
Campos: `domain_id`, `domain_name`, `domain_description`, `domain_expire`, `domain_auto_renew`,
`domain_ip`, `domain_name_servers`, `domain_mail_servers`, `domain_txt`, `domain_dmarc`, `domain_dkim`,
`domain_raw_whois`, `domain_notes`, `domain_registrar`, `domain_webhost`, `domain_dnshost`,
`domain_mailhost` (ids de vendor), `domain_client_id`, `domain_refreshed_at`, `tags`, fechas.
Verificado: `domain_auto_renew` es `0` en los 163 dominios, así que hoy no aporta información.

### Certificates `/certificates/`

`GET read.php` (`certificate_id`, `certificate_name`), `POST create.php`, `update.php`, `archive.php`,
`unarchive.php`, `delete.php` — **update/archive/delete son nuevos en 26.12** (el .md anterior decía
"no hay update ni delete"). InfraOps solo lee.
Crear con un host hace que ITFlow se conecte y registre lo que sirve; con `certificate_public_key` (PEM)
toma emisor, fechas, nombres y huella del PEM.
Campos: `certificate_id`, `certificate_name`, `certificate_description`, `certificate_domain`,
`certificate_names`, `certificate_issued_by`, `certificate_issued_at`, `certificate_expire`,
`certificate_public_key`, `certificate_fingerprint`, `certificate_check_status`, `certificate_checked_at`,
`certificate_notes`, `certificate_favorite` (nuevos en 26.12), `certificate_domain_id`,
`certificate_client_id`, fechas. (No devuelve `tags`.)
`certificate_check_status` (nuevo) tomó estos valores: `ok` 72, `untrusted` 7, `unreachable` 7,
`mismatch` 1 y null 5.

### Services `/services/` (integrado: tipo `service_review` de Vencimientos)

Solo `GET read.php`. Filtros: `service_id` (incluye archivados), `service_name`, `review_due=1`
(revisión vence en los próximos 30 días o ya venció, ordenado por fecha), `archived=1` (incluye archivados).
Campos: `service_id`, `service_name`, `service_description`, `service_category`, `service_importance`,
`service_backup`, `service_notes`, `service_review_due`, `service_reviewed_at`, `service_review_interval`,
`service_client_id`, `tags`, fechas.
Verificado: 15 servicios de 10 clientes (importancia High 7, Low 6, Medium 2). Ninguno tiene
`service_review_due` cargado y `review_due=1` devuelve vacío. Desde 2026-12-16 InfraOps lee todos
(`limit: 9999`, sin `client_id`) y arma un vencimiento `service_review` por servicio con `service_review_due`
(nombre = `service_name`); los que no tienen fecha se saltean.

### Documents `/documents/`

`GET read.php` (`document_id`), `POST create.php`, `update.php` (conserva la versión anterior),
`archive.php`, `unarchive.php`. Los archivados no se devuelven. `document_content` es HTML y las imágenes
`data:` se guardan como archivos.
Campos: `document_id`, `document_name`, `document_description`, `document_content`,
`document_content_raw`, `document_markdown` (nuevo en 26.12: el fuente Markdown si el doc se escribió
así, si no `null`), `document_client_visible`, `document_favorite`, `document_folder_id`,
`document_template_id`, `document_created_by`, `document_updated_by`, `document_reviewed_by`,
`document_reviewed_at`, `document_client_id`, `tags`, fechas.

### Locations `/locations/`

`GET read.php` (`location_id`), `POST create.php`, `update.php`, `archive.php`, `unarchive.php`, `delete.php`.
**Una location debe estar archivada antes de poder eliminarla.** Los archivados no se devuelven.

### Vendors `/vendors/`

`GET read.php` (`vendor_id`, `client_id`; `client_id=0` = vendors propios de ONDRA), `POST create.php`,
`update.php`, `archive.php`, `unarchive.php`, `delete.php` (26.12, archivar primero).
Los archivados no se devuelven.

### Clients `/clients/`

`GET read.php` (`client_name`), `POST create.php`, `update.php`, `archive.php`, `unarchive.php`,
`delete.php` (desde 26.09). Archivar un cliente detiene sus facturas recurrentes.

**Cambios de 26.11 que afectan a InfraOps:**
- `client_rate` y `client_net_terms` **ya no existen**: tarifas, plazos y SLA pasan a contratos.
  `clients/read` no los devuelve y `clients/update` no los modifica.
- `client_is_lead` → `client_lead`.
- Campos nuevos: `tags`, `client_reminders`, `client_portal_signup`, `client_default_tax_id`,
  `client_tax_exempt*`, `client_card_fee_exempt`, `client_favorite`, `client_updated_at`,
  `client_accessed_at`.
- Siguen: `client_id`, `client_name`, `client_type`, `client_website`, `client_referral`,
  `client_currency_code`, `client_tax_id_number`, `client_abbreviation`, `client_notes`,
  `client_created_at`, `client_archived_at`.

### Credentials `/credentials/`

Fuera del alcance de InfraOps. Requiere el área Credentials y `api_key_decrypt_password` en el body,
incluso para leer. No habilitar este permiso en la key de InfraOps.

### Otros módulos (no usados por InfraOps)

contacts (+ `contact_notes`), tickets (create, resolve, close, replies), invoices, invoice_items,
payments, products, quotes, expenses: ver la doc oficial.

Nuevos en 26.12 (tampoco usados salvo `asset_interfaces/read`): `racks`/`rack_units`, `network_ips`,
`asset_interfaces` (CRUD de interfaces), `asset_notes`, `files`/`folders`, `portal_invites`, `software_keys`, `technicians/time.php`.

## 6. Qué consume InfraOps

| Dato | Endpoint | Código |
|---|---|---|
| Clientes | `clients/read.php` | `backend/src/clients/infradoc/infradoc.service.ts` |
| Locations (sync) | `locations/read.php` | `backend/src/clients/infradoc/infradoc.service.ts` |
| Assets | `assets/read.php` | `backend/src/integrations/infradoc/infradoc-assets.service.ts` |
| Interfaces (IP del BMC) | `asset_interfaces/read.php` | `InfradocAssetsService.getInterfaces` |
| Ficha de servidores (`/infradoc/clients/:id/server-doc`) | `assets/read.php` + `asset_interfaces/read.php` | `ServerDocService` |
| Prueba de accesos (`/infradoc/assets/:id/probe-access`) | `assets/read.php?asset_id` | `AccessProbeService` |
| Redes del cliente | `networks/read.php?client_id` | `InfradocAssetsService.getNetworks` |
| Sedes del cliente | `locations/read.php?client_id` | `InfradocAssetsService.getLocations` |
| Ficha de routers y redes (`/infradoc/clients/:id/router-doc`) | `assets` + `networks` + `locations` | `RouterDocService` |
| Probe de CNAME HA (`/infradoc/assets/:id/probe-router-access`) | `assets/read.php?asset_id` | `AccessProbeService.probeRouterAsset` |
| Vencimientos (licencias, dominios, certificados, garantías, revisiones de servicios) | `software`, `domains`, `certificates`, `assets`, `services` | `NotificationsService.getExpirations` |

**Configuración:** los tres servicios obtienen la URL y la API key de `IntegrationConfigService`
(`getInfraDocConfigDecrypted()`), es decir, de **Admin → Integraciones → InfraDoc** (key cifrada en DB).
Las variables `INFRADOC_URL` / `INFRADOC_API_KEY` del `.env` son solo el valor inicial si todavía no hay
config guardada. Antes de 2026-11-16 `NotificationsService` e `InfradocService` leían `process.env` directo,
y tras regenerar la key en la UI seguían usando la vieja (Vencimientos vacío, tareas `EXPIRATION_CONTROL` sin
tiempo estimado). Para rotar la key: generarla en ITFlow, cargarla en Integraciones y usar "probar conexión".

## 7. Pendientes conocidos

- `client_rate` y `client_net_terms` ya no llegan: el mapeo `rate: raw.client_rate ? ... : null` de
  `infradoc.service.ts` deja `rate` en `null` para todos los clientes.
- `docs/superpowers/specs/2026-05-25-clients-design.md` y los planes de clients todavía mencionan
  `client_rate`.
- **`client_id=0` significa "registros sin cliente", no "todos los clientes".** La doc 26.12 lo aclara:
  en un read, `client_id=0` filtra a los registros que no pertenecen a ningún cliente (ej. vendors
  propios de ONDRA). Como assets/certificates/domains/software no tienen registros sin cliente,
  `read.php?client_id=0` devuelve HTTP 200 con `success:"False"` y "No resource...". Para listar todo
  hay que **omitir** `client_id`, como hace `NotificationsService` (con `limit: 9999`).
- `IntegrationConfigService.testInfraDoc()` (`integration-config.service.ts:264`) usa justamente
  `client_id: 0` y solo mira el código HTTP: con una key válida da "Conexión exitosa" aunque la
  respuesta sea `success:"False"`, y con una key inválida falla bien (401). Funciona de casualidad,
  pero no valida la respuesta. **Fix:** quitar `client_id: 0` (omitirlo) y comprobar `success === 'True'`.
- **Auth por header:** los 6 call sites de InfraDoc (`infradoc.service.ts:50,71`,
  `infradoc-assets.service.ts:36,59`, `infradoc-software.service.ts:46`, `notifications.service.ts:34`,
  `testInfraDoc`) hoy mandan `api_key` por query. 26.12 deprecó eso: migrar a header `X-API-Key`
  (patrón ya usado en `unifi.service.ts:14`). Ver sección 1.

## 8. Errores comunes

| Mensaje / código | Causa |
|---|---|
| 200 con `success:"False"` | La mayoría de las fallas: nada encontrado, falta un campo, duplicado, o el registro no es de ese cliente. `message` dice cuál. Una lista vacía se ve igual. |
| 401, "Authentication failed..." | Sin key / key inválida, vencida o borrada por el update a 26.08; o key por query cuando ITFlow ya no las acepta. Sin key, el body viene vacío. Regenerarla y cargarla en Admin → Integraciones |
| 403 (nuevo 26.12) | El agente de la key no tiene el nivel requerido en el área. `message` nombra qué falta (ej. "This needs Full on Support — the key's user has Modify"). InfraOps solo lee, así que no debería verlo salvo que la key pierda el área Support |
| "No resource (for this client and company) with the specified parameter(s)." | No existe o la key no tiene acceso |
| 404 con HTML de Apache | Ruta inexistente (por ejemplo `/licenses/`: se llama `/software/`) |
| 405 | Método equivocado (GET en un create, etc.) |
| 500 (nuevo 26.12) | Error interno de ITFlow. Revisar App Logs del server |

Ante problemas, revisar los logs de Apache/PHP del servidor de InfraDoc y el log de la app de ITFlow
(desde 26.09 las consultas fallidas de la API se registran ahí).

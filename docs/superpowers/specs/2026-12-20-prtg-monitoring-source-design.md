# Fuente PRTG en Monitoreo — diseño

Fecha: 2026-12-20 · Estado: borrador para aprobación

## Intención y por qué

Hoy PRTG alerta por mail a todos. Nadie es dueño de las alertas: Leandro mira la bandeja y carga el ticket en
Odoo recién cuando empieza a trabajar una alerta. Las únicas alertas pulidas son las de Atalaya y las del WHM.

InfraOps toma cada alarma de PRTG y la convierte en un ítem de `/monitoreo` con cliente, ticket en Odoo y tiempo
medido, casi a la par de lo que PRTG detecta. Odoo es el lugar que el equipo no ignora (de ahí depende el servicio),
por eso **el riesgo principal es generar una catarata de tickets**. Todo el diseño apunta a evitarla.

## Objetivos

- Toda alarma de PRTG (Down/Warning según los umbrales configurados **en PRTG**) aparece en `/monitoreo` asignada a su cliente.
- Ticket automático en Odoo, en el equipo configurado (Soporte, columna New, sin asignar), pocos minutos después de la detección.
- Nunca cerrar tickets desde InfraOps: al recuperarse, nota interna en el ticket; el cierre lo hace un técnico.
- Preparado para sumar clientes: el mapeo cliente ↔ probe se hace desde Admin, sin código.

## No objetivos

- Redefinir umbrales en InfraOps (los define PRTG).
- Gráficos, históricos o vistas de sensores (no construir un segundo PRTG; se linkea al sensor en PRTG).
- Portal para clientes (sigue diferido y fuera de InfraOps).
- cPGuard (descartado por ahora).
- Aviso inmediato a una persona (no hay guardia; el SLA cubre horario laboral).
- Webhook push desde PRTG (posible mejora futura).

## Anti-objetivos (fracasa aunque funcione si…)

- Llena Odoo de tickets ruidosos y el equipo empieza a ignorarlo como hoy ignora los mails.
- Monitoreo muestra "todo ok" porque PRTG o un probe dejó de responder (silencio engañoso).

## Contexto actual

- PRTG: cada cliente tiene **su probe**. Los grupos internos de cada probe son vistas de ondra-monitor y no interesan acá.
  ONDRA = probes `ONDRA` (WHM, etc.) + `Velia` (MikroTik en la nube + ESXi). Atalaya = su probe.
- Etapa 1: Atalaya + ONDRA. Después se suman más clientes.
- Prototipo `E:\develop\ondra-monitor` (sin git): `dashboardViewer-backend/src/modules/prtg/prtg.client.ts` tiene el cliente HTTP
  (`/api/table.json`, auth por `apitoken` o `username`+`passhash`, cert autofirmado tolerado). Sirve de referencia para el port.
- Monitoreo (`backend/src/monitoring`) ya resuelve: catálogo de señales (`monitoring-signals.registry.ts`,
  `monitoring_signal_rules`), equipo/tags por fuente (`monitoring_source_settings`), protección de backlog
  (`monitoring_item_first_seen` + `autoTicketSince`), tickets propios (`monitoring_tickets`), crons de auto-ticket
  (`MonitoringAutoTicketsCron`, diarios), registro en `odoo_ticket_log` y `OdooService.postInternalNote`.

## Enfoques considerados

| Enfoque | Trade-off | Decisión |
|---|---|---|
| **A. Fuente nueva `PRTG` dentro de `monitoring`, con polling cada 1 min** | Reutiliza catálogo, first-seen, tickets y Admin. Lo único nuevo de fondo es el cron de 1 min y la foto en memoria. | **Elegido** |
| B. Webhook (PRTG notifica a InfraOps) | Instantáneo, pero si InfraOps está caído se pierden eventos; hay que configurar la notificación sensor por sensor en PRTG y exponer un endpoint; las recuperaciones y el tope por consulta se complican con eventos sueltos. | Descartado para v1 |
| C. Poller aparte (revivir ondra-monitor) | Dos sistemas a mantener, uno sin git y que no escaló. | Descartado |

## Diseño decidido

### Lectura

- Credenciales PRTG globales cifradas en Integraciones (`integration-config`): URL, API token (o usuario + passhash),
  opción de aceptar certificado autofirmado y botón "Probar conexión", igual que las demás integraciones.
- `integrations/prtg`: cliente NestJS portado del prototipo. Lectura de solo los sensores en alarma:
  `GET /api/table.json?content=sensors&columns=objid,name,device,parentid,group,probe,status,status_raw,message,lastvalue,downtimesince,tags&filter_status=…`
  más el estado de los probes (para detectar probes desconectados).
- **Cron cada 1 min** (`PrtgPollCron`): lee, arma los ítems y guarda **la última foto en memoria del proceso**.
  `/monitoreo` lee esa foto; nunca le pega a PRTG en cada carga de página. No se persiste inventario de PRTG en la DB
  (solo ids de ítems, como las otras fuentes).

### Estados que cuentan

| Estado PRTG | En InfraOps |
|---|---|
| Down, Down parcial | CRIT |
| Warning | WARN |
| Down reconocido (acknowledged) | Visible como CRIT, **nunca abre ticket** (ya hay alguien encima) |
| Unusual, Paused, Up, Unknown | Ignorados |

### Asignación a cliente

- Admin → Por cliente → **PRTG** (pantalla nueva con el formato de Sites UniFi): cada cliente ↔ uno o más probes
  (elegidos de la lista de probes que devuelve PRTG). Un probe pertenece a un solo cliente.
- Tabla nueva `prtg_probe_clients` (probe objid + nombre, `client_id`, `auto_ticket` bool default **false**, `auto_ticket_since`).
- Alarmas de un probe sin mapear → ítems "Sin cliente": visibles, nunca abren ticket.
- Solo clientes activos (como el resto de Monitoreo).

### Ítems e ids

- Por sensor: `PRTG:<clientId|none>:sensor:<objid>`.
- **Device caído:** si el sensor con tag `pingsensor` de un device está Down → un único ítem
  `PRTG:<clientId>:device:<deviceObjid>` "Device X caído"; las otras alarmas de ese device se absorben en su detalle y no generan
  ítems ni tickets propios. Devices sin ping sensor → sensor por sensor.
- **Probe desconectado:** un único ítem `PRTG:<clientId>:probe:<probeObjid>` "Probe X sin conexión"; absorbe lo que cuelga de ese probe.
- **PRTG sin respuesta (decidido):** es una alerta **dentro de InfraOps, nunca un ticket**. La fuente responde `ok:false` como
  las demás, `/monitoreo` muestra un aviso CRIT "PRTG no responde desde HH:MM" sobre la fuente PRTG y (criterio propio) se
  genera una notificación en la campana. Una lectura fallida nunca resuelve, recupera ni anota nada.
- **Probe sin conexión (decidido):** sí abre ticket. Respeta el toggle de su señal (`prtg.probe_disconnected`) pero **no** el toggle
  por probe (criterio propio: es raro, grave y no es ruido de umbrales).
- Detalle del ítem: probe, grupo, device, sensor, mensaje, último valor, desde cuándo, link al sensor en PRTG, y la lista de
  alarmas absorbidas cuando es un ítem de device/probe o agrupado.

### Señales (catálogo)

Nueva fuente `PRTG` en `MONITORING_SOURCES` y señales de catálogo booleanas (sin umbral: el umbral es de PRTG):
`prtg.sensor_down` (CRIT), `prtg.sensor_warning` (WARN), `prtg.device_down` (CRIT), `prtg.probe_disconnected` (CRIT),
`prtg.multiple_alerts` (CRIT). Cada una con toggle, ticket automático y textos, como Backups/Red.
Tab **PRTG** en Admin → Automatización → Monitoreo, con el banner de equipo/tags (`monitoring_source_settings`).
Las excepciones por cliente del catálogo no aplican; en su lugar, **silenciado por sensor**.

### Silenciado por sensor

- Desde el drawer del ítem: "Silenciar este sensor" (ADMIN/TL). Tabla `prtg_muted_sensors` (sensor objid, nombre al silenciar,
  usuario, fecha, motivo opcional). Listado y "quitar silencio" en la pantalla PRTG de Admin.
- Un sensor silenciado sigue visible en Monitoreo (marcado), pero nunca abre ticket.

### Ticket automático — elegibilidad

Un ítem abre ticket si **todo** se cumple:
1. Señal habilitada con ticket automático y fuente con equipo configurado.
2. Probe del cliente con `auto_ticket = true` (clientes nuevos entran "solo visible" hasta que se ajustan sus umbrales).
3. Sin ticket abierto para ese ítem, sensor no silenciado, no reconocido en PRTG.
4. **Filtro de picos:** el ítem lleva activo al menos N minutos (`now − firstSeenAt ≥ debounce`, default 3 min,
   configurable por señal).
5. Protección de backlog: entró en la ventana después de que se activó la señal/probe (`autoTicketSince`, misma
   mecánica que hoy con `monitoring_item_first_seen`). Lo que ya estaba en alarma al activar no se ticketea.

**Tope por consulta:** si en una misma corrida un probe tiene más de N ítems nuevos elegibles (default 5), se abre
**un solo ticket agrupado** "Múltiples alertas en <cliente>" con la lista, en lugar de N tickets; los ítems quedan
vinculados a ese ticket.

Los tickets se registran en `odoo_ticket_log` con source nuevo `PRTG` y trigger `AUTO`. "Abrir ticket" manual desde el
drawer funciona como en las otras fuentes (trigger `MANUAL`).

### Un ticket puede cubrir varios ítems (criterio propio)

Absorción (device/probe) y tope por consulta comparten un mismo concepto: **un ticket de Odoo puede cubrir varios ítems**.
`monitoring_tickets` admite varias filas abiertas con el mismo `odoo_ticket_id` (una por ítem cubierto).

- **Absorber no es recuperar.** Un sensor que desaparece porque lo absorbió su device o su probe no recibe nota de
  "Recuperado": solo hay recuperación cuando la alarma cruda ya no está en PRTG.
- **Padre con hijos ya ticketeados:** si al aparecer un ítem de device/probe alguno de sus hijos tiene ticket abierto, el padre
  **reutiliza ese ticket** (se le vincula y se agrega una nota "Device X caído"), sin abrir uno nuevo.
- **Al volver el padre:** los sensores que sigan en alarma quedan cubiertos por el ticket del padre si sigue abierto
  (nota con la lista) y no abren tickets propios.
- **Tope por consulta = ventana por cliente**, no por corrida: si un cliente acumula más de N ítems elegibles con
  `firstSeenAt` dentro de los últimos 10 min (default N=5), se abre un ticket agrupado "Múltiples alertas en <cliente>"
  que cubre a todos. Durante esos 10 min, los ítems nuevos de ese cliente se suman a ese ticket (nota). Pasada la ventana,
  cada ítem nuevo vuelve a tener su propio ticket. Es por cliente porque ONDRA tiene dos probes.
- **Notas en lote:** las recuperaciones y rebotes de una misma corrida que caen en un mismo ticket van en una sola nota con la lista.
- **Warning → Down en el mismo sensor:** mismo ítem. Si ya tiene ticket, se agrega la nota "Pasó a Down". Si no tiene
  (Warning sin ticket automático), el paso a Down cuenta como una entrada nueva a la ventana de la señal Down, así que la
  protección de backlog no lo bloquea.

### Ciclo de vida del ticket

- **Nunca se cierra desde InfraOps**, sea Warning o Down.
- **Recuperación:** cuando la alarma desaparece (con lectura OK), se agrega una nota interna al ticket de Odoo
  ("Recuperado HH:MM · estuvo en alarma N min") y el ítem queda en Monitoreo como **"Recuperado · ticket abierto"**
  hasta que el ticket se cierra en Odoo.
- **Rebote:** si el mismo ítem vuelve a entrar en alarma mientras su ticket sigue abierto, se agrega otra nota
  ("Volvió a alarma HH:MM") en lugar de abrir otro ticket.
- Diferencia con Backups/Red: allí la fila de `monitoring_tickets` se resuelve cuando el ítem desaparece. Para PRTG la
  fila sigue abierta hasta que el ticket se cierra en Odoo (se agrega `recovered_at` a `monitoring_tickets` o un campo
  equivalente) y se consulta en lote el stage de los tickets PRTG abiertos (cada ~15 min) para soltarlos al cerrarse.
- **Ítem recuperado (criterio propio):** como la alarma ya no está en la foto de PRTG, el ítem se arma desde la fila de
  `monitoring_tickets`, que guarda una etiqueta legible al abrir el ticket (cliente, probe, device, sensor y mensaje).
  Son datos de PRTG, no de InfraDoc, así que la regla 3 no aplica. Severidad `OK` con estado "Recuperado"; no suma a
  Críticos, Adv. ni Sin ticket.
- **Ticket cerrado en Odoo con la alarma activa (criterio propio):** no se abre otro; el ítem queda como "Ticket cerrado ·
  sigue en alarma". Para dejar de verlo, se silencia el sensor. Si se recupera y vuelve a entrar, es un ítem nuevo y abre ticket.
- Los tickets abiertos a mano desde el drawer siguen el mismo ciclo (notas de recuperación y rebote, chequeo de cierre en Odoo).

### Frontend

- `/monitoreo`: fuente PRTG en el selector/KPIs/vistas existentes, ícono propio; drawer con `app-card-shell`
  (detalle, alarmas absorbidas, link a PRTG, "Silenciar sensor", "Abrir ticket"). Ítem recuperado con ticket abierto
  con estado propio.
- Admin → Por cliente → **PRTG** (mapeo probe ↔ cliente + toggle de ticket automático por probe + sensores silenciados),
  formato `dr-*` + `_admin-list.scss`.
- Admin → Monitoreo → tab **PRTG** (catálogo de señales + debounce + tope por consulta).
- Integraciones: card PRTG.

### Documentación

Actualizar CLAUDE.md (fuente PRTG, tablas nuevas como excepciones acotadas a la regla 3 si aplica), manual en
`frontend/src/assets/docs/` (Monitoreo + guía de integraciones: usuario/token de PRTG, acceso de la VM al puerto de PRTG) y
`docs/prtg/api.md` (endpoints verificados con un script `npm run prtg:explore`, como Veeam/Odoo).

## Despliegue sugerido

La creación automática se activa en dos niveles, como en las otras fuentes: **por señal** (tab PRTG del catálogo, todas apagadas
por defecto) y **por probe** (Admin → PRTG, apagado por defecto). Con todo apagado, la fuente solo muestra y permite "Abrir
ticket" a mano: es el modo de prueba que pidió Leandro para ver cómo reacciona a medida que salen alertas.

1. Activar la fuente **solo visible** 1–2 semanas y medir el ruido.
2. Ajustar umbrales en PRTG y silenciar sensores ruidosos.
3. Prender el ticket automático por probe, empezando por Atalaya.

## Queda para el builder

- Orden de implementación y partición en pasos/branches.
- Nombres finales de tablas/columnas y migraciones.
- Forma exacta de detectar probes desconectados en la API de PRTG (verificar con el script explore).
- Cómo consultar en lote el stage de los tickets en Odoo (reusar los stages "done" ya resueltos en `OdooService`).

## Fuera de v1 (ideas para después)

Métricas por cliente (incidentes/mes, tiempo a tomar, tiempo a recuperar) y reporte mensual para clientes;
alertas PRTG del mes en el drawer de `SERVER_HOST_MAINTENANCE`; reemplazar el health check propio de ESXi por PRTG;
webhook push.

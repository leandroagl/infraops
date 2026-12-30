# Red/UniFi: un ticket por cliente cuando hay varias alertas — diseño

Fecha: 2026-12-23 · Estado: aprobado en conversación, pendiente de revisión escrita · Branch: `feature/network-grouped-tickets`

## Problema

En Monitoreo → Red cada alerta UniFi (WAN caída, consola offline, failover, dispositivo offline) es un ítem con su
propio ticket. Cuando un cliente pierde el gateway o se le caen varios equipos, la única opción es abrir un ticket por
dispositivo. Además:

- El ticket automático de Red corre una vez por día (8:00): una caída en horario laboral se tiquetea a mano.
- Una misma caída de WAN puede llegar partida en dos rachas contiguas → dos alertas → dos tickets (caso real:
  BONIFACIO SA 2026-12-10, rachas `5989441` y `5989442`, tickets a las 11:02 y 11:06).
- Una racha de WAN queda como alerta activa 24 h aunque haya durado 5 min (`extractWanIssues`, `DEFAULT_MAX_AGE_MS`):
  la vista dice "hubo una caída en las últimas 24 h", no "está caída".
- El vínculo alerta → ticket (`unifi_tickets`) no se libera nunca: un equipo con `alertId` estable que vuelve a caer
  meses después muestra el ticket viejo.

## Objetivos

- **Un cliente con más de 1 alerta de red → un único ticket** con todas sus alertas (manual y automático).
- Alertas que aparecen **dentro de las 2 h** de abierto un ticket de Red del cliente **se suman a ese ticket** (nota
  interna); pasada la ventana, ticket nuevo (un ticket viejo nunca se vuelve cajón de sastre).
- Ticket automático de Red **cada 10 min, L–V 9:00–18:00** (sin feriados en esta versión), con filtro anti-reinicio:
  la alerta tiene que estar **en curso** en dos corridas seguidas.
- Cortes de WAN/failover cortos y ya recuperados **no** generan ticket automático (se ven en Monitoreo 24 h y se pueden
  tiquetear a mano).
- Rachas de WAN contiguas = una sola alerta.
- Nota **"Recuperado"** en el ticket cuando una alerta deja de estar en curso.
- InfraOps se entera cuando el ticket se cierra en Odoo.
- Admin → Monitoreo muestra, solo lectura, cuándo corren los tickets automáticos de las 3 fuentes y la última corrida.

## No objetivos

- Calendario de feriados (si molesta, después: lista en Admin compartida con el Resumen SLA).
- Cerrar tickets desde InfraOps (nunca).
- Cambiar la vista de Monitoreo: la vista por tarjeta ya agrupa por cliente; cada alerta sigue siendo un ítem.
- Agrupar entre fuentes (un ticket UniFi + uno PRTG por la misma caída sigue siendo posible).
- Hacer configurables frecuencia, franja horaria o ventana (constantes en código).

## Reglas

### Alerta "en curso" vs "recuperada"

- **Dispositivo / consola offline:** en curso mientras UniFi lo reporte offline (hoy desaparece al volver).
- **WAN caída / failover:** en curso si su racha llega hasta el último bloque de 5 min reportado (con un bloque de
  tolerancia por demora de UniFi); si terminó antes, es **recuperada** y sigue visible hasta 24 h como hoy.
  `MonitoringItemDto` expone el estado (`ongoing: boolean`) para la vista y las reglas.
- **Rachas contiguas** del mismo tipo y site (`index + count` = `index` siguiente) se unen en una sola alerta, con el
  `alertId` de la primera.
- Cliente sin failover que pierde su único enlace: mientras dura el corte lo esperable es **consola offline** (el gateway
  pierde la nube) → ese es el ticket; la racha de WAN llega al volver, ya recuperada, y se suma como nota si cae en la
  ventana. A confirmar con el primer incidente real.

### Agrupación (por cliente)

Al abrir tickets de Red para un cliente, con sus ítems activos (CRIT/WARN) **sin ticket abierto**:

1. Si el cliente tiene un ticket de Red **abierto, abierto por InfraOps hace menos de 2 h** → las alertas se **suman**:
   nota interna `Se suma: <título> — <site> · <dispositivo>` y fila en `unifi_tickets` con ese número. Una alerta ya
   recuperada (WAN corta) también se suma acá: es contexto del mismo incidente.
2. Si no, y hay **2 o más** alertas que pueden tiquetearse → **un ticket agrupado** (señal `network.multiple_alerts`).
3. Si no, 1 alerta → ticket individual, como hoy.

Por cliente aunque sean sitios distintos. Detalle del ticket agrupado: una línea por alerta, `Site · dispositivo — mensaje`.

### Señal `network.multiple_alerts`

Nueva señal del catálogo de Red, booleana, default **encendida**, label "Agrupar en un ticket si un cliente tiene más de
1 alerta". Apagada → comportamiento actual (un ticket por alerta, sin "se suma"). Sus textos son los del ticket
agrupado; `{señal}` = `N alertas de red`. Excepciones por cliente como en las demás señales. Tags/equipo: los de la
fuente NETWORK.

### Manual ("Abrir ticket" en el drawer)

Mismas reglas de agrupación desde la alerta elegida, sin filtro anti-reinicio ni de recuperadas (decide una persona).
Toast: "Ticket creado · Cliente (N alertas)" o "Sumado al ticket #X". La respuesta trae `odooTicketId` y los ids de
ítems afectados, para que el padre actualice su array local (regla de reactividad).

### Automático

`MonitoringAutoTicketsCron.runNetwork` → `*/10 9-17 * * 1-5` (última corrida 17:50), con guard de corrida en vuelo.
Elegible por alerta: lo de hoy (señal con ticket automático, sin ticket, sin auto-ticket previo, entró después de
`auto_ticket_since`) **más**:
- **en curso** ahora, y
- **anti-reinicio:** su fila de `monitoring_item_first_seen` viene de una corrida anterior (`firstSeenAt` < inicio de
  esta corrida).

Excepción: las alertas recuperadas igual se **suman** (regla 1) si hay ticket en ventana, aunque no sean elegibles para
abrir uno. Lo que cae fuera de horario y sigue en curso a la mañana se tiquetea en las primeras corridas del día
(9:00 entra en first-seen, 9:10 tiquetea); lo que se recuperó solo durante la noche no.

Backups (7:30) y Vencimientos (8:00) no cambian.

### Ciclo de vida del vínculo alerta → ticket

`unifi_tickets` suma `closed_at timestamptz null`, `recovered_at timestamptz null` y `label varchar null` (nombres de UniFi para la nota de recuperado; no es inventario de InfraDoc) (migración a mano + entidad,
`migration:check` sin drift).

En cada corrida de Red (antes de tiquetear):
- **Cerrados en Odoo:** filas abiertas cuyo ticket Odoo da por cerrado (`OdooService.getClosedTicketIds`) →
  `closed_at = now`. Odoo no responde → no se marca nada.
- **Recuperados:** filas abiertas cuya alerta dejó de estar en curso y sin `recovered_at` → nota interna
  `Recuperado HH:MM — <título>` (una nota por ticket con todas las líneas) y `recovered_at = now`. Si la alerta vuelve a
  estar en curso con el ticket abierto → nota `Volvió a caer HH:MM — <título>` y `recovered_at = null`.
- **Limpieza:** filas cerradas cuya alerta ya no está activa → se borran (una caída meses después es alerta nueva).
  La historia queda en `odoo_ticket_log`.

Efecto:
- Solo una fila **abierta** da `odooTicketId` al ítem y sirve de destino para "se suma".
- Alerta activa con ticket cerrado → sin `odooTicketId` (cuenta en "Sin ticket"), pero con `closedTicketId`: el ítem
  muestra **"Ticket #X cerrado · sigue offline"** (el nº abre Odoo), como "Ticket cerrado · sigue en alarma" de PRTG.
  El automático **no** la reabre (la fila cerrada existe); "Abrir ticket" manual sí (reemplaza la fila).
- Ticket cerrado nunca recibe "Se suma" ni "Recuperado", aunque esté dentro de la ventana de 2 h.
- Ticket agrupado cerrado: cada alerta sigue su propio caso (recuperadas se limpian, en curso quedan marcadas).

Fuera de horario no corre nada de esto: las notas de recuperado de la noche se escriben a las 9:00.

### Admin: horarios de los tickets automáticos

Línea de solo lectura en la banda de Admin → Monitoreo (todas las tabs):
`Tickets automáticos · Backups diario 07:30 · Red cada 10 min L–V 9–18 · Vencimientos diario 08:00`, con la última
corrida de cada fuente (`monitoring_source_settings.last_synced_at`, ya existe). Los horarios salen de una constante del
backend que usan también los `@Cron`, expuesta por un endpoint de lectura de la config de Monitoreo.

## Casos

| Situación | Resultado |
|---|---|
| Cae el gateway: consola offline + 6 dispositivos | 1 ticket con 7 alertas; al volver, nota "Recuperado" |
| Cliente sin failover pierde internet 40 min | Ticket por consola offline; al volver, la racha WAN se suma como nota + "Recuperado" |
| WAN cae 4 min y vuelve | Sin ticket automático; visible 24 h en Monitoreo |
| Caída de WAN partida en dos rachas contiguas | 1 alerta, 1 ticket |
| 1 AP offline 3 min (reinicio) | Sin ticket automático |
| 1 switch offline 30 min | Ticket individual |
| Ticket abierto hace 1 h y cae otro AP | Nota "Se suma" en ese ticket |
| Ticket abierto hace 3 días y cae otro AP | Ticket nuevo |
| Técnico cierra el ticket en Odoo, el equipo sigue offline | "Ticket #X cerrado · sigue offline", no se reabre solo |
| Técnico cierra el ticket y el equipo ya había vuelto | Vínculo borrado; una caída futura es ticket nuevo |
| Caída a las 23:00 que sigue a las 9:00 | Ticket 9:10 |
| Señal de agrupación apagada | Un ticket por alerta (con filtros de en curso / anti-reinicio) |

## Impacto

- Backend: `integrations/unifi/unifi-wan-issues.ts` (unir rachas, en curso), `unifi` (alertas, tickets, entidad +
  migración, ciclo de vida), `monitoring` (cron, `MonitoringService` ticket de Red, registry, builder, endpoint de
  horarios). TDD en cada paso.
- Frontend: drawer de Monitoreo (respuesta con varios ítems + toast, indicador "recuperada"), banda de Admin → Monitoreo.
- Docs: CLAUDE.md (Monitoreo/Red y crons), página de Monitoreo en `frontend/src/assets/docs/`.
- Al terminar: proponer update a la cadena "Automatización de operaciones técnicas" (tickets de red casi en tiempo real
  y agrupados, antes diarios y uno por equipo).

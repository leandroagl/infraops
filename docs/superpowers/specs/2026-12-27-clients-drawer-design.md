# Clientes: lista corregida + drawer — Diseño

**Fecha:** 2026-12-27 · **Mockup:** `docs/mockups/clientes-v1.html` (versión B)

## Por qué

La lista se usa a diario, pero a principio de mes casi todos los clientes dan "Uso bajo" y los colores se contradicen.
El click lleva a un overview vacío; cuando hay una duda sobre un cliente, el equipo va a Odoo y lista sus tickets.

## Objetivo

Que la lista diga la verdad cualquier día del mes, y que un click muestre los tickets del cliente junto con lo que Odoo no
tiene: alertas de Monitoreo y mantenimientos del mes.

**No entra:** infraestructura del cliente (InfraDoc) · tendencias o informe mensual · acciones sobre tickets · cambiar el
formato en que se muestran las horas · la regla de colores del dashboard de la tele, que sigue con los umbrales viejos.

**Sería un fracaso si** el drawer omitiera tickets sin avisar, o si Odoo caído se viera como "sin tickets" o "sin abono".

## Lista

### Estado de horas: una sola regla para badge, barra, % y KPIs

`esperado = contratadas × día del mes / días del mes` (en un mes cerrado, 100 %).

| Estado | Condición (en este orden) | Color |
|---|---|---|
| Excedente | usadas > contratadas | `--warn` |
| Sin actividad | 0 h, del día 11 en adelante o mes cerrado | `--crit` |
| Normal | 0 h hasta el día 10 inclusive | `--ok` |
| Uso bajo | usadas < 60 % de lo esperado | `--accent` |
| Normal | el resto | `--ok` |

En un mes cerrado los cortes quedan iguales a los actuales (0 / 60 / 100 %).

**El formato no cambia:** Contratadas / Usadas / Disponibles + barra + %, en la fila y en el bloque "Horas del mes". Solo
cambian los colores. El bloque global usa la misma regla con los totales. Cambia también el pie de cada KPI (hoy dice "1–59%").

### Otros arreglos

- Odoo no responde: "Odoo no responde" en horas y en el bloque global, KPIs en "—". Sin contrato: "Sin abono de horas".
  Mes cerrado sin snapshot: "Sin datos de horas".
- Buscador de texto (`matchesSearch`), en lugar del menú "Filtrar por cliente".
- Los filtros se conservan al cambiar de mes.
- Columna **Atención**: críticos activos de Monitoreo y tareas del mes sin cerrar (`PENDING`, `IN_PROGRESS`); "Al día" si no
  hay nada. Mientras una fuente carga o si falla, no se muestra "Al día".

## Drawer

Click en la fila abre; ✕, Esc o click en la misma fila cierra; ↑ ↓ cambia de cliente. Con el drawer abierto, la lista oculta
Servicios y Atención. Secciones, en orden:

1. **Tickets abiertos:** nº, asunto, técnico, antigüedad y etapa, o "SLA vencido". Primero los vencidos.
2. **Cerrados del mes en curso:** nº, asunto, técnico, hace cuánto y horas cargadas. Se ven 4 y "Ver los N".
3. **Alertas activas** de Monitoreo, con `app-card-shell`.
4. **Mantenimientos del mes elegido:** tipo, técnico y estado, con hechos/total.

Sin pie ni botón general a Odoo. Los tickets abren Odoo en otra pestaña; una alerta abre Monitoreo y una tarea abre Mis tareas,
filtrados por el cliente (Mis tareas, en el mes elegido). Los tickets son siempre los actuales, aunque la lista esté en un mes anterior.

Cada sección falla por separado: con Odoo caído hay aviso y "Reintentar", y alertas y mantenimientos siguen visibles.

## Datos

- **Tickets:** endpoint nuevo `GET /clients/:clientId/odoo-tickets` → `{ open, closed, closedTotal }`. Lectura en vivo, sin
  guardar nada. JWT, todos los roles menos DISPLAY.
  - Busca por **`commercial_partner_id`**, no por `partner_id`: en la copia de prueba, 5102 de 7890 tickets (65 %) están a
    nombre de un contacto y no de la empresa.
  - Equipos: todos (**Soporte, Laboratorio**, Mantenimientos, Gestiones y los que se creen), sin configurar nada. Los de
    Mantenimientos se repiten con la sección Mantenimientos: aceptado por Leandro.
    Cada ticket que no es de Soporte lleva un chip con su equipo. Abierto = etapa no plegada; cerrado = `close_date` desde el 1° del mes en curso (hora argentina).
  - Horas = `total_hours_spent`. Vencido = `sla_deadline` anterior a ahora, en tickets abiertos.
  - Tope de 100 cerrados; si hay más, se dice cuántos.
  - Cliente sin `odooPartnerId`: "Cliente sin vincular a Odoo", no una lista vacía.
- **Alertas:** `MonitoringStore`, que ya comparte estado con Monitoreo. Entrar a Clientes dispara las mismas lecturas que
  entrar a Monitoreo (Backups primero desde lo guardado).
- **Mantenimientos:** un solo `GET /tasks?year&month` para toda la lista; alimenta Atención y el drawer. Sin las
  `EXPIRATION_CONTROL`, que ya se ven como ticket.
- **`?client=<id>`** en `/tasks` y `/monitoreo`, para llegar filtrado sin pisar los filtros guardados.
- Sin migraciones.

## Se elimina

`client-detail`, `client-overview`, `client-mantenimientos`, el menú del cliente en el sidenav y `SidenavContextService` si
queda sin uso. `/clients/:id` y sus hijas redirigen a `/clients`. La página de Mantenimientos mostraba el historial completo
de Servidores y Windows: ese historial queda en `/tasks`, mes por mes.

Se reescribe `frontend/src/assets/docs/32-clientes.md`, que describe pantallas que no existen.

## Enfoques

| Enfoque | Resultado |
|---|---|
| A: el click abre Odoo filtrado | Bastante menos trabajo, pero sin alertas ni mantenimientos |
| **B: drawer en la lista (elegido por Leandro)** | Tickets a un click, junto con lo que Odoo no muestra |
| C: overview completo | Desaconsejado: 11 mockups previos y nunca se construyó |

Si en un par de meses el drawer no se usa, se vuelve a A.

## Orden de trabajo

1. Lista: regla de horas, errores, buscador, filtros y Atención. Se puede entregar sola.
2. Endpoint de tickets.
3. Drawer y `?client=`.
4. Borrado de páginas viejas y manual.

## A verificar al implementar

- Que las consultas funcionen igual en el Odoo 20 de prueba.

## Decisiones confirmadas (Leandro, 2026-12-27)

- Nadie usa Overview ni Mantenimientos del cliente: se borran.
- Laboratorio (equipos enviados a reparar) tiene que estar en los tickets.
- El dashboard de la tele no cambia ahora; se alinea aparte.
- Sin botón "Ver todo en Odoo" ni "Ver ficha en Odoo".
- Los tickets de Mantenimientos se muestran, aunque se repitan con su sección.

## Cambios tras la prueba de Leandro (2026-12-27)

- El drawer ya no muestra las alertas de Monitoreo (demasiada información); quedan solo como "crít." en la columna Atención. Se quitó `/monitoreo?client=`.
- Cerrados del mes en curso, en lugar de los últimos 30 días.
- Llegar a Mis tareas desde el drawer nunca modifica los filtros guardados.
- Los cancelados ("Cancelled" y "No realizadas") no figuran entre los cerrados.
- El dashboard de la tele usa la misma regla de colores de horas que la lista.

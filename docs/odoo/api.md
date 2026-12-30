# Odoo — modelos y campos que usa InfraOps

Referencia verificada contra la instancia real de ONDRA (Odoo **19.0**, XML-RPC, `/xmlrpc/2/object`).
Verificado el 2026-11-27. Si algo no coincide, la fuente de verdad es Odoo: usar la herramienta de abajo.

## Cómo explorar (solo lectura)

```bash
cd backend
npm run odoo:explore -- fields helpdesk.ticket                      # campos: tipo, relación, selection
npm run odoo:explore -- count  helpdesk.ticket '[["user_id","=",false]]'
npm run odoo:explore -- sample helpdesk.ticket '[]' --limit 2 --fields name,stage_id,user_id
```

- Usa las credenciales de Admin → Integraciones (DB `infraops-db` corriendo y `INTEGRATIONS_ENCRYPT_KEY` en `backend/.env`).
- Solo genera `fields_get`, `search_count` y `search_read`. No puede escribir en Odoo.
- El dominio es JSON (`[["campo","operador",valor]]`). `sample` devuelve 3 registros por defecto, máximo 50.
- Antes de escribir un dominio nuevo en un service: probarlo acá con `count` y `sample`.

Código: `backend/src/scripts/odoo-explore*.ts`. Llamadas reales del backend: `odoo.service.ts`, `odoo-dashboard.service.ts`, vía `OdooSystemRpcService.callKw`.

## Convenciones de la API (vale para todos los modelos)

| Tipo de campo | Cómo llega en `search_read` | Cómo se escribe |
|---|---|---|
| `many2one` | `[id, "nombre"]` o `false` si está vacío | `id` (número) |
| `many2many` / `one2many` | array de ids | comandos ORM, ej. `[[6, 0, [ids]]]` |
| `datetime` | `"YYYY-MM-DD HH:MM:SS"` en **UTC**, o `false` | igual |
| `boolean`, `char`, etc. vacíos | `false` (no `null`) | — |

- Un campo vacío es `false`, también en dominios: `["user_id", "=", false]` = sin asignar.
- Siempre chequear `Array.isArray(campo)` antes de leer un many2one (`[id, nombre]` vs `false`).
- Las fechas son UTC: el código arma los rangos del día en UTC (`todayRange`, `firstOfMonth`).
- Los errores de Odoo llegan como traceback Python completo; el mensaje útil está en la última línea (`ValueError: ...`).

## Trampas conocidas

1. **`helpdesk.sla.status.status` no es filtrable de forma confiable.** `["status","=","ongoing"]` funciona,
   pero `"failed"` y `"reached"` fallan con `ValueError: Failed to cast True into a datetime`. Para
   cumplimiento de SLA se compara `deadline` con `reached_datetime` a mano (`computeSlaMetric`).
2. **Primera respuesta vs resolución:** Odoo no marca cuál es cuál. `classifySlaIds` lo infiere por la
   `sequence` del stage destino (`helpdesk.sla.stage_id`): la de menor secuencia es primera respuesta.
3. **Stages por nombre, y el nombre depende del equipo:** "Hecho", "En curso", "No realizadas" se buscan
   por nombre (config `stageInProgressName`/`stageNotDoneName`/`stageDoneName`), no por id. Un renombre en
   Odoo rompe la búsqueda. **Ojo:** esos nombres son los del equipo **Mantenimientos** (team 7). El equipo
   **Soporte técnico** (team 2) usa otros nombres — su stage resuelto se llama **"Solved"** (y el cancelado
   "Cancelled"), por eso el dashboard tiene su propia config `supportStageDoneName` (default `'Solved'`). El
   `OdooDashboardService` elige el nombre según el equipo que consulta (soporte→`supportStageDoneName`,
   fallback→`stageDoneName`), con la misma precedencia que `resolveTeamIds`.
4. **Stages plegados (`fold = true`)** se excluyen de los tickets abiertos.
5. **`rating.rating.res_id` es `many2one_reference`**, no un many2one común: se filtra por
   `res_model = 'helpdesk.ticket'` y `res_id`.
6. **`helpdesk.sla.status` por ticket:** un ticket tiene un registro por cada SLA aplicable. Para saber qué
   SLA vence, filtrar por `reached_datetime = false` y `deadline < ahora`.
7. **Rate limit de Odoo SaaS (HTTP 429):** ante ráfagas de requests Odoo responde una página HTML
   ("Rate limit exceeded") en vez de XML; la lib `xmlrpc` la intenta parsear y falla con
   `Unknown XML-RPC tag 'TITLE'`. Con ~15 llamadas paralelas ya aparece. Mitigación: `rpcCall` reintenta
   el 429 con backoff (1s/2s/4s) y `OdooSystemRpcService` limita a `MAX_CONCURRENT` (4) llamadas en vuelo
   y comparte una sola autenticación. Cualquier otra respuesta no-200 con HTML se reporta como
   `Odoo respondió HTTP <status>`.
8. **Agrupar: `formatted_read_group`, no `read_group`.** En Odoo 20 `read_group(..., {lazy: false})` falla
   (`unexpected keyword argument 'lazy'`) y sin `lazy` exige agregado explícito (`Aggregate method is mandatory`).
   Usar `formatted_read_group(domain, ['stage_id'], ['__count'])`: devuelve `{ stage_id: [id, nombre], __count,
   __extra_domain }`, igual que antes. Verificado en Odoo 19 (`ondra-32`) y en la prueba de Odoo 20
   (`ondra-test-20-1221`) el 2026-12-22: conteos iguales a `search_count` por etapa.

## Modelos

Solo los campos que usamos o que sirven para filtrar. El listado completo: `npm run odoo:explore -- fields <modelo>`.

### `helpdesk.ticket`

| Campo | Tipo | Notas |
|---|---|---|
| `name` | char | Asunto (requerido) |
| `team_id` | many2one → `helpdesk.team` | Equipo |
| `stage_id` | many2one → `helpdesk.stage` | Etapa |
| `user_id` | many2one → `res.users` | Asignado a (`false` = sin asignar) |
| `partner_id` | many2one → `res.partner` | Cliente: puede ser un **contacto**, no la empresa (65 % de los tickets) |
| `commercial_partner_id` | many2one → `res.partner` | Empresa del `partner_id`: usar este para buscar todos los tickets de un cliente |
| `total_hours_spent` | float | Horas cargadas en el ticket |
| `sla_deadline` | datetime | Próximo vencimiento de SLA |
| `sla_fail` / `sla_reached` | boolean | SLA fallido / alcanzado |
| `sla_status_ids` | one2many → `helpdesk.sla.status` | Estados de SLA del ticket. Para métricas se consulta directo `helpdesk.sla.status` |
| `create_date` / `write_date` | datetime | Creación / última modificación |
| `close_date` | datetime | Fecha de cierre real (mejor que `write_date` para "cerradas hoy") |
| `assign_date` | datetime | Primera asignación |
| `priority` | selection | `0` baja, `1` media, `2` alta, `3` urgente |
| `kanban_state` | selection | `normal`, `done`, `blocked` |
| `tag_ids` | many2many → `helpdesk.tag` | Tags |
| `ticket_ref` | char | Número visible (ej. `00031`) |
| `rating_ids` / `rating_avg` / `rating_last_value` | | Calificaciones |
| `active` | boolean | |

Ejemplo — tickets sin asignar de un equipo, fuera de etapas cerradas:
`[["team_id","in",[ID]],["user_id","=",false],["stage_id","not in",[IDS_CERRADOS]]]`

### `helpdesk.sla.status`

| Campo | Tipo | Notas |
|---|---|---|
| `ticket_id` | many2one → `helpdesk.ticket` | requerido |
| `sla_id` | many2one → `helpdesk.sla` | requerido |
| `sla_stage_id` | many2one → `helpdesk.stage` | Etapa objetivo |
| `deadline` | datetime | Vencimiento |
| `reached_datetime` | datetime | `false` si todavía no se cumplió |
| `exceeded_hours` | float | Horas laborales excedidas |
| `status` | selection | `failed` / `reached` / `ongoing` — ver trampa 1 |

Existe un `ticket_id.create_date` navegable en dominios: `["ticket_id.create_date",">=","2026-11-01 00:00:00"]`.

### `helpdesk.sla`

`name` (char), `team_id` (many2one, requerido), `stage_id` (many2one, etapa objetivo), `time` (float, horas),
`priority` (selection, requerido), `tag_ids` (many2many).

### `helpdesk.stage`

`name`, `sequence` (int), `fold` (boolean), `team_ids` (many2many → `helpdesk.team`, **plural**),
`template_id` (many2one → `mail.template`). Filtrar por equipo: `["team_ids","in",[ID]]`.

### `helpdesk.team`

`name`, `member_ids` (many2many → `res.users`), `use_sla` (boolean), `use_rating` (boolean).

Equipos reales en la instancia de ONDRA (verificado 2026-11-29): **2 = Soporte técnico**, **7 = Mantenimientos
y controles mensuales**, **4 = Laboratorio**, **9 = Gestiones**. El dashboard de soporte consulta el team 2
(`supportHelpdeskTeamId`), los mantenimientos usan el 7 (`helpdeskTeamId`).

### `helpdesk.tag`

`name` (char, requerido).

### `rating.rating`

| Campo | Tipo | Notas |
|---|---|---|
| `rating` | float | Valor numérico |
| `rating_text` | selection | `top` feliz, `ok` neutral, `ko` infeliz, `none` sin calificar |
| `consumed` | boolean | `true` = el cliente ya respondió |
| `res_model` / `res_id` | char / many2one_reference | Documento calificado (`helpdesk.ticket`) |
| `rated_partner_id` | many2one → `res.partner` | Operador calificado |
| `partner_id` | many2one → `res.partner` | Cliente |
| `feedback` | text | Comentario |
| `create_date` | datetime | Fecha de la calificación |

### `account.analytic.line` (timesheet)

`name` (char, requerido), `date` (date, requerido), `unit_amount` (float, horas), `employee_id` (many2one → `hr.employee`),
`task_id` (many2one → `project.task`), `project_id` (many2one → `project.project`), `so_line` (many2one → `sale.order.line`).

### `project.task`

`name`, `project_id`, `sale_line_id` (many2one → `sale.order.line`), `helpdesk_ticket_id` (many2one → `helpdesk.ticket`).

### `res.partner`

`name`, `vat` (char, identificación fiscal; se usa para matchear clientes), `is_company`, `parent_id`, `active`, `customer_rank`.

### `res.users`

`login` (se matchea con el email del usuario de InfraOps), `name`, `active`, `partner_id` (requerido).

### `hr.employee`

`name`, `user_id` (many2one → `res.users`). Necesario para cargar timesheets (`employee_id`).

### `sale.order` (suscripciones)

`partner_id`, `state` (`draft`, `sent`, `sale`, `cancel`), `subscription_state`
(`1_draft`, `2_renewal`, `3_progress`, `4_paused`, `5_renewed`, `6_churn`, `7_upsell`), `plan_id`, `recurring_monthly`.
Las horas de suscripción de `/clients` salen de las líneas de órdenes en `state` `sale`/`done` cuyo producto se llama
"Hora Única" u "Hora Única Garantia" (búsqueda por nombre de producto). Se excluyen las órdenes con
`subscription_state` churned o renovada; se conservan `3_progress` y las órdenes sin suscripción (`false`).

### `sale.order.line`

`order_id`, `product_id` (many2one → `product.product`), `product_uom_qty` (horas contratadas),
`qty_delivered` (horas consumidas), `qty_invoiced`.

## Decisiones verificadas

- **"Cerradas hoy" usa `close_date`**, no `write_date`: `close_date` queda fijo al cerrar, mientras que `write_date` se
  mueve con cualquier edición posterior (una calificación, un mensaje) y contaría tickets cerrados días atrás.
  Odoo setea `close_date` solo cuando el ticket entra a un stage **folded** (en Soporte: "Solved" y "Cancelled",
  ambos `fold = true`).
- **"Cerradas" del dashboard de Soporte = solo "Solved"** (stage resuelto), no incluye "Cancelled": el KPI filtra por
  `stage_id in doneStageIds` donde `doneStageIds` se arma con `supportStageDoneName` ('Solved'). "Cancelled" también
  es folded y tiene `close_date`, pero es una decisión de negocio no contarlo como cerrada.

## Pendientes

- Agregar ejemplos de `sample` anonimizados como fixtures para los specs.

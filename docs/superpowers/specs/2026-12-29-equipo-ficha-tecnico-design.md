# Equipo: ficha mensual del técnico (etapa 1)

**Fecha:** 2026-12-29 · **Estado:** aprobado por Leandro · **Branch:** `feature/team-monthly-sheet`
**Mockup:** `docs/mockups/ficha-tecnico-v1.html` (pantallas Ficha y Cierre)

## Por qué

La devolución mensual es presencial, técnico por técnico. Hoy no hay forma de saber qué documentación de InfraDoc quedó
sin completar ni por qué. Omar pidió ese indicador; Leandro lo amplió a una ficha del trabajo del ciclo.

## Qué responde

Evaluación global, sin nota, sin porcentajes y sin comparar técnicos:

1. ¿Había para documentar?
2. ¿Se documentó? Si no, ¿por qué?
3. ¿Cerró sus tareas?
4. ¿Quedó algo sin controlar?

**No es:** un ranking, un cálculo de categoría ni un bloqueo para cerrar tareas.

## Decidido por Leandro

- Ficha por técnico con selector. Ítem propio **Equipo** (`/equipo`) en el sidebar, junto a Clientes.
- La ven ADMIN, TL y COORDINATOR. Los técnicos no.
- Motivo opcional al cerrar. Si falta, la ficha muestra "Sin motivo cargado".
- Sin "¿Cuándo cerró?". Listas largas colapsables.
- Aparece todo el que tenga perfil técnico y tareas en el mes, sin mirar el rol.
- La tarea cuenta para el técnico asignado al cerrarla.
- "Había" sale de lo que faltaba al empezar; los meses anteriores no tienen ese dato.
- Etapa 1 solo con datos de InfraOps. SLA y horas de Odoo, en la etapa 2.

## Lo que apareció al revisar el código

1. **La ficha de InfraDoc se lee una sola vez, al abrir la tarea.** Si el técnico completa datos en InfraDoc y cierra sin
   reabrir el drawer, queda registrado como que no documentó. Hay que releerla al completar; si no, la devolución usaría
   datos injustos.
2. **El motivo de "No realizada" solo se manda a Odoo.** InfraOps no lo guarda: hay que empezar a guardarlo.
3. **Una tarea cerrada se puede reasignar por API** (la pantalla no lo permite). Se bloquea, así "asignado al cerrar" es
   siempre el técnico de la tarea.
4. **Ninguna pantalla marca una tarea como Escalada.** El dato daría siempre 0: sale del contexto de la etapa 1.

## Alternativas para saber qué faltaba al empezar

| Opción | A favor | En contra |
|---|---|---|
| **A. Al abrir la tarea (elegida)** | Reusa la ficha que ya se lee; sin carga extra a InfraDoc | No ve lo que se documentó antes de abrir la tarea |
| B. Al primer guardado | Más simple | Muchos guardan una sola vez, al final: "había" daría siempre lo mismo que "quedó" |
| C. Al generar el ciclo | Foto de principio de mes | Lee InfraDoc, Veeam y ESXi de todos los clientes de golpe, y hay que llevar al backend cuentas que hoy hace la pantalla |

A fue propuesta de Claude, aprobada con este documento.

## Datos

Una migración, tres columnas nullable en `tasks`:

| Columna | Tipo | Contenido |
|---|---|---|
| `doc_gap_start` | int | Faltantes al empezar. null = sin dato |
| `doc_gap_reason` | text | Motivo opcional al cerrar con faltantes |
| `not_done_reason` | text | Motivo de "No realizada", también el del cierre automático |

Solo guardan un número y texto del técnico, nunca valores de InfraDoc (regla 3).
`doc_gap_reason` y `not_done_reason` van con `select: false`: solo los devuelve la ficha, no `GET /tasks`.

## Captura en el drawer

**Al empezar.** Cuando la ficha termina de cargar en una tarea abierta, asignada y editable, el front manda
`PUT /tasks/:taskId/doc-start` con `{ type, docCheck }`. El backend cuenta con `docGapCountOf`.
La primera apertura fija el valor, aunque sea de otra persona, y mientras la tarea siga abierta solo puede subir: hay
faltantes que aparecen después, como las VMs que detecta el control ESXi. Si la ficha no
cargó entera (InfraDoc caído, redes sin leer, Veeam en modo manual) no manda nada. Un error no se le muestra al técnico.
Roles: ADMIN, TL, TECHNICIAN.

**Al completar.** Con el formulario ya válido:

1. Se relee la ficha del tipo de tarea, con el botón en "Revisando InfraDoc…". Se actualiza solo el control de
   documentación, sin tocar lo cargado en el formulario. Si la relectura falla, se usa la primera.
2. Si quedan faltantes, el popup de cierre suma el bloque "Quedan N datos sin documentar en InfraDoc", con el detalle por
   equipo, cuántos se completaron y el campo "¿Por qué quedó pendiente? (opcional)", de hasta 500 caracteres.
3. Botones: **Volver y completar** (cierra el popup, no pierde nada) y **Cerrar igual**. Sin faltantes, el popup queda como hoy.

El motivo viaja en `PATCH /tasks/:id/status` como `docGapReason`, junto con `DONE`. En `NOT_DONE` se guarda el `reason`
que ya se manda.

Aplica a los cinco tipos con ficha: servidores, routers, NAS, UPS y Veeam.

## Ficha

**Backend.** Módulo `team`, solo lectura, con roles ADMIN, TL y COORDINATOR:

- `GET /team/technicians?year=&month=` → id, nombre y avatar de quienes tienen tareas en ese mes.
- `GET /team/technicians/:id/sheet?year=&month=` → resumen, listas y contexto.

Las tareas del mes son las mismas que muestra `/tasks` para ese técnico y mes, salvo los vencimientos
abiertos de otros meses, que esa vista suma al mes en curso y la ficha no cuenta.

**Reglas**

- **Control con ficha:** tarea cerrada como DONE o ESCALATED con `doc_gap_count` no null.
- **Había:** `max(doc_gap_start, doc_gap_count) > 0`. El máximo cubre un equipo que apareció durante el mes.
- **Se documentó:** había y `doc_gap_count = 0`. **No se documentó:** `doc_gap_count > 0`.
- **Completó:** `max(inicio, final) − final`. Sin dato de inicio no se muestra.
- **Sin dato de inicio y nada pendiente al cerrar:** no se afirma que había ni que no había. Se cuenta aparte: "N controles sin
  dato de inicio".
- **Tipo con ficha cerrado sin `doc_gap_count`:** "N sin verificar" (InfraDoc no respondió). No cuenta en contra.
- **Cerró:** DONE + ESCALATED sobre el total. No realizadas y abiertas se informan al lado.
- **Sin controlar:** `notChecked` con su motivo, en Windows, hosts Windows y BMC.
- **Contexto:** tickets abiertos por desvíos confirmados. Solo informativo.

El detalle por equipo sale del `docCheck` del log. Las etiquetas de los campos usan las funciones que ya tiene cada ficha
del drawer, extraídas a `shared/`.

**Frontend.** Módulo `team` en `/equipo`, con guard por rol. Selector de mes (abre en el actual) y de técnico, resumen y
secciones colapsables en el orden del mockup; "Había y se documentó" arranca cerrada. Cards con `app-card-shell`. "Ver tarea"
usa el link que ya existe, `/tasks?client=&year=&month=`. El sidebar oculta el ítem a los técnicos.

**Estados:** mes sin tareas, técnico sin controles con ficha, cargando y error con reintento.

## Caso Leandro (ADMIN que hace mantenimientos)

Sin cambios de rol ni de permisos. Con la tarea a su nombre, aparece en la ficha como cualquiera. Para que un control le
cuente tiene que reasignarse la tarea antes de cerrarla. Lo que complete en InfraDoc en tareas de otro cuenta para el otro.

## Límites conocidos

- InfraDoc no dice quién completó cada dato: se atribuye al técnico de la tarea.
- Lo que se documente después de cerrar no cambia la ficha del mes.
- La ficha empieza en enero de 2027: los meses anteriores no se cuentan ni se pueden elegir en el selector.

## Salida a producción

El plazo es la **generación de enero**, no el deploy: hasta entonces no hay tareas del mes que abrir ni cerrar. La etapa 1
sale en el deploy de fin de mes (probada el 2026-12-29 en el server de develop), antes de generar enero. Así enero tiene todos los datos
desde la primera tarea.

## Pruebas

- **Backend:** `doc-start` (primera escritura gana, tarea cerrada, payload sin control), motivos guardados, reasignación de
  cerrada rechazada, reglas de la ficha caso por caso, 403 a TECHNICIAN y DISPLAY.
- **Frontend:** relectura al completar en los cinco tipos (éxito y falla), popup con y sin faltantes, volver sin perder
  datos, guard, sidebar por rol y estados de la ficha.
- `npm run migration:check` sin drift y prueba manual con un cliente real.

## Documentación

Página nueva "Equipo" en `/docs` para ADMIN, TL y COORDINATOR; ajustar `11-ejecutar-tarea.md` por el popup, `CLAUDE.md`, y
la sección 8 del checklist de deploy (Equipo va antes de generar enero).

## Etapa 2

SLA vencidos y horas en tickets, desde Odoo. Spec aparte.

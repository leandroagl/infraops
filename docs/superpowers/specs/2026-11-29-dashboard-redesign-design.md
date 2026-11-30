# Rediseño del Dashboard Operativo — Design Doc

**Fecha:** 2026-11-29
**Branch:** `feature/dashboard-redesign`
**Spec visual (manda):** `docs/mockups/dashboard-odoo-v2.html`

## Intención y por qué

El `/dashboard` actual funciona pero tiene dos problemas:

1. **Panel de Satisfacción confuso.** Dibuja una rueda/gauge circular que en 5/5 no
   cierra el anillo, y reparte las valoraciones en 1–5 estrellas — pero Odoo modela el
   rating como **3 caritas** (`rating_text`: top/ok/ko ≈ 5/3/1). Los valores 2 y 4
   prácticamente no existen, así que la escala de estrellas es engañosa.
2. **Estética "de IA" / desalineada.** El grid plano con costuras de 1px y los KPIs con
   franja de acento y números gigantes no siguen el patrón de casa (`.kpi-strip` +
   `.kpi-zone` de tasks/notificaciones/clientes).

Se toma como lenguaje visual el del repo de referencia `ondra-monitor/dashboardViewer-frontend`
(cards redondeadas UniFi-like), que comparte paleta y tipografías con InfraOps.

El dashboard vive en una **TV a pantalla completa**, siempre encendida.

## Objetivos

- Reskin card-based completo según `dashboard-odoo-v2.html`.
- Reemplazar el panel de satisfacción por **3 caritas Odoo** (😊 feliz / 😐 neutral /
  😞 infeliz) con **% de satisfacción = felices/total**, conteo y % por carita. Las 3
  visibles, la infeliz en rojo.
- Nueva card **"Abiertos por estado"**: total de abiertos grande + desglose por stage.
- KPI strip con 6 zonas: Creadas hoy · Creadas mes · Cerradas hoy · Cerradas mes ·
  Sin asignar · SLA Resolución.
- IDs de ticket en **chips** (sin asignar vencidas + vencidas por técnico).
- Reloj real `HH:MM:SS` en vivo; auto-refresh **cada 60s** sin parpadeo.

## No-objetivos / Anti-objetivos

- No comparación con mes anterior en satisfacción (se elimina `prevMonthAvg`).
- No mantener la escala de 1–5 estrellas ni el gauge circular.
- **No hardcodear nombres de stages de Odoo** para filtrar (rompe con un rename, regla
  de `docs/odoo/api.md`). El desglose por estado es dinámico.
- No introducir Ag-Grid ni librerías de charts: layout CSS como en los mockups.

## Restricciones

- Sin standalone components en Angular; solo Angular Material para interactivos.
- Sin `any` en TypeScript. TDD obligatorio (test antes de implementación).
- Reactividad: el refresh actualiza en el lugar (binding), no vacía la pantalla.

## Approaches considerados

- **(A) Solo frontend, colapsar 5→3 caritas en el template.** Descartado: deja el
  backend arrastrando el modelo de estrellas que Odoo no usa; el % y los conteos
  seguirían derivando de una distribución irreal.
- **(B elegido) Reestructurar backend por `rating_text` + reskin frontend.** El backend
  agrega las valoraciones en 3 buckets reales y expone conteos por stage dinámicos; el
  frontend consume contratos limpios. Es el modelo correcto de Odoo y simplifica el
  template.
- **(C) Grupos de stages activo/espera hardcodeados por nombre.** Descartado para el
  *filtrado*; se adopta una variante **cosmética**: el backend devuelve stages abiertos
  ordenados por `sequence`, y el frontend aplica una heurística de nombre
  (`/espera|wait/i`) solo para agrupar/colorear. Una mala clasificación es cosmética, no
  rompe datos.

## Contratos de datos (nuevos)

### Satisfacción (reemplaza avg/distribution/prevMonthAvg)

```typescript
satisfaction: {
  satisfactionPct: number | null;   // round(happy / total * 100); null si total 0
  total: number;
  faces: {
    happy:   { count: number; pct: number };   // rating >= 4
    neutral: { count: number; pct: number };    // rating 3
    unhappy: { count: number; pct: number };    // rating <= 2
  };
}
```

Se **elimina** la query `ratingsPrev` (mes anterior). `computeSatisfaction` bucketiza
`ratingsNowRaw` (ya existente) en 3; `pct` de cada carita = `round(count/total*100)`.

### Abiertos por estado (nuevo)

```typescript
openByStage: {
  total: number;                                       // suma de abiertos (no-done, no-folded)
  stages: Array<{ name: string; count: number }>;      // ordenado por sequence asc
}
```

Query: `read_group('helpdesk.ticket', domain=[team_id in teamIds, stage_id in openStageIds],
groupby=['stage_id'])` donde `openStageIds = allStages − done − folded` (ya se resuelven en
`resolveAllStageData`). Ojo con el nombre del campo de conteo en read_group (`__count`).
Orden por `sequence` usando `stageSequences`.

### KPIs mensuales (nuevo)

`OdooTicketStats` suma `createdThisMonth` y `closedThisMonth` (dos `search_count` sobre el
rango `monthStart..nextMonthStart`, análogos a createdToday/closedToday pero mensuales).

`DashboardStatsDto.kpi` pasa a:

```typescript
kpi: {
  createdToday: number;
  createdThisMonth: number;
  closedToday: number;
  closedThisMonth: number;
  unassigned: number;
  slaResolutionPct: number;
}
```

`DashboardStatsDto` suma el bloque `openByStage`. `slaFirstResponse`, `slaResolution`,
`unassignedOverdue`, `overdueByTechnician`, `refreshedAt` quedan igual.

## Frontend — qué decido

- **Reskin** trasladando `dashboard-odoo-v2.html` al componente: `.kpi-strip`/`.kpi-zone`
  con chrome de card, `.card`/`.card__hdr`/`.card__body`, `.badge` pill, `.id-chip`,
  caritas SVG stroke (`currentColor`), card "Abiertos por estado".
- **Grid 3×2** (6 cards iguales): Horas · Satisfacción · SLA / Abiertos-estado ·
  Sin-asignar-vencidas · Vencidas-por-técnico.
- **Reloj:** `updateClock()` cada 1s, formato `HH:MM:SS` (`toLocaleTimeString` es-AR con
  `second:'2-digit'`, `hour12:false`).
- **Refresh 60s sin parpadeo:** bajar polling 120s→60s. En error transitorio **mantener
  el último `stats`** (no `stats=null`) y mostrar indicador sutil de reconexión; solo
  mostrar estado vacío si nunca hubo datos. El topbar usa `refreshedAt` para "actualizado
  hace N min".
- **Modelos frontend** (`dashboard.models.ts`) espejan los DTOs nuevos.
- **Caritas:** % headline = `satisfactionPct`; 3 filas con cara + barra + conteo + %.
  Sin label de texto (el dibujo basta).
- **Abiertos por estado:** total grande (mono) + filas (punto color + nombre + barra +
  conteo). Agrupación activo/espera por heurística de nombre en el componente.
- **Vencidas por técnico:** mantener detalle de IDs como chips (`#id`), por tipo de SLA.

## Qué queda al builder

- Iconos SVG concretos de KPIs (stroke, 13px) — tomar los del mockup v2.
- Umbrales de color ya existentes (`getSlaColor`, `getHoursBarColor`, etc.) se reutilizan.
- Cap de chips por técnico: si el alto se desborda, limitar a N + "+N" (ya hay helpers
  `visibleTickets`/`hiddenTicketsCount` en el componente).
- Actualizar specs (backend `odoo-dashboard.service.spec.ts`, `dashboard.service.spec.ts`;
  frontend component/service specs) a los contratos nuevos.

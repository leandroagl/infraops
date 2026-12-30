# Resumen diario SLA — configuración en Admin (v2)

> Sigue a `2026-12-18-sla-daily-digest-design.md` (v1, en develop desde bf01ee8).
> Branch propuesto: `feature/sla-digest-admin` (desde `develop`).

## Intención

Que la feature **sea visible** en InfraOps (hoy solo existe en código y en una variable de entorno) y que cubra
**todas las ticketeras**: Soporte técnico, Mantenimientos y Laboratorio. La v1 usa el alcance del dashboard de la
tele (`helpdeskTeamId` + `supportHelpdeskTeamId`), que deja afuera a Laboratorio. Hora y días configurables.

## Objetivos / no objetivos

- **Sí:** pantalla en Admin con encendido/apagado, hora, días y equipos. Botón "Enviar ahora" **solo en desarrollo**.
- **No:** cambiar el alcance del dashboard de la tele (sigue con sus 2 equipos). Etapas configurables (siguen siendo
  "abiertas" = excluye hecho + plegadas de los equipos elegidos). Avisos durante el día, feriados, "vencen mañana".
- **Anti-objetivo:** que "Enviar ahora" pueda ejecutarse en producción, aunque sea llamando al endpoint a mano.

## Enfoques considerados

- **A. Multi-select de equipos de Odoo en Admin** (elegido). Default: Soporte técnico, Mantenimientos y Laboratorio.
  Un equipo nuevo o renombrado se ajusta sin deploy. Es como el resto de Admin, que configura equipos por id.
- **B. Los 3 equipos fijos por nombre en el código.** Más simple, pero un renombre en Odoo lo rompe sin aviso.
  Descartado.

## Diseño

### Backend

- **Tabla `sla_digest_settings`** (una sola fila): `enabled bool`, `send_time` (`HH:MM`, pasos de 30 min),
  `weekdays int[]` (ISO 1=lunes … 7=domingo, default `{1,2,3,4,5}`), `team_ids int[]`, `last_sent_on date null`,
  `updated_at`. La migración crea la fila con `enabled=true`, `09:00`, L-V y `team_ids` vacío.
  - **Equipos iniciales:** si `team_ids` está vacío al leer la config (primera vez), se resuelven por nombre contra
    `helpdesk.team` (Soporte técnico / Mantenimientos / Laboratorio) y se guardan. Si no aparece ninguno, queda
    vacío y la pantalla avisa "Elegí al menos un equipo". *(Decisión del builder: nombres exactos a confirmar con
    `npm run odoo:explore -- sample helpdesk.team`.)*
- **Alcance:** extraer de `OdooDashboardService.resolveTicketScope()` una variante que reciba `teamIds`
  (`resolveTicketScopeFor(teamIds)`). El dashboard la sigue llamando con sus equipos y el resumen con los de la
  config. Sin duplicar la lógica de etapas ni de SLA.
- **Disparo:** el `@Cron` pasa a `*/15 * * * *` (zona AR). Envía si: `enabled`, el día local está en `weekdays`,
  la hora local ≥ `send_time` y `last_sent_on` ≠ hoy (local). Antes de enviar, guarda `last_sent_on = hoy`, así una
  corrida lenta no se duplica. Si el backend se reinicia después de la hora, igual sale ese día.
  Sin equipos configurados → no envía y loguea un warn.
- **Se elimina `SLA_DIGEST_ENABLED`** (lo reemplaza el toggle). Quitarlo de `.env.example` y de la documentación.
- **Endpoints** (solo ADMIN, auditados con `AuditConfigChangeInterceptor` como las demás configs):
  - `GET /sla-digest/config` → config + `lastSentOn` + `sendNowAvailable` (bool).
  - `PATCH /sla-digest/config` → enabled, sendTime, weekdays, teamIds (validación: hora en pasos de 30, días 1–7).
  - `POST /sla-digest/send-now` → corre `sendDigests()` y devuelve `{ sent, failed, mailed }`. **Solo si
    `NODE_ENV === 'development'`** (si no, 403). Con esa condición, una variable faltante bloquea en vez de
    habilitar. No toca `last_sent_on`.
- Módulo: dónde vive (en `integrations/odoo/` junto al servicio o en un `sla-digest/` propio) lo decide el builder.

### Frontend

- Ítem nuevo **"Resumen SLA"** en Admin → Automatización (`/admin/resumen-sla`), con tooltip y patrón de
  `navGroups` en el layout de Admin.
- Formato único de Admin: header `dr-*` + banda resumen ("Último envío: …", estado) + una card `.dr-group`:
  - toggle encendido/apagado (guardado optimista, como los toggles inline)
  - hora (`mat-select`, cada 30 min) y días (chips L M X J V S D)
  - equipos: multi-select alimentado por `GET /odoo/helpdesk-teams`
  - "Guardar" para hora/días/equipos
- **"Enviar ahora"** visible solo si `!environment.production` **y** `sendNowAvailable`. Botón con spinner
  ("Enviando…") y toast `ok`/`warn`/`error` con los conteos.

### Tests (TDD)

- Backend: decisión de envío (día, hora, ya enviado hoy, apagado, sin equipos), `last_sent_on` se graba antes de
  enviar, send-now 403 fuera de development, el dominio usa los equipos de la config, el dashboard sigue con los suyos.
- Frontend: render de la card, guardado, botón oculto en producción / sin `sendNowAvailable`.

## Al terminar

- Actualizar CLAUDE.md (fila Odoo de Integraciones + Admin → Automatización), `frontend/src/assets/docs/05-notificaciones.md`
  (equipos incluidos, hora configurable) y, para ADMIN, la página de Admin del manual.
- No corresponde update al hilo de mail (es configuración de una feature ya reportada), salvo que el usuario quiera
  mencionar la suma de Laboratorio.

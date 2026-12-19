# Resumen diario de vencimientos SLA por técnico — diseño v1

> Documento de traspaso entre sesiones. Estado: **implementado en `feature/sla-daily-digest` (2026-12-19)**; entrega por chat + mail (ver Canal).
> Branch propuesto: `feature/sla-daily-digest` (crear desde `develop`).
> Próximo paso: invocar `superpowers:writing-plans` sobre este doc y arrancar con TDD.

## Intención

Que cada técnico arranque el día sabiendo **qué tickets de Odoo se le vencen hoy (con hora exacta) y cuáles ya
están vencidos**, sin tener que ir a buscarlos.

**Por qué en InfraOps y no en Odoo:** Odoo cobra por el código metido en las automatizaciones (acciones de
servidor). Si la lógica corre en InfraOps y solo escribe en Odoo por la API, como ya hace con los tickets,
Odoo no cobra nada.

## Decisiones tomadas (con el usuario)

| Tema | Decisión |
|---|---|
| Frecuencia | **Un único aviso diario a las 9:00** (arranque del horario laboral), lunes a viernes |
| Canal | **Chat directo de Odoo** entre el usuario de sistema y cada técnico (`discuss.channel` tipo `chat`, se crea si no existe) + **mail** a quien tiene la preferencia "por mail" (nota dirigida en su `res.partner`, que Odoo envía como mail). *Cambio respecto del diseño original (notificación): la notificación desaparece de la campana al abrirla y no aparece si la preferencia es mail; el chat siempre aparece y conserva el historial. Probado contra la base de prueba 2026-12-19.* |
| Remitente | El usuario de sistema de InfraOps en Odoo (ondrabot), no OdooBot |
| Configuración en Admin | **Deseable, pero no entra en v1.** La v1 es para probar con notificaciones |
| Avisos durante el día | Fuera de v1 |
| Dashboard personal por perfil | Idea a futuro, proyecto aparte. Reutiliza la misma consulta ("mis tickets con SLA ordenados por vencimiento") |

## Antecedente: script del técnico (probado, funciona)

Un técnico armó y probó `prueba.py`, un script **externo** que usa la API JSON-2 de Odoo 19
(`POST {URL}/json/2/{modelo}/{metodo}`, `Authorization: bearer <API_KEY>`). Se toma como **especificación validada**.
Lógica:

```python
ahora = utcnow()                                  # Odoo guarda datetimes en UTC naive "YYYY-MM-DD HH:MM:SS"
hoy   = (ahora - 3h) a las 00:00                  # día local AR (UTC-3, sin horario de verano)
fin   = hoy + 1 día + 3h                          # medianoche local expresada en UTC

domain = [
  ["stage_id.name", "in", ["En progreso"]],       # ← a cambiar, ver abajo
  ["user_id", "!=", False],
  ["sla_deadline", "!=", False],
  ["sla_deadline", "<", fin],
]
helpdesk.ticket.search_read(domain, fields=["display_name","user_id","sla_deadline"], order="sla_deadline")

# agrupa por user_id → { vencidos: sla_deadline < ahora, hoy: el resto }
# fila: <li><a href="{URL}/mail/view?model=helpdesk.ticket&res_id={id}">{display_name escapado}</a> - venció el dd/mm/yyyy HH:MM | vence a las HH:MM</li>
# máximo 20 filas por bloque + "Y N más."

# por cada usuario: res.users.read(partner_id) y
res.partner.message_post(ids=[partner], author_id=<partner OdooBot>, subject=..., body=<html>,
    body_is_html=True, partner_ids=[partner], message_type="comment", subtype_xmlid="mail.mt_note")
# contexto: {"lang": "es_AR", "mail_notify_author_mention": True}   ← para que llegue aunque el destinatario sea el autor
```

### Qué cambia respecto del script

1. **Etapas:** el script filtra por nombre `["En progreso"]` y deja afuera, por ejemplo, un ticket en "Nuevo" con el
   SLA de 1ª respuesta corriendo. **Usar el criterio de "abiertos" del dashboard de la tele:** excluir las etapas
   hecho + plegadas por id (`excludedFromOpen` en `odoo-dashboard.service.ts` ~l.83, vía `resolveAllStageData`).
2. **Equipos:** el script usa todos los equipos (`EQUIPOS = []`). Usar los mismos que el dashboard
   (`resolveTeamIds(cfg)` en `odoo-dashboard.service.ts`).
3. **Un solo mensaje por persona** con dos bloques (Vencidos / Vencen hoy), no dos mensajes.
4. **Autor ondrabot:** `systemRpc` ya se autentica como el usuario de sistema, así que `message_post` sin `author_id`
   queda a su nombre. Confirmarlo en la implementación.
5. **Hora local:** formatear en `America/Argentina/Buenos_Aires` (equivale a UTC-3 fijo). El parseo de
   `sla_deadline` como UTC ya existe: `odoo-dashboard.service.ts` ~l.162 (`replace(' ', 'T') + 'Z'`).
6. **Sin tickets → no se manda nada** a esa persona.
7. **Fila:** además del `display_name`, mostrar el tipo de SLA (1ª respuesta / resolución) **si sale sin costo**.
   El dashboard ya clasifica las políticas (`classifySlaIds`). Si complica, queda para v2.

## Diseño v1

- **Cron** a las 09:00 de lunes a viernes, zona `America/Argentina/Buenos_Aires` (`@Cron('0 9 * * 1-5', { timeZone })`).
  Seguir el patrón de los crons existentes (vencimientos 8:00, monitoreo 7:30/8:00).
- **Servicio nuevo** en el backend, por ejemplo `SlaDigestService` dentro de `integrations/odoo/`. Si al leer los módulos
  queda más natural en `notifications/`, ponerlo ahí. Responsabilidades:
  1. Obtener equipos y etapas abiertas (reutilizar o extraer de `OdooDashboardService`, **sin duplicar** la lógica de etapas).
  2. Buscar los tickets con el dominio corregido.
  3. Agrupar por `user_id` y armar el HTML (función pura, fácil de testear).
  4. Resolver el `partner_id` de cada usuario y hacer `message_post` en su `res.partner`.
- **Errores:** si falla un técnico, loguear y seguir con el resto. Si falla la consulta inicial, loguear y salir. No reintenta.
- **Sin tablas nuevas:** al ser un solo aviso diario no hace falta registrar lo ya avisado.
- **Apagado de emergencia en v1:** a decidir en el plan. Sin UI de Admin, la opción mínima es una variable de entorno
  (`SLA_DIGEST_ENABLED`). Confirmarlo con el usuario.
- **TDD obligatorio** (Jest), mockeando `systemRpc.callKw` como en `odoo.service.spec.ts` y `odoo-dashboard.service.spec.ts`.
  Casos mínimos:
  - El dominio incluye equipos, etapas abiertas, `user_id != false`, `sla_deadline != false` y `< fin del día local`.
  - Separa vencidos y hoy según la hora actual (usar fake timers).
  - Un `message_post` por técnico, con `partner_ids` = su partner.
  - Sin tickets → ninguna llamada a `message_post`.
  - Corte en 20 filas + "Y N más.".
  - Escape HTML del `display_name`.
  - Hora formateada en local AR.
  - Si falla un técnico, los demás igual reciben su aviso.

## Fuera de v1 (backlog)

- **Configuración en Admin → Automatización** (on/off, hora, días, equipos, etapas). Seguir el formato único de Admin
  del CLAUDE.md.
- **Avisos durante el día** (por ejemplo, X horas antes del vencimiento). Ahí sí hará falta registrar lo ya avisado,
  con el patrón de `expiration_tickets`.
- **Bloque "Vencen mañana".**
- **Dashboard personal por perfil** con la misma info, y quizás más.
- **Feriados.**

## Al terminar

- Proponer actualizar `CLAUDE.md` (mencionar el cron en la sección de notificaciones o integraciones Odoo) y
  `docs/manual-usuario.md` (qué recibe el técnico y a qué hora).
- Es un flujo que antes era manual (cada técnico revisaba sus SLA en Odoo), así que corresponde proponer un update
  al hilo de mail "Automatización de operaciones técnicas — seguimiento".

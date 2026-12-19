# Resumen diario de vencimientos SLA — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lunes a viernes a las 9:00, cada técnico recibe una notificación de Odoo con sus tickets SLA vencidos y los que vencen hoy.

**Architecture:** Un servicio `SlaDigestService` en `backend/src/integrations/odoo/` con su `@Cron`. Toma equipos, etapas abiertas y políticas SLA de un método público nuevo de `OdooDashboardService` (refactor, sin duplicar), busca los tickets con `OdooSystemRpcService.callKw`, arma el HTML con funciones puras (`sla-digest.format.ts`) y hace un `message_post` por técnico en su `res.partner`. Sin tablas nuevas.

**Tech Stack:** NestJS · `@nestjs/schedule` · Odoo 19 XML-RPC (`execute_kw` vía `OdooSystemRpcService`) · Jest

**Spec:** `docs/superpowers/specs/2026-12-18-sla-daily-digest-design.md`

## Global Constraints

- Cron: `@Cron('0 9 * * 1-5', { timeZone: 'America/Argentina/Buenos_Aires' })`.
- Hora local AR = UTC-3 fijo (sin horario de verano), mismo criterio que `todayRange()` del dashboard.
- Odoo guarda datetimes como UTC naive `"YYYY-MM-DD HH:MM:SS"`; parseo = `replace(' ', 'T') + 'Z'`.
- "Abiertos" = `stage_id not in (etapas hecho ∪ plegadas)`; equipos = `resolveTeamIds(cfg)`. Mismo criterio que el dashboard de la tele.
- Un solo mensaje por técnico, con dos bloques (Vencidos / Vencen hoy). Si no tiene tickets, no se le manda nada.
- Máximo 20 filas por bloque y después `Y N más.`.
- `display_name` escapado como HTML.
- Link de cada fila: `{cfg.url}/mail/view?model=helpdesk.ticket&res_id={id}`.
- `message_post` en `res.partner` con `partner_ids: [partner]`, `message_type: 'comment'`, `subtype_xmlid: 'mail.mt_note'`, `body_is_html: true`, `context: { lang: 'es_AR', mail_notify_author_mention: true }`, **sin `author_id`**: queda a nombre del usuario de sistema (ondrabot).
- Errores: si falla un técnico, se loguea y se sigue con el resto. Si falla la consulta inicial, se loguea y se sale. Sin reintentos. El cron nunca lanza.
- Apagado de emergencia: variable de entorno `SLA_DIGEST_ENABLED`. **Encendido por defecto**: solo se apaga si vale `'false'` (decisión del usuario: dev apunta a un Odoo de prueba). Se reemplaza por el toggle de Admin en el paso siguiente.
- Código en inglés; commits y textos de usuario en español. TDD obligatorio.

## Review Focus

1. **Ticket que vence exactamente ahora** (`deadline == now`): va a "Vencen hoy", no a vencidos (vencido = `deadline < now`). Se testea en Task 2.
2. **Corrida cerca de la medianoche UTC** (ej. 23:30 AR = 02:30 UTC del día siguiente): el fin del día se calcula sobre la fecha local, no la UTC. Se testea en Task 2 (`slaDayWindow`).
3. **Técnico cuyo partner no se puede resolver** (`res.users.read` no lo devuelve): se saltea con un warning y los demás reciben su aviso. Se testea en Task 3.
4. **Falla la consulta de tipo de SLA** (`helpdesk.sla.status`): el resumen sale igual, sin etiqueta de tipo. Se testea en Task 3.
5. **Odoo sin equipo configurado** (`resolveTeamIds` lanza): `runDaily` loguea y termina sin lanzar. Se testea en Task 3.

---

### Task 1: Extraer el alcance de tickets de `OdooDashboardService`

**Files:**
- Modify: `backend/src/integrations/odoo/odoo-dashboard.service.ts` (inicio de `getTicketStats`, ~l.66-84)
- Test: `backend/src/integrations/odoo/odoo-dashboard.service.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface OdooTicketScope {
    teamIds: number[];
    doneStageIds: number[];
    excludedFromOpen: number[];          // hecho ∪ plegadas, sin duplicados
    stageSequences: Map<number, number>;
    firstResponseSlaIds: number[];
    resolutionSlaIds: number[];
  }
  // OdooDashboardService
  async resolveTicketScope(): Promise<OdooTicketScope>
  ```
  Lee la config, `resolveTeamIds`, elige `doneStageName` con la misma precedencia actual y ejecuta en paralelo `resolveAllStageData` + `resolveSlaPoliciesSafe` + `classifySlaIds`. Si no hay equipo configurado, sigue lanzando `ServiceUnavailableException`.

- [ ] **Step 1: Test que falla.** En el spec del dashboard, `describe('resolveTicketScope')` con el `baseMockDispatch` y `baseCfg` actuales:
  ```ts
  it('devuelve equipos, etapas excluidas y SLA clasificadas', async () => {
    const scope = await svc.resolveTicketScope();
    expect(scope.teamIds).toEqual([7]);
    expect(scope.doneStageIds).toEqual([100]);
    expect(scope.excludedFromOpen.sort()).toEqual([100, 200]);
    expect(scope.firstResponseSlaIds).toEqual([11]);
    expect(scope.resolutionSlaIds).toEqual([22]);
  });
  it('usa el equipo de Soporte y su etapa hecho si está configurado', async () => {
    // cfg con supportHelpdeskTeamId: 9; helpdesk.stage con { id: 101, name: 'Solved', ... }
    expect(scope.teamIds).toEqual([9]);
    expect(scope.doneStageIds).toEqual([101]);
  });
  it('lanza ServiceUnavailableException sin equipo configurado', ...);
  ```
- [ ] **Step 2: Correr y ver que falla.** `cd backend && npx jest src/integrations/odoo/odoo-dashboard.service.spec.ts -t resolveTicketScope` → FAIL (`resolveTicketScope is not a function`).
- [ ] **Step 3: Implementar `resolveTicketScope()`** y hacer que `getTicketStats` lo use al principio (reemplaza las líneas de cfg/teamIds/doneStageName/round 1/classify/excludedFromOpen). `openStageIds` sigue calculándose en `getTicketStats` a partir de `scope.stageSequences`.
- [ ] **Step 4: Correr el spec completo del dashboard.** `npx jest src/integrations/odoo/odoo-dashboard.service.spec.ts` → PASS (los tests viejos garantizan que el refactor no cambia nada).
- [ ] **Step 5: Commit.** `git commit -m "refactor(odoo): extraer resolveTicketScope del dashboard"`

---

### Task 2: Funciones puras del resumen

**Files:**
- Create: `backend/src/integrations/odoo/sla-digest.format.ts`
- Test: `backend/src/integrations/odoo/sla-digest.format.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SlaKind = 'FIRST_RESPONSE' | 'RESOLUTION';
  export interface DigestTicket { id: number; name: string; userId: number; deadline: Date; slaKind: SlaKind | null; }
  export interface UserDigest { userId: number; overdue: DigestTicket[]; dueToday: DigestTicket[]; }
  export const DIGEST_MAX_ROWS = 20;
  export const DIGEST_SUBJECT = 'Tus vencimientos SLA de hoy';

  /** nowStr = now en formato Odoo; endStr = medianoche local AR del día siguiente, en formato Odoo (UTC). */
  export function slaDayWindow(now: Date): { nowStr: string; endStr: string };
  export function parseOdooDatetime(s: string): Date;            // replace(' ', 'T') + 'Z'
  export function formatLocalDateTime(d: Date): string;          // 'dd/mm/yyyy HH:MM' en UTC-3
  export function formatLocalTime(d: Date): string;              // 'HH:MM' en UTC-3
  export function groupDigests(tickets: DigestTicket[], now: Date): UserDigest[]; // respeta el orden recibido; sin usuarios vacíos
  export function buildDigestHtml(digest: UserDigest, odooUrl: string): string;
  ```
- HTML (copy fijado): por bloque no vacío `<p><b>Vencidos (N)</b></p><ul>…</ul>` y `<p><b>Vencen hoy (N)</b></p><ul>…</ul>`, en ese orden (un bloque vacío no se muestra). La fila es `<li><a href="{url}/mail/view?model=helpdesk.ticket&res_id={id}">{name escapado}</a>{tipo} - venció el {dd/mm/yyyy HH:MM}</li>` para los vencidos y `… - vence a las {HH:MM}</li>` para los de hoy. `{tipo}` es ` · 1ª respuesta`, ` · resolución` o nada si es `null`. Si un bloque tiene más de 20 filas, después del `</ul>` va `<p>Y {N} más.</p>`. El escape cubre `& < > " '`.

- [ ] **Step 1: Tests que fallan.**
  ```ts
  // slaDayWindow
  expect(slaDayWindow(new Date('2026-12-21T12:00:00Z'))).toEqual({ nowStr: '2026-12-21 12:00:00', endStr: '2026-12-22 03:00:00' });
  // 23:30 AR del 21 = 02:30 UTC del 22 → el día local sigue siendo el 21
  expect(slaDayWindow(new Date('2026-12-22T02:30:00Z')).endStr).toBe('2026-12-22 03:00:00');
  // formato local
  expect(formatLocalDateTime(new Date('2026-12-20T13:05:00Z'))).toBe('20/12/2026 10:05');
  expect(formatLocalTime(new Date('2026-12-21T20:30:00Z'))).toBe('17:30');
  // groupDigests: vencido = deadline < now; deadline == now → dueToday
  // dos usuarios → dos UserDigest, cada uno con sus tickets en el orden recibido
  // buildDigestHtml
  //   - name '<b>A&B</b>' → '&lt;b&gt;A&amp;B&lt;/b&gt;'
  //   - link exacto 'https://o.test/mail/view?model=helpdesk.ticket&res_id=42'
  //   - ' · 1ª respuesta' / ' · resolución' / sin etiqueta si null
  //   - 25 vencidos → 20 <li> en el bloque + '<p>Y 5 más.</p>'
  //   - solo tickets de hoy → no aparece 'Vencidos'
  ```
- [ ] **Step 2: Correr y ver que falla.** `npx jest src/integrations/odoo/sla-digest.format.spec.ts` → FAIL (no existe el módulo).
- [ ] **Step 3: Implementar** las funciones en `sla-digest.format.ts`. El formato local se hace restando 3 h y con `getUTC*` + `padStart`, como `todayRange()`, sin `Intl` (salida determinística en cualquier TZ del proceso).
- [ ] **Step 4: Correr.** Mismo comando → PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(odoo): formato del resumen diario de vencimientos SLA"`

---

### Task 3: `SlaDigestService` + cron

**Files:**
- Create: `backend/src/integrations/odoo/sla-digest.service.ts`
- Test: `backend/src/integrations/odoo/sla-digest.service.spec.ts`
- Modify: `backend/src/integrations/odoo/odoo-integration.module.ts` (sumar `SlaDigestService` a `providers`)
- Modify: `backend/.env.example` (agregar `SLA_DIGEST_ENABLED=true` con un comentario de una línea: `false` apaga el resumen)

**Interfaces:**
- Consumes: `OdooDashboardService.resolveTicketScope()` (Task 1); todo `sla-digest.format.ts` (Task 2); `OdooSystemRpcService.callKw`; `IntegrationConfigService.getOdooConfigDecrypted()` (para `url`).
- Produces:
  ```ts
  @Injectable() export class SlaDigestService {
    @Cron('0 9 * * 1-5', { timeZone: 'America/Argentina/Buenos_Aires' })
    async runDaily(): Promise<void>;   // si SLA_DIGEST_ENABLED === 'false' → return; si no, sendDigests() en try/catch con logger.error; nunca lanza
    async sendDigests(now?: Date): Promise<{ sent: number; failed: number }>;
  }
  ```
- Flujo de `sendDigests` (llamadas RPC exactas):
  1. `scope = resolveTicketScope()`; `{ nowStr, endStr } = slaDayWindow(now)`.
  2. `helpdesk.ticket` `search_read` con dominio
     `[['team_id','in',teamIds],['stage_id','not in',excludedFromOpen],['user_id','!=',false],['sla_deadline','!=',false],['sla_deadline','<',endStr]]`
     y kwargs `{ fields: ['id','display_name','user_id','sla_deadline'], order: 'sla_deadline asc' }`. Si devuelve `[]` → `{ sent: 0, failed: 0 }` sin más llamadas.
  3. Tipo de SLA (solo si hay ids de SLA): `helpdesk.sla.status` `search_read`
     `[['ticket_id','in',ticketIds],['reached_datetime','=',false],['sla_id','in',[...fr, ...res]]]`, `{ fields: ['ticket_id','sla_id','deadline'] }`.
     El `slaKind` de un ticket sale del status cuyo `deadline === ticket.sla_deadline`. Si esta llamada falla → `logger.warn` y todos con `slaKind: null`.
  4. `res.users` `read` `[[...userIds]]`, `{ fields: ['partner_id'] }` en una sola llamada.
  5. Por cada `UserDigest`: si no tiene partner → `logger.warn` + `failed++`. Si no, `res.partner` `message_post` `[[partnerId]]` con los kwargs de Global Constraints (`subject: DIGEST_SUBJECT`, `body: buildDigestHtml(...)`), en try/catch: un error → `logger.error` + `failed++` y se sigue.
  6. `logger.log('Resumen SLA: {sent} enviados, {failed} con error')`.
  - Los errores de los pasos 1, 2 y 4 se propagan a `runDaily`, que los loguea.

- [ ] **Step 1: Tests que fallan.** Mockear `callKw` con un dispatch por modelo y método (patrón de `odoo-dashboard.service.spec.ts`), `resolveTicketScope` y la config; usar `now` fijo `new Date('2026-12-21T12:00:00Z')`.
  ```ts
  it('consulta tickets con equipos, etapas abiertas, usuario, SLA y fin del día local')
    // dominio exacto del paso 2 con endStr '2026-12-22 03:00:00'
  it('un message_post por técnico en su res.partner, con partner_ids y kwargs fijos')
    // 2 técnicos (uid 5 → partner 50, uid 6 → partner 60) → 2 llamadas: args [[50]] y [[60]], kwargs.partner_ids [50]/[60],
    // body_is_html true, subtype_xmlid 'mail.mt_note', context.mail_notify_author_mention true, sin author_id
  it('sin tickets no lee usuarios ni postea')
  it('si falla el post de un técnico, el otro igual recibe el suyo')   // → { sent: 1, failed: 1 }
  it('técnico sin partner se saltea y los demás reciben')              // Review Focus 3
  it('si falla helpdesk.sla.status, envía igual sin etiqueta de tipo') // Review Focus 4: el body no contiene '·'
  it('etiqueta 1ª respuesta según el status con el mismo deadline')
  it('runDaily no hace nada si SLA_DIGEST_ENABLED es "false"')       // callKw y resolveTicketScope no se llaman
  it('runDaily envía si SLA_DIGEST_ENABLED no está definida')        // encendido por defecto
  it('runDaily no lanza si resolveTicketScope falla')                  // Review Focus 5
  ```
  En los tests de `runDaily`, guardar y restaurar `process.env.SLA_DIGEST_ENABLED` en `beforeEach`/`afterEach`.
- [ ] **Step 2: Correr y ver que falla.** `npx jest src/integrations/odoo/sla-digest.service.spec.ts` → FAIL (no existe el módulo).
- [ ] **Step 3: Implementar** `sla-digest.service.ts`, registrarlo en `OdooIntegrationModule.providers` y sumar la variable a `.env.example`.
- [ ] **Step 4: Correr el spec y todo `integrations/odoo`.** `npx jest src/integrations/odoo` → PASS. Después `npx tsc --noEmit -p tsconfig.json` → sin errores.
- [ ] **Step 5: Commit.** `git commit -m "feat(odoo): resumen diario de vencimientos SLA por técnico (cron 9:00)"`

---

### Task 4: Prueba manual contra el Odoo de prueba

- [ ] **Step 1:** Contra el Odoo de prueba de dev, disparar `sendDigests()` una vez (por ejemplo, con un script `ts-node` temporal en el scratchpad que levante el contexto de Nest y llame al servicio; no se commitea).
- [ ] **Step 2:** Verificar en Odoo que la notificación aparece a nombre de ondrabot (no OdooBot), con los links funcionando y la hora local correcta. Si `message_post` vía XML-RPC devuelve un error de serialización del resultado, ajustar (el resultado no se usa).

### Task 5: Docs (proponer, con confirmación del usuario)

- [ ] `CLAUDE.md`: una línea en "Integraciones externas" o en la fila de Odoo sobre el cron 9:00 L-V y `SLA_DIGEST_ENABLED`.
- [ ] Manual: `frontend/src/assets/docs/41-tickets-odoo.md`, con qué recibe el técnico y a qué hora (`docs/manual-usuario.md` es solo índice).
- [ ] `docs/seguimiento-automatizacion.md`: update para el hilo de mail (Proceso / Antes vs Ahora / Herramienta / Métrica, sin inventar números / Estado).
- [ ] Commit: `docs: resumen diario de vencimientos SLA`

# Reglas de desvío — catálogo · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar el rule builder de Admin → Reglas de desvío por un catálogo de señales (toggle + umbral inline, tags por tipo, textos por señal, excepciones por cliente), con tickets siempre al equipo de Soporte.

**Architecture:** El registry de señales en código es la fuente del catálogo (suma operador fijo, frase y umbral default). `deviation_rules` guarda solo la config editable por señal (upsert lazy); `deviation_type_settings` los tags por tipo; `deviation_rule_client_overrides` las excepciones. `DeviationRulesService.getEffectiveRules(taskType, clientId)` combina todo y lo consume el evaluator. El frontend reemplaza tabla + dialog por un componente catálogo con autosave.

**Tech Stack:** NestJS · TypeORM · PostgreSQL · Jest · Angular 19 (NgModules) · Angular Material · Karma/Jasmine

**Spec:** `docs/superpowers/specs/2026-12-06-deviation-rules-catalog-design.md` · **Mockup:** `docs/mockups/deviation-rules-v2.html`

## Global Constraints

- Código en inglés; commits y docs en español; cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TDD: test primero, verlo fallar, implementar.
- Endpoints de `/deviation-rules` solo `ADMIN`, salvo `GET /deviation-rules/signals` que queda como está (lo usa el task drawer).
- Equipo del ticket: siempre `odoo_config.support_helpdesk_team_id`, leído al confirmar.
- Defaults de texto: título `[{tipo}] {cliente}: {señal} ({valor})`; descripción `Durante el control de {tipo} se detectó un desvío.`
- Variables de texto: `{cliente}`, `{tipo}`, `{señal}`, `{valor}`, `{umbral}`.
- `maxUsedSpacePct`: operador `gte`, default 90 (replica prod).
- Angular: sin standalone, solo Material (`appearance="outline"`, sin altura custom en form fields), sin `::ng-deep`, tokens de `tokens.scss`; estado local actualizado con la respuesta, sin recargar.
- Backend test: `cd backend && npx jest <path>` · Frontend test: `cd frontend && npx ng test --watch=false --include=<path>`.

## Review Focus

1. **Cliente con excepción "no aplicar" y regla global apagada** → no dispara (la excepción no prende lo que está apagado globalmente). Test en Task 2.
2. **Señal habilitada sin fila en DB nunca existe** (default apagada) pero una excepción para un cliente existe → no dispara. Test en Task 2.
3. **Umbral vacío / no numérico en el input inline** → no se envía PUT, se revierte el valor. Test en Task 6.
4. **Confirmar con `supportHelpdeskTeamId` null** → 400 con mensaje claro, el desvío sigue PENDING. Test en Task 4.
5. **Agregar dos excepciones para el mismo cliente y señal** → 409; el select del frontend excluye clientes ya usados. Tests en Task 3 y Task 7.

---

### Task 1: Registry con operador fijo, frase y umbral default

**Files:**
- Modify: `backend/src/maintenance-logs/deviation-signals/deviation-signal.interface.ts`
- Modify: `backend/src/maintenance-logs/deviation-signals/deviation-signals.registry.ts`
- Test: `backend/src/maintenance-logs/deviation-signals/deviation-signals.registry.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  interface DeviationSignal<TPayload> {
    key: string; label: string; valueType: 'number' | 'boolean';
    operator?: DeviationOperator;                 // obligatorio si number
    phrase?: { before: string; after: string };   // obligatorio si number
    defaultThreshold?: number;                    // obligatorio si number
    compute: (payload: TPayload) => number | boolean | null;
  }
  ```
  Se mantienen `getDeviationSignals(taskType)` y se agrega `getDeviationTaskTypes(): TaskType[]` (tipos con al menos una señal, en el orden del registry).

- [ ] **Step 1: Tests que fallan**
  - `toda señal numérica define operator, phrase y defaultThreshold` (recorre todos los tipos).
  - `ninguna señal booleana define operator ni defaultThreshold`.
  - `maxUsedSpacePct usa gte con default 90`.
  - `getDeviationTaskTypes devuelve [QNAP_MAINTENANCE, VEEAM_BACKUP, WINDOWS_DOMAIN_MAINTENANCE, UPS_CONTROL, AV_CONTROL]`.
- [ ] **Step 2:** `npx jest src/maintenance-logs/deviation-signals/deviation-signals.registry.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** con estos valores:

  | key | operator | before | after | default |
  |---|---|---|---|---|
  | `maxUsedSpacePct` | `gte` | `Espacio usado llega a` | `% o más` | 90 |
  | `maxLicenseUsagePct` | `gt` | `Uso de licencias supera` | `%` | 95 |
  | `minLicenseUsagePct` | `lt` | `Uso de licencias menor a` | `%` | 50 |
  | `totalOfflineDevices` | `gt` | `Más de` | `equipos sin reportar a la consola` | 3 |
  | `totalOutdatedDevices` | `gt` | `Más de` | `equipos con bases desactualizadas` | 0 |

- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(deviation-rules): operador fijo, frase y umbral default en el registry`

---

### Task 2: Modelo de datos, migración y reglas efectivas en el evaluator

**Files:**
- Modify: `backend/src/deviation-rules/deviation-rule.entity.ts` (quitar `operator`, `thresholdBoolean`, `helpdeskTeamId`, `tagIds`)
- Create: `backend/src/deviation-rules/deviation-type-settings.entity.ts`
- Create: `backend/src/deviation-rules/deviation-rule-client-override.entity.ts`
- Create: `backend/src/migrations/1793300000000-DeviationRulesCatalog.ts`
- Modify: `backend/src/deviation-rules/deviation-rules.module.ts` (registrar entidades)
- Modify: `backend/src/deviation-rules/deviation-rules.service.ts` (agregar `getEffectiveRules`; borrar `create`/`update`/`remove`/`validateThreshold`)
- Modify: `backend/src/deviation-rules/deviation-rules.controller.ts` (borrar handlers de `findAll`/`create`/`update`/`remove`; queda solo `GET /signals` hasta Task 3)
- Modify: `backend/src/maintenance-deviations/maintenance-deviation-evaluator.service.ts`
- Test: `backend/src/deviation-rules/deviation-rules.service.spec.ts`, `backend/src/maintenance-deviations/maintenance-deviation-evaluator.service.spec.ts`, `backend/src/deviation-rules/deviation-rules.controller.spec.ts` (quitar casos de endpoints borrados)

**Interfaces:**
- Consumes: Task 1 (`operator`, `defaultThreshold`, `getDeviationTaskTypes`).
- Produces:
  ```ts
  // deviation-type-settings.entity.ts  → tabla deviation_type_settings
  class DeviationTypeSettings { taskType: TaskType /*PK*/; tagIds: number[]; updatedAt: Date }
  // deviation-rule-client-override.entity.ts → tabla deviation_rule_client_overrides
  class DeviationRuleClientOverride {
    id: string; taskType: TaskType; signalKey: string;
    clientId: string; /* ManyToOne Client, onDelete CASCADE */ client?: Client;
    enabled: boolean; thresholdNumber: number | null; createdAt: Date; updatedAt: Date;
  } // UNIQUE (task_type, signal_key, client_id)
  // deviation-rules.service.ts
  interface EffectiveDeviationRule {
    signal: DeviationSignal<unknown>;
    thresholdNumber: number | null;   // ya con excepción aplicada; null en booleanas
    tagIds: number[];
    ticketTitle: string | null;
    ticketDescription: string | null;
  }
  getEffectiveRules(taskType: TaskType, clientId: string): Promise<EffectiveDeviationRule[]>
  ```
  Solo devuelve reglas habilitadas: fila global `enabled = true` **y** (sin excepción **o** excepción `enabled = true`). Umbral = excepción ?? fila ?? `defaultThreshold`.

- [ ] **Step 1: Tests de `getEffectiveRules`** (repos mockeados como en el spec actual):
  - `sin fila en deviation_rules la señal no se devuelve`.
  - `fila habilitada sin umbral usa defaultThreshold del registry`.
  - `excepción con thresholdNumber pisa el umbral global para ese cliente`.
  - `excepción enabled=false excluye la señal solo para ese cliente`.
  - `excepción para un cliente no habilita una regla global apagada` (Review Focus 1–2).
  - `tagIds salen de deviation_type_settings; [] si no hay fila`.
- [ ] **Step 2: Tests del evaluator** (reemplazan los de `matches` por regla):
  - `booleana dispara cuando compute devuelve true y no cuando false`.
  - `numérica usa el operador del registry: maxUsedSpacePct 90 con umbral 90 dispara (gte)`.
  - `el snapshot guarda operator del registry, thresholdNumber efectivo, tagIds del tipo, helpdeskTeamId null, thresholdBoolean null`.
  - `no duplica por (logId, signalKey)` (se mantiene).
- [ ] **Step 3:** `npx jest src/deviation-rules src/maintenance-deviations` → FAIL.
- [ ] **Step 4: Entidades, servicio y evaluator.** El evaluator llama `getEffectiveRules(task.type, task.clientId)` y compara con `signal.operator`; ya no lee reglas por su cuenta.
- [ ] **Step 5: Migración** `DeviationRulesCatalog1793300000000`, en este orden dentro de `up`:
  1. `CREATE TABLE deviation_type_settings (task_type tasks_type_enum PK, tag_ids int[] NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now())`.
  2. `INSERT INTO deviation_type_settings (task_type, tag_ids) SELECT task_type, array_agg(DISTINCT t) FROM deviation_rules, unnest(tag_ids) t GROUP BY task_type` (unión de tags por tipo).
  3. `UPDATE odoo_config SET support_helpdesk_team_id = (SELECT MIN(helpdesk_team_id) FROM deviation_rules) WHERE support_helpdesk_team_id IS NULL AND (SELECT COUNT(DISTINCT helpdesk_team_id) FROM deviation_rules WHERE helpdesk_team_id IS NOT NULL) = 1`.
  4. `CREATE TABLE deviation_rule_client_overrides (...)` con FK a `clients(id) ON DELETE CASCADE` y `UQ_deviation_overrides_task_signal_client`.
  5. `UPDATE deviation_rules SET enabled = false WHERE threshold_boolean = false`.
  6. Drop columnas `operator`, `threshold_boolean`, `helpdesk_team_id`, `tag_ids`. **No** dropear el tipo `deviation_rules_operator_enum`: lo usa `maintenance_deviations.operator`.
  `down`: recrear columnas nullable; `operator` = `'gte'` para `maxUsedSpacePct`, `'eq'` resto (mapa fijo en la migración, sin importar el registry); `tag_ids` desde `deviation_type_settings`; `helpdesk_team_id` desde `odoo_config.support_helpdesk_team_id`; dropear tablas nuevas.
- [ ] **Step 6:** `npx jest src/deviation-rules src/maintenance-deviations` → PASS; `npm run build` sin errores.
- [ ] **Step 7: Migración en dev:** cargar en la DB local las 6 reglas de prod (spec, "Estado de prod"), `npm run migration:run`, verificar `SELECT * FROM deviation_type_settings` (QNAP {16}, WINDOWS {62,63}, VEEAM {64}) y `support_helpdesk_team_id = 2` si estaba null; `npm run migration:revert` + `migration:run` sin error.
- [ ] **Step 8: Commit** `feat(deviation-rules): tags por tipo, excepciones por cliente y reglas efectivas`

---

### Task 3: API de catálogo

**Files:**
- Create: `backend/src/deviation-rules/dto/upsert-deviation-rule.dto.ts`, `dto/update-deviation-type-tags.dto.ts`, `dto/create-deviation-override.dto.ts`, `dto/update-deviation-override.dto.ts`
- Delete: `backend/src/deviation-rules/dto/create-deviation-rule.dto.ts`, `dto/update-deviation-rule.dto.ts`
- Create: `backend/src/deviation-rules/deviation-ticket-defaults.ts`
- Modify: `backend/src/deviation-rules/deviation-rules.service.ts`, `deviation-rules.controller.ts`
- Test: `deviation-rules.service.spec.ts`, `deviation-rules.controller.spec.ts`, `deviation-ticket-defaults.spec.ts`

**Interfaces:**
- Consumes: Task 2 entidades.
- Produces:
  ```ts
  // deviation-ticket-defaults.ts
  export const DEFAULT_DEVIATION_TICKET_TITLE = '[{tipo}] {cliente}: {señal} ({valor})';
  export const DEFAULT_DEVIATION_TICKET_DESCRIPTION = 'Durante el control de {tipo} se detectó un desvío.';
  export const DEVIATION_TASK_TYPE_LABELS: Partial<Record<TaskType, string>>; // QNAP, Veeam, Windows, UPS, Antivirus
  export function renderDeviationTemplate(tpl: string, vars: Record<'cliente'|'tipo'|'señal'|'valor'|'umbral', string>): string;
  // service
  interface DeviationOverrideView { id: string; clientId: string; clientName: string; enabled: boolean; thresholdNumber: number | null }
  interface DeviationCatalogSignal {
    key: string; label: string; valueType: 'number' | 'boolean';
    operator: DeviationOperator | null; phrase: { before: string; after: string } | null;
    enabled: boolean; thresholdNumber: number | null; // efectivo global (default si no hay fila)
    ticketTitle: string | null; ticketDescription: string | null;
    defaultTicketTitle: string; defaultTicketDescription: string;
    overrides: DeviationOverrideView[];
  }
  interface DeviationCatalogGroup { taskType: TaskType; tagIds: number[]; signals: DeviationCatalogSignal[] }
  getCatalog(): Promise<DeviationCatalogGroup[]>
  upsertRule(taskType, signalKey, dto: UpsertDeviationRuleDto): Promise<DeviationCatalogSignal>
  updateTypeTags(taskType, tagIds: number[]): Promise<{ taskType: TaskType; tagIds: number[] }>
  createOverride(taskType, signalKey, dto: CreateDeviationOverrideDto): Promise<DeviationOverrideView>
  updateOverride(id, dto: UpdateDeviationOverrideDto): Promise<DeviationOverrideView>
  removeOverride(id): Promise<void>
  ```
  DTOs (class-validator): `UpsertDeviationRuleDto { enabled?: boolean; thresholdNumber?: number; ticketTitle?: string | null; ticketDescription?: string | null }` · `UpdateDeviationTypeTagsDto { tagIds: number[] }` · `CreateDeviationOverrideDto { clientId: uuid; enabled: boolean; thresholdNumber?: number }` · `UpdateDeviationOverrideDto { enabled?: boolean; thresholdNumber?: number | null }`. Strings vacíos en textos → `null`.
  Rutas: `GET catalog`, `PUT types/:taskType/tags`, `PATCH overrides/:id`, `DELETE overrides/:id`, `PUT :taskType/:signalKey`, `POST :taskType/:signalKey/overrides`, `GET signals` (se mantiene). Declarar `catalog`, `types/...` y `overrides/...` antes de `:taskType/:signalKey`.

- [ ] **Step 1: Tests** de `renderDeviationTemplate` (reemplaza todas las ocurrencias, deja intactas llaves desconocidas) y del service:
  - `getCatalog devuelve un grupo por getDeviationTaskTypes con todas sus señales, apagadas y con defaultThreshold si no hay filas`.
  - `getCatalog incluye overrides con clientName`.
  - `upsertRule crea la fila la primera vez y la actualiza después`.
  - `upsertRule con thresholdNumber en señal booleana → 400`; `señal inexistente → 400`.
  - `upsertRule con ticketTitle '' guarda null`.
  - `createOverride duplicado (misma señal y cliente) → 409` (Review Focus 5); `thresholdNumber en booleana → 400`.
  - `updateTypeTags hace upsert en deviation_type_settings`.
  - Controller: rutas delegan al service y la clase exige `ADMIN`.
- [ ] **Step 2:** `npx jest src/deviation-rules` → FAIL.
- [ ] **Step 3:** Implementar DTOs, defaults, service y controller; borrar DTOs viejos.
- [ ] **Step 4:** `npx jest src/deviation-rules` → PASS; `npm run build` OK.
- [ ] **Step 5: Commit** `feat(deviation-rules): API de catálogo, tags por tipo y excepciones`

---

### Task 4: Ticket al confirmar con equipo de Soporte y textos con variables

**Files:**
- Modify: `backend/src/maintenance-deviations/maintenance-deviations.service.ts` (`confirm`)
- Modify: `backend/src/maintenance-deviations/maintenance-deviations.module.ts` (importar módulo de integration-config si hace falta para leer Odoo config)
- Modify: `backend/src/integrations/odoo/odoo.service.ts` (`createDeviationTicket`: mensaje de error de team)
- Test: `backend/src/maintenance-deviations/maintenance-deviations.service.spec.ts`

**Interfaces:**
- Consumes: Task 3 `renderDeviationTemplate`, `DEFAULT_DEVIATION_TICKET_*`, `DEVIATION_TASK_TYPE_LABELS`; `IntegrationConfigService.getOdooConfigDecrypted()` → `supportHelpdeskTeamId`.
- Produces: comportamiento; sin firmas nuevas públicas.

- [ ] **Step 1: Tests** (reemplazan los de título/descripción actuales):
  - `usa supportHelpdeskTeamId de la config de Odoo como equipo`.
  - `sin supportHelpdeskTeamId → BadRequest 'Configurá el equipo de Soporte en Integraciones' y el desvío sigue PENDING` (Review Focus 4).
  - `título default: '[QNAP] Cliente X: % de espacio usado (máximo entre dispositivos) (93)'` (cliente cargado por relación de la tarea; valor booleano se muestra `Sí`).
  - `título personalizado interpola {cliente} {valor} {umbral}`.
  - `descripción = plainTextToHtml(texto renderizado) + '<p>{label}: {valor} (umbral {umbral})</p>'`; en booleanas sin `(umbral …)`.
- [ ] **Step 2:** `npx jest src/maintenance-deviations` → FAIL.
- [ ] **Step 3:** Implementar. El nombre del cliente sale de cargar la tarea con `relations: ['client']` (`Task.client`).
- [ ] **Step 4:** `npx jest src/maintenance-deviations src/integrations/odoo` → PASS; suite backend completa `npx jest` → verde.
- [ ] **Step 5: Commit** `feat(deviation-rules): tickets de desvío al equipo de Soporte con textos por señal`

---

### Task 5: Modelos y servicio frontend

**Files:**
- Modify: `frontend/src/app/core/models/deviation-rule.models.ts`
- Modify: `frontend/src/app/core/services/deviation-rules.service.ts`
- Test: `frontend/src/app/core/services/deviation-rules.service.spec.ts`

**Interfaces:**
- Consumes: Task 3 (mismas formas JSON).
- Produces: interfaces `DeviationCatalogGroup`, `DeviationCatalogSignal`, `DeviationOverrideView`, `UpsertDeviationRulePayload`, `CreateDeviationOverridePayload`, `UpdateDeviationOverridePayload` (espejo del backend) y métodos:
  ```ts
  getCatalog(): Observable<DeviationCatalogGroup[]>
  upsertRule(taskType: TaskType, signalKey: string, p: UpsertDeviationRulePayload): Observable<DeviationCatalogSignal>
  updateTypeTags(taskType: TaskType, tagIds: number[]): Observable<{ taskType: TaskType; tagIds: number[] }>
  createOverride(taskType: TaskType, signalKey: string, p: CreateDeviationOverridePayload): Observable<DeviationOverrideView>
  updateOverride(id: string, p: UpdateDeviationOverridePayload): Observable<DeviationOverrideView>
  removeOverride(id: string): Observable<void>
  getAvailableSignals(): Observable<AvailableDeviationSignal[]>   // se mantiene
  ```
  Se borran `DeviationRuleDto`, `CreateDeviationRulePayload`, `UpdateDeviationRulePayload`, `getAll`, `create`, `update`, `remove`.

- [ ] **Step 1:** Tests con `HttpTestingController`: método + URL de cada llamada (`PUT .../deviation-rules/QNAP_MAINTENANCE/maxUsedSpacePct`, `PUT .../types/QNAP_MAINTENANCE/tags`, `PATCH .../overrides/abc`, etc.).
- [ ] **Step 2:** `npx ng test --watch=false --include=src/app/core/services/deviation-rules.service.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(deviation-rules): servicio frontend del catálogo`

---

### Task 6: Componente catálogo (grupos, toggle, umbral, tags, strip de Soporte)

**Files:**
- Rewrite: `frontend/src/app/features/admin/deviation-rules/deviation-rules.component.{ts,html,scss,spec.ts}`
- Delete: `frontend/src/app/features/admin/deviation-rules/deviation-rule-edit-dialog/` (los 4 archivos)
- Modify: `frontend/src/app/features/admin/admin.module.ts` (sacar el dialog viejo; sumar `MatSlideToggleModule` si falta)

**Interfaces:**
- Consumes: Task 5; `IntegrationConfigService.getOdoo()` (`supportHelpdeskTeamId`), `getHelpdeskTeams()`, `getHelpdeskTags()`.
- Produces: `DeviationRulesComponent` con `groups: DeviationCatalogGroup[]`, `supportTeamName: string | null`, métodos `toggleSignal(g, s)`, `saveThreshold(g, s, value: number | null)`, `saveTags(g, tagIds)`, `openTexts(g, s)` (Task 7), `replaceSignal(g, updated: DeviationCatalogSignal)` (reemplazo inmutable en `groups`, reusado por Task 7).

Layout según mockup: strip "Los tickets de desvío se abren en el equipo **{supportTeamName}**" + `routerLink` a Integraciones (si null: aviso `--warn` "Configurá el equipo de Soporte en Integraciones"); card por grupo con dot de color del tipo (QNAP `--nas`, Windows `--win`, Veeam `--bkp`, UPS `--ups`, AV `--av`), "N de M activas", `mat-select multiple` de tags; fila por señal con `mat-slide-toggle`, frase `phrase.before` + `mat-form-field` numérico (width ~72px) + `phrase.after` (o `label` si booleana), badge "texto propio" si `ticketTitle || ticketDescription`, badge "N excepciones", botón ✎ `mat-icon-button`. Indicador "Cambios guardados" tras el último guardado OK.

- [ ] **Step 1: Tests** (Karma, módulos Material + `NoopAnimationsModule`):
  - `renderiza un card por grupo y una fila por señal, incluidas las apagadas`.
  - `muestra el nombre del equipo de Soporte; sin equipo muestra el aviso`.
  - `toggle llama upsertRule({enabled}) y reemplaza la señal con la respuesta, sin volver a pedir getCatalog`.
  - `saveThreshold con número llama upsertRule({thresholdNumber})`; `con null o igual al actual no llama` (Review Focus 3).
  - `error en upsertRule revierte enabled/umbral y abre snackbar`.
  - `cambio de tags llama updateTypeTags`.
  - `contador 'N de M activas' refleja enabled`.
- [ ] **Step 2:** `npx ng test --watch=false --include=src/app/features/admin/deviation-rules/deviation-rules.component.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar; borrar el dialog viejo y su declaración.
- [ ] **Step 4:** mismo comando → PASS; `npx ng build` OK.
- [ ] **Step 5: Commit** `feat(deviation-rules): catálogo de señales en Admin`

---

### Task 7: Excepciones por cliente y dialog de textos

**Files:**
- Create: `frontend/src/app/features/admin/deviation-rules/deviation-overrides-panel/deviation-overrides-panel.component.{ts,html,scss,spec.ts}`
- Create: `frontend/src/app/features/admin/deviation-rules/deviation-texts-dialog/deviation-texts-dialog.component.{ts,html,scss,spec.ts}`
- Modify: `deviation-rules.component.{ts,html}`, `admin.module.ts`

**Interfaces:**
- Consumes: Task 5, Task 6 (`replaceSignal`), `ClientsService.getAll()` (filtrar `isActive`).
- Produces:
  ```ts
  // DeviationOverridesPanelComponent
  @Input() taskType: TaskType; @Input() signal: DeviationCatalogSignal; @Input() clients: Client[];
  @Output() overridesChange = new EventEmitter<DeviationOverrideView[]>();
  // DeviationTextsDialogComponent — MAT_DIALOG_DATA
  interface DeviationTextsDialogData { taskType: TaskType; signal: DeviationCatalogSignal; groupLabel: string }
  // cierra con el DeviationCatalogSignal actualizado (respuesta de upsertRule) o undefined si cancela
  ```
  Clientes se cargan una vez en `DeviationRulesComponent` y se pasan al panel.

- [ ] **Step 1: Tests del panel:**
  - `lista excepciones con clientName, umbral y 'no aplica' si enabled=false`.
  - `el select de agregar excluye clientes que ya tienen excepción` (Review Focus 5).
  - `agregar llama createOverride y emite la lista con la nueva`.
  - `cambiar umbral llama updateOverride; quitar llama removeOverride y emite sin ella`.
  - `en señal booleana no muestra campo de umbral, solo 'no aplicar'`.
- [ ] **Step 2: Tests del dialog:**
  - `placeholders muestran defaultTicketTitle/defaultTicketDescription`.
  - `guardar llama upsertRule({ticketTitle, ticketDescription}) y cierra con la señal devuelta`.
  - `restaurar predeterminados envía null en ambos`.
  - `muestra hint con {cliente} {señal} {valor} {umbral}`.
- [ ] **Step 3:** `npx ng test --watch=false --include=src/app/features/admin/deviation-rules/**/*.spec.ts` → FAIL.
- [ ] **Step 4:** Implementar; en el padre, `overridesChange` y el cierre del dialog usan `replaceSignal`.
- [ ] **Step 5:** mismo comando → PASS; suite frontend completa `npx ng test --watch=false` → verde.
- [ ] **Step 6: Commit** `feat(deviation-rules): excepciones por cliente y textos del ticket`

---

### Task 8: Docs y verificación manual

**Files:**
- Modify: `docs/manual-usuario.md` (sección Reglas de desvío: catálogo, umbral, tags, textos con variables, excepciones, equipo de Soporte)
- Modify: `CLAUDE.md` (Admin → Automatización: "Reglas de desvío (`/admin/reglas-desvio`, catálogo de señales con excepciones por cliente)")

- [ ] **Step 1:** Escribir docs.
- [ ] **Step 2: Verificación manual** (Leandro, `npm start` back + front): las 6 reglas migradas activas, tags por tipo, strip con Soporte; prender una señal de UPS, cambiar umbral de QNAP, agregar excepción, editar textos; cerrar un QNAP con 95 % en un cliente sin excepción → banner en el drawer → Confirmar → ticket en Odoo en Soporte con título/descr. esperados.
- [ ] **Step 3: Commit** `docs(deviation-rules): manual y CLAUDE.md del catálogo de reglas`

# Popups con `app-dialog-shell` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Todos los popups (MatDialog) usan un shell común con header tintado por intención, 3 tamaños fijos y grilla de 12 columnas.

**Architecture:** Componente `app-dialog-shell` en `shared/` (no standalone, declarado en `SharedModule`, mismo patrón que `card-shell`) + CSS global (tamaños por `panelClass`, backdrop, grilla, tokens de intención). Cada popup reemplaza `mat-dialog-title/content/actions` por el shell; se migran de a uno con verificación visual.

**Tech Stack:** Angular 17 · Angular Material 17 (tokens `--mdc-*`) · Karma/Jasmine (`npx ng test --watch=false --browsers=ChromeHeadless --include=<glob>`).

**Spec:** `docs/superpowers/specs/2026-12-10-dialog-shell-design.md` · Mockup: `docs/mockups/dialogs-v1.html`

## Global Constraints

- Branch `refactor/dialog-shell` desde `develop`. Commits en español.
- TDD: spec antes que implementación en cada task con lógica/template.
- Solo Angular Material para interactivos (✕ = `mat-icon-button`); íconos SVG inline stroke `currentColor` 16×16 en header, sin emojis.
- `mat-form-field appearance="outline"`, altura global (no tocar `--mat-form-field-container-height`).
- Sin `::ng-deep`. Colores solo desde `tokens.scss`.
- Tamaños: `dlg-sm` 420px · `dlg-md` 560px · `dlg-lg` 760px, `maxWidth: '92vw'`. Ningún `width:` a mano en `dialog.open`.
- Superficie popup `--dialog: #222a35`, borde `--border-md`, sombra `0 24px 64px rgba(0,0,0,.75)`, backdrop `rgba(5,7,10,.62)` + `blur(2px)`.
- Botón primario: color del intent si es `ok | warn | crit`; si no, `--accent`. Cancelar siempre `mat-stroked-button`.
- Lógica, validaciones y textos de cada popup no cambian (salvo emojis → SVG).

## Review Focus

- Popup con cuerpo largo (Vencimientos, task-edit) en pantalla de 768px de alto → el cuerpo scrollea, header y pie quedan fijos. Test en Task 1 (`.dlg-body` tiene `overflow:auto` y el shell es flex column) + verificación visual en Task 7.
- Cerrar con ✕ en popups que devuelven valor → `afterClosed()` emite `undefined`, igual que Cancelar (los callers ya filtran falsy). Test en Task 1.
- `closable=false` (password-display: la contraseña se muestra una sola vez) → sin ✕. Test en Task 1; usado en Task 4.
- Pantalla angosta (<600px): `maxWidth 92vw` y la grilla colapsa a 1 columna bajo 560px (`@media`), campos no se cortan. Verificación visual en Task 2.
- `confirm-dialog` llamado sin `confirmLabel/intent` (callers existentes) → sigue mostrando "Eliminar" en rojo. Test en Task 2.

---

### Task 1: `app-dialog-shell` + CSS global

**Files:**
- Create: `frontend/src/app/shared/components/dialog-shell/dialog-shell.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/shared/shared.module.ts` (declarar/exportar; importar `MatButtonModule`, `MatDialogModule` ya están)
- Modify: `frontend/src/styles/tokens.scss` (agregar `--dialog: #222a35;`)
- Modify: `frontend/src/styles/components.scss` (sección `// ── Dialogs`)
- Modify: `frontend/src/styles.scss:70-81` (container usa `--dialog`, borde `--border-md`)
- Modify: `frontend/src/app/shared/utils/task-labels.ts` (+ `typeIntent`)

**Interfaces — Produces:**
```ts
export type DialogIntent = 'accent' | 'ok' | 'warn' | 'crit'
  | 'vmware' | 'win' | 'nas' | 'bkp' | 'net' | 'purple' | 'av' | 'ups' | 'neutral';
@Component({ selector: 'app-dialog-shell' })
class DialogShellComponent {
  @Input() title = '';
  @Input() subtitle: string | null = null;
  @Input() intent: DialogIntent = 'accent';
  @Input() closable = true;
}
// task-labels.ts
export function typeIntent(type: TaskType): DialogIntent; // = typeBadge(type) sin 'badge--'; EXPIRATION_CONTROL → 'warn'
```
Slots: `[icon]`, cuerpo por defecto, `[actions]`, `[foot-note]`. Host class `dlg-intent--{intent}`.
DOM: `.dlg-header` (`.dlg-icon`, `.dlg-title`, `.dlg-subtitle`, botón `.dlg-close` con `mat-dialog-close`), `.dlg-body`, `.dlg-footer` (`.dlg-foot-note`, spacer, actions).
CSS global: `.dlg-sm/md/lg` (en `.cdk-overlay-pane` vía panelClass), `.cdk-overlay-dark-backdrop` con blur, `.dlg-grid` + `.c3 .c4 .c6 .c8 .c12` (1 col bajo 560px), `.dlg-intent--X { --c; --c-bg; --c-bd }` para cada intent, `.dlg-primary` (mat-flat-button) con `--mdc-filled-button-container-color: var(--dlg-btn)` / label text oscuro; `--dlg-btn` = `var(--c)` en ok/warn/crit, `var(--accent)` en el resto. Usar `.sec-label` existente para secciones (no se crea `dialog-section`). `.dlg-callout` + `.dlg-callout--warn|crit` (fondo `--X-bg`, borde `--X-bd`, texto `--X`, 11.5px, radio 7px) para avisos dentro del cuerpo.

- [ ] **Step 1: Crear branch** `git checkout -b refactor/dialog-shell`
- [ ] **Step 2: Spec con host component** (patrón de `card-shell.component.spec.ts`; providers `{ provide: MatDialogRef, useValue: { close: jasmine.createSpy() } }`):
  - `renderiza título y subtítulo` → `.dlg-title` = 'Licencias', `.dlg-subtitle` = 'Vencimientos'
  - `sin subtítulo no renderiza .dlg-subtitle`
  - `aplica clase de intención` → host tiene `dlg-intent--crit` con `intent='crit'`; default `dlg-intent--accent`
  - `proyecta icono, cuerpo, actions y foot-note` en `.dlg-icon`, `.dlg-body`, `.dlg-footer`
  - `sin foot-note no renderiza .dlg-foot-note`
  - `muestra ✕ con mat-dialog-close` → `.dlg-close` existe y click llama `dialogRef.close` (MatDialogClose → `close(undefined)` vía `_closeDialogVia`; assert que se llamó)
  - `closable=false oculta ✕`
  - `typeIntent`: `SERVER_HOST_MAINTENANCE → 'vmware'`, `UPS_CONTROL → 'ups'`, `EXPIRATION_CONTROL → 'warn'` (en `task-labels.spec.ts` si existe, si no en el spec del shell)
- [ ] **Step 3: Correr** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/shared/**/*.spec.ts"` → FAIL (componente no existe)
- [ ] **Step 4: Implementar** componente, CSS global y `typeIntent` según Interfaces. Header/pie con los valores del mockup (padding 16/20, ícono 34px radio 9px, título 15/600, subtítulo 11.5 `--tx-md`, barra superior 3px `--c`, degradé `--c-bg`→transparent, borde inf. `--c-bd`; pie `rgba(0,0,0,.18)` + borde sup. `--border`). Shell: `display:flex; flex-direction:column; max-height:90vh`; `.dlg-body { overflow:auto; padding:18px 20px }`.
- [ ] **Step 5: Correr** mismo comando → PASS; `npx ng build` sin errores
- [ ] **Step 6: Commit** `feat(frontend): app-dialog-shell y estilos globales de popups`

### Task 2: `confirm-dialog` (shared) + sus 3 callers

**Files:** `shared/components/confirm-dialog/*`, `features/admin/backups-config/backups-config.component.ts:78`, `features/admin/unifi-sites/unifi-sites.component.ts:58`, `features/admin/users/users.component.ts:132` (+ sus specs si assertan `width`).

**Interfaces — Consumes:** Task 1. **Produces:**
```ts
export interface ConfirmDialogData { title: string; message: string; subtitle?: string; confirmLabel?: string; intent?: 'crit' | 'warn'; }
```
- [ ] **Step 1: Tests** en `confirm-dialog.component.spec.ts`: sin `confirmLabel/intent` → botón dice 'Eliminar' y shell `dlg-intent--crit`; con `{ confirmLabel: 'Desactivar', intent: 'warn' }` → 'Desactivar' y `dlg-intent--warn`; subtítulo default 'No se puede deshacer' cuando intent es crit y no se pasa `subtitle`.
- [ ] **Step 2: Correr** → FAIL
- [ ] **Step 3: Implementar** template con shell + ícono papelera (crit) / triángulo (warn); callers: `width:'420px'` → `panelClass:'dlg-sm', maxWidth:'92vw'`.
- [ ] **Step 4: Correr** `--include="src/app/{shared,features/admin}/**/*.spec.ts"` → PASS
- [ ] **Step 5: Verificación visual** (Admin → Usuarios → eliminar; ventana angosta 500px)
- [ ] **Step 6: Commit** `refactor(frontend): confirm-dialog con dialog-shell`

### Tasks 3–7: migración de popups (receta común)

Receta por popup — cada uno es un commit `refactor(frontend): <popup> con dialog-shell`:
1. En su spec: test que `app-dialog-shell` existe con el `intent` y `title` esperados (y que el botón primario tiene `.dlg-primary`). Correr → FAIL.
2. Template: `<app-dialog-shell>` + ícono SVG + `.sec-label` + `.dlg-grid` con las columnas indicadas; quitar `style=` inline y emojis; acciones en `[actions]`.
3. Caller: `width` → `panelClass` del tamaño indicado + `maxWidth:'92vw'`. Borrar del `.scss` del popup lo que el shell ya cubre.
4. Correr spec de la feature → PASS. Verificación visual. Commit.

| Task | Popup (path bajo `features/`) | Tamaño | Intent | Subtítulo | Grilla |
|---|---|---|---|---|---|
| 3 | `tasks/task-create-dialog` | md | accent | ciclo actual (`MMMM yyyy`) | Secciones "Qué y dónde": Cliente c8 · Fecha c4 · Tipo c12; "Asignación": Técnico c6 |
| 3 | `admin/users/user-form-dialog` | md | accent | email (edit) / — | Nombre c12 · Email c8 · Rol c4 |
| 4 | `admin/users/password-display-dialog` | sm | ok, `closable=false` | nombre del usuario | — |
| 4 | `technician/task-drawer/confirm-close-dialog` | sm | DONE sin alertas `ok` · con alertas o NOT_DONE `warn` | `data.taskType` | alertas y aviso NOT_DONE como `.dlg-callout--warn` (ver mockup) |
| 5 | `admin/backups-config/backups-config-dialog` | md | bkp | cliente | según campos actuales: cortos c4/c6 |
| 5 | `admin/unifi-sites/unifi-site-dialog` | md | net | cliente | idem |
| 5 | `schedules/config-tab/rotation-modal` | md | accent | — | toggle-row + secciones actuales; quitar `↺` y `💡` |
| 6 | `admin/signal-rules/signal-texts-dialog` | lg | accent | `data.groupLabel` | Título c12, textareas c12 |
| 6 | `admin/notifications-config/urgent-tickets-dialog` | lg | warn | rango de días | tabla actual sin cambios |
| 7 | `admin/notifications-config/type-edit-dialog` | lg | accent | "Vencimientos · creación automática de tickets" | toggle-row; "Ticket en Odoo": Equipo c6 · Días c3 · HH:MM c3 · Nombre c12 · Tags c12; "Textos": 2 textareas c12 — exactamente como el mockup |
| 7 | `admin/task-config/task-edit-dialog` | lg | `typeIntent(data.config.type)` | "Config. por tipo de tarea" | HH:MM c4 · Tags c8 · textareas c12 |

Task 7 incluye la verificación de scroll con ventana de 768px de alto (Review Focus).

### Task 8: limpieza + docs

- [ ] Grep `mat-dialog-title|width: '\d+px'` en `features/**` → 0 resultados fuera de specs.
- [ ] Borrar `.dialog-header/.dialog-title/.dialog-body/.dialog-footer/.dialog-form` de `components.scss` si el grep no encuentra usos.
- [ ] Suite completa `npx ng test --watch=false --browsers=ChromeHeadless` → verde; `npx ng build` OK.
- [ ] CLAUDE.md: sección "Popups — formato único" junto a "Cards de drawer" (shell, tamaños, intents, grilla). `docs/mockups/design-system.md`: misma regla.
- [ ] Commit `docs: formato único de popups (dialog-shell)`

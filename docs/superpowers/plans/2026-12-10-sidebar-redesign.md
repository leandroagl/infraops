# Sidebar sin toolbar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quitar la toolbar y llevar logo, campana y usuario al sidenav, con la nav agrupada en cards (mockup `docs/mockups/sidebar-v2.html`, variante "B+A · ítems con ícono").

**Architecture:** Todo vive en `core/shell`. `ShellComponent` pasa a exponer `navGroups` (grupos ordenados) y `navItems` derivado; el template arma header → card usuario → cards de grupos. Sin cambios de backend.

**Tech Stack:** Angular 19 (NgModule), Angular Material (sidenav, menu), Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-10-sidebar-redesign-design.md`

## Global Constraints
- Sin `mat-toolbar` en el shell; `MatToolbarModule` se quita de `ShellModule`.
- Sidenav ancho 212px, fondo `--surface`; cards `--elevated`, borde `--border-lo`, radio 10px; activo `--accent-bg`/`--accent-bd`.
- Grupos y orden: **Operación** (Dashboard, Mis tareas, Monitoreo, Vencimientos) · **Clientes** · **Docs+Admin** (Documentación, Admin) empujada abajo.
- Header de la card Operación: "Operación" + mes actual en `es-AR` corto (ej. `dic · 2026`), mono, `--tx-lo`.
- Sin contadores en ítems.
- DISPLAY: sin sidenav y sin toolbar → solo `router-outlet`.
- Logo: SVG naranja sin `<metadata>` C2PA, en `assets/img/infraops-logo.svg`; favicon reemplaza `assets/img/favicon.ico`.
- Íconos de nav: SVG inline stroke 15×15 (los actuales). Nada de `<button>` nativo.

## Review Focus
- Usuario sin avatar → `app-user-avatar` con iniciales (ya lo resuelve el componente; el card no debe romper con `avatarUrl` null).
- Nombre largo en la card de usuario → ellipsis, sin empujar el chevron fuera.
- Modo cliente: header + card usuario siguen visibles; la nav cliente va en una card; las cards globales no aparecen.
- Ventana baja (alto < 640px): el sidenav scrollea en el área de nav, header y card usuario no se cortan.
- DISPLAY: nada de chrome; el dashboard ocupa todo el ancho (sin margen de sidenav).

---

### Task 1: Estructura del shell (TDD) + assets

**Files:**
- Modify: `frontend/src/app/core/shell/shell.component.ts`
- Modify: `frontend/src/app/core/shell/shell.component.html`
- Modify: `frontend/src/app/core/shell/shell.module.ts` (quitar `MatToolbarModule`)
- Modify: `frontend/src/app/core/shell/shell.component.spec.ts`
- Create: `frontend/src/assets/img/infraops-logo.svg` (de `C:\Users\Lea\Downloads\InfraOps_icono.svg` sin `<metadata>` ni `xmlns:c2pa`)
- Replace: `frontend/src/assets/img/favicon.ico` (copia de `C:\Users\Lea\Downloads\InfraOps_favicon.ico`)

**Interfaces:**
- Produces:
  - `interface NavGroup { id: 'ops' | 'clients' | 'tools'; title?: string; items: NavItem[] }`
  - `ShellComponent.navGroups: NavGroup[]` (orden: ops, clients, tools)
  - `ShellComponent.navItems: NavItem[]` = `navGroups.flatMap(g => g.items)` (orden Dashboard, Mis tareas, Monitoreo, Vencimientos, Clientes, Documentación, Admin)
  - `ShellComponent.monthLabel: string` — `Intl.DateTimeFormat('es-AR', { month: 'short' })` sin punto + ` · ` + año
  - Clases CSS: `.sb-head`, `.sb-logo`, `.sb-brand`, `.sb-user` (card usuario, trigger del menú), `.sb-card`, `.sb-card--ops`, `.sb-card--clients`, `.sb-card--tools`, `.sb-card__head`, `.nav-item` (existente), `.sidebar__nav--global` / `--client` (se mantienen)

- [ ] **Step 1: Actualizar specs (fallan)**
  - Reemplazar `usa mat-toolbar como topbar` por `no renderiza mat-toolbar` → `querySelector('mat-toolbar')` falsy.
  - Reemplazar `muestra el botón de usuario en el toolbar` por `muestra la card de usuario en el sidenav` → `mat-sidenav .sb-user` truthy y contiene `app-user-avatar`.
  - `muestra el logo y la campana en el header del sidenav` → `mat-sidenav .sb-head img.sb-logo[src="assets/img/infraops-logo.svg"]` y `mat-sidenav .sb-head app-notification-bell` truthy.
  - `agrupa la nav en cards Operación, Clientes y Docs+Admin` → labels de `.sb-card--ops .nav-item` = `['Dashboard','Mis tareas','Monitoreo','Vencimientos']`; `.sb-card--clients` = `['Clientes']`; `.sb-card--tools` = `['Documentación','Admin']`.
  - `el header de Operación muestra el mes actual` → `.sb-card--ops .sb-card__head` contiene `monthLabel`, y `monthLabel` matchea `/^[a-zñ]{3} · \d{4}$/`.
  - `en modo cliente mantiene header y card de usuario` → con cliente activo: `.sb-head` y `.sb-user` truthy, `.sb-card--ops` falsy.
  - DISPLAY: agregar `no renderiza toolbar ni card de usuario` → `mat-toolbar` y `.sb-user` falsy.

- [ ] **Step 2: Correr y ver que fallan**
  Run: `cd frontend && npx ng test --watch=false --include=src/app/core/shell/shell.component.spec.ts`
  Expected: FAIL en los specs nuevos.

- [ ] **Step 3: Implementar** — `navGroups`/`navItems`/`monthLabel` en el TS; template: quitar `mat-toolbar`, dentro de `.sidebar__wrapper`: `.sb-head` (img logo, "InfraOps", spacer, bell `*ngIf="!isDisplay"`), `.sb-user` (`mat-button` con `[matMenuTriggerFor]="userMenu"`: avatar, nombre, rol, chevron; mismo `mat-menu` de hoy con `xPosition="after"`), luego nav global (cards por grupo con `*ngFor` sobre `navGroups`; la de `tools` con `margin-top:auto`) o nav cliente (en una `.sb-card`). Copiar assets.

- [ ] **Step 4: Correr y ver que pasan**
  Run: mismo comando. Expected: PASS todo el spec del shell.

- [ ] **Step 5: Commit**
  `git commit -m "feat(shell): sidebar sin toolbar con header, card de usuario y grupos"`

---

### Task 2: Estilos, campana y docs

**Files:**
- Modify: `frontend/src/app/core/shell/shell.component.scss` (borrar `.toolbar__*`, `mat-toolbar.shell-toolbar`, `.shell-outer` columna; sumar `.sb-*` según Global Constraints y mockup)
- Modify: `frontend/src/app/core/shell/notification-bell/notification-bell.component.{html,scss}` (`.toolbar__bell-btn` → `.sb-bell-btn`, 28×28 radio 7px; `mat-menu` con `xPosition="after"`)
- Modify: `docs/manual-usuario.md:642` ("toolbar" → "panel lateral")
- Modify: `CLAUDE.md` (sección UI: una línea sobre el sidenav sin toolbar y los grupos)

- [ ] **Step 1:** Estilos: `mat-sidenav` 212px; `.sidebar__wrapper` flex columna, gap 8px, padding 10px, `height:100%`; área de nav con `overflow-y:auto; min-height:0`; `.sb-user` card (ellipsis en nombre); `.sb-card__head` 13px/700 + mes en mono 10px `--tx-lo`, separador 1px `--border-lo`.
- [ ] **Step 2:** Correr suite completa: `cd frontend && npx ng test --watch=false` → Expected: verde (incluye notification-bell spec si referencia la clase vieja: actualizarlo).
- [ ] **Step 3:** Verificación visual con `npm start`: comparar contra `sidebar-v2.html`, revisar los 5 puntos de Review Focus (ventana baja, nombre largo, modo cliente, DISPLAY).
- [ ] **Step 4: Commit** `git commit -m "style(shell): estilos del sidebar en cards + docs"`

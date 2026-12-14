# Documentación en la UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/docs` pasa a ser el manual de usuario (una sola fuente), al día, más un grupo nuevo "Integraciones y conectividad" visible para todos.

**Architecture:** El contenido de `docs/manual-usuario.md` se parte en archivos `frontend/src/assets/docs/NN-tema.md` que el visor existente (`ngx-markdown`) ya renderiza; `docs-sections.ts` define grupos y roles. `manual-usuario.md` queda como índice.

**Tech Stack:** Angular 19 · ngx-markdown · Karma/Jasmine (`npx ng test --watch=false --browsers=ChromeHeadless --include=...`).

**Spec:** `docs/superpowers/specs/2026-12-13-ui-docs-refresh-design.md`

## Global Constraints

- Sin datos sensibles en ningún `.md` de `assets/docs`: ni IPs, ni hostnames/dominios reales de clientes, ni usuarios, contraseñas o tokens. Ejemplos genéricos (`veeam.cliente.com.ar`, `<puerto>`).
- Integraciones: decir **qué** tiene que existir, no el paso a paso de terceros.
- Usuario Veeam = usuario de Windows agregado en Veeam con rol **Veeam Backup Viewer** (solo lectura). Nunca "administrador".
- Contenido en español; código en inglés. Mover contenido del manual, no reescribirlo, salvo rutas viejas (`/backups`, `/alertas`, `/schedules`, `/admin/reglas-desvio`) → ruta actual.
- Branch `docs/ui-docs-refresh` desde `develop`. Push solo a develop (nada a main).

## Review Focus

1. Un TECHNICIAN abre `/docs` → ve Integraciones y conectividad pero no las páginas de Administración. (test Task 2/3)
2. Cada `file` de `DOCS_SECTIONS` existe en `assets/docs/` (un nombre mal escrito = página en blanco). (test Task 2)
3. `id` repetidos en `DOCS_SECTIONS` rompen la navegación prev/next. (test Task 2)
4. Una IP o dominio real copiado del manual o de `docs/*/api.md`. (grep Task 4)
5. Links internos entre páginas `.md` rotos al renombrar archivos. (grep Task 4)

---

### Task 1: Branch + corrección del usuario Veeam

**Files:**
- Create: `frontend/src/app/shared/utils/veeam-troubleshoot.spec.ts`
- Modify: `frontend/src/app/shared/utils/veeam-troubleshoot.ts` (caso `auth`)
- Modify: `frontend/src/app/features/admin/integraciones/integraciones.component.html:137` (hint)
- Modify: `docs/manual-usuario.md:634`

- [ ] **Step 1:** `git checkout -b docs/ui-docs-refresh` (desde develop limpio).
- [ ] **Step 2: Test que falla**

```ts
describe('veeamTroubleshoot', () => {
  it('auth: pide usuario Windows con rol de solo lectura, no administrador', () => {
    const t = veeamTroubleshoot('auth', 'veeam.cliente.com.ar', 9419);
    const text = t.checks.join(' ');
    expect(text).toContain('Veeam Backup Viewer');
    expect(text).not.toContain('Administrator');
  });
  it('timeout: menciona el NAT del puerto configurado', () => {
    const t = veeamTroubleshoot('timeout', 'veeam.cliente.com.ar', 9419);
    expect(t.checks.some(c => c.includes('NAT') && c.includes('9419'))).toBe(true);
  });
});
```

- [ ] **Step 3:** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/shared/utils/veeam-troubleshoot.spec.ts"` → FAIL en el primer `it`.
- [ ] **Step 4:** Caso `auth`, tercer check: `'Que el usuario (de Windows) esté agregado en Veeam con el rol Veeam Backup Viewer (solo lectura)'`. Hint de Integraciones: `Usuario de Windows agregado en Veeam B&R con rol Veeam Backup Viewer (solo lectura). Debe existir en todos los servidores monitoreados.` Misma frase en la fila de `manual-usuario.md:634`.
- [ ] **Step 5:** Re-correr → PASS. Correr también `--include="src/app/features/admin/integraciones/**/*.spec.ts"` → PASS.
- [ ] **Step 6:** Commit `fix(veeam): el usuario de Veeam es de solo lectura (Veeam Backup Viewer), no administrador`.

---

### Task 2: Nueva estructura de `/docs` + migración del manual

**Files:**
- Modify: `frontend/src/app/features/docs/data/docs-sections.ts`
- Modify: `frontend/src/app/features/docs/docs.component.spec.ts`
- Delete: los 13 `.md` actuales de `frontend/src/assets/docs/` (su contenido se fusiona en los nuevos)
- Create: los `.md` de la tabla (excepto grupo Integraciones, que es Task 3)

**Interfaces:**
- Produces: `DOCS_SECTIONS` con los `id`/`file`/`group`/`roles` de esta tabla. `DocSection` no cambia.

| id | file | group | roles | fuente (manual-usuario.md, sección) |
|---|---|---|---|---|
| que-es | 01-que-es-infraops.md | General | * | ¿Qué es InfraOps? + Roles |
| acceso | 02-primer-acceso.md | General | * | Primer acceso |
| panel-lateral | 03-panel-lateral.md | General | * | Panel lateral (incluye contraer con `[`) |
| perfil | 04-perfil.md | General | * | Mi perfil |
| notif-app | 05-notificaciones.md | General | * | asset actual 13 (revisar vs app) |
| faq | 06-preguntas-frecuentes.md | General | * | Preguntas frecuentes |
| tareas | 10-vista-tareas.md | Tareas | * | Vista de Tareas (navegación, generar ciclo, KPIs, tabla, permisos) |
| ejecucion | 11-ejecutar-tarea.md | Tareas | * | Drawer de detalle |
| estados | 12-estados-tarea.md | Tareas | * | asset actual 05 + flujos de CLAUDE.md |
| tipo-servidores | 20-tipo-servidores.md | Tipos de tarea | * | Mantenimiento ESXi |
| tipo-dominio | 21-tipo-dominio.md | Tipos de tarea | * | Dominio Windows |
| tipo-nas | 22-tipo-nas.md | Tipos de tarea | * | QNAP |
| tipo-veeam | 23-tipo-veeam.md | Tipos de tarea | * | Veeam Backup |
| tipo-router | 24-tipo-router.md | Tipos de tarea | * | Router |
| tipo-av | 25-tipo-antivirus.md | Tipos de tarea | * | Control de antivirus |
| tipo-ups | 26-tipo-ups.md | Tipos de tarea | * | Control de UPS |
| monitoreo | 30-monitoreo.md | Módulos | * | Monitoreo |
| vencimientos | 31-vencimientos.md | Módulos | * | Alertas de vencimiento |
| clientes | 32-clientes.md | Módulos | * | Clientes |
| asignacion | 40-asignacion-tecnicos.md | Coordinación | TL, ADMIN | asset actual 06 |
| visitas | 41-coordinacion-visitas.md | Coordinación | TL, ADMIN, COORDINATOR | asset actual 07 |
| usuarios | 50-admin-usuarios.md | Administración | ADMIN | Panel Admin (intro) + Usuarios + Pantallas + Técnicos |
| admin-mantenimientos | 51-admin-mantenimientos.md | Administración | ADMIN | Config. Mantenimientos + Reglas de desvío + Planificación |
| admin-monitoreo | 52-admin-monitoreo.md | Administración | ADMIN | Monitoreo (Admin) + Señales Backups/Red + Config. Vencimientos |
| admin-backups | 53-admin-backups.md | Administración | ADMIN | Configuración de Backups |
| admin-unifi | 54-admin-sites-unifi.md | Administración | ADMIN | Sites UniFi |
| admin-integraciones | 55-admin-integraciones.md | Administración | ADMIN | Integraciones externas + Sincronización InfraDoc |

- [ ] **Step 1: Tests que fallan** — en `docs.component.spec.ts` agregar (y ajustar los existentes que esperan `admin`/`backups`):
  - `it('ids únicos')`: `new Set(DOCS_SECTIONS.map(s => s.id)).size === DOCS_SECTIONS.length`.
  - `it('TECHNICIAN ve tipos de tarea y monitoreo, no administración')`: contiene `tipo-veeam`, `monitoreo`, `faq`; no contiene ningún id con `group === 'Administración'`.
  - `it('COORDINATOR no ve administración ni asignación')`: no contiene `usuarios`, `admin-integraciones`, `asignacion`; contiene `visitas`.
- [ ] **Step 2:** Correr `--include="src/app/features/docs/**/*.spec.ts"` → FAIL.
- [ ] **Step 3:** Reescribir `DOCS_SECTIONS` según la tabla, en ese orden.
- [ ] **Step 4:** Crear cada `.md` copiando la sección fuente (títulos un nivel arriba: `##`→`#`). Quitar del manual la tabla "Secciones disponibles" (queda obsoleta). Rutas viejas → actuales.
- [ ] **Step 5:** Test de existencia de archivos fuera de Karma: `node -e` que lee `docs-sections.ts`, extrae `file: '...'` y verifica `fs.existsSync('frontend/src/assets/docs/'+f)` para cada uno → sin faltantes.
- [ ] **Step 6:** Spec de docs → PASS.
- [ ] **Step 7:** Commit `docs(ui): /docs pasa a ser el manual de usuario, al día y partido por tema`.

---

### Task 3: Grupo "Integraciones y conectividad"

**Files:**
- Modify: `frontend/src/app/features/docs/data/docs-sections.ts` (agregar al final)
- Modify: `frontend/src/app/features/docs/docs.component.spec.ts`
- Create: los 9 `.md` siguientes

| id | file | Fuentes para redactar |
|---|---|---|
| int-intro | 60-conectividad-intro.md | Cómo leer la guía; dónde viven los datos reales (InfraDoc); IP pública de ONDRA permitida en firewalls como requisito común; link a dependencias de datos |
| int-veeam | 61-int-veeam.md | `veeam-troubleshoot.ts`, `docs/veeam/api.md`, manual Integraciones/Backups |
| int-vmware | 62-int-vmware.md | `integrations/vmware`, manual; usuario de solo lectura en cada host; URL VMware de InfraDoc (puertos 344–348) |
| int-accesos | 63-int-accesos.md | `server-doc.rules.ts`, `nas-doc`: "Probar accesos" por `assetId`; BMC 693–699 (`bmc = vmware + 350`), NAS 808–809 |
| int-jetbackup | 64-int-jetbackup.md | `docs/jetbackup/api.md`, manual |
| int-acronis | 65-int-acronis.md | `integrations/acronis/acronis.service.ts` |
| int-unifi | 66-int-unifi.md | `unifi.service.ts` (API cloud, `X-API-KEY`), `unifi-local.service.ts` (controladora local, `X-API-KEY`) |
| int-odoo | 67-int-odoo.md | `docs/odoo/api.md`, manual (usuario bot + API key, equipos, columnas) |
| int-infradoc | 68-int-infradoc.md | `docs/infradoc/api.md`, `docs/dependencias-datos-externos.md` (header `X-API-Key`, sync 4 h) |

Todos `group: 'Integraciones y conectividad'`, `roles: ['*']`.

Cada página (excepto intro), exactamente estas secciones: `## Qué lee InfraOps` · `## Qué tiene que existir` · `## Qué se carga en InfraOps` · `## Síntoma → qué revisar` (tabla). Lo que el código no permite afirmar sobre el lado cliente se escribe como `> **A completar:** …` para revisión del usuario.

- [ ] **Step 1: Test que falla:** `it('TECHNICIAN ve la guía de integraciones')` → contiene `int-intro`, `int-veeam`, `int-unifi`.
- [ ] **Step 2:** Correr spec → FAIL.
- [ ] **Step 3:** Agregar las 9 entradas y crear los 9 `.md`.
- [ ] **Step 4:** Spec → PASS; re-correr el chequeo de existencia de archivos de Task 2 Step 5.
- [ ] **Step 5:** Commit `docs(ui): guía de integraciones y conectividad por sistema`.

---

### Task 4: Manual como índice, CLAUDE.md y verificación

**Files:**
- Modify: `docs/manual-usuario.md` → título + una línea + lista de links `../frontend/src/assets/docs/NN-tema.md` agrupados como en `/docs`.
- Modify: `CLAUDE.md` sección "Que proponer?": "Proponer actualizar el docs/manual-usuario.md" → "Proponer actualizar la página de `frontend/src/assets/docs/` que corresponda (es lo que muestra `/docs`; `docs/manual-usuario.md` es solo índice)". En "Vistas definidas", `/docs` agrega el grupo Integraciones y conectividad.

- [ ] **Step 1:** Editar ambos archivos.
- [ ] **Step 2:** Grep de sensibles: `grep -rnE "\b([0-9]{1,3}\.){3}[0-9]{1,3}\b|ondra\.com\.ar|@ondra" frontend/src/assets/docs` → sin resultados (salvo genéricos documentados).
- [ ] **Step 3:** Grep de links rotos: `grep -rnoE "\]\(([^)]+\.md)" frontend/src/assets/docs docs/manual-usuario.md` y verificar que cada destino exista.
- [ ] **Step 4:** Suite completa frontend `npx ng test --watch=false --browsers=ChromeHeadless` → verde.
- [ ] **Step 5:** Commit `docs: manual-usuario como índice de /docs`.
- [ ] **Step 6:** Pedir al usuario revisión de las páginas `6x-int-*.md` (resolver los `A completar`); luego merge a develop + push.

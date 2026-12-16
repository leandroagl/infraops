# Vencimientos `service_review` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sumar el tipo `service_review` (fecha de revisión de Services de InfraDoc) a Vencimientos como una fila más.

**Architecture:** `NotificationsService.getExpirations` lee además `services/read.php`; el resto del circuito (config por
tipo, builder de Monitoreo, cron 8:00, `expiration_tickets`) ya es genérico por `ExpirationType`. Front: etiquetas y
color de fila.

**Tech Stack:** NestJS + Jest (back), Angular + Karma/Jasmine (front).

**Spec:** `docs/superpowers/specs/2026-12-16-expirations-service-review-design.md`

## Global Constraints

- Etiqueta visible del tipo: **"Revisión de servicio"** (idéntica en back y front).
- Señal: key `expiration.service_review`, label `Revisión de servicio próxima`, `WARN`, `boolean`.
- Orden de tipos: `['asset_warranty', 'certificate', 'domain', 'software', 'service_review']`.
- Sin migración. El tipo arranca apagado (default existente de `ExpirationSettingsService`).
- Branch `feature/expirations-service-review`. Commits en español. TDD.

## Review Focus

- Service sin `service_review_due` (caso mayoritario hoy) → no genera ítem.
- Service archivado (`service_archived_at` no nulo, si InfraDoc lo devuelve) → no genera ítem.
- Módulo services con "No resource" → lista vacía, no rompe los otros tipos (ya cubierto por `safe()`, test explícito en Task 1).
- `PATCH /notifications/config` con `service_review` → aceptado (ya no BadRequest).
- Ticket Odoo de un `service_review` sin `taskName` → título con "Revisión de servicio".

---

### Task 1: Backend — tipo, lectura de Services, señal y etiquetas

**Files:**
- Modify: `backend/src/notifications/dto/expiration-item.dto.ts:1` (union)
- Modify: `backend/src/expiration-settings/expiration-settings.service.ts:8` (`EXPIRATION_TYPES`)
- Modify: `backend/src/expiration-settings/expiration-type-setting.entity.ts:9` (comentario)
- Modify: `backend/src/notifications/notifications.service.ts` (interface `RawService`, fetch `services`, loop)
- Modify: `backend/src/monitoring/monitoring-signals.registry.ts:33` (señal nueva)
- Modify: `backend/src/monitoring/builders/expiration-items.builder.ts:7` (`TYPE_LABEL`)
- Modify: `backend/src/integrations/odoo/odoo.service.ts:30` (`DEFAULT_EXPIRATION_TYPE_LABELS`)
- Test: `backend/src/notifications/notifications.service.spec.ts`, `backend/src/expiration-settings/expiration-settings.service.spec.ts`, `backend/src/monitoring/builders/expiration-items.builder.spec.ts`

**Interfaces:**
- Produces: `ExpirationType = 'asset_warranty' | 'certificate' | 'domain' | 'software' | 'service_review'`;
  `interface RawService { service_id: string; service_name: string; service_review_due: string | null; service_client_id: string; service_archived_at?: string | null; }`

- [ ] **Step 1: Tests que fallan**
  - `notifications.service.spec.ts`: extender `setupMock` con 5º parámetro `servicesData: object[] = []` (rama `url.includes('/services/')`). Tests:
    - `normaliza un service con service_review_due` → `{ sourceId: '7', type: 'service_review', clientId: 1, clientName: 'Acme SA', itemName: 'Backup NAS', expireDate: '2026-07-10' }`.
    - `omite services sin service_review_due` → `[]`.
    - `excluye un service archivado` → solo el activo.
    - `services con "No resource" no rompe los demás tipos` → un software sigue apareciendo.
  - `expiration-settings.service.spec.ts`: `sin filas devuelve los 5 tipos con defaults` (orden de Global Constraints); `update('service_review', ...)` no lanza.
  - `expiration-items.builder.spec.ts`: ítem `service_review` vencido → title `Revisión de servicio vencido`; dentro de umbral → signal `expiration.service_review`.
- [ ] **Step 2:** `cd backend && npx jest notifications.service expiration-settings expiration-items.builder` → FAIL.
- [ ] **Step 3:** Implementar. En `getExpirations` sumar `get<RawService>('services')` al `Promise.all` y un loop igual al de software (skip si falta id/fecha/cliente o archivado). Completar los `Record<ExpirationType, string>` con "Revisión de servicio" y la señal en el registry.
- [ ] **Step 4:** mismo jest → PASS; `npx tsc --noEmit -p tsconfig.json` sin errores; `npx jest` completo verde.
- [ ] **Step 5:** Commit `feat(vencimientos): tipo service_review leído de Services de InfraDoc`.

### Task 2: Frontend — etiquetas, fila y popup

**Files:**
- Modify: `frontend/src/app/core/models/notification.models.ts:1`
- Modify: `frontend/src/app/shared/utils/task-labels.ts:65` (`expirationTypeLabel`)
- Modify: `frontend/src/app/core/shell/notification-bell/notification-bell.component.ts:48` (`typeLabel`)
- Modify: `frontend/src/app/features/admin/notifications-config/notifications-config.component.ts:23` (`TYPE_COLOR`: `var(--purple)`)
- Modify: `frontend/src/app/features/admin/notifications-config/type-edit-dialog/notifications-type-edit-dialog.component.ts:96` (label + placeholder `Backup NAS`)
- Test: `task-labels.spec.ts`, `notification-bell.component.spec.ts`

**Interfaces:**
- Consumes: union de Task 1 (mismo string `service_review`).

- [ ] **Step 1: Tests que fallan** — `expirationTypeLabel('service_review')` → `'Revisión de servicio'`; `typeLabel('service_review')` en la campana → `'Revisión de servicio'`.
- [ ] **Step 2:** `cd frontend && npx ng test --watch=false --include='**/task-labels.spec.ts' --include='**/notification-bell.component.spec.ts'` → FAIL.
- [ ] **Step 3:** Implementar en los 5 archivos.
- [ ] **Step 4:** mismos specs → PASS; `npx ng build` sin errores; suite completa verde.
- [ ] **Step 5:** Commit `feat(vencimientos): Revisión de servicio en Admin, campana y etiquetas`.

### Task 3: Documentación

**Files:**
- Modify: `frontend/src/assets/docs/30-monitoreo.md`, `frontend/src/assets/docs/52-admin-monitoreo.md` (tipo nuevo: qué es, que arranca apagado, que al marcar revisado en InfraDoc el ciclo siguiente abre otro ticket)
- Modify: `docs/infradoc/api.md` (Services: integrado; tabla de call sites → `NotificationsService.getExpirations`)
- Modify: `CLAUDE.md` (regla 5: sumar "revisiones de servicios")
- Modify: `docs/seguimiento-automatizacion.md` (update propuesto: Proceso / Antes vs Ahora / Herramienta / Métrica (sin número) / Estado) — **mostrar a Leandro antes de commitear**

- [ ] **Step 1:** Editar docs.
- [ ] **Step 2:** `cd frontend && npx ng test --watch=false --include='**/docs-sections.spec.ts'` → PASS.
- [ ] **Step 3:** Commit `docs(vencimientos): tipo Revisión de servicio`.

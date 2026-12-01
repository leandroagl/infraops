# Mantenimiento de antivirus (AV_CONTROL) — Diseño v1

**Fecha:** 2026-11-27 · **Branch propuesto:** `feature/av-control-maintenance`

## Objetivo

Hoy `AV_CONTROL` existe como TaskType pero el drawer lo marca como no soportado
(`maintenance-form.component.ts` → `isUnsupported`). Se convierte en un mantenimiento cíclico
con el mismo flujo que el resto (ticket de mantenimiento en Odoo, formulario en el drawer,
desvíos configurables con confirmación del técnico).

ONDRA vende Kaspersky y Trend; las consolas son **multi-cliente** (de partner). La v1 es
**carga manual**: el técnico mira la consola y carga los conteos. La lectura por API de las
consolas queda para una v2.

Los checks surgen de lo relevado con los técnicos que hacen el mantenimiento.

## Fuente de datos

InfraDoc, `GET /software/read.php` (ver `docs/infradoc/api.md` § Licencias), filtrando
`software_client_id` = cliente y `software_type = "Security Software"` (19 filas verificadas).

Campos usados (solo lectura, en vivo, sin cachear — regla 3):
`software_id`, `software_name`, `software_version`, `software_license_type`
(User/Device/vacío), `software_seats`, `software_expire`.

**`software_key` no se mapea, no se guarda y no se loguea** (llega en texto plano).

Un cliente puede tener más de una licencia de seguridad (por ejemplo, durante una migración
de Kaspersky a Trend): la tarea muestra un bloque por licencia.

## Generación

- Frecuencia: igual que el resto, por grupos bimestrales (`ScheduleGroup`).
- `AV_CONTROL` se suma a `V1_TASK_TYPES` en `schedules.service.ts`.
- Requisito de infraestructura (`INFRA_REQUIREMENTS` en `tasks.service.ts`): el cliente tiene
  al menos una licencia `Security Software` activa (no archivada) en InfraDoc. Si no tiene,
  `BadRequestException` → la generación la saltea silenciosamente, igual que los demás tipos.
  Mensaje: `'El cliente no tiene licencias de antivirus (Security Software) en InfraDoc'`.
- Ticket de mantenimiento en Odoo al crear la tarea, con tags, tiempo por defecto y
  descripciones de **Admin → Mantenimientos** (`task_type_config`), igual que el resto.
  `AV_CONTROL` ya aparece en esa pestaña; si no tiene tags, la generación lo avisa
  (`taskTypesWithoutTags`) igual que los demás tipos.
- La descripción por defecto (`task-description-defaults.ts`) pasa a
  `'Control bimestral de antivirus.'`.

## Checks por licencia (orden del formulario)

El orden importa: limpiar los equipos dados de baja antes de contar evita falsos excedidos.

### 1. Equipos que no reportan a la consola

- Equipos sin conexión hace más de N días: número.
  - N es el criterio de la consola (Kaspersky usa 7 por defecto). Se indica en la descripción del
    ticket, que es configurable; no lleva un campo aparte.
- Hostnames: texto opcional.
- Equipos dados de baja y eliminados de la consola: número (liberan licencia, sin acción
  posterior).
- Lo que queda sin reportar se toma como "equipo activo sin agente funcionando" → desvío.

### 2. Licencias vs equipos

- Contratadas: `software_seats` de InfraDoc (solo lectura). Se muestra también el tipo de
  licencia (User/Device): con licencia por usuario, comparar contra equipos puede dar falsos
  excedidos, y el técnico lo tiene que ver.
- Equipos en consola: número (después de la limpieza del check 1).
- % de uso calculado = equipos / contratadas (si `seats` es 0 o null → no se calcula).
- **Excedido** y **muy por debajo** son desvíos (ver abajo). Un uso muy bajo puede indicar
  equipos del cliente sin proteger por responsabilidad nuestra, por eso no se trata como
  tema solo comercial.

### 3. Bases / agente desactualizados

- Equipos con bases de firmas desactualizadas: número.

### 4. Detecciones

- Elementos limpiados de cuarentena (cuarentena/eliminado) desde el control anterior: número.
  Es solo un registro de la acción realizada; no genera desvío (evita ruido).

> **Nota de implementación (final):** la v1 inicial separaba "resueltas automáticamente" y
> "activas / no desinfectadas" (esta última con desvío). Se simplificó a un único campo
> `quarantineCleaned` sin desvío: en la práctica el técnico limpia la cuarentena y lo registra,
> y las detecciones genuinamente sin resolver son raras y se manejan por el ticket que abra.

El vencimiento de la licencia (`software_expire`) se muestra en el bloque como dato. Las alertas
y tickets de vencimiento siguen siendo de `/notifications` y no se duplican acá.

## Payload (jsonb, sin tablas nuevas — regla 7)

```typescript
export interface AvLicenseEntry {
  infradocSoftwareId: number;
  productName: string;          // snapshot de software_name al registrar
  licenseType: string | null;   // snapshot de software_license_type
  seats: number | null;         // snapshot de software_seats
  devicesInConsole: number | null;
  offlineDevices: number | null;
  offlineHostnames: string | null;
  decommissionedRemoved: number | null;
  outdatedDevices: number | null;
  quarantineCleaned: number | null;   // solo registro, no genera desvío
}

export interface AvControlPayload {
  type: 'AV_CONTROL';
  licenses: AvLicenseEntry[];
  notes?: string;
}
```

Los snapshots (`productName`, `seats`, `licenseType`) son el valor que vio el técnico al
registrar el control: forman parte del registro histórico del control, no son un caché de
inventario. La tarea siempre se abre leyendo InfraDoc en vivo.

**Validación:** igual que el resto de los tipos, el DTO del log solo exige que `payload` sea un
objeto: no hay validación estructural por tipo en el backend. Las señales de desvío ignoran los
conteos ausentes o inválidos (no numéricos, negativos) en lugar de fallar.

## Desvíos (mismo patrón que QNAP / Veeam / Windows)

Señales nuevas en `deviation-signals.registry.ts` para `TaskType.AV_CONTROL`. Las reglas
(operador, umbral, habilitado, equipo, tags, título y descripción del ticket) se configuran en
Admin con el ABM de reglas de desvío existente. El técnico ve el banner "Desvío detectado" y
**confirma (crea el ticket en Odoo) o descarta**: nunca se abre un ticket automáticamente.

| `key` | Label | Tipo | Cálculo (entre licencias) | Regla sugerida por defecto |
|---|---|---|---|---|
| `maxLicenseUsagePct` | % de uso de licencias (máximo) | number | max(devices/seats·100) | `gt 100` (excedido) |
| `minLicenseUsagePct` | % de uso de licencias (mínimo) | number | min(devices/seats·100) | `lt 70` (posibles equipos sin proteger) |
| `totalOfflineDevices` | Equipos sin reportar a la consola | number | Σ offlineDevices | `gt 0` |
| `totalOutdatedDevices` | Equipos con bases desactualizadas | number | Σ outdatedDevices | `gt 0` |

(La limpieza de cuarentena no genera señal de desvío: es solo registro.)

Las señales devuelven `null` si no hay datos (por ejemplo, ninguna licencia con `seats`), y
en ese caso no se evalúan. Los umbrales "sugeridos" se cargan desde Admin; no van hardcodeados.

**Contactar al cliente** es parte de la resolución del ticket del desvío y lo hace el técnico.
InfraOps no modela el contacto aparte.

## Cierre de la tarea

Igual que el resto de los mantenimientos:
- Sin desvíos, o desvíos descartados → `DONE`.
- Desvío confirmado → ticket en Odoo → el técnico resuelve → `DONE`.
- No lo puede resolver → escala el mismo ticket a senior → `ESCALATED`.
- No pudo hacerse (por ejemplo, sin acceso a la consola) → `NOT_DONE` con motivo.

## Fuera de alcance (v1)

- Integración por API con las consolas de Kaspersky / Trend (v2: las consolas son
  multi-cliente, así que es viable con una única credencial global por vendor, en Integraciones).
- Protección deshabilitada, cumplimiento de políticas y versión del agente.
- Tendencias históricas por cliente (los datos quedan en el payload para hacerlo después).

## Orden de implementación (TDD, un archivo a la vez)

1. Backend: lectura de licencias de seguridad por cliente desde InfraDoc (servicio + spec).
2. Backend: `INFRA_REQUIREMENTS` / mensaje para `AV_CONTROL` + inclusión en `V1_TASK_TYPES`.
3. Backend: `AvControlPayload` en `log-item.interface.ts` (sin validación por tipo, como el resto).
4. Backend: señales de desvío `AV_CONTROL` + specs.
5. Backend: endpoint para que el drawer traiga las licencias del cliente.
6. Frontend: modelo del payload + formulario AV en el drawer (sacar de `isUnsupported`).
7. Docs: `manual-usuario.md`, CLAUDE.md (si aplica) y una propuesta de update para la cadena de
   mail de automatización (proceso antes en planilla → ahora tarea con desvíos).

## Preguntas abiertas

- Ninguna bloqueante. Los valores por defecto de las reglas (100% / 70%) se confirman con los
  técnicos al cargarlas en Admin.

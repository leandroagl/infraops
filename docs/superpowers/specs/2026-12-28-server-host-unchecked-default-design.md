# Mantenimiento de servidores: nada arranca en OK sin controlar

**Fecha:** 2026-12-28 · **Branch:** `fix/server-host-unchecked-default` · **Estado:** alcance B aprobado por Leandro

## Problema

En `SERVER_HOST_MAINTENANCE`, los hosts Windows (Hyper-V o baremetal) arrancan con updates "Al día" y script
"Ejecutándose ✓", y el BMC de todos los hosts arranca en "Todo OK". Si el técnico no toca nada, se guarda un control OK
que nadie hizo. `WINDOWS_DOMAIN_MAINTENANCE` ya lo resolvió (2026-12-27).

## Objetivo

- Hosts Windows y BMC arrancan en "Sin controlar" (`null`).
- Cada uno admite "No se pudo controlar" con motivo obligatorio.
- No se completa la tarea si falta alguno: toast `Falta controlar: srv-win01, srv-win01 (BMC)` y campos marcados.
- Guardar progreso nunca se bloquea.
- La fila Windows vieja pasa a `app-card-shell`.

## Fuera de alcance

- Exigir el control ESXi para completar (opción C).
- Señales de desvío para este tipo de tarea (hoy no tiene ninguna).
- Validación en backend: el bloqueo es solo del front, igual que en Windows.
- JSON de DC en estos hosts.

## Enfoques

| Enfoque | Resultado |
|---|---|
| **Reusar `app-windows-control-fields` + `windows-control.util`** | Elegido: una sola regla para los dos forms |
| Copiar la lógica en `server-host-form` | Descartado: duplica |
| Mover estos hosts a la tarea Windows | Descartado: separa el control del host de su BMC y su ficha |

Alcance: A (solo Windows), **B (Windows + BMC, elegido)**, C (B + ESXi obligatorio).

## Datos

- `windowsHosts` ya usa `WindowsServerEntry`, que soporta `null`, `notChecked` y `notCheckedReason`: sin cambios.
- `BmcEntry` (front y back): `alertStatus: 'ok' | 'alerta' | null`, más `notChecked?: boolean` y `notCheckedReason?: string`.
- Payload jsonb: sin migración. Los logs viejos se muestran igual.

## Decisiones propias (corregibles)

- Con "No se pudo controlar" en BMC se ocultan y no se guardan estado, alertas, firmware ni BIOS.
- Host sin BMC: se marca "No se pudo controlar" con motivo (ej. "no tiene BMC"). No se saltea solo, porque la IP de BMC
  vacía en InfraDoc puede ser un faltante de la ficha.
- Las tareas con progreso ya guardado conservan los "ok" que se guardaron por defecto: no se distinguen de los reales.
- Colores: sin controlar `info`, no se pudo `warn`, alerta `crit`.

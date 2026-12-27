# Mantenimiento Windows, etapa 1: form confiable — Diseño

**Fecha:** 2026-12-27 · **Tipo de tarea:** `WINDOWS_DOMAIN_MAINTENANCE` · **Etapa 2 (script único): fuera de este documento**

## Por qué

Hoy el control se puede cerrar en verde sin haber entrado a ningún servidor. El log no distingue "está bien" de "nadie miró".

Problemas verificados en el código:

1. Updates y script de reinicio arrancan en `ok`.
2. Un DC sin JSON, o con JSON inválido, se descarta al guardar sin aviso. Un JSON con `is_dc: false` muestra error pero se guarda igual.
3. A los DC no se les controlan updates ni reinicio.
4. Al reabrir, los snapshots se reparten por posición: si se guardó solo el del segundo DC, aparece en el primero.
5. En visitas y terminales se muestra la lista de servidores, pero lo que se elige ahí no se guarda.
6. `21-tipo-dominio.md` describe controles que el form no tiene.

## Objetivo

Que completar la tarea signifique que cada servidor y cada DC fue controlado, o que quedó escrito por qué no se pudo.

**No entra:** disco, uptime, reinicio pendiente, hora, SO sin soporte (etapa 2) · validación en backend (los demás forms
tampoco la tienen) · migrar logs viejos · hosts Windows/Hyper-V del form de servidores, que también arrancan en `ok`
(mismo problema, cambio aparte).

**Sería un fracaso si** guardar progreso a medias se bloqueara, o si un servidor inaccesible impidiera cerrar la tarea.

## Comportamiento

- Todo equipo arranca en **"Sin controlar"**.
- Por equipo se cargan updates y script de reinicio; los DC suman el JSON.
- Check **"No se pudo controlar"** por equipo: reemplaza los campos por un **motivo obligatorio**.
- **Completar** se bloquea si falta algo. Un aviso nombra los equipos pendientes y cada uno queda marcado.
- Sin ningún servidor ni DC en InfraDoc tampoco se completa: aviso "InfraDoc no devolvió servidores Windows para este cliente".
- **Guardar progreso** siempre se puede. Si un DC tiene un JSON inválido, avisa que ese JSON no se guardó.
- Desvío nuevo: **"Algún servidor o DC que no se pudo controlar"**. Se activa en Admin → Mantenimientos → Reglas de desvío, como los demás.
- "Sin controlar" no genera desvío de updates: no es lo mismo que "pendientes".
- La lista de servidores se muestra solo en esta tarea, no en visitas ni terminales.
- Logs viejos: se ven igual; en los DC, updates y reinicio aparecen "Sin controlar".

```
SRV-APP01  192.168.1.20   [Al día ▾] [Ejecutándose ▾]   ☐ No se pudo controlar
SRV-SQL    192.168.1.21   [Sin controlar ▾] [Sin controlar ▾]   ☐ No se pudo controlar
SRV-OLD    192.168.1.30   Motivo: [apagado, avisado al cliente    ]   ☑ No se pudo controlar
```

## Datos (`payload.windows`, jsonb, sin migración)

- `servers[]` pasa a incluir también los DC (`isDc: true`): las señales de updates y reinicio los cubren sin código nuevo.
- `updates` y `restartScript` admiten `null` = sin controlar.
- `notChecked?: true` + `notCheckedReason?: string` cuando no se pudo; en ese caso updates y reinicio van en `null`.
- `domainControllers[]` suma `assetId` para volver a su DC. Sin `assetId` (logs viejos): por `dc_name`, y si no coincide, por
  posición solo cuando la cantidad de snapshots es igual a la de DC.

## Enfoques

| Enfoque | Resultado |
|---|---|
| **"Sin controlar" + motivo por equipo (elegido)** | Queda trazado qué se miró. Un poco más de carga por servidor |
| Solo exigir los campos, sin salida | Un server apagado obliga a mentir para cerrar |
| Ir directo al script único | Resuelve más, pero tarda y deja el verde falso mientras tanto |

## Decisiones propias a revisar

- "No se pudo controlar" es por equipo, no por campo.
- Un DC con acceso pero cuyo script falla se marca "No se pudo controlar" con ese motivo.

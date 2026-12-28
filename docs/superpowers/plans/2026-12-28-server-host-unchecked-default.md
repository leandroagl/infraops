# Servidores: nada arranca en OK sin controlar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En `SERVER_HOST_MAINTENANCE`, hosts Windows y BMC arrancan en "Sin controlar" y no se completa hasta controlarlos o cargar un motivo.

**Architecture:** El form de servidores reusa `app-windows-control-fields` y `windows-control.util`. La conversión valor ↔ entry, hoy privada en `maintenance-form`, pasa al util. El BMC suma el mismo patrón en su propia card.

**Tech Stack:** Angular 22 (NgModules), Angular Material, Karma + Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-28-server-host-unchecked-default-design.md`

## Global Constraints

- TDD; código en inglés, commits en español; solo Angular Material, `appearance="outline"`; avisos por `ToastService`.
- Textos exactos: `Sin controlar`, `No se pudo controlar`, `Motivo`, `Falta controlar: <nombres>`; el BMC se nombra `<host> (BMC)`.
- Guardar progreso nunca se bloquea. Sin migración ni cambios de comportamiento en backend.
- Rutas relativas a `frontend/src/app/features/technician/task-drawer/` (`TD/`).
- Tests, desde `frontend/`: `npm test -- --watch=false --include="**/<archivo>.spec.ts"`.

## Review Focus

1. Escribir un motivo con espacios en el BMC: el entry emitido vuelve como `savedEntry`, así que un trim en `buildEntry` se comería el espacio al tipear (Task 2).
2. Motivo con solo espacios: cuenta como faltante (Tasks 2 y 3).
3. Log viejo con `alertStatus: 'ok'` y sin `notChecked`: se ve igual que hoy (Task 2).
4. `infrastructure` llega después de `readOnly`: los controles recién creados quedan deshabilitados (Task 3).
5. Se cambia de tarea tras un intento fallido: la nueva no aparece marcada (Task 3).

---

### Task 1: Conversión valor ↔ entry compartida

**Files:**
- Modify: `TD/maintenance-form/windows-control.util.ts`, `TD/maintenance-form/maintenance-form.component.ts` (~164 y 240-262)
- Test: `TD/maintenance-form/windows-control.util.spec.ts`

**Interfaces (Produces):**
- `emptyControlValue(): WindowsControlValue`
- `toWindowsEntry(asset: InfraAsset, value: WindowsControlValue): WindowsServerEntry`
- `toControlValue(entry: WindowsServerEntry): WindowsControlValue`

- [ ] **Step 1: Tests que fallan**

```ts
it('emptyControlValue: todo sin controlar', () => {
  expect(emptyControlValue()).toEqual({ updates: null, restartScript: null, notChecked: false, notCheckedReason: '' });
});
it('toWindowsEntry: notChecked descarta valores y recorta el motivo', () => {
  expect(toWindowsEntry(asset, { updates: 'ok', restartScript: 'ok', notChecked: true, notCheckedReason: ' apagado ' }))
    .toEqual({ serverId: asset.assetId, serverName: asset.name, updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado' });
});
it('toWindowsEntry: controlado no agrega notChecked', () => {
  expect(toWindowsEntry(asset, { updates: 'ok', restartScript: 'no_task', notChecked: false, notCheckedReason: '' }))
    .toEqual({ serverId: asset.assetId, serverName: asset.name, updates: 'ok', restartScript: 'no_task' });
});
it('toControlValue: log viejo sin notChecked', () => {
  expect(toControlValue({ serverId: 1, serverName: 'a', updates: 'ok', restartScript: 'ok' }))
    .toEqual({ updates: 'ok', restartScript: 'ok', notChecked: false, notCheckedReason: '' });
});
```

- [ ] **Step 2:** Correr `windows-control.util.spec.ts`. Esperado: no compila, faltan las funciones.
- [ ] **Step 3:** Mover la lógica existente de `maintenance-form` al util y usarla desde ahí; `isDc` lo sigue agregando `maintenance-form`.
- [ ] **Step 4:** Correr `windows-control.util.spec.ts` y `maintenance-form.component.spec.ts`. Esperado: PASS, sin tocar el segundo spec.
- [ ] **Step 5:** Commit `refactor(tasks): conversión del control Windows compartida en el util`.

### Task 2: BMC arranca en "Sin controlar"

**Files:**
- Modify: `BmcEntry` en `frontend/src/app/core/models/maintenance-log.models.ts:138` y `backend/src/maintenance-logs/log-item.interface.ts:168`
- Modify: `TD/server-host-form/bmc-host-card/bmc-host-card.component.{ts,html,scss}`
- Test: `bmc-host-card.component.spec.ts`

**Interfaces (Produces):**
- `BmcEntry`: `alertStatus: 'ok' | 'alerta' | null`, `notChecked?: boolean`, `notCheckedReason?: string`
- `isBmcComplete(entry: BmcEntry | undefined): boolean`, exportada desde `bmc-host-card.component.ts`
- `@Input() showMissing = false`; controles `notCheckedCtrl`, `notCheckedReasonCtrl`

- [ ] **Step 1: Tests que fallan** (los tres existentes que esperan `'ok'` por defecto pasan a `null` / `'info'`)

```ts
it('arranca sin controlar', () => {
  expect(component.buildEntry().alertStatus).toBeNull();
  expect(component.cardState).toBe('info');
});
it('ok elegido a mano', () => {
  component.alertStatusCtrl.setValue('ok');
  expect(component.cardState).toBe('ok');
});
it('notChecked: warn, sin estado ni versiones, motivo sin recortar', () => {
  component.alertStatusCtrl.setValue('ok');
  component.firmwareUpdatedCtrl.setValue(true);
  component.firmwareVersionCtrl.setValue('6.10');
  component.notCheckedCtrl.setValue(true);
  component.notCheckedReasonCtrl.setValue('no tiene ');
  expect(component.cardState).toBe('warn');
  expect(component.buildEntry()).toEqual(
    { hostId: 1, hostName: 'esxi01', alertStatus: null, notChecked: true, notCheckedReason: 'no tiene ' });
});
it('setValue restaura notChecked y lo limpia si el entry no lo trae', () => {
  component.setValue(makeEntry({ alertStatus: null, notChecked: true, notCheckedReason: 'sin acceso' }));
  expect(component.notCheckedReasonCtrl.value).toBe('sin acceso');
  component.setValue(makeEntry({ alertStatus: 'ok' }));
  expect(component.notCheckedCtrl.value).toBeFalse();
  expect(component.cardState).toBe('ok');
});
it('isBmcComplete', () => {
  expect(isBmcComplete(undefined)).toBeFalse();
  expect(isBmcComplete(makeEntry({ alertStatus: null }))).toBeFalse();
  expect(isBmcComplete(makeEntry({ alertStatus: 'ok' }))).toBeTrue();
  expect(isBmcComplete(makeEntry({ alertStatus: 'alerta' }))).toBeTrue();
  expect(isBmcComplete(makeEntry({ alertStatus: null, notChecked: true, notCheckedReason: '  ' }))).toBeFalse();
  expect(isBmcComplete(makeEntry({ alertStatus: null, notChecked: true, notCheckedReason: 'sin acceso' }))).toBeTrue();
});
```

Sumar en el test de `readOnly` que `notCheckedCtrl` queda deshabilitado, y en `bmcChange` que cambiar `notCheckedCtrl` emite.

- [ ] **Step 2:** Correr el spec. Esperado: falla por los controles y la función que faltan.
- [ ] **Step 3:** Implementar la lógica. Los dos controles nuevos entran en el `merge` y en `disableAll`.
- [ ] **Step 4:** Template: opción `Sin controlar` (`[value]="null"`, también `placeholder`); checkbox `No se pudo controlar`; al marcarlo se ocultan los demás campos y aparece `Motivo` (`maxlength="200"`; en solo lectura, texto `Motivo: …`). Con `showMissing` y el control incompleto, borde `--crit-bd` como `.wcf--missing`. En el color del select, usar `--mat-select-enabled-trigger-text-color` (el token actual no existe).
- [ ] **Step 5:** Correr el spec. Esperado: PASS. En `backend/`, `npx tsc --noEmit` sin errores.
- [ ] **Step 6:** Commit `fix(tasks): el BMC arranca sin controlar y admite motivo`.

### Task 3: Hosts Windows y bloqueo al completar

**Files:**
- Modify: `TD/server-host-form/server-host-form.component.{ts,html,scss}`
- Test: `server-host-form.component.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`emptyControlValue`, `toWindowsEntry`, `toControlValue`, más `controlState` e `isControlComplete`) y Task 2 (`isBmcComplete`, `showMissing`)
- Produces: `windowsControls: Map<number, FormGroup>`; `windowsCardState(assetId: number): CardState` (reemplaza `windowsRowState`; `na` → `info`); `missingNames: string[]`; `submitAttempted: boolean`; constructor con `ToastService` como tercer parámetro

- [ ] **Step 1: Tests que fallan** (adaptar los existentes al `FormGroup` y al default `null`; `toast` = `jasmine.createSpyObj('ToastService', ['warn'])`; `setInfra(...hosts)` asigna `infrastructure` y llama a `ngOnChanges`)

```ts
it('host Windows y BMC arrancan sin controlar', () => {
  setInfra(makeWinHost());
  const p = component.buildPayload();
  expect(p.windowsHosts![0].updates).toBeNull();
  expect(p.windowsHosts![0].restartScript).toBeNull();
  expect(p.bmc![0].alertStatus).toBeNull();
  expect(component.windowsCardState(2)).toBe('info');
});
it('completar sin controlar avisa y no emite', () => {
  setInfra(makeWinHost());
  const spy = spyOn(component.requestComplete, 'emit');
  component.submit();
  expect(toast.warn).toHaveBeenCalledWith('Falta controlar: srv-win01, srv-win01 (BMC)');
  expect(component.submitAttempted).toBeTrue();
  expect(spy).not.toHaveBeenCalled();
});
it('completa con todo controlado o con motivo; recorta el del BMC', () => {
  setInfra(makeWinHost());
  component.windowsControls.get(2)!.patchValue({ updates: 'ok', restartScript: 'ok' });
  component.onBmcChange({ hostId: 2, hostName: 'srv-win01', alertStatus: null, notChecked: true, notCheckedReason: 'no tiene ' });
  const spy = spyOn(component.requestComplete, 'emit');
  component.submit();
  expect(spy.calls.mostRecent().args[0]!.bmc![0].notCheckedReason).toBe('no tiene');
});
it('motivo solo con espacios no alcanza', () => {
  setInfra(makeWinHost());
  component.windowsControls.get(2)!.patchValue({ notChecked: true, notCheckedReason: '  ' });
  expect(component.missingNames).toContain('srv-win01');
});
it('ESXi: el control sin ejecutar no bloquea, el BMC sí', () => {
  expect(component.missingNames).toEqual(['esxi01 (BMC)']);
});
it('guardar progreso no se bloquea', () => {
  const spy = spyOn(component.requestSave, 'emit');
  component.save();
  expect(spy).toHaveBeenCalled();
  expect(toast.warn).not.toHaveBeenCalled();
});
it('infrastructure posterior a readOnly: controles deshabilitados', () => {
  component.readOnly = true;
  setInfra(makeWinHost());
  expect(component.windowsControls.get(2)!.disabled).toBeTrue();
});
it('cambiar de tarea limpia submitAttempted', () => {
  component.submit();
  component.task = { ...makeTask(), id: '9' };
  component.ngOnChanges({ task: {} as any });
  expect(component.submitAttempted).toBeFalse();
});
```

Sumar: restaurar un log con `notChecked` conserva el motivo.

- [ ] **Step 2:** Correr el spec. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Leer los grupos con `getRawValue()` (en solo lectura están deshabilitados). El default de `bmc` en `buildPayload` pasa a `alertStatus: null`. Faltantes por host, en orden: Windows y después BMC.
- [ ] **Step 4:** Template: la fila `.shf-win-row` pasa a `app-card-shell` (título = nombre, `sub` = IP, `[collapsible]="false" [expanded]="true"`) con `app-windows-control-fields` adentro; `[showMissing]="submitAttempted && !readOnly"` en esa card y en la del BMC. Borrar `selectClass`, `getWindowsCtrl` y los estilos `.shf-win-*` y `.shf-sel--*` que queden sin uso.
- [ ] **Step 5:** Correr el spec y después la suite completa del front (`npm test -- --watch=false`). Esperado: PASS.
- [ ] **Step 6:** Commit `fix(tasks): hosts Windows arrancan sin controlar y completar exige el control`.

### Task 4: Documentación

**Files:** Modify `frontend/src/assets/docs/20-tipo-servidores.md`, `CLAUDE.md` (regla 7)

- [ ] **Step 1:** Manual: hosts Windows y BMC arrancan en "Sin controlar"; para completar hay que controlarlos o marcar "No se pudo controlar" con motivo (ej. "no tiene BMC").
- [ ] **Step 2:** `CLAUDE.md`, párrafo Windows de la regla 7: la misma regla vale para hosts Windows y BMC de `SERVER_HOST_MAINTENANCE`; el control ESXi no bloquea.
- [ ] **Step 3:** Commit `docs(tasks): control obligatorio de hosts Windows y BMC`, con spec y plan incluidos.

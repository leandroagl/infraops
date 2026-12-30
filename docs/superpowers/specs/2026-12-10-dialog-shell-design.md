# Popups (MatDialog) — formato único con `app-dialog-shell`

Mockup aprobado: `docs/mockups/dialogs-v1.html` (dirección **A: header tintado**).

## Por qué

Los popups se ven apagados y todos iguales: sin color ni jerarquía, cada uno arma su header/footer,
anchos a mano (420–720px), campos apilados a ancho completo, botones e íconos (emojis) inconsistentes.

## Objetivo / no-objetivos

- **Objetivo:** color = intención, jerarquía clara (header > secciones > campos), tamaños fijos, grilla,
  botones iguales en todo el sistema.
- **No-objetivo:** cambiar lógica, validaciones ni contenido de los popups. No tocar drawers ni cards.
- **Anti-objetivo:** que cada popup vuelva a armar su header a mano.

## Enfoques considerados

1. **`app-dialog-shell` en `shared/` + CSS global** (elegido) — igual que `card-shell`; header/✕/pie/color
   en un solo lugar; migración de a uno.
2. Solo CSS global sobre `mat-dialog-title/content/actions` — no unifica ícono/subtítulo/✕; descartado.
3. Shell + `DialogService` propio — capa extra sobre MatDialog sin necesidad; descartado.

## Diseño

**`app-dialog-shell`** (`shared/components/dialog-shell`, no standalone, en `SharedModule`)
- Inputs: `title`, `subtitle?`, `intent: 'accent' | 'ok' | 'warn' | 'crit' | TaskType-color` (default `accent`),
  `closable = true`.
- Slots: `[icon]` (SVG inline, stroke, `currentColor`), cuerpo por defecto (scroll propio), `[actions]` (pie),
  `[foot-note]` (texto a la izquierda del pie, ej. "Cambios sin guardar").
- Header: barra 3px superior del color, degradé `--c-bg` → transparente, borde inferior `--c-bd`, ícono en
  caja 34px, título 15px/600, subtítulo 11.5px `--tx-md`, ✕ (`mat-icon-button`, `mat-dialog-close`).
- Pie: banda `rgba(0,0,0,.18)` con borde superior; Cancelar siempre `mat-stroked-button`, primario a la
  derecha; botón primario toma el color del intent (crit → rojo, warn → amarillo).
- Intent → tokens `--c/--c-bg/--c-bd` (accent, ok, warn, crit, srv, ups, av, nas, net, purple…).

**`app-dialog-section`**: título `.sec-label` + contenedor de grilla. (Si alcanza con `.sec-label` + clase,
no se crea componente — decide el builder.)

**CSS global** (`styles/components.scss` + `styles.scss`):
- Tamaños vía `panelClass`: `dlg-sm` 420 · `dlg-md` 560 · `dlg-lg` 760 (`maxWidth: 92vw`). Se eliminan los
  `width:` a mano en los `dialog.open`.
- Superficie del popup un tono sobre `--elevated` (`#222a35`, nuevo token `--dialog`), borde `--border-md`,
  sombra fuerte; backdrop `rgba(5,7,10,.62)` + `blur(2px)`.
- Grilla `.dlg-grid` de 12 columnas (`gap 14px 12px`) + `.c3/.c4/.c6/.c8/.c12`.
- Se retiran `.dialog-header/.dialog-body/.dialog-footer/.dialog-form` cuando ya nadie los use.

**Intención por popup** (propuesta, revisable al migrar cada uno):

| Popup | Tamaño | Intent |
|---|---|---|
| confirm-dialog (shared) | sm | crit (inputs para label/intent del botón) |
| confirm-close-dialog | sm | ok (DONE) · warn (con alertas o NOT_DONE) |
| password-display | sm | ok |
| task-create | md | accent |
| user-form | md | accent |
| backups-config | md | bkp |
| unifi-site | md | net |
| rotation-modal | md | accent |
| signal-texts | lg | accent |
| notifications type-edit | lg | accent |
| urgent-tickets | lg | warn |
| task-edit (config tipo de tarea) | lg | color del TaskType |

## Orden

1. Shell + CSS global (TDD del shell). 2. Migrar `confirm-dialog` (el más usado). 3. Resto, de a uno,
con verificación visual de cada uno.

## Queda al builder

Set de SVGs por popup, si `dialog-section` es componente o clase, mapeo exacto TaskType → token.
Actualizar CLAUDE.md (sección "Cards de drawer" → agregar "Popups") y `docs/mockups/design-system.md`.

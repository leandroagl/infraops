import { animate, style, transition, trigger } from '@angular/animations';

/**
 * Motion del sistema: sutil y amigable. Mismos valores que los tokens CSS
 * `--dur-fast` / `--dur` / `--ease-out` de tokens.scss (Angular animations no lee CSS vars).
 */
export const MOTION = {
  fast: 140,
  base: 200,
  ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;

const base = `${MOTION.base}ms ${MOTION.ease}`;
const fast = `${MOTION.fast}ms ${MOTION.ease}`;

/** Lo que se colapsa: alto + paddings, así la fila/cuerpo no "salta" al final. */
const collapsed = { height: 0, paddingTop: 0, paddingBottom: 0, minHeight: 0, opacity: 0, overflow: 'hidden' };
const expanded  = { height: '*', paddingTop: '*', paddingBottom: '*', minHeight: '*', opacity: 1, overflow: 'hidden' };

/**
 * Cuerpo de una card colapsable (`*ngIf="isOpen(g)" @expandCollapse`).
 * Mientras corre bloquea las animaciones de los hijos: al abrir solo se despliega el bloque, no fila por fila.
 */
export const expandCollapse = trigger('expandCollapse', [
  transition(':enter', [style(collapsed), animate(base, style(expanded))]),
  transition(':leave', [style(expanded), animate(fast, style(collapsed))]),
]);

/**
 * Fila de una lista filtrable (`*ngFor ... @listItem`): entra/sale suave al buscar o filtrar.
 * No corre en el render inicial si el contenedor entra con su propia animación (p. ej. `@expandCollapse`)
 * o si la vista la desactiva con `[@.disabled]`.
 */
export const listItem = trigger('listItem', [
  transition(':enter', [style(collapsed), animate(base, style(expanded))]),
  transition(':leave', [style(expanded), animate(fast, style(collapsed))]),
]);

/**
 * Contenedor de una lista (card `.dr-group`): aparece con un fade suave y, mientras tanto,
 * bloquea el `@listItem` de sus filas → la carga inicial no anima fila por fila.
 */
export const listHost = trigger('listHost', [
  transition(':enter', [style({ opacity: 0 }), animate(base, style({ opacity: 1 }))]),
  transition(':leave', [animate(fast, style({ opacity: 0 }))]),
]);

/** Respeta la preferencia del SO; las animaciones de Angular no las apaga la media query de CSS. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

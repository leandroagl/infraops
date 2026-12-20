import { renderTemplate } from '../common/render-template';
import type { EffectiveRuleTicketConfig } from './monitoring-signal-rules.service';

/**
 * Título y descripción del ticket con los textos de la regla (o los default). Variables: {cliente}, {señal}, {detalle}.
 * Una plantilla sin {detalle} no pierde el detalle del ítem: se agrega al final.
 */
export function buildTicketTexts(
  rule: Pick<EffectiveRuleTicketConfig, 'ticketTitle' | 'ticketDescription'>,
  defaults: { title: string; description: string },
  vars: { cliente: string; 'señal': string; detalle: string },
): { title: string; description: string } {
  const descriptionTemplate = rule.ticketDescription ?? defaults.description;
  const rendered = renderTemplate(descriptionTemplate, vars);
  return {
    title: renderTemplate(rule.ticketTitle ?? defaults.title, vars),
    description: descriptionTemplate.includes('{detalle}') ? rendered : `${rendered}\n\n${vars.detalle}`,
  };
}

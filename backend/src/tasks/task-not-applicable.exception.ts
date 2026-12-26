import { BadRequestException } from '@nestjs/common';

/**
 * El tipo de tarea no corresponde a este cliente (no tiene ese equipamiento o servicio). Sigue siendo un 400 al crear
 * una tarea suelta; la generación del ciclo la distingue de los errores que alguien tiene que corregir.
 */
export class TaskNotApplicableException extends BadRequestException {}

import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { SlaDigestController } from './sla-digest.controller';

/** AuditConfigChangeInterceptor registra el último segmento de la ruta del PATCH: tiene que identificar al resumen. */
describe('SlaDigestController — ruta del PATCH auditada', () => {
  it('PATCH /sla-digest (el último segmento es sla-digest)', () => {
    const handler = SlaDigestController.prototype.patchConfig;
    expect(Reflect.getMetadata(PATH_METADATA, SlaDigestController)).toBe('sla-digest');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.PATCH);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('/');
  });
});

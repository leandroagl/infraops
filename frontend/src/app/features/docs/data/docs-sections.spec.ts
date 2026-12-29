import { DOCS_SECTIONS, DocSection } from './docs-sections';

describe('DOCS_SECTIONS', () => {
  it('es un array no vacío', () => {
    expect(Array.isArray(DOCS_SECTIONS)).toBeTrue();
    expect(DOCS_SECTIONS.length).toBeGreaterThan(0);
  });

  it('cada sección tiene los campos requeridos', () => {
    DOCS_SECTIONS.forEach((s: DocSection) => {
      expect(s.id).toBeTruthy();
      expect(s.title).toBeTruthy();
      expect(s.file).toBeTruthy();
      expect(s.group).toBeTruthy();
      expect(Array.isArray(s.roles)).toBeTrue();
      expect(s.roles.length).toBeGreaterThan(0);
    });
  });

  it('no hay ids duplicados', () => {
    const ids = DOCS_SECTIONS.map(s => s.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('los archivos siguen el patrón NN-nombre.md', () => {
    const pattern = /^\d{2}-.+\.md$/;
    DOCS_SECTIONS.forEach(s => {
      expect(pattern.test(s.file))
        .withContext(`archivo "${s.file}" no cumple el patrón`)
        .toBeTrue();
    });
  });

  it('los roles solo contienen valores válidos', () => {
    const valid = new Set(['ADMIN', 'TL', 'COORDINATOR', 'TECHNICIAN', '*']);
    DOCS_SECTIONS.forEach(s => {
      s.roles.forEach(r => {
        expect(valid.has(r))
          .withContext(`rol "${r}" en sección "${s.id}" no es válido`)
          .toBeTrue();
      });
    });
  });

  it('las secciones universales tienen roles ["*"]', () => {
    const universal = ['que-es', 'acceso', 'perfil', 'notif-app', 'tareas', 'ejecucion', 'estados', 'monitoreo', 'clientes'];
    universal.forEach(id => {
      const section = DOCS_SECTIONS.find(s => s.id === id);
      expect(section).toBeTruthy(`sección "${id}" no encontrada`);
      expect(section!.roles).toContain('*');
    });
  });

  it('Vencimientos ya no es sección propia (se documenta dentro de Monitoreo)', () => {
    expect(DOCS_SECTIONS.find(s => s.id === 'vencimientos')).toBeUndefined();
  });

  it('Equipo la ven ADMIN, TL y Coordinación, no los técnicos', () => {
    const section = DOCS_SECTIONS.find(s => s.id === 'equipo');
    expect(section?.group).toBe('Módulos');
    expect([...(section?.roles ?? [])].sort()).toEqual(['ADMIN', 'COORDINATOR', 'TL']);
  });

  it('las secciones de administración solo son visibles para ADMIN', () => {
    const admin = DOCS_SECTIONS.filter(s => s.group === 'Administración');
    expect(admin.map(s => s.id)).toContain('usuarios');
    expect(admin.map(s => s.id)).toContain('admin-integraciones');
    admin.forEach(s => expect(s.roles).withContext(s.id).toEqual(['ADMIN']));
  });
});

import { compareVms, shortVmName } from './vm-compare';

describe('vm-compare', () => {
  it('shortVmName recorta, pasa a minúsculas y saca el dominio', () => {
    expect(shortVmName(' SQL02.cliente.local ')).toBe('sql02');
  });

  it('compareVms devuelve VMs de ESXi sin documentar y documentadas que no están en ESXi', () => {
    const result = compareVms(['sql02', 'DC01'], ['SQL02.cliente.local', 'VEEAM-PROXY']);
    expect(result.undocumented).toEqual(['VEEAM-PROXY']);
    expect(result.notInEsxi).toEqual(['DC01']);
  });

  it('compareVms sin diferencias devuelve listas vacías', () => {
    expect(compareVms(['A'], ['a'])).toEqual({ undocumented: [], notInEsxi: [] });
  });
});

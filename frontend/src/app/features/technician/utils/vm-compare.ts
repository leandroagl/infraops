/** Nombre corto de una VM para comparar ESXi con InfraDoc: sin dominio, recortado y en minúsculas. */
export function shortVmName(name: string): string {
  return name.trim().split('.')[0].toLowerCase();
}

/**
 * Cruza las VMs vinculadas en InfraDoc con las que corren en ESXi.
 * Devuelve los nombres originales: `undocumented` (están en ESXi, no en InfraDoc)
 * y `notInEsxi` (documentadas pero no corren en el host, posible baja).
 */
export function compareVms(linked: string[], esxi: string[]): { undocumented: string[]; notInEsxi: string[] } {
  const linkedSet = new Set(linked.map(shortVmName));
  const esxiSet = new Set(esxi.map(shortVmName));
  return {
    undocumented: esxi.filter(n => !linkedSet.has(shortVmName(n))),
    notInEsxi: linked.filter(n => !esxiSet.has(shortVmName(n))),
  };
}

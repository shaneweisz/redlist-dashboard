/** The species a literature request is about: `sis`, an assessed species' id, or else `col`, a CoL id. Null for neither. */
export function parseSpeciesParams(p: URLSearchParams): { sisTaxonId?: number; colId?: string } | null {
  const sis = p.get("sis"), col = p.get("col");
  if (sis != null) return /^[1-9]\d{0,14}$/.test(sis) ? { sisTaxonId: Number(sis) } : null;
  return col && /^[A-Za-z0-9]+$/.test(col) ? { colId: col } : null;
}

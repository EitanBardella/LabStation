/**
 * Reconstrucción de líneas de texto a partir de los ítems que devuelve pdf.js
 * (getTextContent). Puro: no depende de pdf.js.
 */

export interface PdfTextItem {
  str: string;
  /** Posición x del origen del texto (transform[4]). */
  x: number;
  /** Posición y de la línea base (transform[5]); crece hacia arriba. */
  y: number;
  /** Ancho del ítem en unidades de página. */
  width?: number;
  /** Alto aproximado (tamaño de fuente). */
  height?: number;
  hasEOL?: boolean;
}

/**
 * Agrupa los ítems de UNA página por línea base (con tolerancia relativa al
 * tamaño de fuente), ordena cada línea por x e inserta un espacio cuando hay
 * un hueco horizontal entre ítems.
 */
export function itemsToLines(items: readonly PdfTextItem[]): string[] {
  const usable = items.filter((it) => it.str.length > 0 && Number.isFinite(it.x) && Number.isFinite(it.y));
  if (usable.length === 0) return [];
  const sorted = [...usable].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PdfTextItem[][] = [];
  for (const it of sorted) {
    const tol = Math.max(2, (it.height ?? 10) * 0.4);
    const row = rows.find((r) => Math.abs(r[0]!.y - it.y) <= tol);
    if (row) row.push(it);
    else rows.push([it]);
  }
  rows.sort((a, b) => b[0]!.y - a[0]!.y);
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let out = '';
    let prevEnd: number | undefined;
    for (const it of row) {
      if (prevEnd !== undefined) {
        const gap = it.x - prevEnd;
        const space = (it.height ?? 10) * 0.15;
        if (gap > space && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
      }
      out += it.str;
      prevEnd = it.x + (it.width ?? it.str.length * (it.height ?? 10) * 0.5);
    }
    return out.replace(/\s+/g, ' ').trim();
  }).filter((l) => l.length > 0);
}

/** Une las páginas en un texto con saltos de línea. */
export function pagesToText(pages: readonly (readonly PdfTextItem[])[]): string {
  return pages.map((p) => itemsToLines(p).join('\n')).join('\n');
}

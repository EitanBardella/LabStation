import { describe, expect, it } from 'vitest';
import { itemsToLines, pagesToText } from '../parser/pdfLines';

describe('Líneas a partir de ítems de pdf.js', () => {
  it('agrupa por línea base, ordena por x e inserta espacios por hueco', () => {
    const items = [
      { str: 'PRÁCTICO N° 1', x: 160, y: 700, width: 90, height: 12 },
      { str: 'TRABAJO', x: 100, y: 700.5, width: 55, height: 12 },
      { str: 'Objetivo:', x: 100, y: 680, width: 50, height: 11 },
      { str: 'medir', x: 152, y: 680, width: 30, height: 11 },
      { str: 'dos', x: 100, y: 660, width: 20, height: 11 },
      { str: 'partes', x: 120, y: 660, width: 36, height: 11 },
    ];
    expect(itemsToLines(items)).toEqual(['TRABAJO PRÁCTICO N° 1', 'Objetivo: medir', 'dospartes']);
  });
  it('une páginas', () => {
    expect(pagesToText([[{ str: 'a', x: 0, y: 10 }], [{ str: 'b', x: 0, y: 10 }]])).toBe('a\nb');
  });
});

import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseNumber, parsePastedGrid } from '../tabular/parsePaste';

describe('Pegado desde Excel / CSV', () => {
  it('TSV de Excel en español (coma decimal) con encabezado', () => {
    const text = 'Concentración\tAbs 1\tAbs 2\r\n0,00005\t0,212\t0,215\r\n1,0E-04\t0,437\t\r\n';
    const g = parsePastedGrid(text);
    expect(g.delimiter).toBe('\t');
    expect(g.header).toEqual(['Concentración', 'Abs 1', 'Abs 2']);
    expect(g.rows).toEqual([[0.00005, 0.212, 0.215], [1.0e-4, 0.437, null]]);
    expect(g.invalid).toEqual([]);
  });

  it('CSV con punto y coma', () => {
    const g = parsePastedGrid('x;y\n1,5;2,25\n');
    expect(g.delimiter).toBe(';');
    expect(g.rows).toEqual([[1.5, 2.25]]);
  });

  it('CSV con coma y punto decimal, sin encabezado', () => {
    const g = parsePastedGrid('0.00005,0.212\n0.0001,0.437');
    expect(g.header).toBeNull();
    expect(g.rows).toEqual([[0.00005, 0.212], [0.0001, 0.437]]);
  });

  it('marca celdas no numéricas', () => {
    const g = parsePastedGrid('1\tabc\n2\t3');
    expect(g.header).toBeNull();
    expect(g.invalid).toEqual([{ row: 0, col: 1, text: 'abc' }]);
  });

  it('parseNumber: formatos varios', () => {
    expect(parseNumber('1.5×10^-4', false)).toBe(1.5e-4);
    expect(parseNumber('1,5x10-4', true)).toBe(1.5e-4);
    expect(parseNumber('−0,25', true)).toBe(-0.25);
    expect(parseNumber('1.234,5', true)).toBe(1234.5);
    expect(parseNumber('  ', true)).toBeNull();
    expect(Number.isNaN(parseNumber('n/d', true))).toBe(true);
  });

  it('detectDelimiter', () => {
    expect(detectDelimiter('a,b')).toBe(',');
    expect(detectDelimiter('a;b')).toBe(';');
    expect(detectDelimiter('a\tb')).toBe('\t');
  });
});

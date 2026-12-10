import { describe, expect, it } from 'vitest';
import { mpn3x3, mpnMle, mpnWater } from '../microbiology/mpn';
import { MPN_10_TUBES, MPN_3X3_TABLE } from '../microbiology/mpnTables';

describe('NMP 3×3 (Manual 118, Anexo I.3)', () => {
  it('0-0-0 → < 3; 3-2-1 → 150; 3-3-0 → 240 (primera serie 10⁻¹)', () => {
    expect(mpn3x3({ pattern: [0, 0, 0] }).value.text).toBe('< 3 NMP/g');
    expect(mpn3x3({ pattern: [3, 2, 1] }).value.text).toBe('150 NMP/g');
    expect(mpn3x3({ pattern: [3, 3, 0] }).value.index).toBe(240);
  });

  it('desplaza por 10^(k−1) con otra dilución inicial', () => {
    expect(mpn3x3({ pattern: [3, 2, 1], firstK: 2 }).value.index).toBe(1500);
    expect(mpn3x3({ pattern: [0, 0, 0], firstK: 3 }).value.text).toBe('< 300 NMP/g');
    expect(mpn3x3({ pattern: [3, 3, 3] }).value.text).toBe('> 1100 NMP/g');
  });

  it('combinación fuera de tabla: advierte que es improbable y rotula el valor calculado', () => {
    const r = mpn3x3({ pattern: [0, 3, 3] });
    expect(r.value.source).toBe('calculated');
    expect(r.warnings.map((w) => w.code)).toContain('mpn-improbable');
  });

  it('el IC del 3×3 es calculado y contiene el índice', () => {
    const r = mpn3x3({ pattern: [3, 2, 1] });
    expect(r.value.ci?.source).toBe('calculated');
    expect(r.value.ci!.lower!).toBeLessThan(150);
    expect(r.value.ci!.upper!).toBeGreaterThan(150);
  });

  it('validación de la transcripción: la máxima verosimilitud reproduce cada índice de la tabla (±6 %)', () => {
    const off: string[] = [];
    for (const [key, table] of Object.entries(MPN_3X3_TABLE)) {
      const p = key.split('-').map(Number);
      const mle = mpnMle(p.map((positives, i) => ({ n: 3, positives, amount: 10 ** -(1 + i) })));
      if (Math.abs(mle - table) / table > 0.06) off.push(`${key}: tabla ${table}, MLE ${mle.toFixed(2)}`);
    }
    expect(off).toEqual([]);
  });
});

describe('NMP agua potable (APHA 9221 B)', () => {
  it('10 tubos: 0/10 → < 1,1; 2/10 → 2,2 con IC de la tabla', () => {
    expect(mpnWater({ series: '10x10', positives: 0 }).value.text).toBe('< 1,1 NMP/100 mL');
    const two = mpnWater({ series: '10x10', positives: 2 });
    expect(two.value.text).toBe('2,2 NMP/100 mL');
    expect(two.value.ci).toEqual({ lower: 0.37, upper: 8.2, source: 'table' });
    expect(mpnWater({ series: '10x10', positives: 10 }).value.text).toBe('> 23 NMP/100 mL');
  });

  it('fila 6 de la tabla: índice 9,2 sin IC por la errata del manual', () => {
    const r = mpnWater({ series: '10x10', positives: 6 });
    expect(r.value.index).toBe(9.2);
    expect(r.value.ci).toBeNull();
    expect(r.warnings.map((w) => w.code)).toContain('ci-unavailable');
  });

  it('validación de la transcripción: la fórmula exacta reproduce los índices de la tabla de 10 tubos', () => {
    for (let p = 1; p <= 9; p++) {
      const exact = -10 * Math.log(1 - p / 10);
      expect(Number(exact.toPrecision(2))).toBe(MPN_10_TUBES[p]!.index);
    }
  });

  it('5 tubos × 20 mL (calculado): 0 → < 1,1; 1 → 1,1', () => {
    const zero = mpnWater({ series: '5x20', positives: 0 });
    expect(zero.value.text).toBe('< 1,1 NMP/100 mL');
    expect(zero.warnings.map((w) => w.code)).toContain('mpn-calculated');
    expect(mpnWater({ series: '5x20', positives: 1 }).value.text).toBe('1,1 NMP/100 mL');
    expect(mpnWater({ series: '5x20', positives: 5 }).value.text).toBe('> 8,0 NMP/100 mL');
  });
});

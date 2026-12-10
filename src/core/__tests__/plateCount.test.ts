import { describe, expect, it } from 'vitest';
import { microPlateCount } from '../microbiology/plateCount';

// Manual UADE 118, Sección A, Cuestionario, ejercicio 10 (agua potable, APHA 9215 B, 30–300).
const water = (p0: (number | null)[], p1: (number | null)[]) => microPlateCount({
  profile: 'iso-30-300', matrix: 'mL',
  dilutions: [{ k: 0, volumeMl: 1, plates: p0 }, { k: 1, volumeMl: 1, plates: p1 }],
});

describe('Recuento en placa', () => {
  it('Ej. 10, muestra A: sin desarrollo → < 1 UFC/mL', () => {
    const r = water([0, 0], [0, 0]);
    expect(r.value.method).toBe('none');
    expect(r.value.text).toBe('< 1 UFC/mL');
  });

  it('Ej. 10, muestra B: 42 y 45 en 1 mL → 44 UFC/mL', () => {
    const r = water([42, 45], [4, 2]);
    expect(r.value.method).toBe('single');
    expect(r.value.exact).toBe(43.5);
    expect(r.value.text).toBe('44 UFC/mL');
  });

  it('Ej. 10, muestra C: 3 y 5 → 4 UFC/mL estimado, con advertencia', () => {
    const r = water([3, 5], [0, 0]);
    expect(r.value.method).toBe('estimated-low');
    expect(r.value.text).toBe('4 UFC/mL (estimado)');
    expect(r.warnings.map((w) => w.code)).toContain('count-estimated');
  });

  it('FIL 145: S. aureus en Baird-Parker, 0,5 mL × 2 en 10⁻¹, 4/5 coagulasa (+) → 3,2×10² UFC/g', () => {
    const r = microPlateCount({
      profile: 'fil-10-300', matrix: 'g', mode: 'confirmed', sumPlates: true,
      categories: [{ label: 'Típicas', nPos: 4, nTested: 5 }],
      dilutions: [{ k: 1, volumeMl: 0.5, plates: [], categoryCounts: [[18], [22]] }],
    });
    expect(r.value.exact).toBeCloseTo(320, 9);
    expect(r.value.text).toBe('3,2×10² UFC/g');
  });

  it('confirmación con placas estándar de 1 mL y dos categorías (promedio)', () => {
    const r = microPlateCount({
      profile: 'vrb-10-150', matrix: 'g', mode: 'confirmed',
      categories: [{ label: 'Típicas', nPos: 5, nTested: 5 }, { label: 'Atípicas', nPos: 1, nTested: 5 }],
      dilutions: [{ k: 1, volumeMl: 1, plates: [], categoryCounts: [[40, 10], [50, 20]] }],
    });
    // (40 + 10·0,2 + 50 + 20·0,2) / 2 × 10 = 480
    expect(r.value.exact).toBeCloseTo(480, 9);
    expect(r.value.text).toBe('4,8×10² UFC/g');
  });

  it('media ponderada ISO 7218 con dos diluciones consecutivas en rango', () => {
    const r = microPlateCount({
      profile: 'fil-10-300', matrix: 'g',
      dilutions: [{ k: 2, volumeMl: 1, plates: [168, 215] }, { k: 3, volumeMl: 1, plates: [14, 25] }],
    });
    // 422 / (1 · 2,2 · 10⁻²) = 19 181,8…
    expect(r.value.method).toBe('weighted');
    expect(r.value.exact).toBeCloseTo(422 / 0.022, 6);
    expect(r.value.text).toBe('1,9×10⁴ UFC/g');
    expect(r.warnings).toHaveLength(0);
  });

  it('Ej. 11 del manual: 215/180 en 1 mL y 235/221 en 10⁻¹ → advierte la relación entre diluciones', () => {
    const r = water([215, 180], [235, 221]);
    expect(r.value.method).toBe('weighted');
    expect(r.warnings.map((w) => w.code)).toContain('dilution-ratio');
  });

  it('límites de detección según el volumen: < 10 (1 mL en 10⁻¹), < 100 (0,1 mL) y < 10 (0,5 mL × 2 sumadas)', () => {
    const one = microPlateCount({ profile: 'iso-30-300', matrix: 'g', dilutions: [{ k: 1, volumeMl: 1, plates: [0, 0] }] });
    const tenth = microPlateCount({ profile: 'iso-30-300', matrix: 'g', dilutions: [{ k: 1, volumeMl: 0.1, plates: [0, 0] }] });
    const half = microPlateCount({ profile: 'fil-10-300', matrix: 'g', sumPlates: true, dilutions: [{ k: 1, volumeMl: 0.5, plates: [0, 0] }] });
    expect(one.value.text).toBe('< 10 UFC/g');
    expect(tenth.value.text).toBe('< 100 UFC/g');
    expect(half.value.text).toBe('< 10 UFC/g');
  });

  it('agua del ej. 18: incontable en tal cual, 190/128 en 10⁻¹ → 1,6×10³ UFC/mL', () => {
    const r = microPlateCount({
      profile: 'iso-30-300', matrix: 'mL',
      dilutions: [{ k: 0, volumeMl: 1, plates: ['incontable', 'incontable'] }, { k: 1, volumeMl: 1, plates: [190, 128] }, { k: 2, volumeMl: 1, plates: [15, 12] }],
    });
    expect(r.value.text).toBe('1,6×10³ UFC/mL');
  });

  it('valida la confirmación', () => {
    expect(() => microPlateCount({
      profile: 'fil-10-300', matrix: 'g', mode: 'confirmed', categories: [{ label: 'T', nPos: 6, nTested: 5 }],
      dilutions: [{ k: 1, volumeMl: 1, plates: [], categoryCounts: [[10]] }],
    })).toThrow(/n_pos/);
  });

  it('duplicado partido (35 y 29): estimado, con un aviso que no afirma que ninguna placa llega a 30', () => {
    const r = microPlateCount({ profile: 'iso-30-300', matrix: 'g', dilutions: [{ k: 1, volumeMl: 1, plates: [35, 29] }, { k: 2, volumeMl: 1, plates: [3, 2] }] });
    expect(r.value.method).toBe('estimated-low');
    expect(r.value.rounded.text).toBe('3,2×10²');
    const msg = r.warnings.find((w) => w.code === 'count-estimated')!.message;
    expect(msg).toContain('35 y 29');
    expect(msg).not.toContain('Ninguna placa alcanza');
  });

  it('placa contada en una fracción: el conteo se multiplica por el factor y se aclara', () => {
    const r = microPlateCount({
      profile: 'iso-30-300', matrix: 'g',
      dilutions: [{ k: 1, volumeMl: 1, plates: [60, 220], fractions: [{ factor: 4, label: '1 cuadrante, ×4' }, null] }],
    });
    // (60·4 + 220) / 2 = 230 → 230 / 10⁻¹ = 2300
    expect(r.value.exact).toBeCloseTo(2300);
    expect(r.value.text).toBe('2,3×10³ UFC/g (estimado por fracción de placa)');
    expect(r.warnings.some((w) => w.code === 'count-fraction')).toBe(true);
    expect(r.steps.some((s) => s.substitution === 'C = 60 × 4' && s.result === '240')).toBe(true);
  });
});

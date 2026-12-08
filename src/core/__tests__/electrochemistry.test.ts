import { describe, expect, it } from 'vitest';
import { FARADAY, R_GAS, nernst, nernstSlope, segmentIntersection, titrationDerivatives } from '../instrumental/electrochemistry';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

describe('Nernst', () => {
  it('factor 0.05916 V a 25 °C', () => {
    expect(nernstSlope(25)).toBeCloseTo(0.05916, 5);
  });
  it('Fe³⁺/Fe²⁺ con Q = 0.1 a 25 °C y 37 °C', () => {
    for (const T of [25, 37]) {
      const expected = 0.771 - ((R_GAS * (T + 273.15)) / FARADAY) * Math.log(0.1);
      expectRel(nernst({ E0: 0.771, n: 1, Q: 0.1, T_C: T }).value.E, expected, 1e-12);
    }
    expect(nernst({ E0: 0.771, n: 1, Q: 0.1 }).value.E).toBeCloseTo(0.83016, 5);
    expect(nernstSlope(37)).toBeCloseTo(0.0615406, 6);
  });
  it('Q a partir de [red]/[ox] y n > 1', () => {
    const r = nernst({ E0: 0.2, n: 2, ox: 0.01, red: 0.1 });
    expectRel(r.value.Q, 10, 1e-12);
    expectRel(r.value.E, 0.2 - nernstSlope(25) / 2, 1e-12);
  });
  it('valida n y Q', () => {
    expect(() => nernst({ E0: 0.7, n: 0, Q: 1 })).toThrow(CalcInputError);
    expect(() => nernst({ E0: 0.7, n: 1, Q: -1 })).toThrow(CalcInputError);
  });
});

describe('Curva de titulación', () => {
  // Datos sintéticos simétricos respecto de Veq = 10.25 mL, paso 0.5 mL (7.5 … 13.0).
  const V = Array.from({ length: 12 }, (_, i) => 7.5 + 0.5 * i);
  const curve = V.map((v) => ({ x: v, y: 7 + 3 * Math.tanh((v - 10.25) / 0.4) }));

  it('máximo de la 1ª derivada en V̄ = 10.25 y cruce de la 2ª exactamente en 10.25', () => {
    const r = titrationDerivatives(curve);
    expect(r.value.veqD1).toBe(10.25);
    expect(r.value.d1Extreme).toBeGreaterThan(0);
    expect(r.value.veqD2).toBeCloseTo(10.25, 12);
    expect(r.value.d1).toHaveLength(11);
    expect(r.value.d2).toHaveLength(10);
    expect(r.warnings).toHaveLength(0);
  });
  it('curva descendente: extremo negativo de la 1ª derivada', () => {
    const r = titrationDerivatives(curve.map((p) => ({ x: p.x, y: 14 - p.y })));
    expect(r.value.veqD1).toBe(10.25);
    expect(r.value.d1Extreme).toBeLessThan(0);
    expect(r.value.veqD2).toBeCloseTo(10.25, 12);
  });
  it('ordena volúmenes desordenados y avisa', () => {
    const r = titrationDerivatives([...curve].reverse());
    expect(r.value.veqD1).toBe(10.25);
    expect(r.warnings[0]!.code).toBe('non-monotonic');
  });
  it('intersección de dos tramos lineales (conductimetría)', () => {
    // κ = 500 − 30·V antes de Veq; κ = 50 + 15·V después → Veq = 10
    const pts = [0, 2, 4, 6, 8].map((v) => ({ x: v, y: 500 - 30 * v }))
      .concat([12, 14, 16, 18].map((v) => ({ x: v, y: 50 + 15 * v })));
    const r = segmentIntersection(pts, [0, 8], [12, 18]);
    expectRel(r.value.x, 10, 1e-12);
    expectRel(r.value.y, 200, 1e-12);
    expectRel(r.value.a.m, -30, 1e-12);
    expectRel(r.value.b.m, 15, 1e-12);
  });
});

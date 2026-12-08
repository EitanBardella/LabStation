import { describe, expect, it } from 'vitest';
import { absorbanceFromT, lambertBeer, spectralScan, transmittanceFromA } from '../instrumental/spectroscopy';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

/** Barrido real del TP2 (KMnO4), λ en nm y A. */
const TP2_SCAN = [
  { x: 390, y: 0.266 }, { x: 420, y: 0.123 }, { x: 450, y: 0.182 }, { x: 480, y: 0.445 },
  { x: 510, y: 0.968 }, { x: 540, y: 1.099 }, { x: 570, y: 0.669 }, { x: 600, y: 0.159 },
];

describe('Conversión A ↔ T', () => {
  it('T = 50 % → A = 0.30103', () => {
    const r = absorbanceFromT({ pctT: 50 });
    expect(Math.abs(r.value.A - 0.30103)).toBeLessThan(1e-5);
    expect(r.value.T).toBe(0.5);
  });
  it('A = 0.30103 → %T ≈ 50', () => {
    expect(Math.abs(transmittanceFromA(0.30103).value.pctT - 50)).toBeLessThan(1e-3);
  });
  it('ida y vuelta exacta', () => {
    const A = absorbanceFromT({ T: 0.2345 }).value.A;
    expectRel(transmittanceFromA(A).value.T, 0.2345, 1e-12);
  });
  it('rechaza T fuera de (0, 1]', () => {
    expect(() => absorbanceFromT({ pctT: 0 })).toThrow(CalcInputError);
    expect(() => absorbanceFromT({ T: 1.2 })).toThrow(CalcInputError);
  });
});

describe('Lambert-Beer', () => {
  const eps = 2455, b = 1, c = 2.5e-4, A = eps * b * c;
  it('despeja cada incógnita', () => {
    expectRel(lambertBeer({ epsilon: eps, b, c }).value.A, A, 1e-12);
    expectRel(lambertBeer({ A, b, c }).value.epsilon, eps, 1e-12);
    expectRel(lambertBeer({ A, epsilon: eps, c }).value.b, b, 1e-12);
    expectRel(lambertBeer({ A, epsilon: eps, b }).value.c, c, 1e-12);
  });
  it('convierte mg/L a mol/L con la masa molar, en un paso explícito', () => {
    const Mr = 158.034;
    const cMg = c * Mr * 1000;
    const r = lambertBeer({ epsilon: eps, b, c: cMg, cUnit: 'mg/L', Mr });
    expectRel(r.value.A, A, 1e-12);
    expect(r.steps[0]!.formula).toContain('1000 · Mr');
    expectRel(lambertBeer({ A, epsilon: eps, b, cUnit: 'mg/L', Mr }).value.c, cMg, 1e-12);
  });
  it('exige exactamente una incógnita', () => {
    expect(() => lambertBeer({ A, epsilon: eps })).toThrow(CalcInputError);
    expect(() => lambertBeer({ A, epsilon: eps, b, c })).toThrow(CalcInputError);
  });
});

describe('Barrido espectral TP2 (datos reales)', () => {
  it('detecta λmax = 540 nm y Amax = 1.099', () => {
    const r = spectralScan(TP2_SCAN);
    expect(r.value.lambdaMax).toBe(540);
    expect(r.value.Amax).toBe(1.099);
    expect(r.warnings).toHaveLength(0);
  });
  it('detecta el máximo local secundario en 390 nm y ordena los puntos', () => {
    const r = spectralScan([...TP2_SCAN].reverse());
    expect(r.value.points.map((p) => p.x)).toEqual(TP2_SCAN.map((p) => p.x));
    expect(r.value.localMaxima.map((p) => p.x)).toEqual([390, 540]);
  });
});

describe('Ejemplo TP2: espectro precargado', () => {
  it('el dataset del ejemplo reproduce λmax = 540 nm', async () => {
    const { buildTP2 } = await import('../../example/tp2');
    let n = 0;
    const tp2 = buildTP2(() => `id${++n}`);
    expect(tp2.spectrum.projectId).toBe(tp2.project.id);
    const pts = tp2.spectrum.rows.map((r) => ({ x: r.x!, y: r.y! }));
    expect(spectralScan(pts).value.lambdaMax).toBe(540);
  });
});

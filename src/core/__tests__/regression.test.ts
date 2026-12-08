import { describe, expect, it } from 'vitest';
import { linearRegression, equationText } from '../calibration/regression';
import { confidenceBand } from '../calibration/bands';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

const X = [5.0e-5, 1.0e-4, 1.5e-4, 2.0e-4, 2.5e-4];
const Y = [0.212, 0.437, 0.627, 0.816, 0.891];
const levels = X.map((x, i) => ({ x, ys: [Y[i]!] }));

describe('Test obligatorio 2: regresión lineal TP2 (KMnO4)', () => {
  const reg = linearRegression(levels, { xUnit: 'mol/L' }).value;
  const REL = 1e-4;

  it('m, b', () => {
    expectRel(reg.m, 3474, REL);
    expectRel(reg.b, 0.0755, REL);
  });
  it('R², s_y/x', () => {
    expectRel(reg.R2, 0.976047, REL);
    expectRel(reg.syx, 0.04968, REL);
  });
  it('s_m, s_b', () => {
    expectRel(reg.sm, 314.2, REL);
    expectRel(reg.sb, 0.052105, REL);
  });
  it('LOD, LOQ (con s_y/x)', () => {
    expect(reg.lodMode).toBe('syx');
    expectRel(reg.lod, 4.719e-5, REL);
    expectRel(reg.loq, 1.43e-4, REL);
  });
  it('r = √R² con el signo de la pendiente', () => {
    expectRel(reg.r, Math.sqrt(reg.R2), 1e-12);
  });
  it('valores intermedios exactos', () => {
    expect(reg.n).toBe(5);
    expect(reg.df).toBe(3);
    expectRel(reg.Sxx, 2.5e-8, 1e-12);
    expectRel(reg.Sxy, 8.685e-5, 1e-12);
    expectRel(reg.yBar, 0.5966, 1e-12);
    expectRel(reg.t, 3.182446305284263, 1e-9);
  });
  it('residuos suman cero', () => {
    expect(Math.abs(reg.residuals.reduce((a, b) => a + b, 0))).toBeLessThan(1e-12);
  });
  it('LOD/LOQ con s_b', () => {
    const r2 = linearRegression(levels, { lodMode: 'sb' }).value;
    expectRel(r2.lod, (3.3 * 0.052105) / 3474, REL);
    expectRel(r2.loq, (10 * 0.052105) / 3474, REL);
  });
  it('desarrollo paso a paso incluye todos los parámetros', () => {
    const steps = linearRegression(levels).steps;
    const titles = steps.map((s) => s.title);
    for (const t of ['Pendiente', 'Ordenada al origen', 'Desvío estándar residual', 'Límite de detección', 'Límite de cuantificación']) {
      expect(titles).toContain(t);
    }
  });
  it('ecuación formateada', () => {
    expect(equationText(reg)).toBe('y = 3474 x + 0.07550');
  });
});

describe('Regresión con réplicas: usa la media de cada nivel', () => {
  it('n = número de niveles, y = media', () => {
    const reg = linearRegression([
      { x: 1, ys: [1.0, 1.2] },
      { x: 2, ys: [2.0, 2.2, NaN] },
      { x: 3, ys: [3.1] },
      { x: 4, ys: [3.9, 4.1] },
    ]).value;
    expect(reg.n).toBe(4);
    expect(reg.y).toEqual([1.1, 2.1, 3.1, 4.0]);
    expect(reg.levelStats[1]!.n).toBe(2);
  });

  it('error con menos de 3 niveles o x repetidas', () => {
    expect(() => linearRegression([{ x: 1, ys: [1] }, { x: 2, ys: [2] }])).toThrow(CalcInputError);
    expect(() => linearRegression([{ x: 1, ys: [1] }, { x: 1, ys: [2] }, { x: 1, ys: [3] }])).toThrow(CalcInputError);
  });

  it('ajuste perfecto: s_y/x = 0, R² = 1', () => {
    const reg = linearRegression([1, 2, 3, 4].map((x) => ({ x, ys: [2 * x + 1] }))).value;
    expectRel(reg.m, 2, 1e-14);
    expectRel(reg.b, 1, 1e-14);
    expect(reg.syx).toBeLessThan(1e-14);
    expectRel(reg.R2, 1, 1e-14);
  });
});

describe('Banda de confianza', () => {
  const reg = linearRegression(levels).value;
  it('es más angosta en x̄ y simétrica alrededor de la recta', () => {
    const band = confidenceBand(reg, 101, [0, 3e-4]);
    const widths = band.upper.map((u, i) => u - band.lower[i]!);
    const iMin = widths.indexOf(Math.min(...widths));
    expectRel(band.x[iMin]!, reg.xBar, 1e-12);
    band.yHat.forEach((y, i) => expectRel((band.upper[i]! + band.lower[i]!) / 2, y, 1e-12));
    const hwAtMean = reg.t * reg.syx * Math.sqrt(1 / reg.n);
    expectRel(widths[iMin]! / 2, hwAtMean, 1e-12);
  });
});

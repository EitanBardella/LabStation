import { describe, expect, it } from 'vitest';
import { linearRegression } from '../calibration/regression';
import { curvatureTest, diagnoseCalibration, residualSignPattern } from '../calibration/diagnostics';
import { analyzeCalibration } from '../calibration/analyze';
import type { Calibration } from '../model';
import { expectRel } from './helpers';

describe('Prueba de curvatura (término cuadrático)', () => {
  it('detecta una curva claramente cuadrática', () => {
    const x = [1, 2, 3, 4, 5, 6];
    const y = x.map((v, i) => 0.5 + 1.0 * v - 0.08 * v * v + [0.002, -0.001, 0.001, -0.002, 0.001, 0][i]!);
    const c = curvatureTest(x, y);
    expect(c.applicable).toBe(true);
    expect(c.significant).toBe(true);
    expectRel(c.c!, -0.08, 0.05);
  });

  it('no marca una recta con ruido', () => {
    const x = [1, 2, 3, 4, 5, 6];
    const y = x.map((v, i) => 0.1 + 2 * v + [0.01, -0.02, 0.015, -0.01, 0.02, -0.015][i]!);
    expect(curvatureTest(x, y).significant).toBe(false);
  });

  it('no aplica con menos de 4 niveles', () => {
    expect(curvatureTest([1, 2, 3], [1, 2, 3]).applicable).toBe(false);
  });

  it('es invariante a la escala de x (datos del orden de 1e-4)', () => {
    const x = [1, 2, 3, 4, 5, 6];
    const y = x.map((v, i) => 0.5 + v - 0.08 * v * v + [0.002, -0.001, 0.001, -0.002, 0.001, 0][i]!);
    const a = curvatureTest(x, y);
    const b = curvatureTest(x.map((v) => v * 1e-4), y);
    expectRel(b.tStat!, a.tStat!, 1e-8);
  });
});

describe('Diagnóstico de la curva TP2', () => {
  const X = [5.0e-5, 1.0e-4, 1.5e-4, 2.0e-4, 2.5e-4];
  const Y = [0.212, 0.437, 0.627, 0.816, 0.891];
  const reg = linearRegression(X.map((x, i) => ({ x, ys: [Y[i]!] }))).value;
  const d = diagnoseCalibration(reg, 'mol/L');

  it('patrón de residuos', () => {
    expect(residualSignPattern(reg.residuals)).toBe('− + + + −');
    expect(d.residualSigns).toBe('− + + + −');
  });

  it('patrones bajo el LOQ (5.0e-5 y 1.0e-4 < 1.43e-4)', () => {
    expect(d.standardsBelowLOQ).toEqual([5.0e-5, 1.0e-4]);
    expect(d.warnings.map((w) => w.code)).toContain('standards-below-loq');
  });

  it('advierte curvatura con α = 0.10 (n = 5, ν = 2, p ≈ 0.065)', () => {
    expect(d.curvature.applicable).toBe(true);
    expect(d.curvature.alpha).toBe(0.1);
    expect(d.curvature.df).toBe(2);
    expect(d.curvature.c!).toBeLessThan(0); // concavidad hacia abajo (saturación)
    expectRel(d.curvature.tCrit!, 2.919985580355516, 1e-9); // t(0.95, 2)
    expect(Math.abs(d.curvature.tStat!)).toBeGreaterThan(d.curvature.tCrit!);
    expect(d.curvature.pValue!).toBeGreaterThan(0.05);
    expect(d.curvature.pValue!).toBeLessThan(0.1);
    expect(d.curvature.significant).toBe(true);
    expect(d.warnings.map((w) => w.code)).toContain('curvature');
  });

  it('con α = 0.05 la misma curva no alcanza significancia', () => {
    expect(curvatureTest(reg.x, reg.y, 0.05).significant).toBe(false);
  });
});

describe('analyzeCalibration (modelo persistido → análisis)', () => {
  const cal: Calibration = {
    id: 'c1', projectId: 'p1', name: 'Curva', xLabel: 'C', xUnit: 'mol/L', yLabel: 'A', yUnit: '',
    replicateColumns: ['A1'],
    rows: [
      { x: 5.0e-5, ys: [0.212] }, { x: 1.0e-4, ys: [0.437] }, { x: 1.5e-4, ys: [0.627] },
      { x: 2.0e-4, ys: [0.816] }, { x: 2.5e-4, ys: [0.891] }, { x: null, ys: [null] },
    ],
    lodMode: 'syx',
    samples: [{ id: 's1', name: 'M1', replicates: [0.5, null, 0.52], dilutionFactor: 10 }],
  };
  it('ignora filas vacías y celdas null', () => {
    const r = analyzeCalibration(cal);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.analysis.regression.n).toBe(5);
    expect(r.analysis.samples[0]!.interpolation.M).toBe(2);
    expectRel(r.analysis.regression.m, 3474, 1e-10);
  });
  it('devuelve error legible con datos insuficientes', () => {
    const r = analyzeCalibration({ ...cal, rows: cal.rows.slice(0, 2) });
    expect(r.ok).toBe(false);
  });
});

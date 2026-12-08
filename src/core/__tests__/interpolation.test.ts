import { describe, expect, it } from 'vitest';
import { linearRegression } from '../calibration/regression';
import { interpolateSample } from '../calibration/interpolation';
import { expectRel } from './helpers';

const X = [5.0e-5, 1.0e-4, 1.5e-4, 2.0e-4, 2.5e-4];
const Y = [0.212, 0.437, 0.627, 0.816, 0.891];
const reg = linearRegression(X.map((x, i) => ({ x, ys: [Y[i]!] }))).value;

describe('Interpolación de muestras', () => {
  it('x0, s_x0 e IC según la fórmula indicada, con factor de dilución', () => {
    const r = interpolateSample(reg, { name: 'M1', replicates: [0.5, 0.52], dilutionFactor: 10 });
    const v = r.value;
    // Cálculo independiente con los parámetros ya verificados
    const m = 3474, b = 0.0755, n = 5, M = 2, yBar = 0.5966, Sxx = 2.5e-8;
    const y0 = 0.51;
    const x0 = (y0 - b) / m;
    const sx0 = (reg.syx / m) * Math.sqrt(1 / M + 1 / n + (y0 - yBar) ** 2 / (m * m * Sxx));
    const t = 3.182446305284263;
    expect(v.M).toBe(2);
    expectRel(v.y0, y0, 1e-14);
    expectRel(v.x0, x0, 1e-10);
    expectRel(v.sx0, sx0, 1e-10);
    expectRel(v.ciHalfWidth, t * sx0, 1e-9);
    expectRel(v.x0Original, 10 * x0, 1e-10);
    expectRel(v.sx0Original, 10 * sx0, 1e-10);
    expectRel(v.ciLowOriginal, 10 * (x0 - t * sx0), 1e-9);
    expectRel(v.ciHighOriginal, 10 * (x0 + t * sx0), 1e-9);
    expect(v.outOfRange).toBe(false);
    expect(r.steps.some((s) => s.title.includes('muestra original'))).toBe(true);
  });

  it('una sola réplica: M = 1, s de la señal "no aplica"', () => {
    const r = interpolateSample(reg, { name: 'M2', replicates: [0.6] });
    expect(r.value.M).toBe(1);
    expect(r.value.signalStats.s).toMatchObject({ kind: 'na' });
    expect(r.value.dilutionFactor).toBe(1);
  });

  it('advierte fuera de rango', () => {
    const r = interpolateSample(reg, { name: 'Alta', replicates: [1.2] });
    expect(r.value.outOfRange).toBe(true);
    expect(r.warnings.map((w) => w.code)).toContain('sample-out-of-range');
  });

  it('advierte bajo LOQ (y bajo LOD)', () => {
    // x0 entre LOD (4.72e-5) y LOQ (1.43e-4): y = b + m·1e-4
    const rLoq = interpolateSample(reg, { name: 'Baja', replicates: [0.0755 + 3474 * 1.0e-4] });
    expect(rLoq.value.belowLOQ).toBe(true);
    expect(rLoq.value.belowLOD).toBe(false);
    expect(rLoq.warnings.map((w) => w.code)).toContain('sample-below-loq');
    const rLod = interpolateSample(reg, { name: 'Traza', replicates: [0.1] });
    expect(rLod.value.belowLOD).toBe(true);
    expect(rLod.warnings.map((w) => w.code)).toContain('sample-below-lod');
  });
});

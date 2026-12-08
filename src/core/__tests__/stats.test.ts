import { describe, expect, it } from 'vitest';
import { studentTCdf, studentTInv, tCritical } from '../stats/studentT';
import { replicateStats, stdDev } from '../stats/descriptive';
import { isNA } from '../types';
import { expectRel } from './helpers';

describe('t de Student', () => {
  it.each([
    [1, 12.706204736174698],
    [2, 4.302652729749464],
    [3, 3.182446305284263],
    [4, 2.7764451051977934],
    [5, 2.5705818356363146],
    [10, 2.2281388519862744],
    [30, 2.0422724563012373],
    [120, 1.9799304050824413],
  ])('t(0.975, %i)', (nu, expected) => {
    expectRel(tCritical(nu), expected, 1e-10);
  });

  it('t(0.995, 4) y simetría', () => {
    expectRel(studentTInv(0.995, 4), 4.604094871415897, 1e-10);
    expectRel(studentTInv(0.025, 3), -3.182446305284263, 1e-10);
    expect(studentTInv(0.5, 7)).toBe(0);
  });

  it('CDF consistente con la inversa', () => {
    expectRel(studentTCdf(3.182446305284263, 3), 0.975, 1e-12);
  });
});

describe('Estadística de réplicas', () => {
  it('media, s, RSD e IC 95 %', () => {
    const r = replicateStats([0.212, 0.215, 0.209]);
    expectRel(r.mean, 0.212, 1e-14);
    expectRel(r.s as number, 0.003, 1e-12);
    expectRel(r.rsd as number, (100 * 0.003) / 0.212, 1e-12);
    const hw = (4.302652729749464 * 0.003) / Math.sqrt(3);
    expectRel(r.ciHalfWidth as number, hw, 1e-10);
    expectRel(r.ciLow as number, 0.212 - hw, 1e-10);
  });

  it('con una réplica: s, RSD e IC "no aplica"', () => {
    const r = replicateStats([0.437]);
    expect(r.mean).toBe(0.437);
    for (const v of [r.s, r.rsd, r.t, r.ciHalfWidth, r.ciLow, r.ciHigh]) expect(isNA(v)).toBe(true);
  });

  it('ignora celdas vacías (NaN)', () => {
    const r = replicateStats([1, NaN, 3]);
    expect(r.n).toBe(2);
    expect(r.mean).toBe(2);
  });

  it('stdDev con un valor → no aplica', () => {
    expect(isNA(stdDev([1]))).toBe(true);
  });
});

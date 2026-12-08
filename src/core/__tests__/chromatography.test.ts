import { describe, expect, it } from 'vitest';
import {
  areaNormalization, asymmetryFactor, capacityFactor, externalStandard, internalStandard,
  plateCount, resolution, retentionFactorTLC, selectivity, uspTailing,
} from '../instrumental/chromatography';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

describe('Cromatografía', () => {
  it('Rf', () => {
    expectRel(retentionFactorTLC({ dSpot: 3.2, dFront: 8 }).value.Rf, 0.4, 1e-12);
    expect(() => retentionFactorTLC({ dSpot: 9, dFront: 8 })).toThrow(CalcInputError);
  });
  it('N por base y por media altura, y HETP', () => {
    const r = plateCount({ tR: 10, W: 0.5, Wh: 0.3, L: 250 });
    expectRel(r.value.Nbase!, 6400, 1e-12);
    expectRel(r.value.Nhalf!, 5.54 * (10 / 0.3) ** 2, 1e-12);
    expect(r.value.Nhalf!).toBeCloseTo(6155.6, 1);
    expectRel(r.value.hetpBase!, 0.0390625, 1e-12);
  });
  it("k', α y Rs", () => {
    expectRel(capacityFactor({ tR: 5, t0: 1 }).value.k, 4, 1e-12);
    const s = selectivity({ t0: 1, tR1: 5, tR2: 6 });
    expectRel(s.value.k1, 4, 1e-12);
    expectRel(s.value.k2, 5, 1e-12);
    expectRel(s.value.alpha, 1.25, 1e-12);
    expect(s.value.swapped).toBe(false);
    const rs = resolution({ tR1: 5, tR2: 6, W1: 0.4, W2: 0.5 });
    expectRel(rs.value.Rs!, 2.2222222222, 1e-9);
    expect(rs.warnings).toHaveLength(0);
  });
  it('α ≥ 1 aunque los picos se ingresen al revés', () => {
    const s = selectivity({ t0: 1, tR1: 6, tR2: 5 });
    expectRel(s.value.alpha, 1.25, 1e-12);
    expect(s.value.swapped).toBe(true);
    expect(s.warnings[0]!.code).toBe('order-swapped');
  });
  it('Rs por media altura y advertencia por baja resolución', () => {
    const r = resolution({ tR1: 5, tR2: 5.3, Wh1: 0.2, Wh2: 0.2 });
    expectRel(r.value.RsHalf!, (1.18 * 0.3) / 0.4, 1e-9);
    expect(r.warnings[0]!.code).toBe('low-resolution');
  });
  it('T (USP, 5 %) y As (10 %) son magnitudes distintas', () => {
    const T = uspTailing({ W005: 0.6, f: 0.25 }).value.T;
    const As = asymmetryFactor({ a: 0.2, b: 0.3 }).value.As;
    expectRel(T, 1.2, 1e-12);
    expectRel(As, 1.5, 1e-12);
    expect(T).not.toBe(As);
  });
  it('normalización de áreas suma 100 %', () => {
    const r = areaNormalization([{ name: 'A', area: 120 }, { name: 'B', area: 300 }, { name: 'C', area: 80 }]);
    expectRel(r.value.percents.reduce((s, p) => s + p.percent, 0), 100, 1e-12);
    expectRel(r.value.percents[1]!.percent, 60, 1e-12);
  });
  it('estándar externo con réplicas', () => {
    const r = externalStandard({ areasStd: [1000, 1020], cStd: 50, areasSample: [800], unit: 'mg/L' });
    expectRel(r.value.RF, 20.2, 1e-12);
    expectRel(r.value.c, 800 / 20.2, 1e-12);
  });
  it('estándar interno con RF', () => {
    const r = internalStandard({ AxStd: 1500, CxStd: 10, AisStd: 1000, CisStd: 5, AxSample: 1200, AisSample: 900, CisSample: 5 });
    expectRel(r.value.RF, 0.75, 1e-12);
    expectRel(r.value.c, ((1200 / 900) * 5) / 0.75, 1e-12);
  });
});

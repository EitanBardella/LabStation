import { describe, expect, it } from 'vitest';
import {
  molarityToNormality, solveMolality, solveMolarity, solveNormality,
  solvePercentVV, solvePercentWV, solvePercentWW, solvePpm,
} from '../solutions/concentration';
import { concentratedReagent } from '../solutions/concentratedReagent';
import { roundTo } from '../format';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

describe('Test obligatorio 3 (vía normalidad): masa de Na2CO3', () => {
  it('m = N·V·Mr/θ → 0.1007 g', () => {
    const r = solveNormality({ N: 0.1, V_mL: 19.0, Mr: 105.9888, theta: 2 });
    expect(r.value.unknown).toBe('mass_g');
    expect(roundTo(r.value.values.mass_g!, 4)).toBe(0.1007);
  });
  it('N = θ·m/(Mr·V) → 0.1086 N', () => {
    const r = solveNormality({ mass_g: 0.1013, V_mL: 17.6, Mr: 105.9888, theta: 2 });
    expect(r.value.unknown).toBe('N');
    expect(roundTo(r.value.values.N!, 4)).toBe(0.1086);
  });
});

describe('Molaridad (bidireccional)', () => {
  const Mr = 158.034; // KMnO4
  it('masa a pesar', () => {
    const r = solveMolarity({ M: 1e-3, V_mL: 250, Mr });
    expectRel(r.value.values.mass_g!, 1e-3 * 0.25 * Mr, 1e-14);
    expect(r.steps[0]!.title).toBe('Conversión de volumen');
  });
  it('molaridad desde masa', () => {
    const r = solveMolarity({ mass_g: 0.0395085, V_mL: 250, Mr });
    expectRel(r.value.values.M!, 0.0395085 / (Mr * 0.25), 1e-14);
  });
  it('volumen desde masa y molaridad (devuelto en mL)', () => {
    const r = solveMolarity({ mass_g: 0.0395085, M: 1e-3, Mr });
    expect(r.value.unknown).toBe('V_mL');
    expectRel(r.value.values.V_mL!, 250, 1e-12);
  });
  it('exige una sola incógnita', () => {
    expect(() => solveMolarity({ Mr })).toThrow(CalcInputError);
  });
  it('N = θ·M', () => {
    expect(molarityToNormality(0.05, 2).value).toBe(0.1);
  });
});

describe('Molalidad, porcentajes y ppm', () => {
  it('molalidad: 5.844 g NaCl en 500 g de agua → 0.2 mol/kg', () => {
    const r = solveMolality({ mass_g: 5.844, Mr: 58.44, solvent_g: 500 });
    expectRel(r.value.values.molality!, 0.2, 1e-12);
  });
  it('molalidad: masa de solvente devuelta en g', () => {
    const r = solveMolality({ mass_g: 5.844, Mr: 58.44, molality: 0.2 });
    expectRel(r.value.values.solvent_g!, 500, 1e-12);
  });
  it('% p/v', () => {
    expectRel(solvePercentWV({ pct: 0.9, V_mL: 500 }).value.values.mass_g!, 4.5, 1e-14);
    expectRel(solvePercentWV({ mass_g: 4.5, V_mL: 500 }).value.values.pct!, 0.9, 1e-14);
  });
  it('% p/p', () => {
    expectRel(solvePercentWW({ mass_g: 10, solution_g: 200 }).value.values.pct!, 5, 1e-14);
    expectRel(solvePercentWW({ pct: 5, mass_g: 10 }).value.values.solution_g!, 200, 1e-14);
  });
  it('% v/v', () => {
    expectRel(solvePercentVV({ pct: 70, V_mL: 100 }).value.values.soluteV_mL!, 70, 1e-14);
  });
  it('ppm (mg/L y mg/kg)', () => {
    expectRel(solvePpm({ basis: 'mg/L', solute_mg: 2, amount: 0.5 }).value.values.ppm!, 4, 1e-14);
    expectRel(solvePpm({ basis: 'mg/kg', ppm: 10, amount: 0.25 }).value.values.solute_mg!, 2.5, 1e-14);
  });
});

describe('Reactivo líquido concentrado', () => {
  it('HCl 37 % p/p, ρ = 1.19 g/mL → ~12.08 M; volumen para 250 mL 0.1 M', () => {
    const r = concentratedReagent({
      purityPct: 37, density_g_mL: 1.19, Mr: 36.46, targetConc: 0.1, targetUnit: 'M', targetV_mL: 250,
    });
    const stock = (0.37 * 1.19 * 1000) / 36.46;
    expectRel(r.value.stockM, stock, 1e-14);
    expectRel(r.value.volumeToMeasure_mL, (0.1 * 250) / stock, 1e-14);
    expectRel(r.value.reagentMass_g, ((0.1 * 250) / stock) * 1.19, 1e-14);
  });
  it('objetivo en normalidad usa θ', () => {
    const r = concentratedReagent({
      purityPct: 98, density_g_mL: 1.84, Mr: 98.079, targetConc: 0.2, targetUnit: 'N', theta: 2, targetV_mL: 100,
    });
    expectRel(r.value.targetM, 0.1, 1e-14);
  });
  it('sin θ para normalidad → error', () => {
    expect(() => concentratedReagent({
      purityPct: 98, density_g_mL: 1.84, Mr: 98.079, targetConc: 0.2, targetUnit: 'N', targetV_mL: 100,
    })).toThrow(CalcInputError);
  });
});

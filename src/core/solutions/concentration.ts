/**
 * Preparación de soluciones: cálculo bidireccional.
 * En cada función se deja vacía (undefined) exactamente una incógnita.
 * Volúmenes de entrada/salida en mL; internamente se convierten a L cuando la fórmula lo requiere.
 */
import { CalcInputError, type CalcResult, type CalcStep } from '../types';
import { q } from '../format';
import { step } from '../steps';
import { solveRelation, type RelationSpec } from './solve';

type Opt = number | undefined;

function requirePositive(v: number, name: string): void {
  if (!(v > 0) || !Number.isFinite(v)) throw new CalcInputError(`${name} debe ser > 0`, name);
}

function volToLStep(V_mL: number): CalcStep {
  return step('Conversión de volumen', 'V(L) = V(mL) / 1000', `V = ${q(V_mL, 'mL')} / 1000`, V_mL / 1000, 'L');
}
function volTomLStep(V_L: number): CalcStep {
  return step('Conversión de volumen', 'V(mL) = V(L) · 1000', `V = ${q(V_L, 'L')} · 1000`, V_L * 1000, 'mL');
}

/** Resultado común: valores de las tres variables + la incógnita resuelta. */
export interface SolveOut {
  unknown: string;
  values: Record<string, number>;
}

// ───────────────────────────── Molaridad ─────────────────────────────

export interface MolarityInput {
  /** Molaridad, mol/L. */
  M?: Opt;
  /** Masa de soluto, g. */
  mass_g?: Opt;
  /** Masa molar, g/mol. */
  Mr: number;
  /** Volumen de solución, mL. */
  V_mL?: Opt;
}

/** M = m / (Mr · V) */
export function solveMolarity(input: MolarityInput): CalcResult<SolveOut, MolarityInput> {
  requirePositive(input.Mr, 'Mr');
  return solveWithVolume(input, {
    title: 'Molaridad',
    C: { sym: 'M', unit: 'mol/L', value: input.M },
    a: { sym: 'm', unit: 'g', value: input.mass_g },
    K: 1 / input.Mr,
    formulas: { C: 'M = m / (Mr · V)', a: 'm = M · Mr · V', b: 'V = m / (M · Mr)' },
    subst: {
      C: (a, b) => `M = ${a} / (${q(input.Mr, 'g/mol')} · ${b})`,
      a: (C, b) => `m = ${C} · ${q(input.Mr, 'g/mol')} · ${b}`,
      b: (C, a) => `V = ${a} / (${C} · ${q(input.Mr, 'g/mol')})`,
    },
  }, input.V_mL, { C: 'M', a: 'mass_g' });
}

// ───────────────────────────── Normalidad ────────────────────────────

export interface NormalityInput {
  /** Normalidad, eq/L. */
  N?: Opt;
  mass_g?: Opt;
  Mr: number;
  /** Factor de equivalencia θ (eq/mol). */
  theta: number;
  V_mL?: Opt;
}

/** N = θ · m / (Mr · V) */
export function solveNormality(input: NormalityInput): CalcResult<SolveOut, NormalityInput> {
  requirePositive(input.Mr, 'Mr');
  requirePositive(input.theta, 'θ');
  const Mr = q(input.Mr, 'g/mol');
  const th = q(input.theta, 'eq/mol');
  const res = solveWithVolume(input, {
    title: 'Normalidad',
    C: { sym: 'N', unit: 'eq/L', value: input.N },
    a: { sym: 'm', unit: 'g', value: input.mass_g },
    K: input.theta / input.Mr,
    formulas: { C: 'N = θ · m / (Mr · V)', a: 'm = N · V · Mr / θ', b: 'V = θ · m / (N · Mr)' },
    subst: {
      C: (a, b) => `N = ${th} · ${a} / (${Mr} · ${b})`,
      a: (C, b) => `m = ${C} · ${b} · ${Mr} / ${th}`,
      b: (C, a) => `V = ${th} · ${a} / (${C} · ${Mr})`,
    },
  }, input.V_mL, { C: 'N', a: 'mass_g' });
  const peq = input.Mr / input.theta;
  res.steps.unshift(step('Peso equivalente', 'Peq = Mr / θ', `Peq = ${Mr} / ${th}`, peq, 'g/eq'));
  return res;
}

/** Conversión M ↔ N: N = θ · M */
export function molarityToNormality(M: number, theta: number): CalcResult<number> {
  requirePositive(theta, 'θ');
  const N = theta * M;
  return {
    value: N,
    inputs: { M, theta },
    steps: [step('Normalidad desde molaridad', 'N = θ · M', `N = ${q(theta, 'eq/mol')} · ${q(M, 'mol/L')}`, N, 'eq/L')],
    warnings: [],
  };
}

// ───────────────────────────── Molalidad ─────────────────────────────

export interface MolalityInput {
  /** Molalidad, mol/kg. */
  molality?: Opt;
  mass_g?: Opt;
  Mr: number;
  /** Masa de solvente, g. */
  solvent_g?: Opt;
}

/** m = n / kg solvente = m_soluto / (Mr · m_solvente[kg]) */
export function solveMolality(input: MolalityInput): CalcResult<SolveOut, MolalityInput> {
  requirePositive(input.Mr, 'Mr');
  const Mr = q(input.Mr, 'g/mol');
  const steps: CalcStep[] = [];
  const solventKg = input.solvent_g === undefined ? undefined : input.solvent_g / 1000;
  if (solventKg !== undefined) {
    steps.push(step('Conversión de masa de solvente', 'm_solv(kg) = m_solv(g) / 1000', `m_solv = ${q(input.solvent_g!, 'g')} / 1000`, solventKg, 'kg'));
  }
  const r = solveRelation({
    title: 'Molalidad',
    C: { sym: 'b', unit: 'mol/kg', value: input.molality },
    a: { sym: 'm_soluto', unit: 'g', value: input.mass_g },
    b: { sym: 'm_solv', unit: 'kg', value: solventKg },
    K: 1 / input.Mr,
    formulas: {
      C: 'molalidad = m_soluto / (Mr · m_solv)',
      a: 'm_soluto = molalidad · Mr · m_solv',
      b: 'm_solv = m_soluto / (molalidad · Mr)',
    },
    subst: {
      C: (a, b) => `molalidad = ${a} / (${Mr} · ${b})`,
      a: (C, b) => `m_soluto = ${C} · ${Mr} · ${b}`,
      b: (C, a) => `m_solv = ${a} / (${C} · ${Mr})`,
    },
  });
  steps.push(...r.steps);
  if (r.unknown === 'b') {
    steps.push(step('Conversión de masa de solvente', 'm_solv(g) = m_solv(kg) · 1000', `m_solv = ${q(r.b, 'kg')} · 1000`, r.b * 1000, 'g'));
  }
  return {
    value: { unknown: { C: 'molality', a: 'mass_g', b: 'solvent_g' }[r.unknown], values: { molality: r.C, mass_g: r.a, solvent_g: r.b * 1000 } },
    inputs: input,
    steps,
    warnings: [],
  };
}

// ─────────────────────── Porcentajes y ppm ───────────────────────────

export interface PercentWVInput {
  /** % p/v = g soluto / 100 mL solución. */
  pct?: Opt;
  mass_g?: Opt;
  V_mL?: Opt;
}

/** % p/v = 100 · m(g) / V(mL) */
export function solvePercentWV(input: PercentWVInput): CalcResult<SolveOut, PercentWVInput> {
  return simple(input, {
    title: '% p/v',
    C: { sym: '%p/v', unit: '% p/v', value: input.pct },
    a: { sym: 'm', unit: 'g', value: input.mass_g },
    b: { sym: 'V', unit: 'mL', value: input.V_mL },
    K: 100,
    formulas: { C: '%p/v = 100 · m / V', a: 'm = %p/v · V / 100', b: 'V = 100 · m / %p/v' },
    subst: {
      C: (a, b) => `%p/v = 100 · ${a} / ${b}`,
      a: (C, b) => `m = ${C} · ${b} / 100`,
      b: (C, a) => `V = 100 · ${a} / ${C}`,
    },
  }, { C: 'pct', a: 'mass_g', b: 'V_mL' });
}

export interface PercentWWInput {
  /** % p/p = g soluto / 100 g solución. */
  pct?: Opt;
  mass_g?: Opt;
  /** Masa de solución, g. */
  solution_g?: Opt;
}

/** % p/p = 100 · m_soluto / m_solución */
export function solvePercentWW(input: PercentWWInput): CalcResult<SolveOut, PercentWWInput> {
  return simple(input, {
    title: '% p/p',
    C: { sym: '%p/p', unit: '% p/p', value: input.pct },
    a: { sym: 'm_soluto', unit: 'g', value: input.mass_g },
    b: { sym: 'm_solución', unit: 'g', value: input.solution_g },
    K: 100,
    formulas: {
      C: '%p/p = 100 · m_soluto / m_solución',
      a: 'm_soluto = %p/p · m_solución / 100',
      b: 'm_solución = 100 · m_soluto / %p/p',
    },
    subst: {
      C: (a, b) => `%p/p = 100 · ${a} / ${b}`,
      a: (C, b) => `m_soluto = ${C} · ${b} / 100`,
      b: (C, a) => `m_solución = 100 · ${a} / ${C}`,
    },
  }, { C: 'pct', a: 'mass_g', b: 'solution_g' });
}

export interface PercentVVInput {
  /** % v/v = mL soluto / 100 mL solución. */
  pct?: Opt;
  soluteV_mL?: Opt;
  V_mL?: Opt;
}

/** % v/v = 100 · V_soluto / V_solución */
export function solvePercentVV(input: PercentVVInput): CalcResult<SolveOut, PercentVVInput> {
  return simple(input, {
    title: '% v/v',
    C: { sym: '%v/v', unit: '% v/v', value: input.pct },
    a: { sym: 'V_soluto', unit: 'mL', value: input.soluteV_mL },
    b: { sym: 'V_solución', unit: 'mL', value: input.V_mL },
    K: 100,
    formulas: {
      C: '%v/v = 100 · V_soluto / V_solución',
      a: 'V_soluto = %v/v · V_solución / 100',
      b: 'V_solución = 100 · V_soluto / %v/v',
    },
    subst: {
      C: (a, b) => `%v/v = 100 · ${a} / ${b}`,
      a: (C, b) => `V_soluto = ${C} · ${b} / 100`,
      b: (C, a) => `V_solución = 100 · ${a} / ${C}`,
    },
  }, { C: 'pct', a: 'soluteV_mL', b: 'V_mL' });
}

export interface PpmInput {
  ppm?: Opt;
  /** Masa de soluto, mg. */
  solute_mg?: Opt;
  /**
   * Base: 'mg/L' (solución acuosa diluida, cantidad = volumen en L)
   * o 'mg/kg' (cantidad = masa de muestra/solución en kg).
   */
  basis: 'mg/L' | 'mg/kg';
  /** Volumen (L) o masa (kg) de solución según `basis`. */
  amount?: Opt;
}

/** ppm = m_soluto(mg) / V(L)  ó  m_soluto(mg) / m(kg) */
export function solvePpm(input: PpmInput): CalcResult<SolveOut, PpmInput> {
  const amountUnit = input.basis === 'mg/L' ? 'L' : 'kg';
  const amountSym = input.basis === 'mg/L' ? 'V' : 'm_muestra';
  return simple(input, {
    title: `ppm (${input.basis})`,
    C: { sym: 'ppm', unit: input.basis, value: input.ppm },
    a: { sym: 'm_soluto', unit: 'mg', value: input.solute_mg },
    b: { sym: amountSym, unit: amountUnit, value: input.amount },
    K: 1,
    formulas: {
      C: `ppm = m_soluto / ${amountSym}`,
      a: `m_soluto = ppm · ${amountSym}`,
      b: `${amountSym} = m_soluto / ppm`,
    },
    subst: {
      C: (a, b) => `ppm = ${a} / ${b}`,
      a: (C, b) => `m_soluto = ${C} · ${b}`,
      b: (C, a) => `${amountSym} = ${a} / ${C}`,
    },
  }, { C: 'ppm', a: 'solute_mg', b: 'amount' });
}

// ───────────────────────────── helpers ───────────────────────────────

function simple<I>(
  input: I,
  spec: RelationSpec,
  names: { C: string; a: string; b: string },
): CalcResult<SolveOut, I> {
  const r = solveRelation(spec);
  return {
    value: { unknown: names[r.unknown], values: { [names.C]: r.C, [names.a]: r.a, [names.b]: r.b } },
    inputs: input,
    steps: r.steps,
    warnings: [],
  };
}

/** Variante para relaciones cuyo denominador es un volumen ingresado en mL. */
function solveWithVolume<I>(
  input: I,
  spec: Omit<RelationSpec, 'b'>,
  V_mL: Opt,
  names: { C: string; a: string },
): CalcResult<SolveOut, I> {
  const steps: CalcStep[] = [];
  const V_L = V_mL === undefined ? undefined : V_mL / 1000;
  if (V_mL !== undefined && Number.isFinite(V_mL)) steps.push(volToLStep(V_mL));
  const r = solveRelation({ ...spec, b: { sym: 'V', unit: 'L', value: V_L } });
  steps.push(...r.steps);
  if (r.unknown === 'b') steps.push(volTomLStep(r.b));
  return {
    value: {
      unknown: r.unknown === 'b' ? 'V_mL' : names[r.unknown],
      values: { [names.C]: r.C, [names.a]: r.a, V_mL: r.b * 1000 },
    },
    inputs: input,
    steps,
    warnings: [],
  };
}

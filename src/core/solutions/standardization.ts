/**
 * Estandarización por valoración contra un patrón primario.
 * Equivalencias: eq_patrón = m · (pureza/100) · θ / Mr = N_titulante · V_gastado(L)
 */
import { CalcInputError, type CalcResult, type CalcStep } from '../types';
import { q } from '../format';
import { step } from '../steps';
import { replicateStats, type ReplicateStats } from '../stats/descriptive';

export interface PrimaryStandard {
  /** Masa molar del patrón, g/mol. */
  Mr: number;
  /** Factor de equivalencia del patrón, eq/mol. */
  theta: number;
  /** Pureza del patrón, % (por defecto 100). */
  purityPct?: number;
}

function checkStandard(p: PrimaryStandard): number {
  if (!(p.Mr > 0)) throw new CalcInputError('Mr del patrón debe ser > 0', 'Mr');
  if (!(p.theta > 0)) throw new CalcInputError('θ del patrón debe ser > 0', 'theta');
  const pur = p.purityPct ?? 100;
  if (!(pur > 0 && pur <= 100)) throw new CalcInputError('La pureza debe estar entre 0 y 100 %', 'purityPct');
  return pur;
}

export interface MassNeededInput extends PrimaryStandard {
  /** Normalidad nominal del titulante, eq/L. */
  N_nominal: number;
  /** Volumen de titulante que se desea gastar, mL. */
  V_expected_mL: number;
}

/** m = N · V(L) · Mr / (θ · pureza/100) */
export function primaryStandardMass(input: MassNeededInput): CalcResult<number, MassNeededInput> {
  const pur = checkStandard(input);
  if (!(input.N_nominal > 0)) throw new CalcInputError('La normalidad nominal debe ser > 0', 'N_nominal');
  if (!(input.V_expected_mL > 0)) throw new CalcInputError('El volumen debe ser > 0', 'V_expected_mL');
  const steps: CalcStep[] = [];
  const V_L = input.V_expected_mL / 1000;
  steps.push(step('Conversión de volumen', 'V(L) = V(mL) / 1000', `V = ${q(input.V_expected_mL, 'mL')} / 1000`, V_L, 'L'));
  const eq = input.N_nominal * V_L;
  steps.push(step('Equivalentes de titulante', 'eq = N · V', `eq = ${q(input.N_nominal, 'eq/L')} · ${q(V_L, 'L')}`, eq, 'eq'));
  const peq = input.Mr / input.theta;
  steps.push(step('Peso equivalente del patrón', 'Peq = Mr / θ', `Peq = ${q(input.Mr, 'g/mol')} / ${q(input.theta, 'eq/mol')}`, peq, 'g/eq'));
  let m = eq * peq;
  steps.push(step('Masa de patrón primario', 'm = eq · Peq', `m = ${q(eq, 'eq')} · ${q(peq, 'g/eq')}`, m, 'g'));
  if (pur !== 100) {
    const mPure = m;
    m = mPure / (pur / 100);
    steps.push(step('Corrección por pureza', 'm_pesar = m / (pureza/100)', `m_pesar = ${q(mPure, 'g')} / (${q(pur, '%')}/100)`, m, 'g'));
  }
  return { value: m, inputs: input, steps, warnings: [] };
}

export interface RealNormalityInput extends PrimaryStandard {
  /** Masa de patrón pesada, g. */
  mass_g: number;
  /** Volumen de titulante gastado, mL. */
  V_spent_mL: number;
  /** Normalidad nominal (opcional) para calcular el factor de corrección f. */
  N_nominal?: number;
}

export interface RealNormalityOut {
  N: number;
  equivalents: number;
  /** f = N_real / N_nominal (si se informó N_nominal). */
  factor?: number;
}

/** N = m · (pureza/100) · θ / (Mr · V(L)) */
export function realNormality(input: RealNormalityInput): CalcResult<RealNormalityOut, RealNormalityInput> {
  const pur = checkStandard(input);
  if (!(input.mass_g > 0)) throw new CalcInputError('La masa debe ser > 0', 'mass_g');
  if (!(input.V_spent_mL > 0)) throw new CalcInputError('El volumen gastado debe ser > 0', 'V_spent_mL');
  const steps: CalcStep[] = [];
  let mPure = input.mass_g;
  if (pur !== 100) {
    mPure = input.mass_g * (pur / 100);
    steps.push(step('Masa de patrón puro', 'm_puro = m · pureza/100', `m_puro = ${q(input.mass_g, 'g')} · ${q(pur, '%')}/100`, mPure, 'g'));
  }
  const peq = input.Mr / input.theta;
  steps.push(step('Peso equivalente del patrón', 'Peq = Mr / θ', `Peq = ${q(input.Mr, 'g/mol')} / ${q(input.theta, 'eq/mol')}`, peq, 'g/eq'));
  const eq = mPure / peq;
  steps.push(step('Equivalentes de patrón', 'eq = m / Peq', `eq = ${q(mPure, 'g')} / ${q(peq, 'g/eq')}`, eq, 'eq'));
  const V_L = input.V_spent_mL / 1000;
  steps.push(step('Conversión de volumen', 'V(L) = V(mL) / 1000', `V = ${q(input.V_spent_mL, 'mL')} / 1000`, V_L, 'L'));
  const N = eq / V_L;
  steps.push(step('Normalidad real del titulante', 'N = eq / V', `N = ${q(eq, 'eq')} / ${q(V_L, 'L')}`, N, 'eq/L'));
  const out: RealNormalityOut = { N, equivalents: eq };
  if (input.N_nominal !== undefined) {
    if (!(input.N_nominal > 0)) throw new CalcInputError('La normalidad nominal debe ser > 0', 'N_nominal');
    out.factor = N / input.N_nominal;
    steps.push(step('Factor de corrección', 'f = N_real / N_nominal', `f = ${q(N, 'eq/L')} / ${q(input.N_nominal, 'eq/L')}`, out.factor, ''));
  }
  return { value: out, inputs: input, steps, warnings: [] };
}

export interface StandardizationSeriesInput extends PrimaryStandard {
  trials: { mass_g: number; V_spent_mL: number }[];
  N_nominal?: number;
}

export interface StandardizationSeriesOut {
  trials: RealNormalityOut[];
  stats: ReplicateStats;
  factor?: number;
}

/** Varias valoraciones del mismo titulante → N de cada una + media, s, RSD e IC 95 %. */
export function standardizationSeries(
  input: StandardizationSeriesInput,
): CalcResult<StandardizationSeriesOut, StandardizationSeriesInput> {
  if (input.trials.length === 0) throw new CalcInputError('Ingresá al menos una valoración', 'trials');
  const steps: CalcStep[] = [];
  const trials = input.trials.map((t, i) => {
    const r = realNormality({ Mr: input.Mr, theta: input.theta, purityPct: input.purityPct, mass_g: t.mass_g, V_spent_mL: t.V_spent_mL });
    steps.push(...r.steps.map((s) => ({ ...s, title: `Valoración ${i + 1}: ${s.title}` })));
    return r.value;
  });
  const stats = replicateStats(trials.map((t) => t.N));
  steps.push(step('Normalidad media', 'N̄ = Σ N_i / n', `N̄ = (${trials.map((t) => q(t.N, '')).join(' + ')}) / ${stats.n}`, stats.mean, 'eq/L'));
  const out: StandardizationSeriesOut = { trials, stats };
  if (input.N_nominal !== undefined && input.N_nominal > 0) {
    out.factor = stats.mean / input.N_nominal;
    steps.push(step('Factor de corrección', 'f = N̄ / N_nominal', `f = ${q(stats.mean, 'eq/L')} / ${q(input.N_nominal, 'eq/L')}`, out.factor, ''));
  }
  return { value: out, inputs: input, steps, warnings: [] };
}

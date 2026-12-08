/**
 * Espectroscopía UV-Vis: Lambert-Beer, conversión A ↔ T y barrido espectral.
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { fmt, fmtExact } from '../format';
import { step } from '../steps';

export type LambertBeerUnknown = 'A' | 'epsilon' | 'b' | 'c';
export type ConcUnit = 'mol/L' | 'mg/L';

export interface LambertBeerInput {
  /** Absorbancia (adimensional). */
  A?: number;
  /** Absortividad molar ε en L·mol⁻¹·cm⁻¹. */
  epsilon?: number;
  /** Paso óptico en cm. */
  b?: number;
  /** Concentración en la unidad indicada por `cUnit`. */
  c?: number;
  cUnit?: ConcUnit;
  /** Masa molar (g/mol), obligatoria cuando cUnit = 'mg/L'. */
  Mr?: number;
}

export interface LambertBeerValue {
  unknown: LambertBeerUnknown;
  A: number;
  epsilon: number;
  b: number;
  /** Concentración molar (mol/L). */
  cMolar: number;
  /** Concentración en la unidad pedida. */
  c: number;
  cUnit: ConcUnit;
}

const finite = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v);

/** A = ε·b·c. Se despeja el único dato faltante. */
export function lambertBeer(input: LambertBeerInput): CalcResult<LambertBeerValue, LambertBeerInput> {
  const cUnit = input.cUnit ?? 'mol/L';
  const missing = (['A', 'epsilon', 'b', 'c'] as const).filter((k) => !finite(input[k]));
  if (missing.length !== 1) throw new CalcInputError('Completá exactamente tres de los cuatro datos (A, ε, b, c)');
  const unknown = missing[0]!;
  if (cUnit === 'mg/L' && !(finite(input.Mr) && input.Mr > 0)) throw new CalcInputError('Indicá la masa molar para trabajar en mg/L', 'Mr');
  for (const k of ['epsilon', 'b'] as const) {
    if (k !== unknown && !(input[k]! > 0)) throw new CalcInputError(`${k === 'b' ? 'El paso óptico' : 'ε'} debe ser mayor que cero`, k);
  }
  const steps: CalcStep[] = [];
  const warnings: Warning[] = [];
  const Mr = input.Mr ?? NaN;

  let cMolar = NaN;
  if (unknown !== 'c') {
    const c = input.c!;
    if (c < 0) throw new CalcInputError('La concentración no puede ser negativa', 'c');
    if (cUnit === 'mg/L') {
      cMolar = c / 1000 / Mr;
      steps.push(step('Concentración molar', 'c(mol/L) = c(mg/L) / (1000 · Mr)', `c = ${fmt(c)} mg/L / (1000 · ${fmt(Mr)} g/mol)`, cMolar, 'mol/L'));
    } else cMolar = c;
  }

  let A = input.A ?? NaN;
  let epsilon = input.epsilon ?? NaN;
  let b = input.b ?? NaN;
  switch (unknown) {
    case 'A':
      A = epsilon * b * cMolar;
      steps.push(step('Absorbancia', 'A = ε · b · c', `A = ${fmt(epsilon)} L·mol⁻¹·cm⁻¹ · ${fmt(b)} cm · ${fmt(cMolar)} mol/L`, A, ''));
      break;
    case 'epsilon':
      if (!(cMolar > 0)) throw new CalcInputError('La concentración debe ser mayor que cero para despejar ε', 'c');
      epsilon = A / (b * cMolar);
      steps.push(step('Absortividad molar', 'ε = A / (b · c)', `ε = ${fmt(A)} / (${fmt(b)} cm · ${fmt(cMolar)} mol/L)`, epsilon, 'L·mol⁻¹·cm⁻¹'));
      break;
    case 'b':
      if (!(cMolar > 0)) throw new CalcInputError('La concentración debe ser mayor que cero para despejar b', 'c');
      b = A / (epsilon * cMolar);
      steps.push(step('Paso óptico', 'b = A / (ε · c)', `b = ${fmt(A)} / (${fmt(epsilon)} L·mol⁻¹·cm⁻¹ · ${fmt(cMolar)} mol/L)`, b, 'cm'));
      break;
    case 'c':
      cMolar = A / (epsilon * b);
      steps.push(step('Concentración molar', 'c = A / (ε · b)', `c = ${fmt(A)} / (${fmt(epsilon)} L·mol⁻¹·cm⁻¹ · ${fmt(b)} cm)`, cMolar, 'mol/L'));
      if (cUnit === 'mg/L') {
        steps.push(step('Concentración másica', 'c(mg/L) = c(mol/L) · Mr · 1000', `c = ${fmt(cMolar)} mol/L · ${fmt(Mr)} g/mol · 1000`, cMolar * Mr * 1000, 'mg/L'));
      }
      break;
  }
  if (A > 1.5 || A < 0.1) {
    warnings.push({ code: 'absorbance-range', message: `A = ${fmt(A)} está fuera del rango de trabajo habitual (0.1–1.5); la relación lineal puede perder exactitud.` });
  }
  const c = cUnit === 'mg/L' ? cMolar * Mr * 1000 : cMolar;
  return { value: { unknown, A, epsilon, b, cMolar, c, cUnit }, inputs: input, steps, warnings };
}

export interface TransmittanceInput {
  /** Transmitancia como fracción (0–1). */
  T?: number;
  /** Transmitancia porcentual (0–100). */
  pctT?: number;
}

/** A = −log₁₀(T). */
export function absorbanceFromT(input: TransmittanceInput): CalcResult<{ A: number; T: number; pctT: number }, TransmittanceInput> {
  const steps: CalcStep[] = [];
  let T: number;
  if (finite(input.pctT)) {
    T = input.pctT / 100;
    steps.push(step('Transmitancia como fracción', 'T = %T / 100', `T = ${fmt(input.pctT)} / 100`, T, ''));
  } else if (finite(input.T)) T = input.T;
  else throw new CalcInputError('Indicá T o %T', 'T');
  if (!(T > 0) || T > 1) throw new CalcInputError('La transmitancia debe estar entre 0 (excluido) y 1 (100 %)', 'T');
  const A = -Math.log10(T);
  steps.push(step('Absorbancia', 'A = −log₁₀(T)', `A = −log₁₀(${fmt(T)})`, A, '', { sig: 5 }));
  return { value: { A, T, pctT: T * 100 }, inputs: input, steps, warnings: [] };
}

/** %T = 100 · 10⁻ᴬ. */
export function transmittanceFromA(A: number): CalcResult<{ A: number; T: number; pctT: number }, { A: number }> {
  if (!Number.isFinite(A)) throw new CalcInputError('Indicá la absorbancia', 'A');
  const T = Math.pow(10, -A);
  const pctT = 100 * T;
  return {
    value: { A, T, pctT },
    inputs: { A },
    steps: [
      step('Transmitancia', 'T = 10⁻ᴬ', `T = 10^(−${fmt(A)})`, T, ''),
      step('Transmitancia porcentual', '%T = 100 · 10⁻ᴬ', `%T = 100 · 10^(−${fmt(A)})`, pctT, '%'),
    ],
    warnings: [],
  };
}

export interface ScanPoint {
  /** Longitud de onda (nm). */
  x: number;
  /** Absorbancia. */
  y: number;
}

export interface SpectralScanValue {
  points: ScanPoint[];
  lambdaMax: number;
  Amax: number;
  /** Máximos locales (incluye λmax), ordenados por λ. */
  localMaxima: ScanPoint[];
}

/** Ordena el barrido, detecta λmax/Amax (máximo de los datos) y los máximos locales. */
export function spectralScan(raw: readonly ScanPoint[]): CalcResult<SpectralScanValue, { points: readonly ScanPoint[] }> {
  const points = raw.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ x: p.x, y: p.y })).sort((a, b) => a.x - b.x);
  if (points.length < 3) throw new CalcInputError('Se necesitan al menos 3 puntos (λ, A) válidos');
  const warnings: Warning[] = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.x === points[i - 1]!.x) {
      warnings.push({ code: 'non-monotonic', message: `La longitud de onda ${fmt(points[i]!.x)} nm está repetida.` });
      break;
    }
  }
  let iMax = 0;
  points.forEach((p, i) => { if (p.y > points[iMax]!.y) iMax = i; });
  const top = points[iMax]!;
  const localMaxima = points.filter((p, i) => {
    const prev = points[i - 1];
    const next = points[i + 1];
    return (!prev || p.y > prev.y) && (!next || p.y > next.y);
  });
  if (iMax === 0 || iMax === points.length - 1) {
    warnings.push({ code: 'absorbance-range', message: 'El máximo cae en un extremo del barrido: conviene ampliar el rango de λ.' });
  }
  const steps: CalcStep[] = [
    { ...step('Puntos del barrido', 'n', `n (λ de ${fmtExact(points[0]!.x)} a ${fmtExact(points[points.length - 1]!.x)} nm)`, points.length, ''), result: String(points.length) },
    { ...step('Longitud de onda de máxima absorbancia', 'λmax = λ tal que A(λ) es máxima', `λmax (A = ${fmt(top.y)})`, top.x, 'nm'), result: fmtExact(top.x) },
    step('Absorbancia máxima', 'Amax = A(λmax)', `Amax = A(${fmtExact(top.x)} nm)`, top.y, ''),
  ];
  return { value: { points, lambdaMax: top.x, Amax: top.y, localMaxima }, inputs: { points: raw }, steps, warnings };
}

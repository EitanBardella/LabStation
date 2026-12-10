/**
 * Electroquímica: ecuación de Nernst, derivadas de curvas de titulación
 * (potenciométricas, de pH o conductimétricas) e intersección de tramos lineales.
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { fmt } from '../format';
import { step, withTex } from '../steps';
import { linearRegression } from '../calibration/regression';

/** Constantes CODATA 2018. */
export const R_GAS = 8.314462618;
export const FARADAY = 96485.33212;
export const KELVIN_OFFSET = 273.15;

/** Factor de Nernst en base 10: ln(10)·R·T/F (V). */
export function nernstSlope(T_C: number): number {
  return (Math.LN10 * R_GAS * (T_C + KELVIN_OFFSET)) / FARADAY;
}

export interface NernstInput {
  /** Potencial estándar (V). */
  E0: number;
  /** Electrones intercambiados. */
  n: number;
  /** Cociente de reacción Q = [red]/[ox]. Alternativa: ox y red. */
  Q?: number;
  ox?: number;
  red?: number;
  /** Temperatura en °C (por defecto 25). */
  T_C?: number;
}

export interface NernstValue { T_K: number; slope: number; Q: number; E: number }

/** E = E⁰ − (2.303·R·T / n·F) · log Q. */
export function nernst(input: NernstInput): CalcResult<NernstValue, NernstInput> {
  const T_C = input.T_C ?? 25;
  if (!Number.isFinite(input.E0)) throw new CalcInputError('Indicá E⁰', 'E0');
  if (!(Number.isInteger(input.n) && input.n > 0)) throw new CalcInputError('n debe ser un entero positivo', 'n');
  if (!(T_C > -KELVIN_OFFSET)) throw new CalcInputError('Temperatura inválida', 'T_C');
  const steps: CalcStep[] = [];
  let Q: number;
  if (input.Q !== undefined && Number.isFinite(input.Q)) {
    Q = input.Q;
  } else {
    if (!(input.ox! > 0) || !(input.red! > 0)) throw new CalcInputError('Indicá Q o ambas actividades (oxidada y reducida) mayores que cero', 'Q');
    Q = input.red! / input.ox!;
    steps.push(step('Cociente de reacción', 'Q = [red] / [ox]', `Q = ${fmt(input.red!)} / ${fmt(input.ox!)}`, Q, ''));
  }
  if (!(Q > 0)) throw new CalcInputError('Q debe ser mayor que cero', 'Q');
  const T_K = T_C + KELVIN_OFFSET;
  const slope = nernstSlope(T_C);
  const E = input.E0 - (slope / input.n) * Math.log10(Q);
  steps.push(step('Temperatura absoluta', 'T = t + 273.15', `T = ${fmt(T_C)} + 273.15`, T_K, 'K'));
  steps.push(withTex(step('Factor de Nernst', '2.303 · R · T / F', `ln(10) · ${R_GAS} J·mol⁻¹·K⁻¹ · ${fmt(T_K, { sig: 6 })} K / ${FARADAY} C·mol⁻¹`, slope, 'V', { sig: 5 }), '\\frac{2.303\\,R\\,T}{F}'));
  steps.push(withTex(step('Potencial de electrodo', 'E = E⁰ − (2.303·R·T / n·F) · log Q', `E = ${fmt(input.E0)} V − (${fmt(slope, { sig: 5 })} V / ${input.n}) · log(${fmt(Q)})`, E, 'V', { sig: 5 }), 'E = E^{0} - \\frac{2.303\\,R\\,T}{n\\,F}\\log Q'));
  return { value: { T_K, slope, Q, E }, inputs: input, steps, warnings: [] };
}

export interface XY { x: number; y: number }

export interface TitrationDerivatives {
  points: XY[];
  /** 1ª derivada en el punto medio de cada intervalo. */
  d1: XY[];
  /** 2ª derivada en el punto medio de cada par de V̄ consecutivos. */
  d2: XY[];
  /** Veq por el extremo de |dY/dV|. */
  veqD1: number;
  /** Valor de la 1ª derivada en ese extremo (con signo). */
  d1Extreme: number;
  /** Veq por el cruce por cero de la 2ª derivada, interpolado (undefined si no hay cruce). */
  veqD2?: number;
}

/** Derivadas por diferencias finitas y punto de equivalencia. */
export function titrationDerivatives(raw: readonly XY[]): CalcResult<TitrationDerivatives, { points: readonly XY[] }> {
  const pts = raw.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const warnings: Warning[] = [];
  for (let i = 1; i < pts.length; i++) {
    if (!(pts[i]!.x > pts[i - 1]!.x)) {
      warnings.push({ code: 'non-monotonic', message: 'Los volúmenes no eran estrictamente crecientes: se ordenaron y se descartaron los repetidos.' });
      break;
    }
  }
  const sorted = [...pts].sort((a, b) => a.x - b.x);
  const points = sorted.filter((p, i) => i === 0 || p.x !== sorted[i - 1]!.x);
  if (points.length < 4) throw new CalcInputError('Se necesitan al menos 4 puntos (V, Y) con volúmenes distintos');

  const d1: XY[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    d1.push({ x: (a.x + b.x) / 2, y: (b.y - a.y) / (b.x - a.x) });
  }
  const d2: XY[] = [];
  for (let i = 0; i < d1.length - 1; i++) {
    const a = d1[i]!;
    const b = d1[i + 1]!;
    d2.push({ x: (a.x + b.x) / 2, y: (b.y - a.y) / (b.x - a.x) });
  }
  let iExt = 0;
  d1.forEach((p, i) => { if (Math.abs(p.y) > Math.abs(d1[iExt]!.y)) iExt = i; });
  const ext = d1[iExt]!;

  // Cruce por cero de la 2ª derivada más cercano al extremo de la 1ª.
  let veqD2: number | undefined;
  let pair: [XY, XY] | undefined;
  let best = Infinity;
  for (let i = 0; i < d2.length; i++) {
    const a = d2[i]!;
    const b = d2[i + 1];
    let xc: number | undefined;
    if (a.y === 0) xc = a.x;
    else if (b && a.y * b.y < 0) xc = a.x + ((0 - a.y) * (b.x - a.x)) / (b.y - a.y);
    if (xc !== undefined && Math.abs(xc - ext.x) < best) {
      best = Math.abs(xc - ext.x);
      veqD2 = xc;
      pair = [a, b ?? a];
    }
  }
  if (veqD2 === undefined) warnings.push({ code: 'no-crossing', message: 'La 2ª derivada no cambia de signo: no se pudo interpolar el cruce por cero.' });

  const steps: CalcStep[] = [
    { ...step('Puntos de la curva', 'n', 'n', points.length, ''), result: String(points.length) },
    step('Máximo de la 1ª derivada', 'ΔY/ΔV en V̄ = (Vᵢ + Vᵢ₊₁) / 2', `|ΔY/ΔV| máx en V̄ = ${fmt(ext.x)} mL`, ext.y, ''),
    step('Volumen de equivalencia (1ª derivada)', 'Veq = V̄ del extremo de ΔY/ΔV', 'Veq', ext.x, 'mL'),
  ];
  if (veqD2 !== undefined && pair) {
    const [a, b] = pair;
    steps.push(step('Volumen de equivalencia (2ª derivada)', 'Veq = V₁ + (0 − D₁) · (V₂ − V₁) / (D₂ − D₁)',
      `Veq = ${fmt(a.x)} + (0 − ${fmt(a.y)}) · (${fmt(b.x)} − ${fmt(a.x)}) / (${fmt(b.y)} − ${fmt(a.y)})`, veqD2, 'mL'));
  }
  return { value: { points, d1, d2, veqD1: ext.x, d1Extreme: ext.y, veqD2 }, inputs: { points: raw }, steps, warnings };
}

export interface SegmentLine { m: number; b: number; R2: number; n: number }

export interface SegmentIntersectionValue { a: SegmentLine; b: SegmentLine; x: number; y: number }

/**
 * Intersección de dos tramos lineales (conductimetría).
 * rangeA y rangeB son intervalos cerrados de V que delimitan cada rama.
 */
export function segmentIntersection(
  raw: readonly XY[],
  rangeA: [number, number],
  rangeB: [number, number],
): CalcResult<SegmentIntersectionValue, { points: readonly XY[]; rangeA: [number, number]; rangeB: [number, number] }> {
  const inRange = (r: [number, number]) => {
    const lo = Math.min(r[0], r[1]);
    const hi = Math.max(r[0], r[1]);
    return raw.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= lo && p.x <= hi);
  };
  const fit = (pts: XY[], name: string): SegmentLine => {
    if (pts.length < 3) throw new CalcInputError(`El tramo ${name} necesita al menos 3 puntos`);
    const r = linearRegression(pts.map((p) => ({ x: p.x, ys: [p.y] }))).value;
    return { m: r.m, b: r.b, R2: r.R2, n: r.n };
  };
  const a = fit(inRange(rangeA), 'A');
  const b = fit(inRange(rangeB), 'B');
  if (a.m === b.m) throw new CalcInputError('Los dos tramos son paralelos: no se cortan');
  const x = (b.b - a.b) / (a.m - b.m);
  const y = a.m * x + a.b;
  const steps: CalcStep[] = [
    step('Recta del tramo A', 'Y = m_A · V + b_A', `m_A = ${fmt(a.m)}, b_A = ${fmt(a.b)} (n = ${a.n}, R² = ${fmt(a.R2, { sig: 5 })})`, a.m, ''),
    step('Recta del tramo B', 'Y = m_B · V + b_B', `m_B = ${fmt(b.m)}, b_B = ${fmt(b.b)} (n = ${b.n}, R² = ${fmt(b.R2, { sig: 5 })})`, b.m, ''),
    step('Volumen de equivalencia (intersección)', 'Veq = (b_B − b_A) / (m_A − m_B)', `Veq = (${fmt(b.b)} − ${fmt(a.b)}) / (${fmt(a.m)} − ${fmt(b.m)})`, x, 'mL'),
  ];
  return { value: { a, b, x, y }, inputs: { points: raw, rangeA, rangeB }, steps, warnings: [] };
}

import { CalcInputError, na, type Maybe } from '../types';
import { tCritical } from './studentT';

export const sum = (xs: readonly number[]): number => {
  // Suma compensada de Kahan para minimizar error de redondeo acumulado
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const y = x - c;
    const t = s + y;
    c = t - s - y;
    s = t;
  }
  return s;
};

export const mean = (xs: readonly number[]): number => {
  if (xs.length === 0) throw new CalcInputError('No hay valores para promediar');
  return sum(xs) / xs.length;
};

/** Desvío estándar muestral (n − 1). "No aplica" con menos de 2 valores. */
export function stdDev(xs: readonly number[]): Maybe<number> {
  if (xs.length < 2) return na('Se necesita al menos 2 réplicas');
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}

export interface ReplicateStats {
  n: number;
  values: number[];
  mean: number;
  /** Desvío estándar muestral. */
  s: Maybe<number>;
  /** Desvío estándar relativo, % (= CV %). */
  rsd: Maybe<number>;
  /** t(0.975, n − 1). */
  t: Maybe<number>;
  /** Semiamplitud del IC 95 %: t · s / √n. */
  ciHalfWidth: Maybe<number>;
  ciLow: Maybe<number>;
  ciHigh: Maybe<number>;
}

/**
 * Estadística de réplicas de una fila. Ignora celdas vacías (NaN).
 * Con una sola réplica, s, RSD e IC son "no aplica".
 */
export function replicateStats(raw: readonly number[], confidence = 0.95): ReplicateStats {
  const values = raw.filter((v) => Number.isFinite(v));
  if (values.length === 0) throw new CalcInputError('La fila no tiene réplicas válidas');
  const n = values.length;
  const m = mean(values);
  if (n < 2) {
    const reason = 'Con una sola réplica no aplica';
    return {
      n, values, mean: m,
      s: na(reason), rsd: na(reason), t: na(reason),
      ciHalfWidth: na(reason), ciLow: na(reason), ciHigh: na(reason),
    };
  }
  const s = stdDev(values) as number;
  const t = tCritical(n - 1, confidence);
  const hw = (t * s) / Math.sqrt(n);
  const rsd = m === 0 ? na('Media nula: RSD indefinido') : (100 * s) / Math.abs(m);
  return { n, values, mean: m, s, rsd, t, ciHalfWidth: hw, ciLow: m - hw, ciHigh: m + hw };
}

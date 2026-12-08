/**
 * Distribución t de Student implementada sin dependencias.
 * CDF vía función beta incompleta regularizada (fracción continua de Lentz);
 * inversa por bisección hasta agotar la precisión de doble.
 */
import { CalcInputError } from '../types';

/** ln Γ(x) por aproximación de Lanczos (g = 7, n = 9). Error relativo ~1e-15. */
export function lnGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) {
    // Fórmula de reflexión
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  }
  const xx = x - 1;
  let a = c[0]!;
  const t = xx + 7.5;
  for (let i = 1; i < 9; i++) a += c[i]! / (xx + i);
  return 0.5 * Math.log(2 * Math.PI) + (xx + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Fracción continua para la beta incompleta (Numerical Recipes, betacf). */
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 500;
  const EPS = 1e-16;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Beta incompleta regularizada I_x(a, b). */
export function regIncBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnBt = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const bt = Math.exp(lnBt);
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** CDF de la t de Student con ν grados de libertad. */
export function studentTCdf(t: number, nu: number): number {
  if (!(nu > 0)) throw new CalcInputError('Los grados de libertad deben ser > 0', 'nu');
  const x = nu / (nu + t * t);
  const tail = 0.5 * regIncBeta(x, nu / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

/**
 * Cuantil de la t de Student: devuelve t tal que P(T ≤ t) = p.
 * Ej.: studentTInv(0.975, 3) = 3.182446…
 */
export function studentTInv(p: number, nu: number): number {
  if (!(p > 0 && p < 1)) throw new CalcInputError('p debe estar en (0, 1)', 'p');
  if (!(nu > 0)) throw new CalcInputError('Los grados de libertad deben ser > 0', 'nu');
  if (p === 0.5) return 0;
  if (p < 0.5) return -studentTInv(1 - p, nu);
  let lo = 0;
  let hi = 1;
  while (studentTCdf(hi, nu) < p) {
    lo = hi;
    hi *= 2;
    if (hi > 1e12) break;
  }
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi) break;
    if (studentTCdf(mid, nu) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** t bilateral para un nivel de confianza (por defecto 95 %): t(1 − α/2, ν). */
export function tCritical(nu: number, confidence = 0.95): number {
  return studentTInv(1 - (1 - confidence) / 2, nu);
}

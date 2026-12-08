/**
 * Diagnósticos de la curva de calibración.
 *
 * Curvatura: se ajusta y = a + b·u + c·u² (u = x centrada y escalada, para un buen
 * condicionamiento numérico) y se prueba H0: c = 0 con t = c / s_c, ν = n − 3.
 * La significancia de c no depende del centrado ni del escalado de x.
 * Requiere n ≥ 4 niveles. Umbral de advertencia: α = 0.10 (CURVATURE_ALPHA).
 */
import type { Warning } from '../types';
import { fmt } from '../format';
import { mean, sum } from '../stats/descriptive';
import { studentTCdf, tCritical } from '../stats/studentT';
import type { Regression } from './regression';

/** Nivel de significancia para advertir curvatura (decisión del usuario: 0.10). */
export const CURVATURE_ALPHA = 0.1;

export interface CurvatureTest {
  alpha?: number;
  applicable: boolean;
  reason?: string;
  /** Coeficiente cuadrático en la escala de x original. */
  c?: number;
  tStat?: number;
  tCrit?: number;
  pValue?: number;
  df?: number;
  significant?: boolean;
}

/** Inversa de una matriz 3×3 por cofactores. */
function inv3(a: number[][]): number[][] | null {
  const [r0, r1, r2] = a as [number[], number[], number[]];
  const [a00, a01, a02] = r0 as [number, number, number];
  const [a10, a11, a12] = r1 as [number, number, number];
  const [a20, a21, a22] = r2 as [number, number, number];
  const c00 = a11 * a22 - a12 * a21;
  const c01 = -(a10 * a22 - a12 * a20);
  const c02 = a10 * a21 - a11 * a20;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-300) return null;
  const c10 = -(a01 * a22 - a02 * a21);
  const c11 = a00 * a22 - a02 * a20;
  const c12 = -(a00 * a21 - a01 * a20);
  const c20 = a01 * a12 - a02 * a11;
  const c21 = -(a00 * a12 - a02 * a10);
  const c22 = a00 * a11 - a01 * a10;
  return [
    [c00 / det, c10 / det, c20 / det],
    [c01 / det, c11 / det, c21 / det],
    [c02 / det, c12 / det, c22 / det],
  ];
}

export function curvatureTest(x: readonly number[], y: readonly number[], alpha = CURVATURE_ALPHA): CurvatureTest {
  const n = x.length;
  if (n < 4) return { applicable: false, reason: 'Se necesitan al menos 4 niveles para evaluar curvatura' };
  const xBar = mean(x);
  const scale = Math.sqrt(sum(x.map((v) => (v - xBar) ** 2)) / n) || 1;
  const u = x.map((v) => (v - xBar) / scale);
  // XᵀX y Xᵀy para columnas [1, u, u²]
  const S = (k: number) => sum(u.map((v) => v ** k));
  const XtX = [
    [n, S(1), S(2)],
    [S(1), S(2), S(3)],
    [S(2), S(3), S(4)],
  ];
  const Xty = [sum([...y]), sum(u.map((v, i) => v * y[i]!)), sum(u.map((v, i) => v * v * y[i]!))];
  const A = inv3(XtX);
  if (!A) return { applicable: false, reason: 'Diseño degenerado: no se puede ajustar el modelo cuadrático' };
  const beta = A.map((row) => row[0]! * Xty[0]! + row[1]! * Xty[1]! + row[2]! * Xty[2]!);
  const [a0, a1, a2] = beta as [number, number, number];
  const res = u.map((v, i) => y[i]! - (a0 + a1 * v + a2 * v * v));
  const df = n - 3;
  const s2 = sum(res.map((e) => e * e)) / df;
  const se = Math.sqrt(s2 * A[2]![2]!);
  const c = a2 / (scale * scale);
  if (!(se > 0)) {
    return { applicable: true, alpha, c, df, tStat: Infinity, pValue: 0, tCrit: tCritical(df, 1 - alpha), significant: a2 !== 0 };
  }
  const tStat = a2 / se;
  const pValue = 2 * (1 - studentTCdf(Math.abs(tStat), df));
  const tCrit = tCritical(df, 1 - alpha);
  return { applicable: true, alpha, c, tStat, tCrit, pValue, df, significant: Math.abs(tStat) > tCrit };
}

/** Patrón de signos de los residuos, ej. "− + + + −". */
export function residualSignPattern(residuals: readonly number[]): string {
  return residuals.map((e) => (e > 0 ? '+' : e < 0 ? '−' : '0')).join(' ');
}

export interface CalibrationDiagnostics {
  curvature: CurvatureTest;
  residualSigns: string;
  /** Patrones (x) por debajo del LOQ. */
  standardsBelowLOQ: number[];
  warnings: Warning[];
}

export function diagnoseCalibration(reg: Regression, xUnit = ''): CalibrationDiagnostics {
  const warnings: Warning[] = [];
  const curvature = curvatureTest(reg.x, reg.y);
  const residualSigns = residualSignPattern(reg.residuals);
  if (curvature.applicable && curvature.significant) {
    warnings.push({
      code: 'curvature',
      message: `Posible curvatura: el término cuadrático es significativo con α = ${fmt(curvature.alpha!, { sig: 2 })} (t = ${fmt(curvature.tStat!)}, t crítico = ${fmt(curvature.tCrit!)}, p = ${fmt(curvature.pValue!)}). Residuos: ${residualSigns}. Revisar la linealidad o acotar el rango.`,
    });
  }
  const standardsBelowLOQ = reg.x.filter((xi) => xi < reg.loq);
  if (standardsBelowLOQ.length > 0) {
    warnings.push({
      code: 'standards-below-loq',
      message: `${standardsBelowLOQ.length} patrón(es) por debajo del LOQ (${fmt(reg.loq)} ${xUnit}): ${standardsBelowLOQ.map((v) => fmt(v)).join(', ')}.`.replace(' )', ')'),
    });
  }
  return { curvature, residualSigns, standardsBelowLOQ, warnings };
}

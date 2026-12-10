/**
 * Regresión lineal por mínimos cuadrados y = m·x + b (siempre con ordenada).
 * Se ajusta sobre la MEDIA de cada nivel: n = número de niveles.
 */
import { CalcInputError, type CalcResult, type CalcStep } from '../types';
import { fmt, fmtLatex } from '../format';
import { step, withTex } from '../steps';
import { mean, sum, replicateStats, type ReplicateStats } from '../stats/descriptive';
import { tCritical } from '../stats/studentT';

export interface CalibrationLevel {
  /** Concentración del patrón. */
  x: number;
  /** Réplicas de la señal (celdas vacías como NaN se ignoran). */
  ys: number[];
}

export type LodMode = 'syx' | 'sb';

export interface RegressionOptions {
  /** Desvío usado para LOD/LOQ: s_y/x (por defecto) o s_b. */
  lodMode?: LodMode;
  confidence?: number;
  /** Unidades (solo para mostrar en los pasos). */
  xUnit?: string;
  yUnit?: string;
}

export interface Regression {
  n: number;
  df: number;
  x: number[];
  /** Media de la señal en cada nivel (valor ajustado). */
  y: number[];
  levelStats: ReplicateStats[];
  xMin: number;
  xMax: number;
  xBar: number;
  yBar: number;
  sumX2: number;
  Sxx: number;
  Syy: number;
  Sxy: number;
  m: number;
  b: number;
  yHat: number[];
  residuals: number[];
  SSres: number;
  SStot: number;
  r: number;
  R2: number;
  syx: number;
  sm: number;
  sb: number;
  t: number;
  confidence: number;
  ciM: [number, number];
  ciB: [number, number];
  lodMode: LodMode;
  /** LOD/LOQ con el desvío elegido (unidades de x). */
  lod: number;
  loq: number;
  /** Ambas variantes, para mostrar/comparar. */
  lodSyx: number;
  loqSyx: number;
  lodSb: number;
  loqSb: number;
}

export function linearRegression(
  levels: readonly CalibrationLevel[],
  opts: RegressionOptions = {},
): CalcResult<Regression, { levels: readonly CalibrationLevel[]; opts: RegressionOptions }> {
  const lodMode = opts.lodMode ?? 'syx';
  const confidence = opts.confidence ?? 0.95;
  const xu = opts.xUnit ?? '';
  const yu = opts.yUnit ?? '';

  const valid = levels.filter((l) => Number.isFinite(l.x) && l.ys.some((v) => Number.isFinite(v)));
  if (valid.length < 3) throw new CalcInputError('Se necesitan al menos 3 niveles de calibración con señal');
  const levelStats = valid.map((l) => replicateStats(l.ys, confidence));
  const x = valid.map((l) => l.x);
  const y = levelStats.map((s) => s.mean);
  const n = x.length;
  const df = n - 2;

  const xBar = mean(x);
  const yBar = mean(y);
  const dx = x.map((xi) => xi - xBar);
  const dy = y.map((yi) => yi - yBar);
  const Sxx = sum(dx.map((d) => d * d));
  const Syy = sum(dy.map((d) => d * d));
  const Sxy = sum(dx.map((d, i) => d * dy[i]!));
  if (!(Sxx > 0)) throw new CalcInputError('Las concentraciones de los patrones deben ser distintas entre sí');
  const sumX2 = sum(x.map((xi) => xi * xi));

  const m = Sxy / Sxx;
  const b = yBar - m * xBar;
  const yHat = x.map((xi) => m * xi + b);
  const residuals = y.map((yi, i) => yi - yHat[i]!);
  const SSres = sum(residuals.map((e) => e * e));
  const SStot = Syy;
  const R2 = SStot > 0 ? 1 - SSres / SStot : 1;
  const r = Syy > 0 ? Sxy / Math.sqrt(Sxx * Syy) : 1;
  const syx = Math.sqrt(SSres / df);
  const sm = syx / Math.sqrt(Sxx);
  const sb = syx * Math.sqrt(sumX2 / (n * Sxx));
  const t = tCritical(df, confidence);
  const ciM: [number, number] = [m - t * sm, m + t * sm];
  const ciB: [number, number] = [b - t * sb, b + t * sb];

  const lodSyx = (3.3 * syx) / m;
  const loqSyx = (10 * syx) / m;
  const lodSb = (3.3 * sb) / m;
  const loqSb = (10 * sb) / m;
  const lod = lodMode === 'syx' ? lodSyx : lodSb;
  const loq = lodMode === 'syx' ? loqSyx : loqSb;

  const steps: CalcStep[] = [];
  const list = (a: number[]) => a.map((v) => fmt(v)).join(', ');
  steps.push(step('Número de niveles', 'n', `n = ${n} (señal = media de réplicas de cada nivel)`, n, ''));
  steps.push(withTex(step('Media de x', 'x̄ = Σxᵢ / n', `x̄ = (${list(x)}) / ${n}`, xBar, xu), `\\bar{x} = \\frac{\\sum x_i}{n}`));
  steps.push(withTex(step('Media de y', 'ȳ = Σyᵢ / n', `ȳ = (${list(y)}) / ${n}`, yBar, yu), `\\bar{y} = \\frac{\\sum y_i}{n}`));
  steps.push(withTex(step('Suma de cuadrados de x', 'Sxx = Σ(xᵢ − x̄)²', `Sxx = ${dx.map((d) => `(${fmt(d)})²`).join(' + ')}`, Sxx, xu ? `(${xu})²` : ''), `S_{xx} = \\sum (x_i - \\bar{x})^2`));
  steps.push(withTex(step('Suma de productos cruzados', 'Sxy = Σ(xᵢ − x̄)(yᵢ − ȳ)', `Sxy = ${dx.map((d, i) => `(${fmt(d)})(${fmt(dy[i]!)})`).join(' + ')}`, Sxy, ''), `S_{xy} = \\sum (x_i - \\bar{x})(y_i - \\bar{y})`));
  steps.push(withTex(step('Pendiente', 'm = Sxy / Sxx', `m = ${fmt(Sxy)} / ${fmt(Sxx)}`, m, xu ? `${yu ? `${yu}·` : ''}(${xu})⁻¹` : ''), `m = \\frac{S_{xy}}{S_{xx}}`));
  steps.push(withTex(step('Ordenada al origen', 'b = ȳ − m · x̄', `b = ${fmt(yBar)} − ${fmt(m)} · ${fmt(xBar)}`, b, yu), `b = \\bar{y} - m\\,\\bar{x}`));
  steps.push(withTex(step('Suma de cuadrados de residuos', 'SSres = Σ(yᵢ − ŷᵢ)²', `SSres = ${residuals.map((e) => `(${fmt(e)})²`).join(' + ')}`, SSres, ''), `SS_{\\mathrm{res}} = \\sum (y_i - \\hat{y}_i)^2`));
  steps.push(withTex(step('Coeficiente de determinación', 'R² = 1 − SSres / Syy', `R² = 1 − ${fmt(SSres)} / ${fmt(Syy)}`, R2, '', { sig: 6 }), `R^2 = 1 - \\frac{SS_{\\mathrm{res}}}{S_{yy}}`));
  steps.push(withTex(step('Coeficiente de correlación', 'r = Sxy / √(Sxx · Syy)', `r = ${fmt(Sxy)} / √(${fmt(Sxx)} · ${fmt(Syy)})`, r, '', { sig: 6 }), `r = \\frac{S_{xy}}{\\sqrt{S_{xx}\\,S_{yy}}}`));
  steps.push(withTex(step('Desvío estándar residual', 's_y/x = √(SSres / (n − 2))', `s_y/x = √(${fmt(SSres)} / ${df})`, syx, yu), `s_{y/x} = \\sqrt{\\frac{SS_{\\mathrm{res}}}{n-2}}`));
  steps.push(withTex(step('Desvío de la pendiente', 's_m = s_y/x / √Sxx', `s_m = ${fmt(syx)} / √${fmt(Sxx)}`, sm, ''), `s_m = \\frac{s_{y/x}}{\\sqrt{S_{xx}}}`));
  steps.push(withTex(step('Desvío de la ordenada', 's_b = s_y/x · √(Σxᵢ² / (n · Sxx))', `s_b = ${fmt(syx)} · √(${fmt(sumX2)} / (${n} · ${fmt(Sxx)}))`, sb, yu), `s_b = s_{y/x}\\sqrt{\\frac{\\sum x_i^2}{n\\,S_{xx}}}`));
  steps.push(withTex(step(`t de Student (${Math.round(confidence * 100)} %, bilateral)`, 't(1 − α/2, n − 2)', `t(${fmt(1 - (1 - confidence) / 2)}, ${df})`, t, ''), `t_{(1-\\alpha/2,\\;n-2)}`));
  steps.push(withTex(step('Semiamplitud del IC de la pendiente', 'Δm = t · s_m', `Δm = ${fmt(t)} · ${fmt(sm)}  (m = ${fmt(m)} ± Δm)`, t * sm, ''), `\\Delta m = t\\,s_m`));
  steps.push(withTex(step('Semiamplitud del IC de la ordenada', 'Δb = t · s_b', `Δb = ${fmt(t)} · ${fmt(sb)}  (b = ${fmt(b)} ± Δb)`, t * sb, yu), `\\Delta b = t\\,s_b`));
  const sSym = lodMode === 'syx' ? 's_y/x' : 's_b';
  const sVal = lodMode === 'syx' ? syx : sb;
  const sTex = lodMode === 'syx' ? 's_{y/x}' : 's_b';
  steps.push(withTex(step('Límite de detección', `LOD = 3.3 · ${sSym} / m`, `LOD = 3.3 · ${fmt(sVal)} / ${fmt(m)}`, lod, xu), `\\mathrm{LOD} = \\frac{3.3\\,${sTex}}{m}`));
  steps.push(withTex(step('Límite de cuantificación', `LOQ = 10 · ${sSym} / m`, `LOQ = 10 · ${fmt(sVal)} / ${fmt(m)}`, loq, xu), `\\mathrm{LOQ} = \\frac{10\\,${sTex}}{m}`));

  return {
    value: {
      n, df, x, y, levelStats,
      xMin: Math.min(...x), xMax: Math.max(...x),
      xBar, yBar, sumX2, Sxx, Syy, Sxy, m, b, yHat, residuals, SSres, SStot,
      r, R2, syx, sm, sb, t, confidence, ciM, ciB,
      lodMode, lod, loq, lodSyx, loqSyx, lodSb, loqSb,
    },
    inputs: { levels, opts },
    steps,
    warnings: [],
  };
}

/** Texto de la ecuación, ej. "y = 3474 x + 0.07550". */
/** Ecuación de la recta en LaTeX: y = 2.048\\times 10^{3}\\,x + 0.001700. */
export function equationLatex(reg: Pick<Regression, 'm' | 'b'>): string {
  const sign = reg.b < 0 ? '-' : '+';
  return `y = ${fmtLatex(reg.m)}\\,x ${sign} ${fmtLatex(Math.abs(reg.b))}`;
}

export function equationText(reg: Pick<Regression, 'm' | 'b'>): string {
  const sign = reg.b < 0 ? '−' : '+';
  return `y = ${fmt(reg.m)} x ${sign} ${fmt(Math.abs(reg.b))}`;
}

/**
 * Interpolación de muestras problema en la curva de calibración.
 *   x0   = (ȳ0 − b) / m
 *   s_x0 = (s_y/x / m) · √(1/M + 1/n + (ȳ0 − ȳ)² / (m² · Sxx))
 *   IC   = x0 ± t(0.975, n − 2) · s_x0
 * Luego se aplica el factor de dilución (FD) a x0, s_x0 y al IC.
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { fmt } from '../format';
import { step, withTex } from '../steps';
import { replicateStats, type ReplicateStats } from '../stats/descriptive';
import type { Regression } from './regression';

export interface SampleInput {
  name: string;
  /** Réplicas de la señal de la muestra. */
  replicates: number[];
  /** Factor de dilución aplicado a la muestra antes de medir (≥ 1; por defecto 1). */
  dilutionFactor?: number;
}

export interface Interpolation {
  name: string;
  /** Número de réplicas de la muestra. */
  M: number;
  signalStats: ReplicateStats;
  y0: number;
  /** En la solución medida. */
  x0: number;
  sx0: number;
  t: number;
  ciHalfWidth: number;
  ciLow: number;
  ciHigh: number;
  dilutionFactor: number;
  /** En la muestra original (× FD). */
  x0Original: number;
  sx0Original: number;
  ciHalfWidthOriginal: number;
  ciLowOriginal: number;
  ciHighOriginal: number;
  outOfRange: boolean;
  belowLOQ: boolean;
  belowLOD: boolean;
}

export function interpolateSample(
  reg: Regression,
  sample: SampleInput,
  opts: { xUnit?: string; yUnit?: string } = {},
): CalcResult<Interpolation, SampleInput> {
  const xu = opts.xUnit ?? '';
  const fd = sample.dilutionFactor ?? 1;
  if (!(fd > 0)) throw new CalcInputError('El factor de dilución debe ser > 0', 'dilutionFactor');
  const stats = replicateStats(sample.replicates, reg.confidence);
  const M = stats.n;
  const y0 = stats.mean;
  const { m, b, n, yBar, Sxx, syx, t } = reg;

  const x0 = (y0 - b) / m;
  const term = 1 / M + 1 / n + (y0 - yBar) ** 2 / (m * m * Sxx);
  const sx0 = (syx / Math.abs(m)) * Math.sqrt(term);
  const hw = t * sx0;

  const steps: CalcStep[] = [];
  const tag = sample.name ? `${sample.name}: ` : '';
  steps.push(withTex(step(`${tag}Señal media`, 'ȳ0 = Σy0ᵢ / M', `ȳ0 = (${stats.values.map((v) => fmt(v)).join(' + ')}) / ${M}`, y0, opts.yUnit ?? ''), '\\bar{y}_0 = \\frac{\\sum y_{0,i}}{M}'));
  steps.push(withTex(step(`${tag}Concentración interpolada`, 'x0 = (ȳ0 − b) / m', `x0 = (${fmt(y0)} − ${fmt(b)}) / ${fmt(m)}`, x0, xu), 'x_0 = \\frac{\\bar{y}_0 - b}{m}'));
  steps.push(withTex(step(
    `${tag}Desvío de x0`,
    's_x0 = (s_y/x / m) · √(1/M + 1/n + (ȳ0 − ȳ)² / (m² · Sxx))',
    `s_x0 = (${fmt(syx)} / ${fmt(m)}) · √(1/${M} + 1/${n} + (${fmt(y0)} − ${fmt(yBar)})² / (${fmt(m)}² · ${fmt(Sxx)}))`,
    sx0, xu,
  ), 's_{x_0} = \\frac{s_{y/x}}{m}\\sqrt{\\frac{1}{M} + \\frac{1}{n} + \\frac{(\\bar{y}_0 - \\bar{y})^2}{m^2\\,S_{xx}}}'));
  steps.push(withTex(step(`${tag}Semiamplitud del IC ${Math.round(reg.confidence * 100)} % de x0`, 'Δx0 = t(0.975, n − 2) · s_x0', `Δx0 = ${fmt(t)} · ${fmt(sx0)}  (x0 = ${fmt(x0)} ± Δx0)`, hw, xu), '\\Delta x_0 = t_{(0.975,\\;n-2)}\\,s_{x_0}'));
  if (fd !== 1) {
    steps.push(step(`${tag}Concentración en la muestra original`, 'x_muestra = x0 · FD', `x_muestra = ${fmt(x0)} · ${fmt(fd)}`, x0 * fd, xu));
    steps.push(step(`${tag}Desvío en la muestra original`, 's_muestra = s_x0 · FD', `s_muestra = ${fmt(sx0)} · ${fmt(fd)}`, sx0 * fd, xu));
    steps.push(step(`${tag}Semiamplitud del IC en la muestra original`, 'Δx_muestra = Δx0 · FD', `Δx_muestra = ${fmt(hw)} · ${fmt(fd)}`, hw * fd, xu));
  }

  const warnings: Warning[] = [];
  const outOfRange = x0 < reg.xMin || x0 > reg.xMax;
  const belowLOD = x0 < reg.lod;
  const belowLOQ = x0 < reg.loq;
  const label = sample.name || 'La muestra';
  if (outOfRange) {
    warnings.push({ code: 'sample-out-of-range', message: `${label} cae fuera del rango de los patrones (${fmt(reg.xMin)} – ${fmt(reg.xMax)} ${xu}). Extrapolar no es válido: diluir o concentrar la muestra.`.trim() });
  }
  if (belowLOD) {
    warnings.push({ code: 'sample-below-lod', message: `${label} está por debajo del LOD (${fmt(reg.lod)} ${xu}).`.trim() });
  } else if (belowLOQ) {
    warnings.push({ code: 'sample-below-loq', message: `${label} está por debajo del LOQ (${fmt(reg.loq)} ${xu}): detectable pero no cuantificable con confianza.`.trim() });
  }

  return {
    value: {
      name: sample.name, M, signalStats: stats, y0, x0, sx0, t,
      ciHalfWidth: hw, ciLow: x0 - hw, ciHigh: x0 + hw,
      dilutionFactor: fd,
      x0Original: x0 * fd, sx0Original: sx0 * fd, ciHalfWidthOriginal: hw * fd,
      ciLowOriginal: (x0 - hw) * fd, ciHighOriginal: (x0 + hw) * fd,
      outOfRange, belowLOQ, belowLOD,
    },
    inputs: sample,
    steps,
    warnings,
  };
}

import type { Regression } from './regression';

export interface ConfidenceBand {
  x: number[];
  yHat: number[];
  lower: number[];
  upper: number[];
}

/**
 * Banda de confianza de la recta (respuesta media) al nivel de la regresión:
 * ŷ ± t · s_y/x · √(1/n + (x − x̄)² / Sxx)
 */
export function confidenceBand(
  reg: Pick<Regression, 'm' | 'b' | 'n' | 'xBar' | 'Sxx' | 'syx' | 't' | 'xMin' | 'xMax'>,
  points = 100,
  range?: [number, number],
): ConfidenceBand {
  const [x0, x1] = range ?? [Math.min(0, reg.xMin), reg.xMax];
  const x: number[] = [];
  const yHat: number[] = [];
  const lower: number[] = [];
  const upper: number[] = [];
  const count = Math.max(points, 2);
  for (let i = 0; i < count; i++) {
    const xi = x0 + ((x1 - x0) * i) / (count - 1);
    const yi = reg.m * xi + reg.b;
    const hw = reg.t * reg.syx * Math.sqrt(1 / reg.n + (xi - reg.xBar) ** 2 / reg.Sxx);
    x.push(xi);
    yHat.push(yi);
    lower.push(yi - hw);
    upper.push(yi + hw);
  }
  return { x, yHat, lower, upper };
}

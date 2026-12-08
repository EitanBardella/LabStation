import type { CalcStep } from './types';
import { fmt, type FormatOptions } from './format';

/** Construye un paso de desarrollo; el valor exacto se conserva en `value`. */
export function step(
  title: string,
  formula: string,
  substitution: string,
  value: number,
  unit: string,
  opts?: FormatOptions,
): CalcStep {
  return { title, formula, substitution, result: fmt(value, opts), unit, value };
}

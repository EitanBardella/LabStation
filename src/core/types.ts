/**
 * Tipos compartidos del motor de cálculo.
 * Todo `number` se guarda con precisión completa de punto flotante:
 * el redondeo ocurre únicamente en la capa de presentación (ver format.ts).
 */

/** Un paso del desarrollo, renderizable en la UI y en el Anexo del informe. */
export interface CalcStep {
  /** Descripción breve del paso, ej. "Moles de soluto". */
  title: string;
  /** Fórmula simbólica, ej. "n = M · V". */
  formula: string;
  /** Reemplazo de valores con unidades, ej. "n = 0.1000 mol/L · 0.2500 L". */
  substitution: string;
  /** Resultado formateado para mostrar, ej. "0.02500". */
  result: string;
  /** Unidad del resultado. */
  unit: string;
  /** Valor numérico exacto del resultado (sin redondear). */
  value: number;
  /** Fórmula en LaTeX (para KaTeX en pantalla y OMML en el .docx). Si falta, se deriva de `formula`. */
  latex?: string;
}

export type WarningCode =
  | 'curvature'
  | 'sample-out-of-range'
  | 'sample-below-loq'
  | 'sample-below-lod'
  | 'standards-below-loq'
  | 'invalid-input'
  | 'aliquot-exceeds-volume'
  | 'concentration-exceeds-stock'
  | 'order-swapped'
  | 'non-monotonic'
  | 'no-crossing'
  | 'absorbance-range'
  | 'low-resolution'
  // Microbiología
  | 'count-estimated'
  | 'count-out-of-range'
  | 'count-fraction'
  | 'dilution-ratio'
  | 'mpn-improbable'
  | 'mpn-calculated'
  | 'ci-unavailable'
  | 'plan-indeterminate'
  | 'plan-informative';

export interface Warning {
  code: WarningCode;
  message: string;
}

/** Valor que no aplica (ej. desvío estándar con una sola réplica). */
export interface NotApplicable {
  kind: 'na';
  reason: string;
}

export type Maybe<T> = T | NotApplicable;

export const na = (reason: string): NotApplicable => ({ kind: 'na', reason });

export function isNA<T>(v: Maybe<T>): v is NotApplicable {
  return typeof v === 'object' && v !== null && (v as NotApplicable).kind === 'na';
}

export interface CalcResult<T, I = Record<string, unknown>> {
  value: T;
  inputs: I;
  steps: CalcStep[];
  warnings: Warning[];
}

/** Error de entrada tipado (datos insuficientes o fuera de dominio). */
export class CalcInputError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = 'CalcInputError';
  }
}

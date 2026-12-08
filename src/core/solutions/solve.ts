import { CalcInputError, type CalcStep } from '../types';
import { q } from '../format';
import { step } from '../steps';

/** Variable de una relación C = K · a / b. */
export interface RelVar {
  sym: string;
  unit: string;
  value?: number | undefined;
}

export interface RelationSpec {
  title: string;
  C: RelVar;
  a: RelVar;
  b: RelVar;
  /** Constante K de C = K · a / b (ej. 1/Mr, θ/Mr, 100). */
  K: number;
  /** Fórmula despejada para cada incógnita. */
  formulas: { C: string; a: string; b: string };
  /** Reemplazo de valores (strings ya formateados con unidad). */
  subst: {
    C: (a: string, b: string) => string;
    a: (C: string, b: string) => string;
    b: (C: string, a: string) => string;
  };
}

export type Unknown = 'C' | 'a' | 'b';

export interface RelationResult {
  unknown: Unknown;
  C: number;
  a: number;
  b: number;
  steps: CalcStep[];
}

const given = (v: RelVar): v is RelVar & { value: number } =>
  v.value !== undefined && Number.isFinite(v.value);

/**
 * Resuelve C = K · a / b para la única incógnita (la que no tiene valor).
 * Lanza CalcInputError si no hay exactamente una incógnita o hay valores inválidos.
 */
export function solveRelation(spec: RelationSpec): RelationResult {
  const vars: Record<Unknown, RelVar> = { C: spec.C, a: spec.a, b: spec.b };
  const unknowns = (Object.keys(vars) as Unknown[]).filter((k) => !given(vars[k]));
  if (unknowns.length !== 1) {
    throw new CalcInputError(
      `Dejá vacía exactamente una incógnita (${spec.C.sym}, ${spec.a.sym} o ${spec.b.sym})`,
    );
  }
  for (const k of Object.keys(vars) as Unknown[]) {
    const v = vars[k];
    if (given(v) && v.value < 0) throw new CalcInputError(`${v.sym} no puede ser negativo`, v.sym);
  }
  if (!(spec.K > 0) || !Number.isFinite(spec.K)) throw new CalcInputError('Constante inválida');
  const u = unknowns[0]!;
  const f = (v: RelVar) => q(v.value as number, v.unit);
  let C: number, a: number, b: number;
  let s: CalcStep;
  switch (u) {
    case 'C':
      a = spec.a.value!;
      b = spec.b.value!;
      if (b === 0) throw new CalcInputError(`${spec.b.sym} no puede ser 0`, spec.b.sym);
      C = (spec.K * a) / b;
      s = step(spec.title, spec.formulas.C, spec.subst.C(f(spec.a), f(spec.b)), C, spec.C.unit);
      break;
    case 'a':
      C = spec.C.value!;
      b = spec.b.value!;
      a = (C * b) / spec.K;
      s = step(spec.title, spec.formulas.a, spec.subst.a(f(spec.C), f(spec.b)), a, spec.a.unit);
      break;
    case 'b':
      C = spec.C.value!;
      a = spec.a.value!;
      if (C === 0) throw new CalcInputError(`${spec.C.sym} no puede ser 0`, spec.C.sym);
      b = (spec.K * a) / C;
      s = step(spec.title, spec.formulas.b, spec.subst.b(f(spec.C), f(spec.a)), b, spec.b.unit);
      break;
  }
  return { unknown: u, C, a, b, steps: [s] };
}

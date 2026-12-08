import type { CalcStep } from '../types';
import type { AnnexEntry } from '../model';

/** Una línea por paso: "Título: fórmula → sustitución = resultado unidad". */
export function stepToText(s: CalcStep): string {
  const unit = s.unit ? ` ${s.unit}` : '';
  return `${s.title}: ${s.formula}  →  ${s.substitution} = ${s.result}${unit}`;
}

export function stepsToText(steps: readonly CalcStep[]): string {
  return steps.map(stepToText).join('\n');
}

/** Anexo completo: entradas ordenadas, numeradas. */
export function annexToText(entries: readonly AnnexEntry[]): string {
  return [...entries]
    .sort((a, b) => a.order - b.order)
    .map((e, i) => `${i + 1}. ${e.title}\n${stepsToText(e.steps)}`)
    .join('\n\n');
}

/**
 * LaTeX → MathML (temml, local) → OMML (conversor propio). Determinista y sin red.
 */
import temml from 'temml';
import { mathmlToOmml } from './mathmlToOmml';

const cache = new Map<string, string>();

/** OMML de una fórmula LaTeX; '' si está vacía o no se puede interpretar. */
export function latexToOmml(latex: string, display = false): string {
  const tex = latex.trim();
  if (!tex) return '';
  const key = `${display ? 'D' : 'I'}${tex}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let out = '';
  try {
    const mathml = temml.renderToString(tex, { xml: true, throwOnError: true });
    out = mathmlToOmml(mathml, display);
  } catch {
    out = '';
  }
  cache.set(key, out);
  return out;
}

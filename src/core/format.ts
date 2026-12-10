/**
 * Formateo para presentación. NUNCA usar estos valores para calcular.
 */

const SUPERSCRIPT: Record<string, string> = {
  '-': '⁻', '+': '', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

function toSuperscript(s: string): string {
  return [...s].map((c) => SUPERSCRIPT[c] ?? c).join('');
}

export interface FormatOptions {
  /** Cifras significativas (por defecto 4). */
  sig?: number;
  /** Separador decimal para mostrar (por defecto "."). */
  decimal?: '.' | ',';
}

/**
 * Formatea con cifras significativas. Usa notación científica (×10ⁿ)
 * cuando |x| < 1e-3 o |x| ≥ 1e5.
 */
export function fmt(x: number, opts: FormatOptions = {}): string {
  const sig = opts.sig ?? 4;
  const dec = opts.decimal ?? '.';
  if (!Number.isFinite(x)) return Number.isNaN(x) ? '—' : x > 0 ? '∞' : '−∞';
  if (x === 0) return applyDecimal((0).toFixed(Math.max(sig - 1, 0)), dec);
  const ax = Math.abs(x);
  let out: string;
  if (ax < 1e-3 || ax >= 1e5) {
    const [mant, exp] = x.toExponential(sig - 1).split('e');
    out = `${mant}×10${toSuperscript(String(Number(exp)))}`;
  } else {
    out = x.toPrecision(sig);
    if (out.includes('e')) out = Number(out).toString();
  }
  return applyDecimal(out.replace(/^-/, '−'), dec);
}

/** Número formateado (fmt) en LaTeX: "2.048×10⁻³" → "2.048\\times 10^{-3}". */
export function fmtLatex(x: number, opts: FormatOptions = {}): string {
  const SUP_REV: Record<string, string> = { '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
  return fmt(x, opts)
    .replace(/×10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (_, e: string) => `\\times 10^{${[...e].map((c) => SUP_REV[c] ?? c).join('')}}`)
    .replace(/^−/, '-')
    .replace('∞', '\\infty ');
}

/** Formatea con una cantidad fija de decimales. */
/** Enteros exactos (conteos, λ en nm) tal cual; el resto con cifras significativas. */
export function fmtExact(x: number, opts: FormatOptions = {}): string {
  return Number.isInteger(x) && Math.abs(x) < 1e9 ? String(x).replace(/^-/, '−') : fmt(x, opts);
}

export function fmtFixed(x: number, decimals: number, decimal: '.' | ',' = '.'): string {
  if (!Number.isFinite(x)) return '—';
  return applyDecimal(x.toFixed(decimals).replace(/^-/, '−'), decimal);
}

function applyDecimal(s: string, dec: '.' | ','): string {
  return dec === ',' ? s.replace('.', ',') : s;
}

/** Redondeo numérico a n decimales (solo para comparar/mostrar). */
export function roundTo(x: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((x + Number.EPSILON * Math.sign(x)) * f) / f;
}

/** Valor con unidad, ej. "0.1000 mol/L". */
export function q(x: number, unit: string, opts?: FormatOptions): string {
  return unit ? `${fmt(x, opts)} ${unit}` : fmt(x, opts);
}

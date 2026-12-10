/**
 * Expresión de recuentos microbiológicos con dos cifras significativas.
 *
 * Regla por defecto: Manual UADE 118, Anexo I.1 (ICMSF, 1983), pág. 142: se conservan las dos
 * primeras cifras y, si la tercera es igual o mayor que 5, se suma una unidad a la segunda
 * (17.200 → 17.000; 17.500 → 18.000).
 * Alternativa: regla del par (round half to even): si lo que sigue es exactamente 5, la segunda
 * cifra queda par (225 → 2,2×10²; 235 → 2,4×10²).
 *
 * Se trabaja sobre los dígitos decimales del número (no con aritmética binaria), para que 225 o
 * 43,5 no se redondeen mal por errores de punto flotante.
 */
export type RoundingRule = 'icmsf' | 'half-even';

export const ROUNDING_LABEL: Record<RoundingRule, string> = {
  icmsf: 'Manual 118, Anexo I.1 (ICMSF): 3.ª cifra ≥ 5 sube la 2.ª',
  'half-even': 'Regla del par: un 5 exacto deja par la 2.ª cifra',
};

export interface MicroRounded {
  /** Valor redondeado a 2 cifras significativas. */
  value: number;
  /** Mantisa con 1 decimal (2,4 en 2,4×10⁴). */
  mantissa: number;
  exponent: number;
  /** Texto para pantalla: "44", "4", "3,2×10²". */
  text: string;
  /** LaTeX: "3{,}2 \\times 10^{2}". */
  latex: string;
}

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const sup = (n: number) => [...String(n)].map((c) => SUP[c] ?? c).join('');
const comma = (s: string) => s.replace('.', ',');

/** Número "plano" con coma decimal y sin ceros de más (para valores < 100). */
function plain(x: number): string {
  return comma(String(Number(x.toPrecision(12))));
}

/** Potencia de diez en texto y LaTeX: 2,4×10⁴ / 2{,}4 \times 10^{4}. */
export function sciParts(mantissa: number, exponent: number): { text: string; latex: string } {
  const m = mantissa.toFixed(1);
  return { text: `${comma(m)}×10${sup(exponent)}`, latex: `${m.replace('.', '{,}')} \\times 10^{${exponent}}` };
}

export function roundMicro(x: number, rule: RoundingRule = 'icmsf'): MicroRounded {
  if (!Number.isFinite(x) || x < 0) throw new RangeError('El recuento debe ser un número finito no negativo.');
  if (x === 0) return { value: 0, mantissa: 0, exponent: 0, text: '0', latex: '0' };
  const [mant, expStr] = x.toExponential(14).split('e');
  const digits = mant!.replace('.', '');
  let exponent = Number(expStr);
  let two = Number(digits.slice(0, 2));
  const third = Number(digits[2]);
  const rest = digits.slice(3);
  let up: boolean;
  if (rule === 'icmsf') up = third >= 5;
  else if (third !== 5) up = third > 5;
  else up = /[1-9]/.test(rest) || two % 2 === 1;
  if (up) two += 1;
  if (two === 100) { two = 10; exponent += 1; }
  const value = Number(`${two}e${exponent - 1}`);
  const mantissa = two / 10;
  if (value < 100) {
    const t = plain(value);
    return { value, mantissa, exponent, text: t, latex: t.replace(',', '{,}') };
  }
  return { value, mantissa, exponent, ...sciParts(mantissa, exponent) };
}

/** Límite (ej. "< 10", "< 1,0×10⁴"): exacto hasta 9999, en notación científica desde 10⁴. */
export function formatLimit(x: number): { text: string; latex: string } {
  if (x < 1e4) {
    const t = plain(Number(x.toPrecision(2)));
    return { text: t, latex: t.replace(',', '{,}') };
  }
  const exponent = Math.floor(Math.log10(x));
  return sciParts(Number((x / 10 ** exponent).toFixed(1)), exponent);
}

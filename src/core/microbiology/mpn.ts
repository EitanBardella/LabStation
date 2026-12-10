/**
 * Número Más Probable.
 * - Serie 3×3 (alimentos): índice de la tabla del Anexo I.3 del Manual 118 × 10^(k−1), con la
 *   primera serie en 10⁻ᵏ (fórmula del manual: × inversa de la dilución de la serie del medio / 100).
 * - Agua potable (APHA 9221 B): 10 tubos × 10 mL (tabla del Anexo I.2) y 5 tubos × 20 mL (no figura
 *   en el manual: se calcula con la fórmula exacta de una sola dilución y se rotula).
 * - Lo que el manual no trae (IC del 3×3, combinaciones fuera de tabla) se calcula por máxima
 *   verosimilitud y se rotula «calculado, no figura en el Manual 118».
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { MPN_10_TUBES, MPN_3X3_TABLE } from './mpnTables';

export interface MpnTube {
  /** Tubos sembrados en la dilución. */
  n: number;
  /** Tubos positivos. */
  positives: number;
  /** Cantidad de muestra por tubo (g o mL). */
  amount: number;
}

/** Ecuación de score de la verosimilitud (creciente en λ ↔ decreciente; raíz = MLE). */
function score(lambda: number, tubes: readonly MpnTube[]): number {
  let s = 0;
  for (const t of tubes) {
    const e = Math.exp(-lambda * t.amount);
    s += (t.positives * t.amount * e) / (1 - e) - (t.n - t.positives) * t.amount;
  }
  return s;
}

/** Estimador de máxima verosimilitud de la densidad (por unidad de `amount`). */
export function mpnMle(tubes: readonly MpnTube[]): number {
  const pos = tubes.reduce((s, t) => s + t.positives, 0);
  if (pos === 0) return 0;
  if (tubes.every((t) => t.positives === t.n)) return Infinity;
  let lo = Math.log(1e-12);
  let hi = Math.log(1e12);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (score(Math.exp(mid), tubes) > 0) lo = mid; else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

/** IC 95 % aproximado: exp(ln λ ± 1,96 / (λ·√I(λ))), con la información de Fisher. */
export function mpnCi(lambda: number, tubes: readonly MpnTube[]): { lower: number; upper: number } {
  let info = 0;
  for (const t of tubes) {
    const e = Math.exp(-lambda * t.amount);
    info += (t.n * t.amount ** 2 * e) / (1 - e);
  }
  const se = 1 / (lambda * Math.sqrt(info));
  return { lower: lambda * Math.exp(-1.96 * se), upper: lambda * Math.exp(1.96 * se) };
}

export interface MpnValue {
  qualifier: '<' | '>' | '=';
  /** Índice NMP en la unidad final (por g/mL o por 100 mL). */
  index: number;
  unit: string;
  text: string;
  latex: string;
  ci: { lower: number | null; upper: number | null; source: 'table' | 'calculated' } | null;
  /** Origen del índice. */
  source: 'table' | 'calculated' | 'convention';
  note?: string;
}

/** Números de tabla: 2 cifras con coma (3,0; 0,051; 150; 1100); notación científica desde 10⁴. */
export function fmtMpn(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  if (x >= 1e4) {
    const e = Math.floor(Math.log10(x));
    const sup = [...String(e)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]).join('');
    return `${(x / 10 ** e).toFixed(1).replace('.', ',')}×10${sup}`;
  }
  const s = x < 100 ? x.toPrecision(2) : String(Math.round(Number(x.toPrecision(2))));
  return (s.includes('e') ? String(Number(s)) : s).replace('.', ',');
}
/** Límites convencionales (< 3, > 1100): enteros sin decimales. */
const fmtLim = (x: number) => (Number.isInteger(x) && x < 1e4 ? String(x) : fmtMpn(x));
const texNum = (s: string) => s.replace(',', '{,}').replace(/×10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (_, d: string) => `\\times 10^{${[...d].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')}}`);

const CALC_LABEL = 'calculado, no figura en el Manual 118';

export interface Mpn3x3Input {
  /** Tubos positivos en cada serie (0–3), de la menos a la más diluida. */
  pattern: [number, number, number];
  /** La primera serie es 1 mL de la dilución 10⁻ᵏ (por defecto k = 1). */
  firstK?: number;
  matrix?: 'g' | 'mL';
}

export function mpn3x3(input: Mpn3x3Input): CalcResult<MpnValue, Mpn3x3Input> {
  const k = input.firstK ?? 1;
  const matrix = input.matrix ?? 'g';
  if (!Number.isInteger(k) || k < 1) throw new CalcInputError('La primera dilución debe ser 10⁻ᵏ con k ≥ 1.', 'firstK');
  const p = input.pattern;
  if (p.length !== 3 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 3)) throw new CalcInputError('Cada serie tiene entre 0 y 3 tubos positivos.', 'pattern');
  const key = p.join('-');
  const factor = 10 ** (k - 1);
  const unit = `NMP/${matrix}`;
  const warnings: Warning[] = [];
  const steps: CalcStep[] = [];
  // 1 mL de 10⁻ᵏ, 10⁻⁽ᵏ⁺¹⁾, 10⁻⁽ᵏ⁺²⁾ → cantidad de muestra por tubo.
  const tubes: MpnTube[] = p.map((positives, i) => ({ n: 3, positives, amount: 10 ** -(k + i) }));
  const midDil = `10^{-${k + 1}}`;
  const sup = (n: number) => [...String(n)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]).join('');

  steps.push({
    title: 'Combinación de tubos positivos',
    formula: 'Serie 1 – Serie 2 – Serie 3',
    latex: '\\text{tubos (+) en serie 1} - \\text{serie 2} - \\text{serie 3}',
    substitution: `${key} (1 mL de 10⁻${sup(k)}, 10⁻${sup(k + 1)} y 10⁻${sup(k + 2)})`,
    result: key, unit: '', value: Number(p.join('')),
  });

  let value: MpnValue;
  if (key === '0-0-0') {
    const lim = 3 * factor;
    warnings.push({ code: 'mpn-calculated', message: 'Ningún tubo positivo: se informa < 3 (convención de la tabla 3×3; la fila 0-0-0 no figura en el Manual 118).' });
    value = { qualifier: '<', index: lim, unit, text: `< ${fmtLim(lim)} ${unit}`, latex: `< ${texNum(fmtLim(lim))}\\ \\mathrm{${unit}}`, ci: null, source: 'convention' };
  } else if (key === '3-3-3') {
    const lim = 1100 * factor;
    warnings.push({ code: 'mpn-calculated', message: 'Todos los tubos positivos: el recuento supera la tabla (> 1100). Repetí con diluciones mayores.' });
    value = { qualifier: '>', index: lim, unit, text: `> ${fmtLim(lim)} ${unit}`, latex: `> ${texNum(fmtLim(lim))}\\ \\mathrm{${unit}}`, ci: null, source: 'convention' };
  } else {
    const table = MPN_3X3_TABLE[key];
    const mle = mpnMle(tubes);
    const ci = mpnCi(mle, tubes);
    let index: number;
    let source: MpnValue['source'];
    if (table !== undefined) {
      index = table * factor;
      source = 'table';
      steps.push({
        title: 'NMP de tabla (Manual 118, Anexo I.3)',
        formula: 'NMP/g = NMP tabla × inversa de la dilución de la serie del medio / 100',
        substitution: `NMP = ${fmtMpn(table)} × 10${sup(k + 1)} / 100`,
        result: fmtMpn(index), unit, value: index,
        latex: `\\mathrm{NMP} = \\frac{\\mathrm{NMP_{tabla}} \\cdot \\left(${midDil}\\right)^{-1}}{100}`,
      });
    } else {
      index = Number(mle.toPrecision(2));
      source = 'calculated';
      warnings.push({ code: 'mpn-improbable', message: `La combinación ${key} no figura en la tabla 3×3 del Manual 118: es estadísticamente improbable. Revisá la lectura de los tubos o repetí el ensayo; el valor informado es ${CALC_LABEL} (máxima verosimilitud).` });
      steps.push({
        title: 'NMP por máxima verosimilitud',
        formula: 'Σ pᵢ·vᵢ·e^(−λvᵢ)/(1 − e^(−λvᵢ)) = Σ (nᵢ − pᵢ)·vᵢ',
        substitution: `λ = ${fmtMpn(mle)} ${unit} (${CALC_LABEL})`,
        result: fmtMpn(index), unit, value: mle,
        latex: '\\sum_i \\frac{p_i v_i e^{-\\lambda v_i}}{1 - e^{-\\lambda v_i}} = \\sum_i (n_i - p_i) v_i',
      });
    }
    const scale = index / (source === 'table' ? mle : index) || 1;
    const lower = Number((ci.lower * (source === 'table' ? scale : 1)).toPrecision(2));
    const upper = Number((ci.upper * (source === 'table' ? scale : 1)).toPrecision(2));
    steps.push({
      title: `Intervalo de confianza 95 % (${CALC_LABEL})`,
      formula: 'IC = λ · exp(±1,96 / (λ·√I(λ)))',
      substitution: `IC 95 % ≈ ${fmtMpn(lower)} – ${fmtMpn(upper)} ${unit}`,
      result: `${fmtMpn(lower)} – ${fmtMpn(upper)}`, unit, value: index,
      latex: 'IC_{95\\%} = \\lambda \\cdot e^{\\pm 1{,}96 / (\\lambda \\sqrt{I(\\lambda)})}',
    });
    value = {
      qualifier: '=', index, unit, text: `${fmtMpn(index)} ${unit}`, latex: `${texNum(fmtMpn(index))}\\ \\mathrm{${unit}}`,
      ci: { lower, upper, source: 'calculated' }, source,
      note: `IC 95 % aproximado (${CALC_LABEL}).`,
    };
  }
  return { value, inputs: input, steps, warnings };
}

export interface MpnWaterInput {
  series: '10x10' | '5x20';
  positives: number;
}

export function mpnWater(input: MpnWaterInput): CalcResult<MpnValue, MpnWaterInput> {
  const n = input.series === '10x10' ? 10 : 5;
  const v = input.series === '10x10' ? 10 : 20;
  const p = input.positives;
  if (!Number.isInteger(p) || p < 0 || p > n) throw new CalcInputError(`Los tubos positivos van de 0 a ${n}.`, 'positives');
  const unit = 'NMP/100 mL';
  const warnings: Warning[] = [];
  const steps: CalcStep[] = [];
  const exact = (x: number) => -(100 / v) * Math.log(1 - x / n);
  steps.push({
    title: 'Tubos positivos',
    formula: `p de ${n} tubos × ${v} mL`,
    substitution: `p = ${p} / ${n}`,
    result: String(p), unit: 'tubos', value: p,
  });

  if (input.series === '10x10') {
    const row = MPN_10_TUBES[p]!;
    const qualifier = p === 0 ? '<' : p === n ? '>' : '=';
    if (row.erratum) warnings.push({ code: 'ci-unavailable', message: row.erratum });
    const pre = qualifier === '=' ? '' : `${qualifier} `;
    steps.push({
      title: 'NMP de tabla (Manual 118, Anexo I.2)',
      formula: 'Serie 10 × 10 mL',
      substitution: `${p} tubos positivos → ${pre}${fmtMpn(row.index)} ${unit}`,
      result: `${pre}${fmtMpn(row.index)}`, unit, value: row.index,
      latex: `\\mathrm{NMP} = -\\frac{100}{${v}} \\ln\\left(1 - \\frac{p}{n}\\right)`,
    });
    return {
      value: {
        qualifier, index: row.index, unit,
        text: `${pre}${fmtMpn(row.index)} ${unit}`, latex: `${pre}${texNum(fmtMpn(row.index))}\\ \\mathrm{NMP/100\\,mL}`,
        ci: row.erratum ? null : { lower: row.lower, upper: row.upper, source: 'table' },
        source: 'table', note: row.erratum ? 'IC no disponible: errata en la tabla del Manual 118.' : 'IC 95 % exacto, Manual 118, Anexo I.2.',
      },
      inputs: input, steps, warnings,
    };
  }

  // 5 tubos × 20 mL: no figura en el manual.
  warnings.push({ code: 'mpn-calculated', message: `La serie de 5 tubos × 20 mL no figura en el Manual 118: el NMP se calcula con la fórmula exacta de una sola dilución (${CALC_LABEL}).` });
  const tubes: MpnTube[] = [{ n, positives: p, amount: v / 100 }];
  if (p === 0 || p === n) {
    const lim = Number(exact(p === 0 ? 1 : n - 1).toPrecision(2));
    const q = p === 0 ? '<' : '>';
    steps.push({
      title: p === 0 ? 'Ningún tubo positivo' : 'Todos los tubos positivos',
      formula: 'NMP = −(100/v) · ln(1 − p/n)',
      substitution: `${q} NMP con p = ${p === 0 ? 1 : n - 1}: ${q} ${fmtMpn(lim)} ${unit}`,
      result: `${q} ${fmtMpn(lim)}`, unit, value: lim,
      latex: `\\mathrm{NMP} = -\\frac{100}{${v}} \\ln\\left(1 - \\frac{p}{n}\\right)`,
    });
    return { value: { qualifier: q, index: lim, unit, text: `${q} ${fmtMpn(lim)} ${unit}`, latex: `${q} ${texNum(fmtMpn(lim))}\\ \\mathrm{NMP/100\\,mL}`, ci: null, source: 'calculated' }, inputs: input, steps, warnings };
  }
  const idx = exact(p);
  const ci = mpnCi(idx / 100, tubes);
  const index = Number(idx.toPrecision(2));
  const lower = Number((ci.lower * 100).toPrecision(2));
  const upper = Number((ci.upper * 100).toPrecision(2));
  steps.push({
    title: `NMP (${CALC_LABEL})`,
    formula: 'NMP = −(100/v) · ln(1 − p/n)',
    substitution: `NMP = −(100/${v}) · ln(1 − ${p}/${n})`,
    result: fmtMpn(index), unit, value: idx,
    latex: `\\mathrm{NMP} = -\\frac{100}{${v}} \\ln\\left(1 - \\frac{${p}}{${n}}\\right)`,
  });
  return {
    value: { qualifier: '=', index, unit, text: `${fmtMpn(index)} ${unit}`, latex: `${texNum(fmtMpn(index))}\\ \\mathrm{NMP/100\\,mL}`, ci: { lower, upper, source: 'calculated' }, source: 'calculated', note: `IC 95 % aproximado (${CALC_LABEL}).` },
    inputs: input, steps, warnings,
  };
}

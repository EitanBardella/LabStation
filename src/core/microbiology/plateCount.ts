/**
 * Recuento en placa (UFC/g o UFC/mL) según el Manual UADE 118 y las normas que cita.
 *
 * - Selección de placas por rango de colonias (perfil): 30–300 (APHA 9215 B, ISO 4833-1),
 *   10–300 (FIL 100B), 10–150 (VRBD, VRBL, YGC), 15–150 (Petrifilm AOAC 991.14), 25–250 (FDA BAM).
 * - Una dilución en rango: promedio de las placas × inversa de la dilución × inversa del volumen
 *   (Manual 118, págs. 34–36). Con 0,5 mL por placa (FIL 145, pág. 38) las dos placas se suman
 *   (equivalen a 1 mL sembrado): el número es el mismo, ΣC / (n·V·d).
 * - Dos diluciones consecutivas en rango: media ponderada ISO 7218, ΣC / (V·(n₁ + 0,1·n₂)·d₁).
 * - Sin desarrollo: < 1/(d·V) con la dilución menos diluida (V = volumen sumado en FIL 145).
 * - Todas las placas fuera de rango: recuento estimado (APHA 9215 B: contar las placas de la
 *   dilución menos diluida), con advertencia.
 * - Modo confirmación: N_conf = Σ C_categoría · n_pos / n_ensayadas (FIL 145 / ISO 6888, B. cereus,
 *   coliformes confirmados en LBVB).
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { formatLimit, roundMicro, ROUNDING_LABEL, type MicroRounded, type RoundingRule } from './rounding';

export type CountProfileId = 'iso-30-300' | 'fil-10-300' | 'vrb-10-150' | 'petrifilm-15-150' | 'bam-25-250';

export const COUNT_PROFILES: { id: CountProfileId; label: string; min: number; max: number }[] = [
  { id: 'iso-30-300', label: '30–300 · Mesófilos (ISO 4833-1, APHA 9215 B)', min: 30, max: 300 },
  { id: 'fil-10-300', label: '10–300 · FIL 100B', min: 10, max: 300 },
  { id: 'vrb-10-150', label: '10–150 · Enterobacterias, coliformes, hongos (VRBD, VRBL, YGC)', min: 10, max: 150 },
  { id: 'petrifilm-15-150', label: '15–150 · Petrifilm (AOAC 991.14)', min: 15, max: 150 },
  { id: 'bam-25-250', label: '25–250 · FDA BAM', min: 25, max: 250 },
];

/** Placa: número de colonias, 'incontable' o null (no sembrada / sin dato). */
export type PlateValue = number | 'incontable' | null;

export interface ConfirmCategory {
  label: string;
  /** Colonias confirmadas (ej. coagulasa positiva) sobre las ensayadas. */
  nPos: number;
  nTested: number;
}

export interface PlateDilution {
  /** Dilución 10⁻ᵏ (k = 0 para la muestra tal cual). */
  k: number;
  /** Volumen sembrado por placa (mL). */
  volumeMl: number;
  /** Modo estándar: colonias por placa. */
  plates: PlateValue[];
  /** Modo confirmación: colonias por placa y por categoría ([placa][categoría]). */
  categoryCounts?: (number | null)[][];
  /**
   * Placas contadas en una fracción (placas densas): el conteo de esa placa se multiplica por
   * el factor de área (1 cuadrante ×4, 2 cuadrantes opuestos ×2, 2 octantes opuestos ×4).
   * Alineado con las placas; null = placa completa.
   */
  fractions?: (PlateFraction | null)[];
}

export interface PlateFraction { factor: number; label: string }

export interface MicroPlateCountInput {
  profile: CountProfileId;
  matrix: 'g' | 'mL';
  rounding?: RoundingRule;
  mode?: 'standard' | 'confirmed';
  /** Placas de 0,5 mL que se suman (FIL 145): cambia el límite de detección y la redacción. */
  sumPlates?: boolean;
  categories?: ConfirmCategory[];
  dilutions: PlateDilution[];
}

export type CountMethod = 'none' | 'single' | 'weighted' | 'estimated-low' | 'estimated-high';

export interface MicroPlateCountValue {
  method: CountMethod;
  /** '<' límite de detección, '>' superior al rango contable, '~' estimado, '=' recuento. */
  qualifier: '<' | '>' | '~' | '=';
  /** Valor sin redondear (UFC/g o mL). */
  exact: number;
  rounded: MicroRounded;
  unit: string;
  /** Texto completo para informar: "3,2×10² UFC/g", "< 10 UFC/g". */
  text: string;
  /** LaTeX del resultado (para KaTeX y OMML). */
  latex: string;
}

const dil = (k: number) => 10 ** -k;
const dilTex = (k: number) => (k === 0 ? '1' : `10^{-${k}}`);
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const dilTxt = (k: number) => (k === 0 ? '1 (tal cual)' : `10⁻${[...String(k)].map((c) => SUP[Number(c)]).join('')}`);
const num = (x: number) => String(Number(x.toPrecision(6))).replace('.', ',');

interface PlateEval { total: number; confirmed: number }

const factorOf = (d: PlateDilution, i: number) => {
  const f = d.fractions?.[i];
  if (!f) return 1;
  if (!(f.factor >= 1)) throw new CalcInputError('El factor de fracción de placa debe ser ≥ 1.');
  return f.factor;
};

function evalPlates(d: PlateDilution, mode: 'standard' | 'confirmed', cats: ConfirmCategory[]): { plates: PlateEval[]; uncountable: number } {
  const plates: PlateEval[] = [];
  let uncountable = 0;
  if (mode === 'standard') {
    d.plates.forEach((p, i) => {
      if (p === 'incontable') { uncountable++; return; }
      if (p === null || !Number.isFinite(p)) return;
      if (p < 0) throw new CalcInputError('Las colonias no pueden ser negativas.');
      const f = factorOf(d, i);
      plates.push({ total: p * f, confirmed: p * f });
    });
  } else {
    for (const [ri, row0] of (d.categoryCounts ?? []).entries()) {
      const f = factorOf(d, ri);
      const row = row0.map((v) => (v === null ? null : v * f));
      const vals = row.map((v) => (v === null || !Number.isFinite(v) ? null : v));
      if (vals.every((v) => v === null)) continue;
      let total = 0;
      let confirmed = 0;
      vals.forEach((v, i) => {
        const c = v ?? 0;
        if (c < 0) throw new CalcInputError('Las colonias no pueden ser negativas.');
        const cat = cats[i];
        total += c;
        if (cat && cat.nTested > 0) confirmed += (c * cat.nPos) / cat.nTested;
      });
      plates.push({ total, confirmed });
    }
  }
  return { plates, uncountable };
}

export function microPlateCount(input: MicroPlateCountInput): CalcResult<MicroPlateCountValue, MicroPlateCountInput> {
  const profile = COUNT_PROFILES.find((p) => p.id === input.profile);
  if (!profile) throw new CalcInputError('Perfil de rango desconocido.', 'profile');
  const rule = input.rounding ?? 'icmsf';
  const mode = input.mode ?? 'standard';
  const cats = input.categories ?? [];
  const unit = `UFC/${input.matrix}`;
  const warnings: Warning[] = [];
  const steps: CalcStep[] = [];

  if (mode === 'confirmed') {
    if (cats.length === 0) throw new CalcInputError('Definí al menos una categoría de colonias.', 'categories');
    for (const c of cats) {
      if (!(c.nTested > 0) || c.nPos < 0 || c.nPos > c.nTested || !Number.isInteger(c.nPos) || !Number.isInteger(c.nTested)) {
        throw new CalcInputError(`Confirmación inválida en "${c.label}": n_pos debe estar entre 0 y n_ensayadas (> 0).`, 'categories');
      }
    }
  }
  // Placas contadas en una fracción del área: se escala el conteo antes de elegir la dilución.
  const fracLabels: string[] = [];
  for (const d of input.dilutions) {
    d.fractions?.forEach((f, i) => {
      if (!f || f.factor === 1) return;
      const raw = mode === 'standard' ? d.plates[i] : d.categoryCounts?.[i]?.reduce<number>((a, v) => a + (v ?? 0), 0);
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return;
      const total = raw * f.factor;
      steps.push({
        title: `Placa ${i + 1} de ${dilTxt(d.k)} contada en una fracción (${f.label})`,
        formula: 'C = C_fracción · factor de área',
        latex: 'C = C_{\\mathrm{fracci\\acute{o}n}} \\cdot f_{\\mathrm{\\acute{a}rea}}',
        substitution: `C = ${num(raw)} × ${num(f.factor)}`,
        result: num(total), unit: 'colonias', value: total,
      });
      fracLabels.push(`placa ${i + 1} de ${dilTxt(d.k)} (${f.label})`);
    });
  }
  if (fracLabels.length > 0) {
    warnings.push({ code: 'count-fraction', message: `Recuento estimado por fracción de placa: ${fracLabels.join('; ')}. El conteo de la fracción se multiplicó por su factor de área.` });
  }


  const sorted = [...input.dilutions].sort((a, b) => a.k - b.k);
  for (const d of sorted) {
    if (!Number.isFinite(d.k) || d.k < 0 || !Number.isInteger(d.k)) throw new CalcInputError('La dilución debe ser 10⁻ᵏ con k entero ≥ 0.', 'k');
    if (!(d.volumeMl > 0)) throw new CalcInputError('El volumen sembrado debe ser mayor que 0.', 'volumeMl');
  }
  const evals = sorted.map((d) => ({ d, ...evalPlates(d, mode, cats) }));
  const sown = evals.filter((e) => e.plates.length > 0 || e.uncountable > 0);
  if (sown.length === 0) throw new CalcInputError('Cargá las colonias de al menos una placa.', 'plates');

  const confirmTex = mode === 'confirmed' ? ' \\cdot \\frac{n_{pos}}{n_{ens}}' : '';
  if (mode === 'confirmed') {
    for (const c of cats) {
      steps.push({
        title: `Fracción confirmada: ${c.label}`,
        formula: 'f = n_pos / n_ensayadas',
        substitution: `f = ${c.nPos} / ${c.nTested}`,
        result: num(c.nPos / c.nTested), unit: '', value: c.nPos / c.nTested,
        latex: 'f = \\frac{n_{pos}}{n_{ens}}',
      });
    }
  }

  const finish = (method: CountMethod, qualifier: MicroPlateCountValue['qualifier'], exact: number, formulaTex: string, substitution: string, title: string): CalcResult<MicroPlateCountValue, MicroPlateCountInput> => {
    const rounded = qualifier === '<' || qualifier === '>'
      ? { ...roundMicro(exact, rule), ...formatLimit(exact), value: exact }
      : roundMicro(exact, rule);
    const prefix = qualifier === '<' ? '< ' : qualifier === '>' ? '> ' : '';
    const estimated = qualifier === '~' || fracLabels.length > 0;
    const text = `${prefix}${rounded.text} ${unit}${estimated ? (fracLabels.length > 0 && qualifier !== '~' ? ' (estimado por fracción de placa)' : ' (estimado)') : ''}`;
    const latex = `${qualifier === '<' ? '< ' : qualifier === '>' ? '> ' : ''}${rounded.latex}\\ \\mathrm{UFC/${input.matrix}}`;
    steps.push({ title, formula: formulaTex, substitution, result: num(exact), unit, value: exact, latex: formulaTex });
    if (qualifier === '=' || qualifier === '~') {
      steps.push({
        title: 'Expresión con dos cifras significativas',
        formula: 'Redondeo a 2 cifras',
        substitution: `${num(exact)} → ${rounded.text} (${ROUNDING_LABEL[rule]})`,
        result: rounded.text, unit, value: rounded.value,
        latex: `N = ${rounded.latex}\\ \\mathrm{UFC/${input.matrix}}`,
      });
    }
    return { value: { method, qualifier, exact, rounded, unit, text, latex }, inputs: input, steps, warnings };
  };

  const allPlates = evals.flatMap((e) => e.plates);
  // 1. Sin desarrollo en ninguna placa: límite de detección con la dilución menos diluida.
  if (allPlates.length > 0 && allPlates.every((p) => p.total === 0) && evals.every((e) => e.uncountable === 0)) {
    const first = sown[0]!;
    const vEff = input.sumPlates ? first.d.volumeMl * first.plates.length : first.d.volumeMl;
    const lod = 1 / (dil(first.d.k) * vEff);
    return finish('none', '<', lod,
      `N < \\frac{1}{d \\cdot V} = \\frac{1}{${dilTex(first.d.k)} \\cdot ${num(vEff).replace(',', '{,}')}\\ \\mathrm{mL}}`,
      `Sin desarrollo en ninguna placa. N < 1 / (${dilTxt(first.d.k)} · ${num(vEff)} mL)${input.sumPlates ? ' (placas sumadas)' : ''}`,
      'Límite de detección (sin desarrollo)');
  }

  const inRange = (e: (typeof evals)[number]) =>
    e.plates.length > 0 && e.uncountable === 0 && e.plates.every((p) => p.total >= profile.min && p.total <= profile.max);
  const sumConf = (e: (typeof evals)[number]) => e.plates.reduce((s, p) => s + p.confirmed, 0);
  const sumTotal = (e: (typeof evals)[number]) => e.plates.reduce((s, p) => s + p.total, 0);
  const sumLabel = mode === 'confirmed' ? 'ΣC confirmadas' : 'ΣC';

  // 2. Dos diluciones consecutivas en rango: media ponderada ISO 7218.
  const idx = evals.findIndex((e, i) => inRange(e) && evals[i + 1] && inRange(evals[i + 1]!) && evals[i + 1]!.d.k === e.d.k + 1);
  if (idx >= 0) {
    const a = evals[idx]!;
    const b = evals[idx + 1]!;
    if (a.d.volumeMl !== b.d.volumeMl) throw new CalcInputError('La media ponderada requiere el mismo volumen sembrado en ambas diluciones.', 'volumeMl');
    const meanA = sumTotal(a) / a.plates.length;
    const meanB = sumTotal(b) / b.plates.length;
    const ratio = meanB > 0 ? meanA / meanB : Infinity;
    if (!(ratio >= 5 && ratio <= 20)) {
      warnings.push({
        code: 'dilution-ratio',
        message: `Las medias de ${dilTxt(a.d.k)} (${num(meanA)}) y ${dilTxt(b.d.k)} (${num(meanB)}) guardan una relación de ${Number.isFinite(ratio) ? num(ratio) : '∞'}:1; se esperaba ≈ 10:1 (la diferencia supera el factor 2). Revisá la técnica de dilución o posibles errores de siembra.`,
      });
    }
    const S = sumConf(a) + sumConf(b);
    const V = a.d.volumeMl;
    const exact = S / (V * (a.plates.length + 0.1 * b.plates.length) * dil(a.d.k));
    steps.push({
      title: `Placas en rango (${profile.min}–${profile.max}) en dos diluciones consecutivas`,
      formula: `${sumLabel} = suma de las placas de ${dilTxt(a.d.k)} y ${dilTxt(b.d.k)}`,
      substitution: `${sumLabel} = ${num(S)} (n₁ = ${a.plates.length}, n₂ = ${b.plates.length})`,
      result: num(S), unit: 'colonias', value: S,
      latex: `\\sum C = ${num(S).replace(',', '{,}')}`,
    });
    return finish('weighted', '=', exact,
      `N = \\frac{\\sum C${confirmTex}}{V \\cdot (n_1 + 0{,}1\\, n_2) \\cdot d_1}`,
      `N = ${num(S)} / (${num(V)} mL · (${a.plates.length} + 0,1 · ${b.plates.length}) · ${dilTxt(a.d.k)})`,
      'Media ponderada (ISO 7218)');
  }

  // 3. Una dilución en rango.
  const single = evals.find(inRange);
  const perDilution = (e: (typeof evals)[number], method: CountMethod, qualifier: MicroPlateCountValue['qualifier'], title: string) => {
    const S = sumConf(e);
    const n = e.plates.length;
    const V = e.d.volumeMl;
    const exact = S / (n * V * dil(e.d.k));
    const summed = input.sumPlates;
    const sub = summed
      ? `N = ${num(S)} colonias en ${n} placas de ${num(V)} mL (= ${num(n * V)} mL) · 1/${dilTxt(e.d.k)}`
      : `N = (${num(S)} / ${n}) / (${num(V)} mL · ${dilTxt(e.d.k)})`;
    const tex = summed
      ? `N = \\frac{\\sum C${confirmTex}}{\\sum V \\cdot d}`
      : `N = \\frac{\\bar{C}${confirmTex}}{V \\cdot d}`;
    return finish(method, qualifier, exact, tex, sub, title);
  };
  if (single) return perDilution(single, 'single', '=', `Recuento con la dilución ${dilTxt(single.d.k)} (placas en rango ${profile.min}–${profile.max})`);

  // 4–5. Fuera de rango: recuento estimado.
  const counted = evals.filter((e) => e.plates.length > 0);
  const allAbove = counted.every((e) => e.plates.every((p) => p.total > profile.max)) && counted.length > 0;
  if (counted.length === 0) {
    const last = sown[sown.length - 1]!;
    const lim = profile.max / (last.d.volumeMl * dil(last.d.k));
    warnings.push({ code: 'count-out-of-range', message: 'Todas las placas son incontables: se informa como mayor que el límite superior del rango en la dilución más alta.' });
    return finish('estimated-high', '>', lim, `N > \\frac{${profile.max}}{V \\cdot d}`, `N > ${profile.max} / (${num(last.d.volumeMl)} mL · ${dilTxt(last.d.k)})`, 'Recuento superior al rango contable');
  }
  if (allAbove) {
    const e = counted[counted.length - 1]!;
    warnings.push({ code: 'count-estimated', message: `Ninguna placa queda dentro de ${profile.min}–${profile.max}: todas superan el límite superior. Se informa un recuento estimado con la dilución más alta (${dilTxt(e.d.k)}).` });
    return perDilution(e, 'estimated-high', '~', `Recuento estimado con la dilución ${dilTxt(e.d.k)} (sobre el rango)`);
  }
  const low = counted.find((e) => e.plates.some((p) => p.total > 0)) ?? counted[0]!;
  // Duplicados partidos (una placa en rango y la otra no): el Manual 118 pide elegir la dilución
  // cuyas placas estén en rango, así que no se la toma como válida, pero se avisa en lugar de afirmar
  // que ninguna placa llega al mínimo.
  const split = counted.filter((e) => e.plates.some((p) => p.total >= profile.min && p.total <= profile.max));
  warnings.push({
    code: 'count-estimated',
    message: split.length > 0
      ? `Ninguna dilución tiene todas sus placas dentro de ${profile.min}–${profile.max} (${split.map((e) => `${dilTxt(e.d.k)}: ${e.plates.map((p) => num(p.total)).join(' y ')}`).join('; ')}): se informa un recuento estimado con la dilución menos diluida (${dilTxt(low.d.k)}). Revisá el criterio de selección de tu cátedra para placas de un mismo duplicado.`
      : `Ninguna placa alcanza ${profile.min} colonias: se informa un recuento estimado con la dilución menos diluida (${dilTxt(low.d.k)}), según APHA 9215 B / ISO 7218.`,
  });
  return perDilution(low, 'estimated-low', '~', `Recuento estimado con la dilución ${dilTxt(low.d.k)} (bajo el rango)`);
}


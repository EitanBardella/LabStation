/**
 * Planes de muestreo por atributos (ICMSF) de 2 y 3 clases y criterios de presencia/ausencia.
 *
 * n: unidades de muestra analizadas · c: máximo de unidades marginales (3 clases) o defectuosas
 * (2 clases) · m: nivel de calidad aceptable · M: nivel aceptable provisionalmente (Manual 118,
 * pág. 27). «m < 3» (mStrict) exige valores menores que m.
 */
import { CalcInputError, type Warning } from '../types';

export type CriterionKind = '3-class' | '2-class' | 'presence';

export interface Criterion {
  id: string;
  /** Ej. "Coliformes totales". */
  parameter: string;
  /** Ej. "UFC/g", "NMP/g", "en 25 g". */
  unit: string;
  kind: CriterionKind;
  n: number;
  c: number;
  m?: number;
  /** El criterio es «m < valor» (estricto). */
  mStrict?: boolean;
  M?: number;
  /** Indicador que no habilita el rechazo (ej. hongos y levaduras en helados, CAA Art. 1078). */
  informative?: string;
  method?: string;
}

export type UnitResult =
  | { kind: 'value'; op: '=' | '<' | '>'; value: number; raw: string }
  | { kind: 'absent'; raw: string }
  | { kind: 'present'; raw: string }
  | { kind: 'empty'; raw: string }
  | { kind: 'invalid'; raw: string };

const SUPERS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Número en formato local: "64", "1.000", "2,3", "1,5×10³", "1.5e3", "10^5". */
export function parseLocaleNumber(text: string): number | null {
  let s = text.replace(/\s+/g, '').replace(/[⁻]/g, '-');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (d) => `^${[...d].map((c) => SUPERS.indexOf(c)).join('')}`);
  const pow = /^(?:(\d+(?:[.,]\d+)?)[x×*·])?10\^(-?\d+)$/i.exec(s);
  if (pow) {
    const mant = pow[1] ? Number(pow[1].replace(',', '.')) : 1;
    return mant * 10 ** Number(pow[2]);
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

export function parseUnitResult(raw: string): UnitResult {
  const t = raw.trim();
  if (t === '') return { kind: 'empty', raw };
  const low = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^(nd|n\.d\.|ausencia|ausente|no se detecta|negativ[oa]|aus\.?)$/.test(low)) return { kind: 'absent', raw };
  if (/^(presencia|presente|se detecta|positiv[oa]|pres\.?)$/.test(low)) return { kind: 'present', raw };
  const m = /^([<>≤≥]|menos de|mas de|mayor de|menor de)?\s*(.+)$/.exec(low)!;
  const opRaw = m[1] ?? '';
  const op: '=' | '<' | '>' = /^(<|≤|menos|menor)/.test(opRaw) ? '<' : /^(>|≥|mas|mayor)/.test(opRaw) ? '>' : '=';
  const value = parseLocaleNumber(m[2]!);
  return value === null ? { kind: 'invalid', raw } : { kind: 'value', op, value, raw };
}

export type UnitClass = 'acceptable' | 'marginal' | 'unacceptable' | 'missing' | 'invalid';

export interface ClassifiedUnit {
  raw: string;
  cls: UnitClass;
  /** La clase es el peor caso posible de un resultado «< X» o «> X». */
  assumed?: boolean;
}

function classify(r: UnitResult, crit: Criterion): ClassifiedUnit {
  if (r.kind === 'empty') return { raw: r.raw, cls: 'missing' };
  if (r.kind === 'invalid') return { raw: r.raw, cls: 'invalid' };
  if (crit.kind === 'presence') {
    if (r.kind === 'absent') return { raw: r.raw, cls: 'acceptable' };
    if (r.kind === 'present') return { raw: r.raw, cls: 'unacceptable' };
    if (r.op === '<') return { raw: r.raw, cls: 'acceptable' };
    return { raw: r.raw, cls: r.value > 0 ? 'unacceptable' : 'acceptable' };
  }
  if (r.kind === 'absent') return { raw: r.raw, cls: 'acceptable' };
  if (r.kind === 'present') return { raw: r.raw, cls: 'unacceptable' };
  const m = crit.m ?? 0;
  const M = crit.kind === '3-class' ? crit.M ?? Infinity : m;
  const classOf = (x: number): UnitClass => {
    if (crit.mStrict ? x < m : x <= m) return 'acceptable';
    if (crit.kind === '2-class') return 'unacceptable';
    return x <= M ? 'marginal' : 'unacceptable';
  };
  if (r.op === '=') return { raw: r.raw, cls: classOf(r.value) };
  if (r.op === '<') {
    // x < X. Si X ≤ m, x queda bajo m (también con «m < valor»). Si no, se toma el peor caso.
    if (r.value <= m) return { raw: r.raw, cls: 'acceptable' };
    const worst: UnitClass = crit.kind === '2-class' || r.value > M ? 'unacceptable' : 'marginal';
    return { raw: r.raw, cls: worst, assumed: true };
  }
  // x > X: es inaceptable seguro si X ya alcanza el límite de rechazo; si no, peor caso.
  const sure = crit.kind === '3-class' ? r.value >= M : r.value >= m;
  return { raw: r.raw, cls: 'unacceptable', assumed: !sure };
}

export interface CriterionEvaluation {
  criterion: Criterion;
  units: ClassifiedUnit[];
  acceptable: number;
  marginal: number;
  unacceptable: number;
  /** 'ok' cumple · 'fail' no cumple · 'note' indicador no habilitante superado · 'incomplete' faltan datos. */
  status: 'ok' | 'fail' | 'note' | 'incomplete';
  reason: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmtLimit = (x: number) => {
  if (x >= 1e4 && Number.isInteger(Math.log10(x))) {
    return `10${[...String(Math.log10(x))].map((d) => SUPERS[Number(d)]).join('')}`;
  }
  return x.toLocaleString('es-AR');
};

export function criterionLabel(c: Criterion): string {
  if (c.kind === 'presence') return `n = ${c.n}, c = ${c.c}, ausencia ${c.unit}`;
  const m = `m ${c.mStrict ? '<' : '='} ${fmtLimit(c.m ?? 0)}`;
  return c.kind === '3-class' ? `n = ${c.n}, c = ${c.c}, ${m}, M = ${fmtLimit(c.M ?? 0)}` : `n = ${c.n}, c = ${c.c}, ${m}`;
}

export function evaluateCriterion(crit: Criterion, results: readonly string[]): CriterionEvaluation {
  if (!(crit.n >= 1) || !(crit.c >= 0) || crit.c >= crit.n + 1) throw new CalcInputError(`Plan inválido en ${crit.parameter}: revisá n y c.`);
  if (crit.kind !== 'presence' && crit.m === undefined) throw new CalcInputError(`Falta m en ${crit.parameter}.`);
  if (crit.kind === '3-class' && !(crit.M !== undefined && crit.M >= (crit.m ?? 0))) throw new CalcInputError(`En ${crit.parameter}, M debe ser mayor o igual que m.`);
  const units = Array.from({ length: crit.n }, (_, i) => classify(parseUnitResult(results[i] ?? ''), crit));
  const acceptable = units.filter((u) => u.cls === 'acceptable').length;
  const marginal = units.filter((u) => u.cls === 'marginal').length;
  const unacceptable = units.filter((u) => u.cls === 'unacceptable').length;
  const missing = units.filter((u) => u.cls === 'missing' || u.cls === 'invalid').length;

  let failed: boolean;
  let reason: string;
  if (crit.kind === '3-class') {
    failed = unacceptable > 0 || marginal > crit.c;
    reason = unacceptable > 0
      ? `${plural(unacceptable, 'unidad supera', 'unidades superan')} M = ${fmtLimit(crit.M!)}`
      : marginal > crit.c
        ? `${plural(marginal, 'unidad marginal', 'unidades marginales')} (entre m y M) ${marginal === 1 ? 'supera' : 'superan'} c = ${crit.c}`
        : `${plural(marginal, 'unidad marginal', 'unidades marginales')}, dentro de c = ${crit.c}`;
  } else {
    const defective = unacceptable + marginal;
    failed = defective > crit.c;
    const what = crit.kind === 'presence' ? 'con presencia' : `${crit.mStrict ? '≥' : '>'} m = ${fmtLimit(crit.m!)}`;
    reason = failed
      ? `${plural(defective, `unidad ${what}`, `unidades ${what}`)}; se admiten ${crit.c}`
      : defective === 0 ? (crit.kind === 'presence' ? 'ausencia en todas las unidades' : 'todas las unidades dentro de m') : `${plural(defective, `unidad ${what}`, `unidades ${what}`)}, dentro de c = ${crit.c}`;
  }
  let status: CriterionEvaluation['status'] = failed ? 'fail' : 'ok';
  if (failed && crit.informative) status = 'note';
  if (!failed && missing > 0) {
    status = 'incomplete';
    reason = `faltan ${plural(missing, 'resultado', 'resultados')} de ${crit.n}`;
  }
  return { criterion: crit, units, acceptable, marginal, unacceptable, status, reason };
}

export interface LotEvaluation {
  lot: string;
  verdict: 'apto' | 'no-apto' | 'incompleto';
  criteria: CriterionEvaluation[];
  warnings: Warning[];
  /** Párrafo técnico para Resultados y discusión / Conclusiones. */
  paragraph: string;
}

/** Minúscula inicial sin tocar siglas ni nombres científicos ("Salmonella", "°C", "E. coli"). */
function lowerFirst(t: string): string {
  if (/^[A-Z]\.\s/.test(t)) return t; // E. coli, S. aureus
  if (/^(Salmonella|Listeria|Escherichia|Pseudomonas|Staphylococcus|Clostridium|Bacillus|Vibrio)\b/.test(t)) return t;
  return /^[A-ZÁÉÍÓÚ][a-záéíóúñ]/.test(t) ? t[0]!.toLowerCase() + t.slice(1) : t;
}
/** "a", "a y b", "a, b y c". */
function listEs(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;
}

export function evaluateLot(opts: {
  lot: string;
  product: string;
  source: string;
  criteria: readonly Criterion[];
  /** Resultados por id de criterio (una cadena por unidad de muestra). */
  results: Readonly<Record<string, readonly string[]>>;
}): LotEvaluation {
  const evals = opts.criteria.map((c) => evaluateCriterion(c, opts.results[c.id] ?? []));
  const warnings: Warning[] = [];
  for (const e of evals) {
    const assumed = e.units.filter((u) => u.assumed);
    if (assumed.length > 0) {
      warnings.push({ code: 'plan-indeterminate', message: `${e.criterion.parameter}: ${assumed.map((u) => `«${u.raw.trim()}»`).join(', ')} no permite saber si la unidad es aceptable; se consideró el peor caso posible.` });
    }
    if (e.units.some((u) => u.cls === 'invalid')) {
      warnings.push({ code: 'invalid-input', message: `${e.criterion.parameter}: hay resultados que no se pueden interpretar (usá números, «< 10», «ND», «Ausencia» o «Presencia»).` });
    }
    if (e.status === 'note') {
      warnings.push({ code: 'plan-informative', message: `${e.criterion.parameter}: ${e.criterion.informative}` });
    }
  }
  const fails = evals.filter((e) => e.status === 'fail');
  const verdict: LotEvaluation['verdict'] = fails.length > 0 ? 'no-apto' : evals.some((e) => e.status === 'incomplete') ? 'incompleto' : 'apto';

  const lines = evals.map((e) => {
    const state = e.status === 'ok' ? 'cumple' : e.status === 'fail' ? 'no cumple' : e.status === 'note' ? 'supera el valor de referencia (indicador no habilitante para el rechazo)' : 'evaluación incompleta';
    return `${e.criterion.parameter} ${e.criterion.unit} (${criterionLabel(e.criterion)}): ${state}; ${e.reason}.`;
  });
  const conclusion = verdict === 'apto'
    ? `En consecuencia, el lote ${opts.lot} CUMPLE con los criterios microbiológicos de ${opts.source} y resulta APTO para el consumo.`
    : verdict === 'no-apto'
      ? `En consecuencia, el lote ${opts.lot} NO CUMPLE con ${opts.source} por ${listEs(fails.map((f) => lowerFirst(f.criterion.parameter)))} y resulta NO APTO para el consumo (RECHAZADO).`
      : `La evaluación del lote ${opts.lot} está incompleta: faltan resultados para emitir un dictamen según ${opts.source}.`;
  const notes = evals.filter((e) => e.status === 'note').map((e) => ` ${e.criterion.informative}`).join('');
  const paragraph = `Lote ${opts.lot} (${opts.product}), evaluado según ${opts.source}. ${lines.join(' ')} ${conclusion}${notes}`;
  return { lot: opts.lot, verdict, criteria: evals, warnings, paragraph };
}

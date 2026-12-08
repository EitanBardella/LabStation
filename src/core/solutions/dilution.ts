/**
 * Diluciones: C1·V1 = C2·V2 (despeja cualquiera de las cuatro), batería de
 * diluciones desde un patrón (todas desde el mismo stock) y diluciones en cascada.
 * Concentraciones en cualquier unidad (consistente); volúmenes en mL.
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { q } from '../format';
import { step } from '../steps';

type Opt = number | undefined;

export interface DilutionInput {
  C1?: Opt;
  V1_mL?: Opt;
  C2?: Opt;
  V2_mL?: Opt;
  /** Unidad de concentración (solo para mostrar), ej. "mol/L". */
  unit: string;
}

export interface DilutionOut {
  unknown: 'C1' | 'V1_mL' | 'C2' | 'V2_mL';
  C1: number;
  V1_mL: number;
  C2: number;
  V2_mL: number;
  /** Factor de dilución V2/V1. */
  dilutionFactor: number;
}

const has = (v: Opt): v is number => v !== undefined && Number.isFinite(v);

export function dilution(input: DilutionInput): CalcResult<DilutionOut, DilutionInput> {
  const keys = ['C1', 'V1_mL', 'C2', 'V2_mL'] as const;
  const missing = keys.filter((k) => !has(input[k]));
  if (missing.length !== 1) throw new CalcInputError('Dejá vacía exactamente una de C1, V1, C2, V2');
  for (const k of keys) {
    const v = input[k];
    if (has(v) && !(v > 0)) throw new CalcInputError(`${k} debe ser > 0`, k);
  }
  const u = input.unit;
  let { C1, V1_mL: V1, C2, V2_mL: V2 } = input as Record<(typeof keys)[number], number>;
  let s: CalcStep;
  const unknown = missing[0]!;
  switch (unknown) {
    case 'C1':
      C1 = (C2 * V2) / V1;
      s = step('Concentración inicial', 'C1 = C2 · V2 / V1', `C1 = ${q(C2, u)} · ${q(V2, 'mL')} / ${q(V1, 'mL')}`, C1, u);
      break;
    case 'V1_mL':
      V1 = (C2 * V2) / C1;
      s = step('Volumen de alícuota', 'V1 = C2 · V2 / C1', `V1 = ${q(C2, u)} · ${q(V2, 'mL')} / ${q(C1, u)}`, V1, 'mL');
      break;
    case 'C2':
      C2 = (C1 * V1) / V2;
      s = step('Concentración final', 'C2 = C1 · V1 / V2', `C2 = ${q(C1, u)} · ${q(V1, 'mL')} / ${q(V2, 'mL')}`, C2, u);
      break;
    case 'V2_mL':
      V2 = (C1 * V1) / C2;
      s = step('Volumen final', 'V2 = C1 · V1 / C2', `V2 = ${q(C1, u)} · ${q(V1, 'mL')} / ${q(C2, u)}`, V2, 'mL');
      break;
  }
  const warnings: Warning[] = [];
  if (C2 > C1) warnings.push({ code: 'concentration-exceeds-stock', message: 'C2 es mayor que C1: no es una dilución.' });
  if (V1 > V2) warnings.push({ code: 'aliquot-exceeds-volume', message: 'La alícuota (V1) supera el volumen final (V2).' });
  const fd = V2 / V1;
  const steps = [s, step('Factor de dilución', 'FD = V2 / V1', `FD = ${q(V2, 'mL')} / ${q(V1, 'mL')}`, fd, '')];
  return { value: { unknown, C1, V1_mL: V1, C2, V2_mL: V2, dilutionFactor: fd }, inputs: input, steps, warnings };
}

// ───────────────── Batería de diluciones desde un patrón ─────────────────

export interface BatteryInput {
  /** Concentración de la solución patrón (stock). */
  stockConc: number;
  unit: string;
  /** Volumen de los matraces aforados, mL (uno para todos). */
  finalV_mL: number;
  /** Alícuotas tomadas del stock, mL. */
  aliquots_mL: number[];
}

export interface BatteryItem {
  index: number;
  aliquot_mL: number;
  finalV_mL: number;
  conc: number;
  dilutionFactor: number;
}

/** Cada matraz: C_i = C_stock · V_alícuota,i / V_final */
export function dilutionBattery(input: BatteryInput): CalcResult<BatteryItem[], BatteryInput> {
  const { stockConc: C0, unit: u, finalV_mL: Vf, aliquots_mL } = input;
  if (!(C0 > 0)) throw new CalcInputError('La concentración del patrón debe ser > 0', 'stockConc');
  if (!(Vf > 0)) throw new CalcInputError('El volumen final debe ser > 0', 'finalV_mL');
  if (aliquots_mL.length === 0) throw new CalcInputError('Ingresá al menos una alícuota', 'aliquots_mL');
  const steps: CalcStep[] = [];
  const warnings: Warning[] = [];
  const items = aliquots_mL.map((a, i): BatteryItem => {
    if (!(a > 0)) throw new CalcInputError(`La alícuota ${i + 1} debe ser > 0`, 'aliquots_mL');
    if (a > Vf) warnings.push({ code: 'aliquot-exceeds-volume', message: `La alícuota ${i + 1} supera el volumen del matraz.` });
    const c = (C0 * a) / Vf;
    steps.push(step(`Matraz ${i + 1}`, 'C = C_patrón · V_alícuota / V_final', `C = ${q(C0, u)} · ${q(a, 'mL')} / ${q(Vf, 'mL')}`, c, u));
    return { index: i + 1, aliquot_mL: a, finalV_mL: Vf, conc: c, dilutionFactor: Vf / a };
  });
  return { value: items, inputs: input, steps, warnings };
}

export interface BatteryTargetsInput {
  stockConc: number;
  unit: string;
  finalV_mL: number;
  /** Concentraciones objetivo de cada matraz. */
  targets: number[];
}

/** Inversa: alícuota necesaria para cada concentración objetivo, V = C · V_final / C_patrón */
export function dilutionBatteryFromTargets(input: BatteryTargetsInput): CalcResult<BatteryItem[], BatteryTargetsInput> {
  const { stockConc: C0, unit: u, finalV_mL: Vf, targets } = input;
  if (!(C0 > 0)) throw new CalcInputError('La concentración del patrón debe ser > 0', 'stockConc');
  if (!(Vf > 0)) throw new CalcInputError('El volumen final debe ser > 0', 'finalV_mL');
  if (targets.length === 0) throw new CalcInputError('Ingresá al menos una concentración', 'targets');
  const steps: CalcStep[] = [];
  const warnings: Warning[] = [];
  const items = targets.map((c, i): BatteryItem => {
    if (!(c > 0)) throw new CalcInputError(`La concentración ${i + 1} debe ser > 0`, 'targets');
    if (c > C0) warnings.push({ code: 'concentration-exceeds-stock', message: `La concentración ${i + 1} supera a la del patrón.` });
    const a = (c * Vf) / C0;
    steps.push(step(`Matraz ${i + 1}`, 'V_alícuota = C · V_final / C_patrón', `V_alícuota = ${q(c, u)} · ${q(Vf, 'mL')} / ${q(C0, u)}`, a, 'mL'));
    return { index: i + 1, aliquot_mL: a, finalV_mL: Vf, conc: c, dilutionFactor: Vf / a };
  });
  return { value: items, inputs: input, steps, warnings };
}

// ───────────────────── Diluciones en cascada (seriadas) ─────────────────────

export interface CascadeInput {
  stockConc: number;
  unit: string;
  /** Cada paso toma una alícuota de la solución anterior y la lleva a volumen. */
  stages: { aliquot_mL: number; finalV_mL: number }[];
}

/** C_i = C_{i−1} · V_alícuota,i / V_final,i */
export function cascadeDilution(input: CascadeInput): CalcResult<BatteryItem[], CascadeInput> {
  const { stockConc: C0, unit: u, stages } = input;
  if (!(C0 > 0)) throw new CalcInputError('La concentración del patrón debe ser > 0', 'stockConc');
  if (stages.length === 0) throw new CalcInputError('Ingresá al menos una etapa', 'stages');
  const steps: CalcStep[] = [];
  const warnings: Warning[] = [];
  let prev = C0;
  let cumFD = 1;
  const items = stages.map((st, i): BatteryItem => {
    if (!(st.aliquot_mL > 0 && st.finalV_mL > 0)) throw new CalcInputError(`Volúmenes inválidos en la etapa ${i + 1}`, 'stages');
    if (st.aliquot_mL > st.finalV_mL) warnings.push({ code: 'aliquot-exceeds-volume', message: `En la etapa ${i + 1} la alícuota supera el volumen final.` });
    const c = (prev * st.aliquot_mL) / st.finalV_mL;
    steps.push(step(
      `Etapa ${i + 1}`,
      `C${i + 1} = C${i} · V_alícuota / V_final`,
      `C${i + 1} = ${q(prev, u)} · ${q(st.aliquot_mL, 'mL')} / ${q(st.finalV_mL, 'mL')}`,
      c, u,
    ));
    cumFD *= st.finalV_mL / st.aliquot_mL;
    prev = c;
    return { index: i + 1, aliquot_mL: st.aliquot_mL, finalV_mL: st.finalV_mL, conc: c, dilutionFactor: cumFD };
  });
  return { value: items, inputs: input, steps, warnings };
}

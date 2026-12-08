/**
 * Cromatografía: TLC, eficiencia, separación, simetría y cuantificación.
 * Los tiempos y anchos deben estar en la misma unidad (min o s).
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { fmt } from '../format';
import { step } from '../steps';
import { mean, sum } from '../stats/descriptive';

const pos = (v: number | undefined, name: string, field: string): number => {
  if (v === undefined || !Number.isFinite(v) || !(v > 0)) throw new CalcInputError(`${name} debe ser un número mayor que cero`, field);
  return v;
};

/** Rf = distancia recorrida por la mancha / distancia del frente del solvente. */
export function retentionFactorTLC(input: { dSpot: number; dFront: number }): CalcResult<{ Rf: number }, { dSpot: number; dFront: number }> {
  const dSpot = pos(input.dSpot, 'La distancia de la mancha', 'dSpot');
  const dFront = pos(input.dFront, 'La distancia del frente', 'dFront');
  if (dSpot > dFront) throw new CalcInputError('La mancha no puede recorrer más que el frente del solvente', 'dSpot');
  const Rf = dSpot / dFront;
  return { value: { Rf }, inputs: input, steps: [step('Factor de retención', 'Rf = d_mancha / d_frente', `Rf = ${fmt(dSpot)} / ${fmt(dFront)}`, Rf, '')], warnings: [] };
}

export interface PlateCountInput {
  tR: number;
  /** Ancho en la base (tangentes). */
  W?: number;
  /** Ancho a media altura. */
  Wh?: number;
  /** Longitud de la columna (para HETP). */
  L?: number;
  lengthUnit?: string;
}

export interface PlateCountValue {
  /** N por ancho en la base: 16·(tR/W)². */
  Nbase?: number;
  /** N por ancho a media altura: 5.54·(tR/W½)². */
  Nhalf?: number;
  /** HETP = L/N con el N disponible (base si existe). */
  hetpBase?: number;
  hetpHalf?: number;
}

export function plateCount(input: PlateCountInput): CalcResult<PlateCountValue, PlateCountInput> {
  const tR = pos(input.tR, 'tR', 'tR');
  if (input.W === undefined && input.Wh === undefined) throw new CalcInputError('Indicá el ancho en la base o a media altura', 'W');
  const steps: CalcStep[] = [];
  const v: PlateCountValue = {};
  const lu = input.lengthUnit ?? 'mm';
  if (input.W !== undefined) {
    const W = pos(input.W, 'El ancho en la base', 'W');
    v.Nbase = 16 * (tR / W) ** 2;
    steps.push(step('Platos teóricos (ancho en la base)', 'N = 16 · (tR / W)²', `N = 16 · (${fmt(tR)} / ${fmt(W)})²`, v.Nbase, ''));
  }
  if (input.Wh !== undefined) {
    const Wh = pos(input.Wh, 'El ancho a media altura', 'Wh');
    v.Nhalf = 5.54 * (tR / Wh) ** 2;
    steps.push(step('Platos teóricos (ancho a media altura)', 'N = 5.54 · (tR / W½)²', `N = 5.54 · (${fmt(tR)} / ${fmt(Wh)})²`, v.Nhalf, ''));
  }
  if (input.L !== undefined) {
    const L = pos(input.L, 'La longitud de la columna', 'L');
    if (v.Nbase !== undefined) {
      v.hetpBase = L / v.Nbase;
      steps.push(step('Altura equivalente a un plato (base)', 'HETP = L / N', `HETP = ${fmt(L)} ${lu} / ${fmt(v.Nbase)}`, v.hetpBase, lu));
    }
    if (v.Nhalf !== undefined) {
      v.hetpHalf = L / v.Nhalf;
      steps.push(step('Altura equivalente a un plato (media altura)', 'HETP = L / N', `HETP = ${fmt(L)} ${lu} / ${fmt(v.Nhalf)}`, v.hetpHalf, lu));
    }
  }
  return { value: v, inputs: input, steps, warnings: [] };
}

/** k' = (tR − t0) / t0. */
export function capacityFactor(input: { tR: number; t0: number }): CalcResult<{ k: number }, { tR: number; t0: number }> {
  const tR = pos(input.tR, 'tR', 'tR');
  const t0 = pos(input.t0, 't0', 't0');
  if (tR < t0) throw new CalcInputError('tR no puede ser menor que el tiempo muerto t0', 'tR');
  const k = (tR - t0) / t0;
  return { value: { k }, inputs: input, steps: [step('Factor de retención (capacidad)', "k' = (tR − t0) / t0", `k' = (${fmt(tR)} − ${fmt(t0)}) / ${fmt(t0)}`, k, '')], warnings: [] };
}

export interface SelectivityValue { k1: number; k2: number; alpha: number; swapped: boolean }

/** α = k'₂ / k'₁ con k'₂ ≥ k'₁ (α ≥ 1). */
export function selectivity(input: { t0: number; tR1: number; tR2: number }): CalcResult<SelectivityValue, { t0: number; tR1: number; tR2: number }> {
  const a = capacityFactor({ tR: input.tR1, t0: input.t0 });
  const b = capacityFactor({ tR: input.tR2, t0: input.t0 });
  const warnings: Warning[] = [];
  let k1 = a.value.k;
  let k2 = b.value.k;
  const swapped = k2 < k1;
  if (swapped) {
    [k1, k2] = [k2, k1];
    warnings.push({ code: 'order-swapped', message: 'El pico 2 eluyó antes que el pico 1: se invirtió el orden para que α ≥ 1.' });
  }
  if (!(k1 > 0)) throw new CalcInputError("k' del primer pico debe ser mayor que cero", 'tR1');
  const alpha = k2 / k1;
  const steps = [
    { ...a.steps[0]!, title: "k' del pico 1" },
    { ...b.steps[0]!, title: "k' del pico 2" },
    step('Selectividad', "α = k'₂ / k'₁", `α = ${fmt(k2)} / ${fmt(k1)}`, alpha, ''),
  ];
  return { value: { k1, k2, alpha, swapped }, inputs: input, steps, warnings };
}

export interface ResolutionInput {
  tR1: number;
  tR2: number;
  /** Anchos en la base. */
  W1?: number;
  W2?: number;
  /** Anchos a media altura. */
  Wh1?: number;
  Wh2?: number;
}

export function resolution(input: ResolutionInput): CalcResult<{ Rs?: number; RsHalf?: number }, ResolutionInput> {
  const t1 = pos(input.tR1, 'tR1', 'tR1');
  const t2 = pos(input.tR2, 'tR2', 'tR2');
  const dt = Math.abs(t2 - t1);
  const steps: CalcStep[] = [step('Diferencia de tiempos de retención', 'ΔtR = |tR2 − tR1|', `ΔtR = |${fmt(t2)} − ${fmt(t1)}|`, dt, '')];
  const v: { Rs?: number; RsHalf?: number } = {};
  if (input.W1 !== undefined || input.W2 !== undefined) {
    const W1 = pos(input.W1, 'W1', 'W1');
    const W2 = pos(input.W2, 'W2', 'W2');
    v.Rs = (2 * dt) / (W1 + W2);
    steps.push(step('Resolución (anchos en la base)', 'Rs = 2 · ΔtR / (W1 + W2)', `Rs = 2 · ${fmt(dt)} / (${fmt(W1)} + ${fmt(W2)})`, v.Rs, ''));
  }
  if (input.Wh1 !== undefined || input.Wh2 !== undefined) {
    const h1 = pos(input.Wh1, 'W½1', 'Wh1');
    const h2 = pos(input.Wh2, 'W½2', 'Wh2');
    v.RsHalf = (1.18 * dt) / (h1 + h2);
    steps.push(step('Resolución (anchos a media altura)', 'Rs = 1.18 · ΔtR / (W½1 + W½2)', `Rs = 1.18 · ${fmt(dt)} / (${fmt(h1)} + ${fmt(h2)})`, v.RsHalf, ''));
  }
  if (v.Rs === undefined && v.RsHalf === undefined) throw new CalcInputError('Indicá los anchos de ambos picos (base o media altura)', 'W1');
  const warnings: Warning[] = [];
  const r = v.Rs ?? v.RsHalf!;
  if (r < 1.5) warnings.push({ code: 'low-resolution', message: `Rs = ${fmt(r)} < 1.5: los picos no están resueltos a línea de base.` });
  return { value: v, inputs: input, steps, warnings };
}

/** Factor de cola USP: T = W₀.₀₅ / (2f), medido al 5 % de la altura. */
export function uspTailing(input: { W005: number; f: number }): CalcResult<{ T: number }, { W005: number; f: number }> {
  const W = pos(input.W005, 'W₀.₀₅', 'W005');
  const f = pos(input.f, 'f', 'f');
  if (f > W) throw new CalcInputError('f (frente del pico) no puede superar el ancho total W₀.₀₅', 'f');
  const T = W / (2 * f);
  return { value: { T }, inputs: input, steps: [step('Factor de cola (USP, 5 % de altura)', 'T = W₀.₀₅ / (2 · f)', `T = ${fmt(W)} / (2 · ${fmt(f)})`, T, '')], warnings: [] };
}

/** Factor de asimetría: As = b / a, medido al 10 % de la altura. Distinto de T (USP). */
export function asymmetryFactor(input: { a: number; b: number }): CalcResult<{ As: number }, { a: number; b: number }> {
  const a = pos(input.a, 'a (semiancho delantero)', 'a');
  const b = pos(input.b, 'b (semiancho trasero)', 'b');
  const As = b / a;
  return { value: { As }, inputs: input, steps: [step('Factor de asimetría (10 % de altura)', 'As = b / a', `As = ${fmt(b)} / ${fmt(a)}`, As, '')], warnings: [] };
}

export interface NamedArea { name: string; area: number }

/** % de área de cada pico sobre el total. */
export function areaNormalization(peaks: readonly NamedArea[]): CalcResult<{ total: number; percents: { name: string; area: number; percent: number }[] }, { peaks: readonly NamedArea[] }> {
  const valid = peaks.filter((p) => Number.isFinite(p.area));
  if (valid.length < 1) throw new CalcInputError('Ingresá al menos un área');
  if (valid.some((p) => p.area < 0)) throw new CalcInputError('Las áreas no pueden ser negativas');
  const total = sum(valid.map((p) => p.area));
  if (!(total > 0)) throw new CalcInputError('La suma de áreas debe ser mayor que cero');
  const percents = valid.map((p) => ({ ...p, percent: (100 * p.area) / total }));
  const steps: CalcStep[] = [step('Área total', 'A_total = Σ Aᵢ', `A_total = ${valid.map((p) => fmt(p.area)).join(' + ')}`, total, '')];
  for (const p of percents) steps.push(step(`% de área de ${p.name}`, '%ᵢ = 100 · Aᵢ / A_total', `% = 100 · ${fmt(p.area)} / ${fmt(total)}`, p.percent, '%'));
  return { value: { total, percents }, inputs: { peaks }, steps, warnings: [] };
}

/** Estándar externo (punto único): C = Ā_muestra · C_std / Ā_std. */
export function externalStandard(input: { areasStd: number[]; cStd: number; areasSample: number[]; unit?: string }): CalcResult<{ AStd: number; ASample: number; RF: number; c: number }, typeof input> {
  const u = input.unit ?? '';
  const as = input.areasStd.filter(Number.isFinite);
  const ax = input.areasSample.filter(Number.isFinite);
  if (as.length === 0 || ax.length === 0) throw new CalcInputError('Ingresá el área del estándar y de la muestra');
  const cStd = pos(input.cStd, 'La concentración del estándar', 'cStd');
  const AStd = mean(as);
  const ASample = mean(ax);
  if (!(AStd > 0)) throw new CalcInputError('El área del estándar debe ser mayor que cero', 'areasStd');
  const RF = AStd / cStd;
  const c = ASample / RF;
  const steps: CalcStep[] = [];
  if (as.length > 1) steps.push(step('Área media del estándar', 'Ā_std = Σ A / n', `Ā_std = (${as.map((v) => fmt(v)).join(' + ')}) / ${as.length}`, AStd, ''));
  if (ax.length > 1) steps.push(step('Área media de la muestra', 'Ā_m = Σ A / n', `Ā_m = (${ax.map((v) => fmt(v)).join(' + ')}) / ${ax.length}`, ASample, ''));
  steps.push(step('Factor de respuesta', 'RF = Ā_std / C_std', `RF = ${fmt(AStd)} / ${fmt(cStd)} ${u}`, RF, u ? `(${u})⁻¹` : ''));
  steps.push(step('Concentración en la muestra', 'C = Ā_m / RF', `C = ${fmt(ASample)} / ${fmt(RF)}`, c, u));
  return { value: { AStd, ASample, RF, c }, inputs: input, steps, warnings: [] };
}

export interface InternalStandardInput {
  /** Patrón de calibración: área y concentración del analito y del estándar interno. */
  AxStd: number;
  CxStd: number;
  AisStd: number;
  CisStd: number;
  /** Muestra: áreas del analito y del estándar interno, y concentración del EI agregado. */
  AxSample: number;
  AisSample: number;
  CisSample: number;
  unit?: string;
}

/** RF = (A_x/C_x)/(A_EI/C_EI) con el patrón; C_x = (A_x/A_EI) · C_EI / RF en la muestra. */
export function internalStandard(input: InternalStandardInput): CalcResult<{ RF: number; c: number }, InternalStandardInput> {
  const u = input.unit ?? '';
  const AxS = pos(input.AxStd, 'A analito (patrón)', 'AxStd');
  const CxS = pos(input.CxStd, 'C analito (patrón)', 'CxStd');
  const AisS = pos(input.AisStd, 'A EI (patrón)', 'AisStd');
  const CisS = pos(input.CisStd, 'C EI (patrón)', 'CisStd');
  const Ax = pos(input.AxSample, 'A analito (muestra)', 'AxSample');
  const Ais = pos(input.AisSample, 'A EI (muestra)', 'AisSample');
  const Cis = pos(input.CisSample, 'C EI (muestra)', 'CisSample');
  const RF = (AxS / CxS) / (AisS / CisS);
  const c = ((Ax / Ais) * Cis) / RF;
  const steps = [
    step('Factor de respuesta relativo', 'RF = (A_x / C_x) / (A_EI / C_EI)', `RF = (${fmt(AxS)} / ${fmt(CxS)}) / (${fmt(AisS)} / ${fmt(CisS)})`, RF, ''),
    step('Concentración del analito en la muestra', 'C_x = (A_x / A_EI) · C_EI / RF', `C_x = (${fmt(Ax)} / ${fmt(Ais)}) · ${fmt(Cis)} ${u} / ${fmt(RF)}`, c, u),
  ];
  return { value: { RF, c }, inputs: input, steps, warnings: [] };
}

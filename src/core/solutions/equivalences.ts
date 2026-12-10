/**
 * Equivalencias de concentración para el panel de resultados de la Mesada.
 * Molar ↔ másica necesita la masa molar; ppm se toma como mg/L (solución acuosa diluida, ρ ≈ 1 g/mL).
 */

export type ConcUnitKey = 'mol/L' | 'mmol/L' | 'µmol/L' | 'g/L' | 'mg/L' | 'µg/mL' | '% m/V';

/** Factor a la unidad base de su familia: mol/L (molar) o g/L (másica). */
const FACTORS: Record<ConcUnitKey, { family: 'molar' | 'mass'; toBase: number }> = {
  'mol/L': { family: 'molar', toBase: 1 },
  'mmol/L': { family: 'molar', toBase: 1e-3 },
  'µmol/L': { family: 'molar', toBase: 1e-6 },
  'g/L': { family: 'mass', toBase: 1 },
  'mg/L': { family: 'mass', toBase: 1e-3 },
  'µg/mL': { family: 'mass', toBase: 1e-3 },
  '% m/V': { family: 'mass', toBase: 10 }, // 1 % m/V = 1 g/100 mL = 10 g/L
};

const ORDER: ConcUnitKey[] = ['mol/L', 'mmol/L', 'µmol/L', 'g/L', 'mg/L', 'µg/mL', '% m/V'];

/** Reconoce cómo escribe la unidad el usuario ("M", "mol L-1", "ppm", "%p/v"…). */
export function parseConcUnit(raw: string): ConcUnitKey | null {
  const u = raw.trim().toLowerCase().replace(/\s+/g, '').replace('μ', 'µ').replace(/^u(?=mol|g)/, 'µ');
  if (['m', 'mol/l', 'moll-1', 'mol·l⁻¹', 'mol/dm3', 'mol·l-1'].includes(u) && raw.trim() !== 'm') return 'mol/L';
  if (raw.trim() === 'M') return 'mol/L';
  if (['mm', 'mmol/l', 'mmoll-1'].includes(u) && raw.trim() !== 'mm') return 'mmol/L';
  if (['µm', 'µmol/l'].includes(u)) return 'µmol/L';
  if (['g/l', 'gl-1'].includes(u)) return 'g/L';
  if (['mg/l', 'mgl-1', 'ppm'].includes(u)) return 'mg/L';
  if (['µg/ml', 'µgml-1'].includes(u)) return 'µg/mL';
  if (['%m/v', '%p/v', '%w/v', '%'].includes(u)) return '% m/V';
  return null;
}

export interface Equivalence {
  unit: ConcUnitKey;
  value: number;
}

/**
 * El mismo valor en las demás unidades. Sin masa molar solo se convierte dentro de la familia
 * (molar o másica). Devuelve [] si la unidad no se reconoce o el valor no es finito.
 */
export function concentrationEquivalences(value: number, unit: string, Mr?: number): Equivalence[] {
  const from = parseConcUnit(unit);
  if (!from || !Number.isFinite(value)) return [];
  const f = FACTORS[from];
  const base = value * f.toBase;
  const hasMr = Mr !== undefined && Number.isFinite(Mr) && Mr > 0;
  const molar = f.family === 'molar' ? base : hasMr ? base / Mr : NaN;
  const mass = f.family === 'mass' ? base : hasMr ? base * Mr : NaN;
  return ORDER.filter((u) => u !== from)
    .map((u) => {
      const t = FACTORS[u];
      const b = t.family === 'molar' ? molar : mass;
      return { unit: u, value: b / t.toBase };
    })
    .filter((e) => Number.isFinite(e.value));
}

/** ¿Hace falta la masa molar para mostrar la otra familia de unidades? */
export const needsMolarMass = (unit: string): boolean => parseConcUnit(unit) !== null;

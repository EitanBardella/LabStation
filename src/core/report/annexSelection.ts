/**
 * Qué entradas del Anexo van al informe. Corrige la duplicación de la regresión: una misma
 * curva podía aparecer dos veces (la entrada precargada del ejemplo y la enviada desde
 * Calibración, con los mismos pasos). Cada curva se procesa una sola vez.
 */
import type { AnnexEntry, Calibration } from '../model';
import type { CalcStep } from '../types';

const REGRESSION = 'regression';

/** Firma numérica de una regresión (x e y de los niveles), para entradas sin calibrationId. */
export function regressionSignature(x: unknown, y: unknown): string | null {
  if (!Array.isArray(x) || !Array.isArray(y) || x.length === 0 || x.length !== y.length) return null;
  const norm = (a: unknown[]) => a.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(10)) : null));
  return JSON.stringify([norm(x), norm(y)]);
}

/** Clave de la curva a la que pertenece una entrada de regresión. */
export function regressionKey(e: Pick<AnnexEntry, 'kind' | 'inputs'>): string | null {
  if (e.kind !== REGRESSION) return null;
  const id = e.inputs.calibrationId;
  if (typeof id === 'string' && id) return `id:${id}`;
  const sig = regressionSignature(e.inputs.x, e.inputs.y);
  return sig ? `sig:${sig}` : null;
}

export interface AnnexSelectionInput {
  entries: readonly AnnexEntry[];
  fullStats: boolean;
  /** Curva incluida en el cuerpo del informe (si hay). */
  calibration?: { cal: Pick<Calibration, 'id' | 'name'>; x: number[]; y: number[]; steps: CalcStep[] };
}

/**
 * - Sin desarrollo completo: quedan solo los cálculos de mesada (sin pasos de regresión).
 * - Con desarrollo completo: cada curva aparece una vez (la entrada más reciente); la curva del
 *   informe se agrega si nadie la envió al Anexo.
 */
export function selectAnnexEntries({ entries, fullStats, calibration }: AnnexSelectionInput): AnnexEntry[] {
  const sorted = [...entries].sort((a, b) => a.order - b.order);
  if (!fullStats) return sorted.filter((e) => e.kind !== REGRESSION);

  const calKeys = calibration
    ? new Set([`id:${calibration.cal.id}`, `sig:${regressionSignature(calibration.x, calibration.y)}`])
    : new Set<string>();
  const canonical = (e: AnnexEntry): string | null => {
    const k = regressionKey(e);
    if (k && calKeys.has(k)) return 'calibration';
    return k;
  };
  // Para cada curva, la última entrada (mayor order) gana.
  const lastByKey = new Map<string, AnnexEntry>();
  for (const e of sorted) {
    const k = canonical(e);
    if (k) lastByKey.set(k, e);
  }
  const out = sorted.filter((e) => {
    const k = canonical(e);
    return !k || lastByKey.get(k) === e;
  });
  if (calibration && !lastByKey.has('calibration')) {
    out.push({
      id: `auto-regression-${calibration.cal.id}`,
      projectId: '',
      order: Number.MAX_SAFE_INTEGER,
      kind: REGRESSION,
      title: `Regresión lineal: ${calibration.cal.name}`,
      inputs: { calibrationId: calibration.cal.id },
      steps: calibration.steps,
      createdAt: '',
    });
  }
  return out;
}

/**
 * Ejemplo precargado: TP2 — Espectroscopía UV-Vis KMnO4.
 * SOLO usa los datos provistos: stock 1.00×10⁻³ M, matraces de 100.00 mL, alícuotas
 * 5/10/15/20/25 mL y absorbancias [0.212, 0.437, 0.627, 0.816, 0.891] (una réplica),
 * y el barrido espectral real de 390 a 600 nm (λmax = 540 nm).
 * Todo lo demás queda como texto marcador; no se inventa teoría ni datos.
 */
import type { AnnexEntry, Calibration, Dataset, Project } from '../core/model';
import { dilutionBattery } from '../core/solutions/dilution';
import { linearRegression } from '../core/calibration/regression';
import { calibrationToLevels } from '../core/calibration/analyze';

const mark = (what: string) => `[Completar: ${what}]`;

/** Barrido espectral real del TP2 (λ en nm, A). */
export const TP2_SCAN: ReadonlyArray<{ x: number; y: number }> = [
  { x: 390, y: 0.266 }, { x: 420, y: 0.123 }, { x: 450, y: 0.182 }, { x: 480, y: 0.445 },
  { x: 510, y: 0.968 }, { x: 540, y: 1.099 }, { x: 570, y: 0.669 }, { x: 600, y: 0.159 },
];

export const TP2_STOCK_M = 1.0e-3;
export const TP2_FINAL_V_ML = 100.0;
export const TP2_ALIQUOTS_ML = [5, 10, 15, 20, 25];
export const TP2_ABS = [0.212, 0.437, 0.627, 0.816, 0.891];

export function buildTP2(newId: () => string, nowIso = new Date().toISOString()) {
  const projectId = newId();
  const project: Project = {
    id: projectId,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastBackupAt: null,
    header: {
      materia: mark('materia'),
      cuatrimestre: mark('cuatrimestre'),
      turno: mark('día y turno'),
      fecha: mark('fecha'),
      grupo: mark('grupo'),
      integrantes: [{ nombre: mark('apellido y nombre'), lu: mark('LU') }],
      numero_tp: '2',
      titulo_tp: 'Espectroscopía UV-Vis KMnO4',
    },
    sections: {
      objetivo: mark('objetivo del trabajo práctico'),
      marco_teorico: mark('marco teórico'),
      procedimiento: mark('procedimiento experimental (incluir longitud de onda de trabajo y equipo utilizado)'),
      resultados_discusion: mark('discusión de los resultados'),
      conclusiones: mark('conclusiones'),
    },
  };

  const battery = dilutionBattery({
    stockConc: TP2_STOCK_M,
    unit: 'mol/L',
    finalV_mL: TP2_FINAL_V_ML,
    aliquots_mL: TP2_ALIQUOTS_ML,
  });

  const calibration: Calibration = {
    id: newId(),
    projectId,
    name: 'Curva de calibración KMnO4',
    xLabel: 'Concentración de KMnO4',
    xUnit: 'mol/L',
    yLabel: 'Absorbancia',
    yUnit: '',
    replicateColumns: ['Absorbancia'],
    rows: battery.value.map((m, i) => ({ x: m.conc, ys: [TP2_ABS[i]!] })),
    lodMode: 'syx',
    samples: [],
  };

  const reg = linearRegression(calibrationToLevels(calibration), { xUnit: 'mol/L' });

  const annexEntries: AnnexEntry[] = [
    {
      id: newId(), projectId, order: 1, kind: 'dilution-battery',
      title: 'Batería de patrones de KMnO4 desde solución madre 1.00×10⁻³ M',
      inputs: { ...battery.inputs }, steps: battery.steps, createdAt: nowIso,
    },
    {
      id: newId(), projectId, order: 2, kind: 'regression',
      title: 'Regresión lineal por mínimos cuadrados (curva de calibración KMnO4)',
      inputs: { calibrationId: calibration.id, x: calibration.rows.map((r) => r.x), y: TP2_ABS }, steps: reg.steps, createdAt: nowIso,
    },
  ];

  const spectrum: Dataset = {
    id: newId(), projectId: project.id, kind: 'spectrum', name: 'Barrido espectral KMnO4 (TP2)',
    xLabel: 'Longitud de onda', xUnit: 'nm', yLabel: 'Absorbancia', yUnit: '',
    rows: TP2_SCAN.map((p) => ({ x: p.x, y: p.y })), meta: {}, updatedAt: nowIso,
  };

  return { project, annexEntries, calibration, spectrum };
}

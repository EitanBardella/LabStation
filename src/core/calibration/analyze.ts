/**
 * Análisis completo de una calibración guardada: regresión + diagnósticos + muestras.
 * Punto de entrada único para la UI y el informe (los resultados no se persisten).
 */
import { CalcInputError, type CalcStep, type Warning } from '../types';
import type { Calibration } from '../model';
import { linearRegression, type CalibrationLevel, type Regression } from './regression';
import { interpolateSample, type Interpolation } from './interpolation';
import { diagnoseCalibration, type CalibrationDiagnostics } from './diagnostics';
import { confidenceBand, type ConfidenceBand } from './bands';

export function calibrationToLevels(cal: Pick<Calibration, 'rows'>): CalibrationLevel[] {
  return cal.rows
    .filter((r) => r.x !== null && Number.isFinite(r.x))
    .map((r) => ({ x: r.x as number, ys: r.ys.map((v) => (v === null ? NaN : v)) }))
    .filter((l) => l.ys.some((v) => Number.isFinite(v)));
}

export interface CalibrationAnalysis {
  regression: Regression;
  regressionSteps: CalcStep[];
  diagnostics: CalibrationDiagnostics;
  samples: { sampleId: string; interpolation: Interpolation; steps: CalcStep[]; warnings: Warning[] }[];
  band: ConfidenceBand;
  warnings: Warning[];
}

export type AnalysisResult = { ok: true; analysis: CalibrationAnalysis } | { ok: false; error: string };

export function analyzeCalibration(cal: Calibration): AnalysisResult {
  try {
    const levels = calibrationToLevels(cal);
    const units = { xUnit: cal.xUnit, yUnit: cal.yUnit };
    const reg = linearRegression(levels, { lodMode: cal.lodMode, ...units });
    const diagnostics = diagnoseCalibration(reg.value, cal.xUnit);
    const samples = cal.samples
      .filter((s) => s.replicates.some((v) => v !== null && Number.isFinite(v)))
      .map((s) => {
        const r = interpolateSample(
          reg.value,
          { name: s.name, replicates: s.replicates.filter((v): v is number => v !== null), dilutionFactor: s.dilutionFactor },
          units,
        );
        return { sampleId: s.id, interpolation: r.value, steps: r.steps, warnings: r.warnings };
      });
    const xs = [...reg.value.x, ...samples.map((s) => s.interpolation.x0)];
    const band = confidenceBand(reg.value, 100, [Math.min(0, ...xs), Math.max(...xs)]);
    const warnings = [...diagnostics.warnings, ...samples.flatMap((s) => s.warnings)];
    return { ok: true, analysis: { regression: reg.value, regressionSteps: reg.steps, diagnostics, samples, band, warnings } };
  } catch (e) {
    if (e instanceof CalcInputError) return { ok: false, error: e.message };
    throw e;
  }
}

import { describe, expect, it } from 'vitest';
import { selectAnnexEntries, regressionKey } from '../report/annexSelection';
import { analyzeCalibration } from '../calibration/analyze';
import { buildTP2 } from '../../example/tp2';
import type { AnnexEntry } from '../model';

function tp2WithResend() {
  const tp2 = buildTP2(() => `id-${Math.random()}`);
  const r = analyzeCalibration(tp2.calibration);
  if (!r.ok) throw new Error(r.error);
  const reg = r.analysis.regression;
  // Lo mismo que hace "Enviar al informe" desde Calibración
  const resent: AnnexEntry = {
    id: 'resent', projectId: tp2.project.id, order: 3, kind: 'regression',
    title: `Regresión lineal: ${tp2.calibration.name}`,
    inputs: { calibrationId: tp2.calibration.id, x: reg.x, y: reg.y },
    steps: r.analysis.regressionSteps, createdAt: '',
  };
  return { tp2, r: r.analysis, entries: [...tp2.annexEntries, resent] };
}

describe('Selección del Anexo (sin duplicar la regresión)', () => {
  it('la entrada del ejemplo TP2 está vinculada a su curva', () => {
    const tp2 = buildTP2(() => 'x');
    const reg = tp2.annexEntries.find((e) => e.kind === 'regression')!;
    expect(regressionKey(reg)).toBe(`id:${tp2.calibration.id}`);
  });

  it('ejemplo TP2 + reenvío desde Calibración → una sola regresión (la más reciente)', () => {
    const { tp2, r, entries } = tp2WithResend();
    const out = selectAnnexEntries({ entries, fullStats: true, calibration: { cal: tp2.calibration, x: r.regression.x, y: r.regression.y, steps: r.regressionSteps } });
    const regs = out.filter((e) => e.kind === 'regression');
    expect(regs).toHaveLength(1);
    expect(regs[0]!.id).toBe('resent');
    expect(out.map((e) => e.kind)).toEqual(['dilution-battery', 'regression']);
  });

  it('entradas viejas sin calibrationId se reconocen por sus datos', () => {
    const { tp2, r, entries } = tp2WithResend();
    const legacy = entries.map((e) => (e.kind === 'regression' ? { ...e, inputs: { x: e.inputs.x, y: e.inputs.y } } : e));
    const out = selectAnnexEntries({ entries: legacy, fullStats: true, calibration: { cal: tp2.calibration, x: r.regression.x, y: r.regression.y, steps: r.regressionSteps } });
    expect(out.filter((e) => e.kind === 'regression')).toHaveLength(1);
  });

  it('sin desarrollo completo no hay pasos de regresión, pero sí los cálculos de mesada', () => {
    const { entries } = tp2WithResend();
    const out = selectAnnexEntries({ entries, fullStats: false });
    expect(out.map((e) => e.kind)).toEqual(['dilution-battery']);
  });

  it('con desarrollo completo y una curva nunca enviada, se agrega una vez', () => {
    const { tp2, r } = tp2WithResend();
    const out = selectAnnexEntries({ entries: [tp2.annexEntries[0]!], fullStats: true, calibration: { cal: tp2.calibration, x: r.regression.x, y: r.regression.y, steps: r.regressionSteps } });
    expect(out.filter((e) => e.kind === 'regression')).toHaveLength(1);
    expect(out.at(-1)!.title).toContain(tp2.calibration.name);
  });
});

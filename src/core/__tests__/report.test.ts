import { describe, expect, it } from 'vitest';
import { resolveReportOptions } from '../report/options';
import { buildReportData } from '../report/reportData';
import { annexToText, stepToText } from '../report/annex';
import { analyzeCalibration } from '../calibration/analyze';
import { dilutionBattery } from '../solutions/dilution';
import { emptyHeader, emptySections, type Calibration, type Project } from '../model';
import { fmt } from '../format';

const project: Project = {
  id: 'p1', createdAt: '', updatedAt: '', lastBackupAt: null,
  header: { ...emptyHeader(), numero_tp: '2', titulo_tp: 'Espectroscopía UV-Vis KMnO4', integrantes: [{ nombre: 'Ana', lu: '123' }, { nombre: '', lu: '' }] },
  sections: emptySections(),
};

const cal: Calibration = {
  id: 'c1', projectId: 'p1', name: 'Curva KMnO4', xLabel: 'Concentración', xUnit: 'mol/L', yLabel: 'Absorbancia', yUnit: '',
  replicateColumns: ['Abs'],
  rows: [5.0e-5, 1.0e-4, 1.5e-4, 2.0e-4, 2.5e-4].map((x, i) => ({ x, ys: [[0.212, 0.437, 0.627, 0.816, 0.891][i]!] })),
  lodMode: 'syx',
  samples: [],
};

describe('Datos del informe', () => {
  it('encabezado, integrantes y anexo', () => {
    const b = dilutionBattery({ stockConc: 1e-3, unit: 'mol/L', finalV_mL: 100, aliquots_mL: [5] });
    const d = buildReportData(project, [
      { id: 'a', projectId: 'p1', order: 1, kind: 'dilution-battery', title: 'Batería', inputs: {}, steps: b.steps, createdAt: '' },
    ]);
    expect(d.integrantes).toBe('Ana; LU: 123');
    expect(d.integrantes_lista).toEqual([{ nombre: 'Ana', lu: '123' }]);
    expect(d.anexo_calculos).toBe(`1. Batería\n${stepToText(b.steps[0]!)}`);
    expect(d.hay_calibracion).toBe(false);
    expect(d.tabla_calibracion).toEqual([]);
  });

  it('sin réplicas: s y RSD como "—" y advertencias solo con desarrollo completo', () => {
    const r = analyzeCalibration(cal);
    if (!r.ok) throw new Error(r.error);
    const d = buildReportData(project, [], { cal, analysis: r.analysis });
    expect(d.tabla_calibracion).toHaveLength(5);
    expect(d.hay_replicas).toBe(false);
    expect(d.tabla_calibracion[0]).toMatchObject({ nivel: '1', x: fmt(5e-5), media: '0.2120', s: '—', rsd: '—' });
    expect(d.ecuacion).toBe('y = 3474 x + 0.07550');
    expect(d.ecuacion_latex).toBe('y = 3474\\,x + 0.07550');
    expect(d.r2).toBe('0.976047');
    expect(d.advertencias).toBe('');
    expect(d.parametros).toEqual([]);
    const full = buildReportData(project, [], { cal, analysis: r.analysis }, undefined, resolveReportOptions({ fullStats: true }));
    expect(full.advertencias).toContain('LOQ');
    expect(full.parametros.map((p) => p.nombre)).toContain('Límite de detección');
  });

  it('con réplicas en algún nivel: "no aplica" donde hay una sola', () => {
    const withReps = { ...cal, replicateColumns: ['A1', 'A2'], rows: cal.rows.map((row, i) => ({ ...row, ys: i === 0 ? [row.ys[0]!, null] : [row.ys[0]!, row.ys[0]! + 0.002] })) };
    const r = analyzeCalibration(withReps);
    if (!r.ok) throw new Error(r.error);
    const d = buildReportData(project, [], { cal: withReps, analysis: r.analysis });
    expect(d.hay_replicas).toBe(true);
    expect(d.tabla_calibracion[0]).toMatchObject({ s: 'no aplica', rsd: 'no aplica' });
    expect(d.tabla_calibracion[1]!.s).not.toBe('—');
  });

  it('annexToText ordena por "order"', () => {
    const t = annexToText([
      { id: 'b', projectId: 'p', order: 2, kind: 'k', title: 'B', inputs: {}, steps: [], createdAt: '' },
      { id: 'a', projectId: 'p', order: 1, kind: 'k', title: 'A', inputs: {}, steps: [], createdAt: '' },
    ]);
    expect(t.startsWith('1. A')).toBe(true);
  });
});

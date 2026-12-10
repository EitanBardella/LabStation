/**
 * Categoría 1 de la mesada: soluciones y valoraciones (herramientas de la Fase 1, misma lógica).
 */
import { useState } from 'react';
import { Button, Field, Notice, NumberField, Tabs, TextField, EmptyState } from '../../../components/ui';
import { Readout } from '../../../components/Readout';
import { StepBlock } from '../../../components/StepBlock';
import { UnitEquivalences } from '../../../components/UnitEquivalences';
import { MathTex } from '../../../components/MathTex';
import { repo } from '../../../db/repo';
import { useApp } from '../../../state/AppState';
import type { CalcResult } from '../../../core/types';
import { fmt } from '../../../core/format';
import {
  solveMolality, solveMolarity, solveNormality, solvePercentVV, solvePercentWV, solvePercentWW, solvePpm,
  type SolveOut,
} from '../../../core/solutions/concentration';
import { concentratedReagent } from '../../../core/solutions/concentratedReagent';
import { cascadeDilution, dilution, dilutionBattery, dilutionBatteryFromTargets } from '../../../core/solutions/dilution';
import { primaryStandardMass, standardizationSeries } from '../../../core/solutions/standardization';
import { ToolLayout as Layout, parseList, useCalc } from '../shared';

const ResultBadge = ({ label, value, unit }: { label: string; value: number; unit: string }) => <Readout label={label} value={value} unit={unit} />;

// ───────────────────────────── Soluciones ─────────────────────────────

type SolKind = 'M' | 'N' | 'molal' | 'pv' | 'pp' | 'vv' | 'ppm';

interface FieldDef { key: string; label: string; unit: string; fixed?: boolean }

const SOL_DEFS: Record<SolKind, { title: string; formula: string; fields: FieldDef[] }> = {
  M: { title: 'Molaridad', formula: 'M = m / (Mr · V)', fields: [
    { key: 'M', label: 'Molaridad', unit: 'mol/L' }, { key: 'mass_g', label: 'Masa de soluto', unit: 'g' },
    { key: 'V_mL', label: 'Volumen de solución', unit: 'mL' }, { key: 'Mr', label: 'Masa molar (Mr)', unit: 'g/mol', fixed: true }] },
  N: { title: 'Normalidad', formula: 'N = θ · m / (Mr · V)', fields: [
    { key: 'N', label: 'Normalidad', unit: 'eq/L' }, { key: 'mass_g', label: 'Masa de soluto', unit: 'g' },
    { key: 'V_mL', label: 'Volumen de solución', unit: 'mL' }, { key: 'Mr', label: 'Masa molar (Mr)', unit: 'g/mol', fixed: true },
    { key: 'theta', label: 'Factor de equivalencia θ', unit: 'eq/mol', fixed: true }] },
  molal: { title: 'Molalidad', formula: 'b = m_soluto / (Mr · m_solvente)', fields: [
    { key: 'molality', label: 'Molalidad', unit: 'mol/kg' }, { key: 'mass_g', label: 'Masa de soluto', unit: 'g' },
    { key: 'solvent_g', label: 'Masa de solvente', unit: 'g' }, { key: 'Mr', label: 'Masa molar (Mr)', unit: 'g/mol', fixed: true }] },
  pv: { title: '% p/v', formula: '%p/v = 100 · m / V', fields: [
    { key: 'pct', label: '% p/v', unit: 'g/100 mL' }, { key: 'mass_g', label: 'Masa de soluto', unit: 'g' }, { key: 'V_mL', label: 'Volumen de solución', unit: 'mL' }] },
  pp: { title: '% p/p', formula: '%p/p = 100 · m_soluto / m_solución', fields: [
    { key: 'pct', label: '% p/p', unit: 'g/100 g' }, { key: 'mass_g', label: 'Masa de soluto', unit: 'g' }, { key: 'solution_g', label: 'Masa de solución', unit: 'g' }] },
  vv: { title: '% v/v', formula: '%v/v = 100 · V_soluto / V_solución', fields: [
    { key: 'pct', label: '% v/v', unit: 'mL/100 mL' }, { key: 'soluteV_mL', label: 'Volumen de soluto', unit: 'mL' }, { key: 'V_mL', label: 'Volumen de solución', unit: 'mL' }] },
  ppm: { title: 'ppm', formula: 'ppm = m_soluto(mg) / V(L)  ó  / m(kg)', fields: [
    { key: 'ppm', label: 'Concentración', unit: 'ppm' }, { key: 'solute_mg', label: 'Masa de soluto', unit: 'mg' }, { key: 'amount', label: 'Cantidad de solución', unit: 'L / kg' }] },
};

/** Fórmula de cada tipo de concentración, escrita en LaTeX para mostrarla destacada. */
const SOL_TEX: Record<SolKind, string> = {
  M: String.raw`M = \frac{m}{M_r \cdot V}`,
  N: String.raw`N = \frac{\theta \cdot m}{M_r \cdot V}`,
  molal: String.raw`b = \frac{m_{\text{soluto}}}{M_r \cdot m_{\text{solvente}}}`,
  pv: String.raw`\%\,p/v = \frac{100 \cdot m}{V}`,
  pp: String.raw`\%\,p/p = \frac{100 \cdot m_{\text{soluto}}}{m_{\text{solución}}}`,
  vv: String.raw`\%\,v/v = \frac{100 \cdot V_{\text{soluto}}}{V_{\text{solución}}}`,
  ppm: String.raw`\text{ppm} = \frac{m_{\text{soluto}}\ (\text{mg})}{V\ (\text{L})} \quad\text{ó}\quad \frac{m_{\text{soluto}}\ (\text{mg})}{m\ (\text{kg})}`,
};

export function SolutionsTool() {
  const [kind, setKind] = useState<SolKind>('M');
  const [vals, setVals] = useState<Record<string, number | undefined>>({});
  const [ppmBasis, setPpmBasis] = useState<'mg/L' | 'mg/kg'>('mg/L');
  const def = SOL_DEFS[kind];
  const v = (k: string) => vals[k];

  const filled = def.fields.filter((f) => !f.fixed && v(f.key) !== undefined).length;
  const { result, error } = useCalc<CalcResult<SolveOut, object> | null>(() => {
    if (filled < 2) return null;
    switch (kind) {
      case 'M': return solveMolarity({ M: v('M'), mass_g: v('mass_g'), V_mL: v('V_mL'), Mr: v('Mr') ?? NaN });
      case 'N': return solveNormality({ N: v('N'), mass_g: v('mass_g'), V_mL: v('V_mL'), Mr: v('Mr') ?? NaN, theta: v('theta') ?? NaN });
      case 'molal': return solveMolality({ molality: v('molality'), mass_g: v('mass_g'), solvent_g: v('solvent_g'), Mr: v('Mr') ?? NaN });
      case 'pv': return solvePercentWV({ pct: v('pct'), mass_g: v('mass_g'), V_mL: v('V_mL') });
      case 'pp': return solvePercentWW({ pct: v('pct'), mass_g: v('mass_g'), solution_g: v('solution_g') });
      case 'vv': return solvePercentVV({ pct: v('pct'), soluteV_mL: v('soluteV_mL'), V_mL: v('V_mL') });
      case 'ppm': return solvePpm({ ppm: v('ppm'), solute_mg: v('solute_mg'), amount: v('amount'), basis: ppmBasis });
    }
  }, [kind, vals, ppmBasis, filled]);

  const unknownKey = result?.value.unknown;
  const unknownDef = def.fields.find((f) => f.key === unknownKey);
  const unit = (f: FieldDef) => (kind === 'ppm' && f.key === 'amount' ? (ppmBasis === 'mg/L' ? 'L' : 'kg') : kind === 'ppm' && f.key === 'ppm' ? ppmBasis : f.unit);

  return (
    <Layout
      title="Preparación de soluciones"
      subtitle="Completá los datos conocidos y dejá vacío el que querés calcular."
      form={
        <div className="flex flex-col gap-4">
          <Field label="Tipo de concentración">
            {(id) => (
              <select id={id} className="input" value={kind} onChange={(e) => { setKind(e.target.value as SolKind); setVals({}); }}>
                {(Object.keys(SOL_DEFS) as SolKind[]).map((k) => <option key={k} value={k}>{SOL_DEFS[k].title}</option>)}
              </select>
            )}
          </Field>
          <div className="rounded-md border-l-[3px] border-kmno bg-paper-2 px-4 py-3 text-[19px]" aria-label={`Fórmula: ${def.formula}`}>
            <MathTex tex={SOL_TEX[kind]} fallback={def.formula} />
          </div>
          {kind === 'ppm' && (
            <Field label="Base">
              {(id) => (
                <select id={id} className="input" value={ppmBasis} onChange={(e) => setPpmBasis(e.target.value as 'mg/L' | 'mg/kg')}>
                  <option value="mg/L">mg/L (solución acuosa diluida)</option>
                  <option value="mg/kg">mg/kg (base masa)</option>
                </select>
              )}
            </Field>
          )}
          {def.fields.map((f) => (
            <NumberField
              key={`${kind}-${f.key}`}
              label={f.label}
              unit={unit(f)}
              value={f.key === unknownKey ? undefined : v(f.key)}
              placeholder={f.fixed ? 'requerido' : f.key === unknownKey ? `= ${fmt(result!.value.values[f.key]!, { sig: 5 })}` : 'vacío = incógnita'}
              highlight={f.key === unknownKey}
              onChange={(n) => setVals((s) => ({ ...s, [f.key]: n }))}
            />
          ))}
        </div>
      }
      readout={result && unknownDef ? <ResultBadge label={unknownDef.label} value={result.value.values[unknownDef.key]!} unit={unit(unknownDef)} /> : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result && unknownDef ? (
            <>
              {(kind === 'M' || kind === 'pv' || (kind === 'ppm' && ppmBasis === 'mg/L')) && (
                <UnitEquivalences
                  value={result.value.values[kind === 'M' ? 'M' : kind === 'pv' ? 'pct' : 'ppm']}
                  unit={kind === 'M' ? 'mol/L' : kind === 'pv' ? '% m/V' : 'mg/L'}
                  Mr={kind === 'M' ? v('Mr') : undefined}
                />
              )}
              <StepBlock title={`${def.title}: cálculo de ${unknownDef.label.toLowerCase()}`} kind={`solution-${kind}`} inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState>Completá los datos conocidos y dejá vacío el que querés calcular: la lectura y el desarrollo aparecen acá.</EmptyState>
      }
    />
  );
}

// ───────────────────────── Reactivo concentrado ─────────────────────────

export function ConcentratedTool() {
  const [purity, setPurity] = useState<number | undefined>();
  const [rho, setRho] = useState<number | undefined>();
  const [Mr, setMr] = useState<number | undefined>();
  const [target, setTarget] = useState<number | undefined>();
  const [unit, setUnit] = useState<'M' | 'N'>('M');
  const [theta, setTheta] = useState<number | undefined>();
  const [V, setV] = useState<number | undefined>();
  const ready = [purity, rho, Mr, target, V].every((x) => x !== undefined) && (unit === 'M' || theta !== undefined);
  const { result, error } = useCalc(() => ready
    ? concentratedReagent({ purityPct: purity!, density_g_mL: rho!, Mr: Mr!, targetConc: target!, targetUnit: unit, theta, targetV_mL: V! })
    : null, [purity, rho, Mr, target, unit, theta, V, ready]);
  return (
    <Layout
      title="Desde reactivo líquido concentrado"
      subtitle="Ej.: HCl, H₂SO₄, HNO₃ comerciales (pureza % p/p y densidad de la etiqueta)."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Pureza" unit="% p/p" value={purity} onChange={setPurity} />
          <NumberField label="Densidad" unit="g/mL" value={rho} onChange={setRho} />
          <NumberField label="Masa molar (Mr)" unit="g/mol" value={Mr} onChange={setMr} />
          <div className="grid grid-cols-[1fr_6rem] items-end gap-2">
            <NumberField label="Concentración objetivo" value={target} onChange={setTarget} />
            <select aria-label="Unidad objetivo" className="input" value={unit} onChange={(e) => setUnit(e.target.value as 'M' | 'N')}>
              <option value="M">mol/L</option>
              <option value="N">eq/L</option>
            </select>
          </div>
          {unit === 'N' && <NumberField label="Factor de equivalencia θ" unit="eq/mol" value={theta} onChange={setTheta} />}
          <NumberField label="Volumen final a preparar" unit="mL" value={V} onChange={setV} />
        </div>
      }
      readout={result ? <>
        <ResultBadge label="Volumen a medir" value={result.value.volumeToMeasure_mL} unit="mL" />
        <ResultBadge label="Concentración del reactivo" value={result.value.stockM} unit="mol/L" />
      </> : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result ? (
            <>
              <StepBlock title="Preparación desde reactivo concentrado" kind="concentrated-reagent" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState>Faltan datos: completá la pureza, la densidad y la masa molar del reactivo, y la concentración y el volumen de la solución a preparar.</EmptyState>
      }
    />
  );
}

// ──────────────────────────── Dilución simple ────────────────────────────

export function DilutionTool() {
  const [C1, setC1] = useState<number | undefined>();
  const [V1, setV1] = useState<number | undefined>();
  const [C2, setC2] = useState<number | undefined>();
  const [V2, setV2] = useState<number | undefined>();
  const [unit, setUnit] = useState('mol/L');
  const filled = [C1, V1, C2, V2].filter((x) => x !== undefined).length;
  const { result, error } = useCalc(() => (filled === 3 || filled === 4 ? dilution({ C1, V1_mL: V1, C2, V2_mL: V2, unit }) : null), [C1, V1, C2, V2, unit, filled]);
  const u = result?.value.unknown;
  const labels = { C1: 'C₁', V1_mL: 'V₁', C2: 'C₂', V2_mL: 'V₂' } as const;
  return (
    <Layout
      title="Dilución simple"
      subtitle="C₁ · V₁ = C₂ · V₂ — dejá vacía la incógnita."
      form={
        <div className="flex flex-col gap-4">
          <TextField label="Unidad de concentración" value={unit} onChange={setUnit} hint="Solo para mostrar (mol/L, mg/L, % …)" />
          <NumberField label="C₁ (concentrada)" unit={unit} value={u === 'C1' ? undefined : C1} onChange={setC1} highlight={u === 'C1'} />
          <NumberField label="V₁ (alícuota)" unit="mL" value={u === 'V1_mL' ? undefined : V1} onChange={setV1} highlight={u === 'V1_mL'} />
          <NumberField label="C₂ (diluida)" unit={unit} value={u === 'C2' ? undefined : C2} onChange={setC2} highlight={u === 'C2'} />
          <NumberField label="V₂ (volumen final)" unit="mL" value={u === 'V2_mL' ? undefined : V2} onChange={setV2} highlight={u === 'V2_mL'} />
        </div>
      }
      readout={result ? <ResultBadge label={labels[result.value.unknown]} value={result.value[result.value.unknown]} unit={result.value.unknown.endsWith('mL') ? 'mL' : unit} /> : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result ? (
            <>
              {(result.value.unknown === 'C1' || result.value.unknown === 'C2') && (
                <UnitEquivalences value={result.value[result.value.unknown]} unit={unit} />
              )}
              <StepBlock title={`Dilución: cálculo de ${labels[result.value.unknown]}`} kind="dilution" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState>Ingresá tres de las cuatro magnitudes; la que quede vacía es la incógnita.</EmptyState>
      }
    />
  );
}

// ──────────────────────────── Batería de patrones ────────────────────────────

export function BatteryTool() {
  const { project, setView, setCalibrationFocus, notify } = useApp();
  const [mode, setMode] = useState<'aliquots' | 'targets'>('aliquots');
  const [stock, setStock] = useState<number | undefined>();
  const [unit, setUnit] = useState('mol/L');
  const [Vf, setVf] = useState<number | undefined>();
  const [list, setList] = useState('');
  const values = parseList(list);
  const { result, error } = useCalc(() => {
    if (stock === undefined || Vf === undefined || values.length === 0) return null;
    return mode === 'aliquots'
      ? dilutionBattery({ stockConc: stock, unit, finalV_mL: Vf, aliquots_mL: values })
      : dilutionBatteryFromTargets({ stockConc: stock, unit, finalV_mL: Vf, targets: values });
  }, [mode, stock, unit, Vf, list]);
  return (
    <Layout
      title="Batería de patrones desde una solución madre"
      subtitle="Cada matraz aforado se prepara directamente desde el patrón."
      form={
        <div className="flex flex-col gap-4">
          <Tabs size="sm" value={mode} onChange={setMode} tabs={[{ id: 'aliquots', label: 'Alícuotas → C' }, { id: 'targets', label: 'C objetivo → alícuotas' }]} />
          <div className="grid grid-cols-[1fr_7rem] items-end gap-2">
            <NumberField label="Concentración del patrón" value={stock} onChange={setStock} />
            <input aria-label="Unidad" className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <NumberField label="Volumen de los matraces" unit="mL" value={Vf} onChange={setVf} />
          <Field label={mode === 'aliquots' ? 'Alícuotas (mL)' : `Concentraciones objetivo (${unit})`} hint="Separadas por ; o espacios. La coma es decimal.">
            {(id) => <textarea id={id} rows={3} className="input num" value={list} onChange={(e) => setList(e.target.value)}
              placeholder={mode === 'aliquots' ? '5; 10; 15; 20; 25' : '5e-5; 1e-4; 1,5e-4'} />}
          </Field>
        </div>
      }
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result ? (
            <>
              <div className="card overflow-x-auto">
                <table className="w-full text-[15px]">
                  <thead className="border-b border-rule bg-paper-2/60 text-left">
                    <tr>
                      <th className="px-4 py-2 text-[13px] font-medium text-ink-soft">Matraz</th>
                      <th className="px-4 py-2 text-[13px] font-medium text-ink-soft text-right">Alícuota (mL)</th>
                      <th className="px-4 py-2 text-[13px] font-medium text-ink-soft text-right">V final (mL)</th>
                      <th className="px-4 py-2 text-[13px] font-medium text-ink-soft text-right">C ({unit})</th>
                      <th className="px-4 py-2 text-[13px] font-medium text-ink-soft text-right">FD</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {result.value.map((m) => (
                      <tr key={m.index} className="border-b border-rule/60 last:border-0">
                        <td className="px-4 py-1.5 font-sans">{m.index}</td>
                        <td className="px-4 py-1.5 text-right">{fmt(m.aliquot_mL)}</td>
                        <td className="px-4 py-1.5 text-right">{fmt(m.finalV_mL)}</td>
                        <td className="px-4 py-1.5 text-right font-medium text-kmno">{fmt(m.conc)}</td>
                        <td className="px-4 py-1.5 text-right">{fmt(m.dilutionFactor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-rule bg-card px-4 py-3">
                <p className="min-w-[16rem] flex-1 text-[15px] text-ink-soft">
                  Usá estas {result.value.length} concentraciones como eje X de una curva nueva; después cargás la señal medida de cada patrón.
                </p>
                <Button
                  disabled={!project}
                  title={project ? undefined : 'Creá o abrí un TP primero'}
                  onClick={async () => {
                    if (!project) return;
                    const cal = await repo.createCalibration(project.id, {
                      name: `Curva desde batería (${result.value.length} patrones)`,
                      xUnit: unit,
                      rows: result.value.map((m) => ({ x: m.conc, ys: [null] })),
                    });
                    setCalibrationFocus(cal.id);
                    setView('calibration');
                    notify('Curva creada con las concentraciones de la batería: cargá la señal de cada patrón.');
                  }}
                >
                  Usar en Calibración
                </Button>
              </div>
              <StepBlock title={`Batería de ${result.value.length} patrones desde solución madre ${fmt(stock!)} ${unit}`} kind="dilution-battery" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState onExample={() => { setMode('aliquots'); setStock(1e-3); setUnit('mol/L'); setVf(100); setList('5; 10; 15; 20; 25'); }} exampleLabel="Cargar batería del TP2">
            Indicá la concentración del patrón, el volumen de los matraces y las alícuotas. Ejemplo del TP2: patrón 1,00×10⁻³ mol/L, matraces de 100,00 mL, alícuotas 5; 10; 15; 20; 25 mL.
          </EmptyState>
      }
    />
  );
}

// ──────────────────────────── Cascada ────────────────────────────

export function CascadeTool() {
  const [stock, setStock] = useState<number | undefined>();
  const [unit, setUnit] = useState('mg/L');
  const [stages, setStages] = useState<{ a?: number; v?: number }[]>([{}, {}, {}]);
  const valid = stages.filter((s): s is { a: number; v: number } => s.a !== undefined && s.v !== undefined);
  const { result, error } = useCalc(() => (stock !== undefined && valid.length > 0
    ? cascadeDilution({ stockConc: stock, unit, stages: valid.map((s) => ({ aliquot_mL: s.a, finalV_mL: s.v })) })
    : null), [stock, unit, stages]);
  return (
    <Layout
      title="Diluciones seriadas en cascada"
      subtitle="Cada etapa toma una alícuota de la solución anterior."
      form={
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_7rem] items-end gap-2">
            <NumberField label="Concentración inicial" value={stock} onChange={setStock} />
            <input aria-label="Unidad" className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          {stages.map((s, i) => (
            <div key={i} className="grid grid-cols-[3rem_1fr_1fr] items-end gap-2">
              <span className="pb-3 text-[13px] text-ink-soft">Etapa {i + 1}</span>
              <NumberField label="Alícuota (mL)" value={s.a} onChange={(a) => setStages((st) => st.map((x, j) => (j === i ? { ...x, a } : x)))} />
              <NumberField label="V final (mL)" value={s.v} onChange={(v) => setStages((st) => st.map((x, j) => (j === i ? { ...x, v } : x)))} />
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={() => setStages((s) => [...s, {}])}>Agregar etapa</Button>
            {stages.length > 1 && <Button variant="ghost" onClick={() => setStages((s) => s.slice(0, -1))}>Quitar la última</Button>}
          </div>
        </div>
      }
      readout={result ? <>
        {result.value.slice(-1).map((m) => <ResultBadge key={m.index} label={`Concentración final (etapa ${m.index})`} value={m.conc} unit={unit} />)}
        {result.value.slice(-1).map((m) => <ResultBadge key={`fd${m.index}`} label="Factor de dilución acumulado" value={m.dilutionFactor} unit="" />)}
      </> : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result ? (
            <>
              <StepBlock title={`Diluciones en cascada (${result.value.length} etapas)`} kind="dilution-cascade" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState>Completá la concentración inicial y al menos una etapa (alícuota y volumen final).</EmptyState>
      }
    />
  );
}

// ──────────────────────────── Estandarización ────────────────────────────

export function StandardizationTool() {
  const [Mr, setMr] = useState<number | undefined>();
  const [theta, setTheta] = useState<number | undefined>();
  const [purity, setPurity] = useState<number | undefined>(100);
  const [N0, setN0] = useState<number | undefined>();
  const [Vexp, setVexp] = useState<number | undefined>();
  const [trials, setTrials] = useState<{ m?: number; v?: number }[]>([{}]);

  const massCalc = useCalc(() => (Mr !== undefined && theta !== undefined && N0 !== undefined && Vexp !== undefined
    ? primaryStandardMass({ Mr, theta, purityPct: purity, N_nominal: N0, V_expected_mL: Vexp })
    : null), [Mr, theta, purity, N0, Vexp]);
  const validTrials = trials.filter((t): t is { m: number; v: number } => t.m !== undefined && t.v !== undefined);
  const seriesCalc = useCalc(() => (Mr !== undefined && theta !== undefined && validTrials.length > 0
    ? standardizationSeries({ Mr, theta, purityPct: purity, N_nominal: N0, trials: validTrials.map((t) => ({ mass_g: t.m, V_spent_mL: t.v })) })
    : null), [Mr, theta, purity, N0, trials]);
  const s = seriesCalc.result?.value;

  return (
    <Layout
      title="Estandarización por valoración"
      subtitle="Patrón primario (ej. Na₂CO₃, θ = 2, para HCl)."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Mr del patrón primario" unit="g/mol" value={Mr} onChange={setMr} />
          <NumberField label="Factor de equivalencia θ" unit="eq/mol" value={theta} onChange={setTheta} />
          <NumberField label="Pureza del patrón" unit="%" value={purity} onChange={setPurity} />
          <hr className="border-rule" />
          <p className="text-[15px] font-semibold text-ink">Masa de patrón a pesar</p>
          <NumberField label="Normalidad nominal del titulante" unit="eq/L" value={N0} onChange={setN0} />
          <NumberField label="Volumen de titulante a gastar" unit="mL" value={Vexp} onChange={setVexp} />
          <hr className="border-rule" />
          <p className="text-[15px] font-semibold text-ink">Valoraciones realizadas</p>
          {trials.map((t, i) => (
            <div key={i} className="grid grid-cols-[1.5rem_1fr_1fr] items-end gap-2">
              <span className="num pb-3 text-[13px] text-ink-soft">{i + 1}</span>
              <NumberField label="Masa pesada (g)" value={t.m} onChange={(m) => setTrials((st) => st.map((x, j) => (j === i ? { ...x, m } : x)))} />
              <NumberField label="V gastado (mL)" value={t.v} onChange={(v) => setTrials((st) => st.map((x, j) => (j === i ? { ...x, v } : x)))} />
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={() => setTrials((s) => [...s, {}])}>Agregar valoración</Button>
            {trials.length > 1 && <Button variant="ghost" onClick={() => setTrials((s) => s.slice(0, -1))}>Quitar la última</Button>}
          </div>
        </div>
      }
      readout={massCalc.result || s ? <>
        {massCalc.result && <ResultBadge label="Masa de patrón a pesar" value={massCalc.result.value} unit="g" />}
        {s && <ResultBadge label={validTrials.length > 1 ? 'Normalidad real (media)' : 'Normalidad real'} value={s.stats.mean} unit="eq/L" />}
        {s?.factor !== undefined && <ResultBadge label="Factor de corrección f" value={s.factor} unit="" />}
      </> : undefined}
      result={
        <>
          {massCalc.error && <Notice tone="bad">{massCalc.error}</Notice>}
          {massCalc.result && (
            <>
              <StepBlock title="Masa de patrón primario para la estandarización" kind="standard-mass" inputs={{ ...massCalc.result.inputs }} steps={massCalc.result.steps} warnings={massCalc.result.warnings} defaultOpen={false} />
            </>
          )}
          {seriesCalc.error && <Notice tone="bad">{seriesCalc.error}</Notice>}
          {s && seriesCalc.result && (
            <>
              {validTrials.length > 1 && (
                <p className="text-[15px] text-ink-soft">
                  n = {s.stats.n} · s = <span className="num">{typeof s.stats.s === 'number' ? fmt(s.stats.s) : 'no aplica'}</span> ·
                  RSD = <span className="num">{typeof s.stats.rsd === 'number' ? `${fmt(s.stats.rsd, { sig: 3 })} %` : 'no aplica'}</span>
                </p>
              )}
              <StepBlock title="Estandarización: normalidad real del titulante" kind="standardization" inputs={{ ...seriesCalc.result.inputs }} steps={seriesCalc.result.steps} warnings={seriesCalc.result.warnings} />
            </>
          )}
          {!massCalc.result && !s && !massCalc.error && !seriesCalc.error && (
            <EmptyState onExample={() => { setMr(105.9888); setTheta(2); setPurity(100); setN0(0.1); setVexp(19.0); setTrials([{ m: 0.1013, v: 17.6 }]); }} exampleLabel="Cargar ejemplo Na₂CO₃ / HCl">
              Ingresá los datos del patrón primario. Ejemplo: Na₂CO₃ (Mr 105,9888; θ = 2) para HCl 0,1 N con 19,0 mL esperados → 0,1007 g; con 0,1013 g y 17,6 mL gastados → 0,1086 N.
            </EmptyState>
          )}
        </>
      }
    />
  );
}

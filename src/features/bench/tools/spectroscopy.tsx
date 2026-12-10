/**
 * Categoría 2 de la mesada: espectroscopía UV-Vis.
 */
import { useMemo, useState } from 'react';
import { EmptyState, Field, Notice, NumberField, Tabs } from '../../../components/ui';
import { Readout } from '../../../components/Readout';
import { StepBlock } from '../../../components/StepBlock';
import { UnitEquivalences } from '../../../components/UnitEquivalences';
import { DataTable } from '../../../components/DataTable';
import { fmt, fmtExact } from '../../../core/format';
import { absorbanceFromT, lambertBeer, spectralScan, transmittanceFromA, type ConcUnit } from '../../../core/instrumental/spectroscopy';
import { spectrumFigure } from '../../../plot/instrumentFigures';
import { TP2_SCAN } from '../../../example/tp2';
import { Chart, ToolLayout, emptyRows, useCalc, useProjectDataset, validPoints } from '../shared';


// ─────────────────────────── Lambert-Beer ───────────────────────────

export function LambertBeerTool() {
  const [A, setA] = useState<number | undefined>();
  const [eps, setEps] = useState<number | undefined>();
  const [b, setB] = useState<number | undefined>(1);
  const [c, setC] = useState<number | undefined>();
  const [cUnit, setCUnit] = useState<ConcUnit>('mol/L');
  const [Mr, setMr] = useState<number | undefined>();
  const filled = [A, eps, b, c].filter((v) => v !== undefined).length;
  const { result, error } = useCalc(
    () => (filled === 3 ? lambertBeer({ A, epsilon: eps, b, c, cUnit, Mr }) : null),
    [A, eps, b, c, cUnit, Mr, filled],
  );
  const u = result?.value.unknown;
  const names = { A: 'Absorbancia', epsilon: 'Absortividad molar ε', b: 'Paso óptico', c: 'Concentración' } as const;
  const units = { A: '', epsilon: 'L·mol⁻¹·cm⁻¹', b: 'cm', c: cUnit } as const;
  return (
    <ToolLayout
      title="Ley de Lambert-Beer"
      subtitle="A = ε · b · c. Completá tres datos y dejá vacía la incógnita."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Absorbancia A" value={u === 'A' ? undefined : A} onChange={setA} highlight={u === 'A'} />
          <NumberField label="Absortividad molar ε" unit="L·mol⁻¹·cm⁻¹" value={u === 'epsilon' ? undefined : eps} onChange={setEps} highlight={u === 'epsilon'} />
          <NumberField label="Paso óptico b" unit="cm" value={u === 'b' ? undefined : b} onChange={setB} highlight={u === 'b'} />
          <div className="grid grid-cols-[1fr_7rem] items-end gap-2">
            <NumberField label="Concentración c" value={u === 'c' ? undefined : c} onChange={setC} highlight={u === 'c'} />
            <select aria-label="Unidad de concentración" className="input" value={cUnit} onChange={(e) => setCUnit(e.target.value as ConcUnit)}>
              <option value="mol/L">mol/L</option>
              <option value="mg/L">mg/L</option>
            </select>
          </div>
          {cUnit === 'mg/L' && <NumberField label="Masa molar del analito" unit="g/mol" value={Mr} onChange={setMr} hint="Para pasar de mg/L a mol/L." />}
        </div>
      }
      readout={result && u ? (
        <Readout label={names[u]} value={u === 'c' ? result.value.c : result.value[u]} unit={units[u]} />
      ) : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result && u ? (
            <>
              {u === 'c' && <UnitEquivalences value={result.value.c} unit={cUnit} Mr={Mr} />}
              <StepBlock title={`Lambert-Beer: cálculo de ${names[u].toLowerCase()}`} kind="lambert-beer" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
            </>
          ) : <EmptyState>Ingresá tres de las cuatro magnitudes (A, ε, b, c).</EmptyState>
      }
    />
  );
}

// ─────────────────────────── A ↔ T ───────────────────────────

export function TransmittanceTool() {
  const [dir, setDir] = useState<'T2A' | 'A2T'>('T2A');
  const [pct, setPct] = useState<number | undefined>();
  const [A, setA] = useState<number | undefined>();
  const { result, error } = useCalc(() => {
    if (dir === 'T2A') return pct === undefined ? null : absorbanceFromT({ pctT: pct });
    return A === undefined ? null : transmittanceFromA(A);
  }, [dir, pct, A]);
  return (
    <ToolLayout
      title="Absorbancia y transmitancia"
      subtitle="A = −log₁₀ T   ·   %T = 100 · 10⁻ᴬ"
      form={
        <div className="flex flex-col gap-4">
          <Tabs size="sm" value={dir} onChange={setDir} tabs={[{ id: 'T2A', label: '%T → A' }, { id: 'A2T', label: 'A → %T' }]} />
          {dir === 'T2A'
            ? <NumberField label="Transmitancia" unit="%" value={pct} onChange={setPct} />
            : <NumberField label="Absorbancia" value={A} onChange={setA} />}
        </div>
      }
      readout={result ? (dir === 'T2A'
        ? <Readout label="Absorbancia" value={result.value.A} sig={5} />
        : <Readout label="Transmitancia" value={result.value.pctT} unit="%" />) : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result ? (
            <StepBlock title={dir === 'T2A' ? 'Absorbancia a partir de la transmitancia' : 'Transmitancia a partir de la absorbancia'}
              kind="absorbance-transmittance" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
          ) : <EmptyState>{dir === 'T2A' ? 'Ingresá el %T leído en el espectrofotómetro.' : 'Ingresá la absorbancia.'}</EmptyState>
      }
    />
  );
}

// ─────────────────────────── Barrido espectral ───────────────────────────

export function SpectralScanTool() {
  const { data, rows, setRows, update } = useProjectDataset('spectrum', () => ({
    name: 'Barrido espectral', xLabel: 'Longitud de onda', xUnit: 'nm', yLabel: 'Absorbancia', yUnit: '', rows: emptyRows(6), meta: {},
  }));
  const pts = validPoints(rows);
  const { result, error } = useCalc(() => (pts.length >= 3 ? spectralScan(pts) : null), [JSON.stringify(pts)]);
  const figure = useMemo(() => (result ? spectrumFigure(result.value) : null), [result]);
  const loadTP2 = () => update({ name: 'Barrido espectral KMnO4 (TP2)', rows: TP2_SCAN.map((p) => ({ ...p })) });
  return (
    <ToolLayout
      title="Barrido espectral"
      subtitle="Absorbancia en función de λ: ubica la longitud de onda de máxima absorción."
      form={
        <div className="flex flex-col gap-4">
          <Field label="Nombre del barrido">
            {(id) => <input id={id} className="input" value={data.name} onChange={(e) => update({ name: e.target.value })} />}
          </Field>
          <DataTable rows={rows} onChange={setRows} xLabel="λ (nm)" yLabel="A" />
        </div>
      }
      readout={result ? <>
        <Readout label="λ de máxima absorbancia" value={result.value.lambdaMax} text={fmtExact(result.value.lambdaMax)} unit="nm" />
        <Readout label="Absorbancia máxima" value={result.value.Amax} sig={4} />
      </> : undefined}
      result={
        error ? <Notice tone="bad">{error}</Notice>
          : result && figure ? (
            <>
              <Chart figure={figure} />
              {result.value.localMaxima.length > 1 && (
                <p className="text-[15px] text-ink-soft">
                  Máximos locales: {result.value.localMaxima.map((p) => <span key={p.x} className="num mr-3">{fmtExact(p.x)} nm (A = {fmt(p.y)})</span>)}
                </p>
              )}
              <StepBlock title={data.name || 'Barrido espectral'} kind="spectral-scan" inputs={{ points: result.value.points }} steps={result.steps} warnings={result.warnings} chart={figure} />
            </>
          ) : (
            <EmptyState onExample={loadTP2} exampleLabel="Cargar barrido del TP2">
              Cargá al menos 3 pares (λ, A). Podés pegarlos desde Excel. El barrido del TP2 (KMnO₄, 390–600 nm) está disponible como ejemplo.
            </EmptyState>
          )
      }
    />
  );
}

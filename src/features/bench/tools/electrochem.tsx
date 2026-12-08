/**
 * Categoría 4 de la mesada: potenciometría y conductimetría.
 */
import { useMemo, useState } from 'react';
import { EmptyState, Field, Notice, NumberField, Tabs } from '../../../components/ui';
import { Readout } from '../../../components/Readout';
import { StepBlock } from '../../../components/StepBlock';
import { DataTable } from '../../../components/DataTable';
import { nernst, nernstSlope, segmentIntersection, titrationDerivatives } from '../../../core/instrumental/electrochemistry';
import { fmt } from '../../../core/format';
import { titrationFigure } from '../../../plot/instrumentFigures';
import { Chart, ToolLayout, emptyRows, useCalc, useProjectDataset, validPoints } from '../shared';

export function NernstTool() {
  const [E0, setE0] = useState<number | undefined>();
  const [n, setN] = useState<number | undefined>(1);
  const [mode, setMode] = useState<'Q' | 'conc'>('Q');
  const [Q, setQ] = useState<number | undefined>();
  const [ox, setOx] = useState<number | undefined>();
  const [red, setRed] = useState<number | undefined>();
  const [T, setT] = useState<number | undefined>(25);
  const { result, error } = useCalc(() => {
    if (E0 === undefined || n === undefined) return null;
    if (mode === 'Q' ? Q === undefined : ox === undefined || red === undefined) return null;
    return nernst(mode === 'Q' ? { E0, n, Q, T_C: T } : { E0, n, ox, red, T_C: T });
  }, [E0, n, mode, Q, ox, red, T]);
  return (
    <ToolLayout
      title="Ecuación de Nernst"
      subtitle="E = E⁰ − (2.303·R·T / n·F) · log Q, con Q = [red]/[ox] para ox + n e⁻ → red."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Potencial estándar E⁰" unit="V" value={E0} onChange={setE0} />
          <NumberField label="Electrones intercambiados n" value={n} onChange={setN} />
          <NumberField label="Temperatura" unit="°C" value={T} onChange={setT}
            hint={T !== undefined && Number.isFinite(T) ? <>Factor 2.303·RT/F = <span className="num">{fmt(nernstSlope(T), { sig: 5 })}</span> V</> : undefined} />
          <Tabs size="sm" value={mode} onChange={setMode} tabs={[{ id: 'Q', label: 'Cociente Q' }, { id: 'conc', label: '[ox] y [red]' }]} />
          {mode === 'Q'
            ? <NumberField label="Cociente de reacción Q" value={Q} onChange={setQ} />
            : (
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="[ox]" unit="mol/L" value={ox} onChange={setOx} />
                <NumberField label="[red]" unit="mol/L" value={red} onChange={setRed} />
              </div>
            )}
        </div>
      }
      readout={result ? <>
        <Readout label="Potencial de electrodo E" value={result.value.E} unit="V" sig={5} />
        <Readout label="Factor de Nernst" value={result.value.slope} unit="V" sig={5} tone="cyan" />
      </> : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? <StepBlock title="Ecuación de Nernst" kind="nernst" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
          : <EmptyState>Ingresá E⁰, n y el cociente de reacción (o las dos concentraciones).</EmptyState>}
    />
  );
}

type Signal = 'E' | 'pH' | 'kappa';
const SIGNALS: Record<Signal, { label: string; unit: string; axis: string }> = {
  E: { label: 'Potencial', unit: 'mV', axis: 'E (mV)' },
  pH: { label: 'pH', unit: '', axis: 'pH' },
  kappa: { label: 'Conductividad', unit: 'µS/cm', axis: 'κ (µS/cm)' },
};

/**
 * Curva sintética de prueba (no son datos de laboratorio): pH = 7 + 3·tanh((V − 10.25)/0.4),
 * simétrica respecto de 10.25 mL, para verificar el método.
 */
const SYNTHETIC = Array.from({ length: 12 }, (_, i) => {
  const v = 7.5 + 0.5 * i;
  return { x: v, y: Number((7 + 3 * Math.tanh((v - 10.25) / 0.4)).toFixed(3)) };
});

export function TitrationTool() {
  const { data, rows, setRows, update } = useProjectDataset('titration', () => ({
    name: 'Curva de titulación', xLabel: 'Volumen', xUnit: 'mL', yLabel: 'pH', yUnit: '', rows: emptyRows(8), meta: { signal: 'pH' },
  }));
  const signal = ((data.meta.signal as Signal | undefined) ?? 'pH');
  const sig = SIGNALS[signal];
  const method = (data.meta.method as 'derivatives' | 'segments' | undefined) ?? 'derivatives';
  const rangeA = (data.meta.rangeA as [number | null, number | null] | undefined) ?? [null, null];
  const rangeB = (data.meta.rangeB as [number | null, number | null] | undefined) ?? [null, null];
  const pts = validPoints(rows);
  const key = JSON.stringify(pts);

  const der = useCalc(() => (pts.length >= 4 ? titrationDerivatives(pts) : null), [key]);
  const seg = useCalc(() => {
    if (method !== 'segments' || pts.length < 6) return null;
    if (rangeA.some((v) => v === null) || rangeB.some((v) => v === null)) return null;
    return segmentIntersection(pts, rangeA as [number, number], rangeB as [number, number]);
  }, [key, method, JSON.stringify(rangeA), JSON.stringify(rangeB)]);

  const figure = useMemo(
    () => (der.result ? titrationFigure(der.result.value, `Volumen de titulante (mL)`, sig.axis, seg.result?.value) : null),
    [der.result, seg.result, sig.axis],
  );
  const setMeta = (patch: Record<string, unknown>) => update({ meta: { ...data.meta, ...patch } });
  const d = der.result?.value;
  const steps = [...(der.result?.steps ?? []), ...(seg.result?.steps ?? [])];
  const warnings = [...(der.result?.warnings ?? []), ...(seg.result?.warnings ?? [])];

  return (
    <ToolLayout
      title="Curva de titulación"
      subtitle="Potenciométrica, de pH o conductimétrica: derivadas por diferencias finitas y punto de equivalencia."
      form={
        <div className="flex flex-col gap-4">
          <Field label="Nombre de la curva">
            {(id) => <input id={id} className="input" value={data.name} onChange={(e) => update({ name: e.target.value })} />}
          </Field>
          <Field label="Señal medida">
            {(id) => (
              <select id={id} className="input" value={signal}
                onChange={(e) => { const s = e.target.value as Signal; update({ yLabel: SIGNALS[s].label, yUnit: SIGNALS[s].unit, meta: { ...data.meta, signal: s, method: s === 'kappa' ? 'segments' : 'derivatives' } }); }}>
                <option value="pH">pH</option>
                <option value="E">Potencial (mV)</option>
                <option value="kappa">Conductividad (µS/cm)</option>
              </select>
            )}
          </Field>
          <DataTable rows={rows} onChange={setRows} xLabel="V (mL)" yLabel={sig.axis} minRows={4} />
          <Tabs size="sm" value={method} onChange={(m) => setMeta({ method: m })} tabs={[
            { id: 'derivatives', label: 'Derivadas' }, { id: 'segments', label: 'Intersección de tramos' },
          ]} />
          {method === 'segments' && (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-ink-soft">Elegí el rango de volúmenes de cada rama lineal (antes y después del punto de equivalencia).</p>
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Tramo A desde" unit="mL" value={rangeA[0] ?? undefined} onChange={(v) => setMeta({ rangeA: [v ?? null, rangeA[1]] })} />
                <NumberField label="hasta" unit="mL" value={rangeA[1] ?? undefined} onChange={(v) => setMeta({ rangeA: [rangeA[0], v ?? null] })} />
                <NumberField label="Tramo B desde" unit="mL" value={rangeB[0] ?? undefined} onChange={(v) => setMeta({ rangeB: [v ?? null, rangeB[1]] })} />
                <NumberField label="hasta" unit="mL" value={rangeB[1] ?? undefined} onChange={(v) => setMeta({ rangeB: [rangeB[0], v ?? null] })} />
              </div>
            </div>
          )}
        </div>
      }
      readout={d ? <>
        {method === 'segments' && seg.result
          ? <Readout label="Veq por intersección de tramos" value={seg.result.value.x} unit="mL" />
          : <Readout label="Veq por la 2ª derivada" value={d.veqD2} text={d.veqD2 === undefined ? 'sin cruce' : undefined} unit="mL" />}
        <Readout label="Veq por el máximo de la 1ª derivada" value={d.veqD1} unit="mL" tone="cyan" />
      </> : undefined}
      result={
        <>
          {der.error && <Notice tone="bad">{der.error}</Notice>}
          {seg.error && <Notice tone="bad">{seg.error}</Notice>}
          {d && figure ? (
            <>
              <Chart figure={figure} height={420} />
              <StepBlock title={data.name || 'Curva de titulación'} kind="titration" inputs={{ points: d.points, signal, method, rangeA, rangeB }} steps={steps} warnings={warnings} chart={figure} />
            </>
          ) : !der.error && (
            <EmptyState onExample={() => update({ name: 'Curva simulada (datos sintéticos de prueba)', yLabel: 'pH', yUnit: '', rows: SYNTHETIC.map((p) => ({ ...p })), meta: { signal: 'pH', method: 'derivatives' } })}
              exampleLabel="Cargar curva simulada">
              Cargá al menos 4 pares (V, lectura). Podés pegarlos desde Excel. La curva simulada es sintética (no son datos de laboratorio) y sirve para comprobar el método: su Veq es 10,25 mL.
            </EmptyState>
          )}
        </>
      }
    />
  );
}

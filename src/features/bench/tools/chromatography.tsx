/**
 * Categoría 3 de la mesada: cromatografía.
 * Tiempos y anchos en la misma unidad (min o s).
 */
import { useState } from 'react';
import { Button, EmptyState, Notice, NumberField, Tabs, TextField } from '../../../components/ui';
import { Readout } from '../../../components/Readout';
import { StepBlock } from '../../../components/StepBlock';
import {
  areaNormalization, asymmetryFactor, externalStandard, internalStandard, plateCount, resolution,
  retentionFactorTLC, selectivity, uspTailing,
} from '../../../core/instrumental/chromatography';
import { fmt } from '../../../core/format';
import { ToolLayout, parseList, useCalc } from '../shared';

const all = (...v: (number | undefined)[]) => v.every((x) => x !== undefined);

export function TLCTool() {
  const [dSpot, setDSpot] = useState<number | undefined>();
  const [dFront, setDFront] = useState<number | undefined>();
  const { result, error } = useCalc(() => (all(dSpot, dFront) ? retentionFactorTLC({ dSpot: dSpot!, dFront: dFront! }) : null), [dSpot, dFront]);
  return (
    <ToolLayout
      title="Cromatografía en capa fina"
      subtitle="Rf = distancia de la mancha / distancia del frente del solvente, ambas desde la siembra."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Distancia recorrida por la mancha" unit="cm" value={dSpot} onChange={setDSpot} />
          <NumberField label="Distancia recorrida por el frente" unit="cm" value={dFront} onChange={setDFront} />
        </div>
      }
      readout={result ? <Readout label="Factor de retención Rf" value={result.value.Rf} sig={3} /> : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? <StepBlock title="Factor de retención (TLC)" kind="tlc-rf" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
          : <EmptyState>Medí ambas distancias desde la línea de siembra.</EmptyState>}
    />
  );
}

export function EfficiencyTool() {
  const [tR, setTR] = useState<number | undefined>();
  const [W, setW] = useState<number | undefined>();
  const [Wh, setWh] = useState<number | undefined>();
  const [L, setL] = useState<number | undefined>();
  const { result, error } = useCalc(
    () => (tR !== undefined && (W !== undefined || Wh !== undefined) ? plateCount({ tR, W, Wh, L, lengthUnit: 'mm' }) : null),
    [tR, W, Wh, L],
  );
  const v = result?.value;
  return (
    <ToolLayout
      title="Eficiencia de la columna"
      subtitle="Número de platos teóricos y altura equivalente (HETP). Usá el ancho en la base, a media altura o ambos."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Tiempo de retención tR" unit="min" value={tR} onChange={setTR} />
          <NumberField label="Ancho en la base W" unit="min" value={W} onChange={setW} hint="Entre las tangentes al pico." />
          <NumberField label="Ancho a media altura W½" unit="min" value={Wh} onChange={setWh} />
          <NumberField label="Longitud de la columna L" unit="mm" value={L} onChange={setL} hint="Opcional, para HETP." />
        </div>
      }
      readout={v ? <>
        {v.Nbase !== undefined && <Readout label="Platos teóricos N (base)" value={v.Nbase} sig={4} />}
        {v.Nhalf !== undefined && <Readout label="Platos teóricos N (media altura)" value={v.Nhalf} sig={4} />}
        {v.hetpBase !== undefined && <Readout label="HETP (base)" value={v.hetpBase} unit="mm" tone="cyan" />}
        {v.hetpHalf !== undefined && <Readout label="HETP (media altura)" value={v.hetpHalf} unit="mm" tone="cyan" />}
      </> : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? <StepBlock title="Eficiencia: platos teóricos y HETP" kind="plate-count" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
          : <EmptyState>Ingresá tR y al menos un ancho de pico.</EmptyState>}
    />
  );
}

export function SeparationTool() {
  const [t0, setT0] = useState<number | undefined>();
  const [tR1, setTR1] = useState<number | undefined>();
  const [tR2, setTR2] = useState<number | undefined>();
  const [W1, setW1] = useState<number | undefined>();
  const [W2, setW2] = useState<number | undefined>();
  const [widthKind, setWidthKind] = useState<'base' | 'half'>('base');
  const sel = useCalc(() => (all(t0, tR1, tR2) ? selectivity({ t0: t0!, tR1: tR1!, tR2: tR2! }) : null), [t0, tR1, tR2]);
  const res = useCalc(() => {
    if (!all(tR1, tR2, W1, W2)) return null;
    return widthKind === 'base'
      ? resolution({ tR1: tR1!, tR2: tR2!, W1, W2 })
      : resolution({ tR1: tR1!, tR2: tR2!, Wh1: W1, Wh2: W2 });
  }, [tR1, tR2, W1, W2, widthKind]);
  const Rs = res.result?.value.Rs ?? res.result?.value.RsHalf;
  const steps = [...(sel.result?.steps ?? []), ...(res.result?.steps ?? [])];
  const warnings = [...(sel.result?.warnings ?? []), ...(res.result?.warnings ?? [])];
  return (
    <ToolLayout
      title="Separación de dos picos"
      subtitle="Factor de retención k', selectividad α y resolución Rs."
      form={
        <div className="flex flex-col gap-4">
          <NumberField label="Tiempo muerto t0" unit="min" value={t0} onChange={setT0} />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="tR pico 1" unit="min" value={tR1} onChange={setTR1} />
            <NumberField label="tR pico 2" unit="min" value={tR2} onChange={setTR2} />
          </div>
          <Tabs size="sm" value={widthKind} onChange={setWidthKind} tabs={[{ id: 'base', label: 'Anchos en la base' }, { id: 'half', label: 'Anchos a media altura' }]} />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label={widthKind === 'base' ? 'W pico 1' : 'W½ pico 1'} unit="min" value={W1} onChange={setW1} />
            <NumberField label={widthKind === 'base' ? 'W pico 2' : 'W½ pico 2'} unit="min" value={W2} onChange={setW2} />
          </div>
        </div>
      }
      readout={sel.result || Rs !== undefined ? <>
        {sel.result && <Readout label="Selectividad α" value={sel.result.value.alpha} sig={4} />}
        {Rs !== undefined && <Readout label="Resolución Rs" value={Rs} sig={3} />}
        {sel.result && <Readout label="k' de cada pico" text={`${fmt(sel.result.value.k1)} · ${fmt(sel.result.value.k2)}`} tone="cyan" />}
      </> : undefined}
      result={
        <>
          {sel.error && <Notice tone="bad">{sel.error}</Notice>}
          {res.error && <Notice tone="bad">{res.error}</Notice>}
          {steps.length > 0
            ? <StepBlock title="Separación cromatográfica: k', α y Rs" kind="chrom-separation" inputs={{ t0, tR1, tR2, W1, W2, widthKind }} steps={steps} warnings={warnings} />
            : !sel.error && !res.error && <EmptyState>Con t0 y los dos tR se calculan k' y α; agregando los anchos, la resolución.</EmptyState>}
        </>
      }
    />
  );
}

export function SymmetryTool() {
  const [W005, setW005] = useState<number | undefined>();
  const [f, setF] = useState<number | undefined>();
  const [a, setA] = useState<number | undefined>();
  const [b, setB] = useState<number | undefined>();
  const T = useCalc(() => (all(W005, f) ? uspTailing({ W005: W005!, f: f! }) : null), [W005, f]);
  const As = useCalc(() => (all(a, b) ? asymmetryFactor({ a: a!, b: b! }) : null), [a, b]);
  return (
    <ToolLayout
      title="Simetría del pico"
      subtitle="Son dos magnitudes distintas: el factor de cola USP se mide al 5 % de la altura y el factor de asimetría al 10 %."
      form={
        <div className="flex flex-col gap-4">
          <p className="text-[15px] font-semibold">Factor de cola USP (5 % de altura)</p>
          <NumberField label="Ancho total W₀.₀₅" unit="min" value={W005} onChange={setW005} />
          <NumberField label="Frente f (inicio del pico → perpendicular por el máximo)" unit="min" value={f} onChange={setF} />
          <hr className="border-rule" />
          <p className="text-[15px] font-semibold">Factor de asimetría (10 % de altura)</p>
          <NumberField label="Semiancho delantero a" unit="min" value={a} onChange={setA} />
          <NumberField label="Semiancho trasero b" unit="min" value={b} onChange={setB} />
        </div>
      }
      readout={T.result || As.result ? <>
        {T.result && <Readout label="Factor de cola T (USP)" value={T.result.value.T} sig={3} />}
        {As.result && <Readout label="Factor de asimetría As" value={As.result.value.As} sig={3} tone="cyan" />}
      </> : undefined}
      result={
        <>
          {T.error && <Notice tone="bad">{T.error}</Notice>}
          {As.error && <Notice tone="bad">{As.error}</Notice>}
          {T.result && <StepBlock title="Factor de cola USP" kind="usp-tailing" inputs={{ ...T.result.inputs }} steps={T.result.steps} />}
          {As.result && <StepBlock title="Factor de asimetría" kind="asymmetry" inputs={{ ...As.result.inputs }} steps={As.result.steps} />}
          {!T.result && !As.result && !T.error && !As.error && <EmptyState>Completá las medidas de uno o de los dos métodos.</EmptyState>}
        </>
      }
    />
  );
}

type QuantMode = 'norm' | 'ext' | 'int';

export function QuantificationTool() {
  const [mode, setMode] = useState<QuantMode>('norm');
  return (
    <div className="flex flex-col gap-4">
      <Tabs size="sm" value={mode} onChange={setMode} tabs={[
        { id: 'norm', label: 'Normalización de áreas' }, { id: 'ext', label: 'Estándar externo' }, { id: 'int', label: 'Estándar interno' },
      ]} />
      {mode === 'norm' && <NormalizationForm />}
      {mode === 'ext' && <ExternalForm />}
      {mode === 'int' && <InternalForm />}
    </div>
  );
}

function NormalizationForm() {
  const [peaks, setPeaks] = useState<{ name: string; area?: number }[]>([{ name: 'Pico 1' }, { name: 'Pico 2' }]);
  const valid = peaks.filter((p): p is { name: string; area: number } => p.area !== undefined);
  const { result, error } = useCalc(() => (valid.length > 0 ? areaNormalization(valid) : null), [JSON.stringify(peaks)]);
  return (
    <ToolLayout
      title="Normalización de áreas"
      subtitle="Porcentaje de cada pico sobre el área total (supone igual respuesta del detector)."
      form={
        <div className="flex flex-col gap-3">
          {peaks.map((p, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr] items-end gap-2">
              <TextField label={`Nombre ${i + 1}`} value={p.name} onChange={(name) => setPeaks((s) => s.map((x, j) => (j === i ? { ...x, name } : x)))} />
              <NumberField label="Área" value={p.area} onChange={(area) => setPeaks((s) => s.map((x, j) => (j === i ? { ...x, area } : x)))} />
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={() => setPeaks((s) => [...s, { name: `Pico ${s.length + 1}` }])}>Agregar pico</Button>
            {peaks.length > 1 && <Button variant="ghost" onClick={() => setPeaks((s) => s.slice(0, -1))}>Quitar el último</Button>}
          </div>
        </div>
      }
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? (
          <>
            <div className="card overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-paper-2 text-left text-[13px] text-ink-soft">
                  <tr><th className="px-4 py-2 font-medium">Pico</th><th className="px-4 py-2 text-right font-medium">Área</th><th className="px-4 py-2 text-right font-medium">% de área</th></tr>
                </thead>
                <tbody>
                  {result.value.percents.map((p) => (
                    <tr key={p.name} className="border-t border-rule">
                      <td className="px-4 py-2">{p.name}</td>
                      <td className="num px-4 py-2 text-right">{fmt(p.area)}</td>
                      <td className="num px-4 py-2 text-right font-medium text-kmno">{fmt(p.percent)} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <StepBlock title="Normalización de áreas" kind="area-normalization" inputs={{ ...result.inputs }} steps={result.steps} />
          </>
        ) : <EmptyState>Ingresá el área de al menos un pico.</EmptyState>}
    />
  );
}

function ExternalForm() {
  const [cStd, setCStd] = useState<number | undefined>();
  const [unit, setUnit] = useState('mg/L');
  const [aStd, setAStd] = useState('');
  const [aX, setAX] = useState('');
  const as = parseList(aStd);
  const ax = parseList(aX);
  const { result, error } = useCalc(
    () => (cStd !== undefined && as.length > 0 && ax.length > 0 ? externalStandard({ areasStd: as, cStd, areasSample: ax, unit }) : null),
    [cStd, unit, aStd, aX],
  );
  return (
    <ToolLayout
      title="Estándar externo (punto único)"
      subtitle="C = Ā_muestra / RF, con RF = Ā_estándar / C_estándar."
      form={
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_7rem] items-end gap-2">
            <NumberField label="Concentración del estándar" value={cStd} onChange={setCStd} />
            <input aria-label="Unidad" className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <TextField label="Áreas del estándar" value={aStd} onChange={setAStd} hint="Una o varias réplicas, separadas por ; o espacios." />
          <TextField label="Áreas de la muestra" value={aX} onChange={setAX} />
        </div>
      }
      readout={result ? <Readout label="Concentración en la muestra" value={result.value.c} unit={unit} /> : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? <StepBlock title="Cuantificación por estándar externo" kind="external-standard" inputs={{ ...result.inputs }} steps={result.steps} />
          : <EmptyState>Ingresá la concentración del estándar y las áreas de estándar y muestra.</EmptyState>}
    />
  );
}

function InternalForm() {
  const [v, setV] = useState<Record<string, number | undefined>>({});
  const [unit, setUnit] = useState('mg/L');
  const set = (k: string) => (n: number | undefined) => setV((s) => ({ ...s, [k]: n }));
  const keys = ['AxStd', 'CxStd', 'AisStd', 'CisStd', 'AxSample', 'AisSample', 'CisSample'] as const;
  const ready = keys.every((k) => v[k] !== undefined);
  const { result, error } = useCalc(() => (ready ? internalStandard({
    AxStd: v.AxStd!, CxStd: v.CxStd!, AisStd: v.AisStd!, CisStd: v.CisStd!,
    AxSample: v.AxSample!, AisSample: v.AisSample!, CisSample: v.CisSample!, unit,
  }) : null), [JSON.stringify(v), unit, ready]);
  return (
    <ToolLayout
      title="Estándar interno"
      subtitle="RF = (A_x/C_x) / (A_EI/C_EI) con el patrón; C_x = (A_x/A_EI) · C_EI / RF en la muestra."
      form={
        <div className="flex flex-col gap-4">
          <TextField label="Unidad de concentración" value={unit} onChange={setUnit} />
          <p className="text-[15px] font-semibold">Patrón de calibración</p>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Área del analito" value={v.AxStd} onChange={set('AxStd')} />
            <NumberField label="Concentración del analito" unit={unit} value={v.CxStd} onChange={set('CxStd')} />
            <NumberField label="Área del EI" value={v.AisStd} onChange={set('AisStd')} />
            <NumberField label="Concentración del EI" unit={unit} value={v.CisStd} onChange={set('CisStd')} />
          </div>
          <p className="text-[15px] font-semibold">Muestra</p>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Área del analito" value={v.AxSample} onChange={set('AxSample')} />
            <NumberField label="Área del EI" value={v.AisSample} onChange={set('AisSample')} />
            <NumberField label="Concentración del EI agregado" unit={unit} value={v.CisSample} onChange={set('CisSample')} />
          </div>
        </div>
      }
      readout={result ? <>
        <Readout label="Concentración del analito" value={result.value.c} unit={unit} />
        <Readout label="Factor de respuesta relativo RF" value={result.value.RF} sig={4} tone="cyan" />
      </> : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? <StepBlock title="Cuantificación por estándar interno" kind="internal-standard" inputs={{ ...result.inputs }} steps={result.steps} />
          : <EmptyState>Completá las áreas y concentraciones del patrón y de la muestra.</EmptyState>}
    />
  );
}

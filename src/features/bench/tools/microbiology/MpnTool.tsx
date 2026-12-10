/** Número Más Probable: serie 3×3 (alimentos) y series de agua potable (APHA 9221 B). */
import { useState } from 'react';
import { Field, Notice, Tabs } from '../../../../components/ui';
import { Readout } from '../../../../components/Readout';
import { StepBlock } from '../../../../components/StepBlock';
import { MathTex } from '../../../../components/MathTex';
import { fmtMpn, mpn3x3, mpnWater } from '../../../../core/microbiology/mpn';
import { ToolLayout, useCalc } from '../../shared';
import { dilLabel, Select, Stepper } from './common';

export function MpnTool() {
  const [series, setSeries] = useState<'3x3' | 'water'>('3x3');
  const [pattern, setPattern] = useState<[number, number, number]>([0, 0, 0]);
  const [firstK, setFirstK] = useState(1);
  const [matrix, setMatrix] = useState<'g' | 'mL'>('g');
  const [water, setWater] = useState<'10x10' | '5x20'>('10x10');
  const [positives, setPositives] = useState(0);
  const nTubes = water === '10x10' ? 10 : 5;

  const { result, error } = useCalc(
    () => (series === '3x3' ? mpn3x3({ pattern, firstK, matrix }) : mpnWater({ series: water, positives: Math.min(positives, nTubes) })),
    [series, pattern.join(), firstK, matrix, water, positives, nTubes],
  );
  const v = result?.value;
  const ci = v?.ci;
  const ciText = ci ? `${ci.lower === null ? '—' : fmtMpn(ci.lower)} – ${ci.upper === null ? '—' : fmtMpn(ci.upper)}` : 'no disponible';

  const form = (
    <div className="flex flex-col gap-5">
      <Tabs tabs={[{ id: '3x3', label: 'Serie 3×3 (alimentos)' }, { id: 'water', label: 'Agua potable (100 mL)' }]} value={series} onChange={setSeries} />
      {series === '3x3' ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Primera serie: 1 mL de">
              {(id) => <Select id={id} value={String(firstK)} onChange={(k) => setFirstK(Number(k))} options={[1, 2, 3, 4, 5, 6].map((k) => ({ value: String(k), label: dilLabel(k) }))} />}
            </Field>
            <div className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-ink-soft">Resultado por</span>
              <Tabs size="sm" tabs={[{ id: 'g', label: 'g' }, { id: 'mL', label: 'mL' }]} value={matrix} onChange={setMatrix} />
            </div>
          </div>
          <div className="flex flex-wrap gap-6">
            {[0, 1, 2].map((i) => (
              <Stepper key={i} label={`Tubos (+) en ${dilLabel(firstK + i)}`} value={pattern[i]!} min={0} max={3}
                onChange={(n) => setPattern((p) => p.map((x, j) => (j === i ? n : x)) as [number, number, number])} />
            ))}
          </div>
          <p className="text-[13px] text-ink-faint">Tabla del Manual 118, Anexo I.3. NMP/g = NMP de tabla × inversa de la dilución de la serie del medio / 100.</p>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-ink-soft">Serie</span>
            <Tabs size="sm" tabs={[{ id: '10x10', label: '10 tubos × 10 mL' }, { id: '5x20', label: '5 tubos × 20 mL' }]} value={water} onChange={(w) => { setWater(w); setPositives((p) => Math.min(p, w === '10x10' ? 10 : 5)); }} />
          </div>
          <Stepper label="Tubos positivos (confirmados)" value={Math.min(positives, nTubes)} min={0} max={nTubes} onChange={setPositives} hint={`de ${nTubes} tubos`} />
          <p className="text-[13px] text-ink-faint">{water === '10x10' ? 'Tabla del Manual 118, Anexo I.2 (APHA 9221 B).' : 'Esta serie no figura en el Manual 118: se calcula con la fórmula exacta de una sola dilución.'}</p>
        </>
      )}
    </div>
  );

  return (
    <ToolLayout
      title="Número Más Probable"
      subtitle="Contá los tubos con gas o viraje después de la confirmación."
      form={form}
      readout={v ? (
        <>
          <Readout label="NMP" text={v.text.replace(` ${v.unit}`, '')} unit={v.unit} />
          <Readout label={`IC 95 %${ci?.source === 'calculated' ? ' (calculado)' : ''}`} text={ciText} unit={ci ? v.unit : undefined} tone="cyan" />
        </>
      ) : undefined}
      result={error ? <Notice tone="bad">{error}</Notice> : result && v ? (
        <>
          <div className="rounded-lg border border-rule bg-card px-4 py-3 text-center text-[20px]"><MathTex tex={`\\mathrm{NMP} = ${v.latex}`} display /></div>
          {v.note && <Notice tone="info">{v.note}</Notice>}
          <StepBlock title={`NMP: ${v.text}`} kind="micro-mpn" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
        </>
      ) : null}
    />
  );
}

/**
 * Recuento en placa (UFC/g o UFC/mL): perfiles de rango, modo con confirmación bioquímica
 * (FIL 145 / ISO 6888, B. cereus, coliformes en LBVB) y redondeo del Manual 118.
 */
import { useEffect, useState } from 'react';
import { Button, EmptyState, Field, Notice, NumberInput, Tabs } from '../../../../components/ui';
import { Readout } from '../../../../components/Readout';
import { StepBlock } from '../../../../components/StepBlock';
import { MathTex } from '../../../../components/MathTex';
import { useApp } from '../../../../state/AppState';
import { fmt } from '../../../../core/format';
import { COUNT_PROFILES, microPlateCount, type CountProfileId, type PlateFraction, type PlateValue } from '../../../../core/microbiology/plateCount';
import { ROUNDING_LABEL, type RoundingRule } from '../../../../core/microbiology/rounding';
import { parseLocaleNumber } from '../../../../core/microbiology/samplingPlan';
import { ToolLayout, useCalc } from '../../shared';
import { dilLabel, Select } from './common';

interface Row { id: number; k: number; volumeMl: number | undefined; plates: string[]; cats: string[][]; fractions: (PlateFraction | null)[] }
interface Cat { label: string; nPos: number | undefined; nTested: number | undefined }

let rowSeq = 0;
const newRow = (k: number, volumeMl = 1, plates = 2, cats = 2): Row => ({
  id: ++rowSeq, k, volumeMl, plates: Array(plates).fill(''), cats: Array.from({ length: plates }, () => Array(cats).fill('')), fractions: Array(plates).fill(null),
});

function parsePlate(s: string): PlateValue {
  const t = s.trim();
  if (t === '') return null;
  if (/^(inc|tntc|incont)/i.test(t)) return 'incontable';
  return parseLocaleNumber(t);
}
const parseCount = (s: string): number | null => (s.trim() === '' ? null : parseLocaleNumber(s));

export function PlateCountTool() {
  const { benchHandoff, setBenchHandoff, notify } = useApp();
  const [profile, setProfile] = useState<CountProfileId>('iso-30-300');
  const [matrix, setMatrix] = useState<'g' | 'mL'>('g');
  const [mode, setMode] = useState<'standard' | 'confirmed'>('standard');
  const [rounding, setRounding] = useState<RoundingRule>('icmsf');
  const [sumPlates, setSumPlates] = useState(false);
  const [cats, setCats] = useState<Cat[]>([{ label: 'Típicas', nPos: undefined, nTested: undefined }, { label: 'Atípicas', nPos: undefined, nTested: undefined }]);
  const [rows, setRows] = useState<Row[]>(() => [newRow(1), newRow(2)]);

  // Conteo transferido desde el contador visual de colonias.
  useEffect(() => {
    const h = benchHandoff;
    if (!h || h.tool !== 'plate-count') return;
    const used = h.counts.map((c, i) => ({ c, label: h.categories[i] ?? `Categoría ${i + 1}` })).filter((x) => x.c > 0);
    const confirmed = used.length > 1;
    const nCats = confirmed ? used.length : cats.length;
    if (confirmed) {
      setMode('confirmed');
      setCats(used.map((u) => ({ label: u.label, nPos: undefined, nTested: undefined })));
    }
    setRows((prev) => {
      let list = prev.map((r) => ({ ...r, cats: r.cats.map((p) => { const a = p.slice(0, nCats); while (a.length < nCats) a.push(''); return a; }) }));
      let row = list.find((r) => r.k === h.k);
      if (!row) { row = { ...newRow(h.k, h.volumeMl, 2, nCats) }; list = [...list, row].sort((a, b) => a.k - b.k); }
      const idx = Math.min(h.plateIndex, 7);
      const target = { ...row, volumeMl: h.volumeMl, plates: [...row.plates], cats: row.cats.map((c) => [...c]), fractions: [...row.fractions] };
      while (target.plates.length <= idx) { target.plates.push(''); target.cats.push(Array(nCats).fill('')); target.fractions.push(null); }
      // El conteo llega tal como se contó; el factor de área lo aplica el cálculo (y queda en el desarrollo).
      target.fractions[idx] = h.fraction ?? null;
      target.plates[idx] = String(h.counts.reduce((s, c) => s + c, 0));
      target.cats[idx] = confirmed ? used.map((u) => String(u.c)) : target.cats[idx]!;
      return list.map((r) => (r.id === row!.id ? target : r));
    });
    if (h.volumeMl === 0.5) setSumPlates(true);
    setBenchHandoff(null);
    notify(`Conteo cargado en ${dilLabel(h.k)}, placa ${h.plateIndex + 1}${h.fraction ? ` (${h.fraction.label}: recuento estimado por fracción de placa)` : ''}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [benchHandoff]);

  const setRow = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const anyValue = rows.some((r) => (mode === 'standard' ? r.plates : r.cats.flat()).some((v) => v.trim() !== ''));

  const { result, error } = useCalc(() => {
    if (!anyValue) return null;
    return microPlateCount({
      profile, matrix, rounding, mode, sumPlates,
      categories: cats.map((c) => ({ label: c.label || 'Colonias', nPos: c.nPos ?? NaN, nTested: c.nTested ?? NaN })),
      dilutions: rows.filter((r) => r.volumeMl !== undefined).map((r) => ({
        k: r.k, volumeMl: r.volumeMl!,
        plates: r.plates.map(parsePlate),
        categoryCounts: r.cats.map((p) => p.map(parseCount)),
        fractions: r.fractions,
      })),
    });
  }, [profile, matrix, rounding, mode, sumPlates, JSON.stringify(cats), JSON.stringify(rows), anyValue]);

  const v = result?.value;
  const form = (
    <div className="flex flex-col gap-5">
      <Field label="Rango de colonias por placa">
        {(id) => <Select id={id} value={profile} onChange={setProfile} options={COUNT_PROFILES.map((p) => ({ value: p.id, label: p.label }))} />}
      </Field>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-ink-soft">Matriz</span>
          <Tabs size="sm" tabs={[{ id: 'g', label: 'Sólida (UFC/g)' }, { id: 'mL', label: 'Líquida (UFC/mL)' }]} value={matrix} onChange={setMatrix} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-ink-soft">Cálculo</span>
          <Tabs size="sm" tabs={[{ id: 'standard', label: 'Estándar' }, { id: 'confirmed', label: 'Con confirmación' }]} value={mode} onChange={setMode} />
        </div>
      </div>

      {mode === 'confirmed' && (
        <fieldset className="rounded-lg border border-rule px-3 pb-3 pt-1">
          <legend className="px-1 text-[14px] font-semibold text-ink">Confirmación bioquímica por categoría</legend>
          <p className="mb-2 text-[13px] text-ink-faint">N<sub>conf</sub> = C · n<sub>pos</sub> / n<sub>ensayadas</sub> (ej. coagulasa positiva sobre 5 colonias).</p>
          <div className="flex flex-col gap-2">
            {cats.map((c, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_auto] items-end gap-2">
                <label className="flex flex-col gap-1 text-[13px] text-ink-soft">Categoría
                  <input className="input" value={c.label} onChange={(e) => setCats((cs) => cs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                </label>
                <label className="flex flex-col gap-1 text-[13px] text-ink-soft">n<sub className="-mt-1">pos</sub>
                  <NumberInput ariaLabel={`Confirmadas en ${c.label}`} value={c.nPos} onChange={(n) => setCats((cs) => cs.map((x, j) => (j === i ? { ...x, nPos: n } : x)))} />
                </label>
                <label className="flex flex-col gap-1 text-[13px] text-ink-soft">n<sub className="-mt-1">ens</sub>
                  <NumberInput ariaLabel={`Ensayadas en ${c.label}`} value={c.nTested} onChange={(n) => setCats((cs) => cs.map((x, j) => (j === i ? { ...x, nTested: n } : x)))} />
                </label>
                <Button size="sm" variant="ghost" aria-label={`Quitar ${c.label}`} disabled={cats.length === 1}
                  onClick={() => { setCats((cs) => cs.filter((_, j) => j !== i)); setRows((rs) => rs.map((r) => ({ ...r, cats: r.cats.map((p) => p.filter((_, j) => j !== i)) }))); }}>Quitar</Button>
              </div>
            ))}
          </div>
          {cats.length < 4 && (
            <Button size="sm" className="mt-2" onClick={() => { setCats((cs) => [...cs, { label: `Categoría ${cs.length + 1}`, nPos: undefined, nTested: undefined }]); setRows((rs) => rs.map((r) => ({ ...r, cats: r.cats.map((p) => [...p, '']) }))); }}>+ Categoría</Button>
          )}
        </fieldset>
      )}

      <label className="flex min-h-11 items-center gap-3 text-[14px] text-ink">
        <input type="checkbox" className="h-5 w-5 accent-kmno" checked={sumPlates} onChange={(e) => setSumPlates(e.target.checked)} />
        Sumar las placas de 0,5 mL (FIL 145: dos placas = 1 mL sembrado)
      </label>

      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.id} className="rounded-lg border border-rule bg-paper-2/40 p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2">
              <Field label="Dilución sembrada">
                {(id) => <Select id={id} value={String(r.k)} onChange={(k) => setRow(r.id, { k: Number(k) })} options={Array.from({ length: 9 }, (_, k) => ({ value: String(k), label: dilLabel(k) }))} />}
              </Field>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">V por placa (mL)
                <NumberInput ariaLabel={`Volumen sembrado en ${dilLabel(r.k)}`} value={r.volumeMl} onChange={(n) => setRow(r.id, { volumeMl: n })} />
              </label>
              <Button size="sm" variant="ghost" aria-label={`Quitar la dilución ${dilLabel(r.k)}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>Quitar</Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {r.plates.map((p, pi) => (
                <div key={pi} className="flex flex-col gap-1">
                {mode === 'standard' ? (
                  <label key={pi} className="flex flex-col gap-1 text-[13px] text-ink-soft">Placa {pi + 1}
                    <input className="input num" inputMode="decimal" placeholder="colonias o «inc»" value={p}
                      onChange={(e) => setRow(r.id, { plates: r.plates.map((x, j) => (j === pi ? e.target.value : x)) })} />
                  </label>
                ) : (
                  <fieldset key={pi} className="flex flex-col gap-1">
                    <legend className="text-[13px] text-ink-soft">Placa {pi + 1}</legend>
                    {cats.map((c, ci) => (
                      <input key={ci} className="input num" inputMode="decimal" aria-label={`${c.label}, placa ${pi + 1}, ${dilLabel(r.k)}`} placeholder={c.label}
                        value={r.cats[pi]?.[ci] ?? ''} onChange={(e) => setRow(r.id, { cats: r.cats.map((pc, j) => (j === pi ? pc.map((x, q) => (q === ci ? e.target.value : x)) : pc)) })} />
                    ))}
                  </fieldset>
                )}
                {r.fractions[pi] && (
                  <span className="flex items-center gap-1 rounded bg-warn-soft px-2 py-1 text-[12px] text-warn">
                    <span className="min-w-0 flex-1">Fracción: {r.fractions[pi]!.label}</span>
                    <button type="button" className="font-semibold underline" aria-label={`Quitar la fracción de la placa ${pi + 1}`}
                      onClick={() => setRow(r.id, { fractions: r.fractions.map((f, j) => (j === pi ? null : f)) })}>quitar</button>
                  </span>
                )}
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setRow(r.id, { plates: [...r.plates, ''], cats: [...r.cats, Array(cats.length).fill('')], fractions: [...r.fractions, null] })}>+ Placa</Button>
              {r.plates.length > 1 && <Button size="sm" variant="ghost" onClick={() => setRow(r.id, { plates: r.plates.slice(0, -1), cats: r.cats.slice(0, -1), fractions: r.fractions.slice(0, -1) })}>− Placa</Button>}
            </div>
          </div>
        ))}
        <Button onClick={() => setRows((rs) => [...rs, newRow((rs.at(-1)?.k ?? 0) + 1, rs.at(-1)?.volumeMl ?? 1, 2, cats.length)])}>+ Dilución</Button>
      </div>

      <Field label="Redondeo a dos cifras significativas">
        {(id) => <Select id={id} value={rounding} onChange={setRounding} options={(Object.keys(ROUNDING_LABEL) as RoundingRule[]).map((k) => ({ value: k, label: ROUNDING_LABEL[k] }))} />}
      </Field>
    </div>
  );

  return (
    <ToolLayout
      title="Recuento en placa"
      subtitle="Sin desarrollo cargá 0; una placa con demasiadas colonias, «inc» (incontable)."
      form={form}
      readout={v ? (
        <>
          <Readout label={v.qualifier === '~' ? 'Recuento estimado' : 'Recuento'} text={`${v.qualifier === '<' ? '< ' : v.qualifier === '>' ? '> ' : ''}${v.rounded.text}`} unit={v.unit} />
          <Readout label="Sin redondear" text={fmt(v.exact, { sig: 5, decimal: ',' })} unit={v.unit} tone="cyan" />
        </>
      ) : undefined}
      result={error ? <Notice tone="bad">{error}</Notice>
        : result ? (
          <>
            <div className="rounded-lg border border-rule bg-card px-4 py-3 text-center text-[20px]"><MathTex tex={`N = ${result.value.latex}`} display /></div>
            <StepBlock title={`Recuento en placa: ${result.value.text}`} kind="micro-plate-count" inputs={{ ...result.inputs }} steps={result.steps} warnings={result.warnings} />
          </>
        ) : <EmptyState>Cargá las colonias de las placas de cada dilución. Con el contador visual podés marcarlas sobre una foto y transferirlas acá.</EmptyState>}
    />
  );
}

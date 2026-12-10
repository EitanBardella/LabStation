import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import { Button, Card, Field, Modal, Notice, Num, NumberInput, TextField, Warnings } from '../../components/ui';
import { StepBlock } from '../../components/StepBlock';
import type { Calibration, CalibrationSample } from '../../core/model';
import { analyzeCalibration, type CalibrationAnalysis } from '../../core/calibration/analyze';
import { equationLatex, equationText } from '../../core/calibration/regression';
import { FullStatsSwitch, useFullStats } from '../../components/FullStatsSwitch';
import { MathTex } from '../../components/MathTex';
import { replicateStats } from '../../core/stats/descriptive';
import { parsePastedGrid } from '../../core/tabular/parsePaste';
import { fmt } from '../../core/format';
import { calibrationFigure, residualFigure } from '../../plot/calibrationFigure';
import { axisTitle } from '../../report/renderDocx';

const PlotView = lazy(() => import('../../plot/PlotView'));

export function CalibrationView() {
  const { project, calibrationFocus, setCalibrationFocus } = useApp();
  const projectId = project?.id;
  const cals = useLiveQuery(
    () => (projectId ? repo.db.calibrations.where('projectId').equals(projectId).toArray() : []),
    [projectId],
    [] as Calibration[],
  );
  const [selected, setSelected] = useState<string | null>(calibrationFocus);
  useEffect(() => {
    if (calibrationFocus) { setSelected(calibrationFocus); setCalibrationFocus(null); }
  }, [calibrationFocus, setCalibrationFocus]);
  const current = cals.find((c) => c.id === selected) ?? cals[0];

  if (!project) return <Notice tone="info">Abrí o creá un TP para trabajar con curvas de calibración.</Notice>;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {cals.length > 0 && (
          <select aria-label="Curva" className="input max-w-80 py-1! text-[15px]" value={current?.id} onChange={(e) => setSelected(e.target.value)}>
            {cals.map((c) => <option key={c.id} value={c.id}>{c.name || 'Curva sin nombre'}</option>)}
          </select>
        )}
        <Button onClick={async () => setSelected((await repo.createCalibration(project.id)).id)}>+ Nueva curva</Button>
        {current && (
          <Button variant="danger" onClick={async () => {
            if (window.confirm(`¿Eliminar la curva “${current.name}”?`)) {
              await repo.deleteCalibration(current.id);
              setSelected(null);
            }
          }}>Eliminar curva</Button>
        )}
      </div>
      {current ? <CalibrationEditor key={current.id} cal={current} /> : (
        <Card title="Sin curvas todavía">
          <p className="text-[15px] text-ink-soft">Creá una curva y cargá los patrones (o pegá la tabla desde Excel).</p>
        </Card>
      )}
    </div>
  );
}

function CalibrationEditor({ cal }: { cal: Calibration }) {
  const [draft, setDraft] = useState<Calibration>(cal);
  const pending = useRef<number | null>(null);
  const latest = useRef(draft);
  latest.current = draft;

  useEffect(() => {
    if (pending.current === null) setDraft(cal);
  }, [cal]);
  useEffect(() => () => {
    if (pending.current !== null) {
      window.clearTimeout(pending.current);
      void repo.saveCalibration(latest.current);
    }
  }, []);

  const update = (fn: (c: Calibration) => Calibration) => {
    setDraft((d) => fn(d));
    if (pending.current !== null) window.clearTimeout(pending.current);
    pending.current = window.setTimeout(async () => {
      pending.current = null;
      await repo.saveCalibration(latest.current);
    }, 400);
  };

  const result = useMemo(() => analyzeCalibration(draft), [draft]);
  const [fullStats] = useFullStats();
  const varsReady = !!(draft.xLabel.trim() && draft.yLabel.trim());
  const levels = draft.rows.filter((r) => r.x !== null && r.ys.some((y) => y !== null)).length;

  return (
    <div className="flex flex-col gap-6">
      <CalStep n={1} title="Variables y unidades" done={varsReady}
        status={varsReady ? `${axisTitle(draft.xLabel, draft.xUnit)} contra ${axisTitle(draft.yLabel, draft.yUnit)}` : 'Faltan los nombres de X o de Y'}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TextField className="lg:col-span-1" label="Nombre" value={draft.name} onChange={(v) => update((c) => ({ ...c, name: v }))} />
          <TextField label="Variable X" value={draft.xLabel} onChange={(v) => update((c) => ({ ...c, xLabel: v }))} />
          <TextField label="Unidad X" value={draft.xUnit} onChange={(v) => update((c) => ({ ...c, xUnit: v }))} />
          <TextField label="Señal Y" value={draft.yLabel} onChange={(v) => update((c) => ({ ...c, yLabel: v }))} />
          <TextField label="Unidad Y" value={draft.yUnit} onChange={(v) => update((c) => ({ ...c, yUnit: v }))} placeholder="(adimensional)" />
        </div>
      </CalStep>

      {/* Escritorio ancho: tabla (paso 2) y recta (paso 3) lado a lado, para ver el ajuste en vivo. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
      <div className="min-w-0 xl:col-span-7">
        <DataGrid draft={draft} update={update} levels={levels} />
      </div>
      <div className="@container min-w-0 xl:sticky xl:top-4 xl:col-span-5 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto xl:pr-1">
      <CalStep n={3} title="Recta, R² y muestras" framed={false} done={result.ok}
        status={result.ok ? `${equationText(result.analysis.regression)} · R² = ${fmt(result.analysis.regression.R2, { sig: 6 })}` : 'Se calcula con 3 o más niveles completos'}>
        <div className="flex flex-col gap-6">
          {result.ok ? (
            <Results cal={draft} a={result.analysis} update={update} fullStats={fullStats} />
          ) : (
            <Notice tone="info">{result.error}. Cargá al menos 3 niveles con concentración y señal.</Notice>
          )}
          <div className="rounded-lg border border-rule bg-card px-4 py-3">
            <FullStatsSwitch hint={fullStats
              ? 'Se muestran y se envían al informe s_y/x, s_m, s_b, intervalos de confianza, LOD, LOQ, residuos y diagnóstico.'
              : 'Apagado: solo la ecuación y = mx + b, R², el gráfico y las muestras interpoladas. Es el mismo ajuste del Informe.'} />
          </div>
          <Samples draft={draft} update={update} analysis={result.ok ? result.analysis : null} fullStats={fullStats} />
        </div>
      </CalStep>
      </div>
      </div>
    </div>
  );
}

/** Paso numerado del flujo de calibración (es un proceso secuencial: 1 → 2 → 3). */
function CalStep({ n, title, status, done, actions, framed = true, children }: {
  n: number; title: string; status: string; done: boolean; actions?: ReactNode; framed?: boolean; children: ReactNode;
}) {
  const head = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span aria-hidden className={`num grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 text-[17px] font-semibold ${done ? 'border-kmno bg-kmno text-white' : 'border-kmno/60 text-kmno'}`}>{n}</span>
      <div className="min-w-[min(20rem,100%)] flex-1">
        <h2 className="text-[19px] font-semibold leading-tight">
          <span className="sr-only">Paso {n}: </span>{title}
        </h2>
        <p className={`mt-0.5 text-[14px] ${done ? 'text-ok' : 'text-ink-soft'}`}>{done ? '✓ ' : ''}{status}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
  if (!framed) return <section className="flex flex-col gap-4">{head}{children}</section>;
  return (
    <section className="card flex flex-col gap-4 p-5">
      {head}
      {children}
    </section>
  );
}

// ───────────────────────────── Grilla ─────────────────────────────

function DataGrid({ draft, update, levels }: { draft: Calibration; update: (fn: (c: Calibration) => Calibration) => void; levels: number }) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const nRep = draft.replicateColumns.length;
  // Con una sola réplica, ȳ es el mismo valor y s, RSD e IC no existen: no se muestran esas columnas.
  const showStats = nRep > 1;

  const setCell = (ri: number, ci: number | 'x', v: number | undefined) =>
    update((c) => ({
      ...c,
      rows: c.rows.map((r, i) => {
        if (i !== ri) return r;
        const val = v === undefined || Number.isNaN(v) ? null : v;
        return ci === 'x' ? { ...r, x: val } : { ...r, ys: r.ys.map((y, j) => (j === ci ? val : y)) };
      }),
    }));

  const addColumn = () =>
    update((c) => ({
      ...c,
      replicateColumns: [...c.replicateColumns, `Réplica ${c.replicateColumns.length + 1}`],
      rows: c.rows.map((r) => ({ ...r, ys: [...r.ys, null] })),
    }));
  const removeColumn = (ci: number) =>
    update((c) => ({
      ...c,
      replicateColumns: c.replicateColumns.filter((_, j) => j !== ci),
      rows: c.rows.map((r) => ({ ...r, ys: r.ys.filter((_, j) => j !== ci) })),
    }));

  return (
    <CalStep
      n={2}
      title="Cargar patrones"
      done={levels >= 3}
      status={`${levels} ${levels === 1 ? 'nivel completo' : 'niveles completos'}${levels < 3 ? ' (mínimo 3)' : ''} · ${nRep} ${nRep === 1 ? 'réplica' : 'réplicas'} por nivel. La regresión usa la media de cada nivel; las celdas vacías se ignoran.`}
      actions={
        <>
          <Button onClick={() => setPasteOpen(true)}>Pegar desde Excel / CSV</Button>
          <Button onClick={addColumn}>+ Réplica</Button>
          <Button onClick={() => update((c) => ({ ...c, rows: [...c.rows, { x: null, ys: c.replicateColumns.map(() => null) }] }))}>+ Nivel</Button>
        </>
      }
    >
      <div className="-mx-5 -mb-5 overflow-x-auto border-t border-rule">
        <table className={`w-full text-[15px] ${showStats ? 'min-w-[720px]' : 'min-w-[420px]'}`}>
          <thead className="border-b border-rule bg-paper-2/60">
            <tr className="text-left align-bottom">
              <th className="w-10 px-3 py-2 text-[14px] font-semibold text-ink-soft">#</th>
              <th className="px-2 py-2 text-[14px] font-semibold text-ink-soft">{axisTitle(draft.xLabel || 'X', draft.xUnit)}</th>
              {draft.replicateColumns.map((name, ci) => (
                <th key={ci} className="px-2 py-2">
                  <div className="flex items-center gap-1">
                    <input aria-label={`Nombre de la columna ${ci + 1}`} className="input py-0.5! text-[14px] font-semibold" value={name}
                      onChange={(e) => update((c) => ({ ...c, replicateColumns: c.replicateColumns.map((x, j) => (j === ci ? e.target.value : x)) }))} />
                    {nRep > 1 && <Button variant="danger" aria-label={`Quitar columna ${name}`} onClick={() => removeColumn(ci)}>✕</Button>}
                  </div>
                </th>
              ))}
              {showStats && (
                <>
                  <th className="border-l border-rule px-3 py-2 text-right text-[14px] font-semibold text-ink-soft">ȳ</th>
                  <th className="px-3 py-2 text-right text-[14px] font-semibold text-ink-soft">s</th>
                  <th className="px-3 py-2 text-right text-[14px] font-semibold text-ink-soft">RSD %</th>
                  <th className="px-3 py-2 text-right text-[14px] font-semibold text-ink-soft">IC 95 %</th>
                </>
              )}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {draft.rows.map((r, ri) => {
              const ys = r.ys.filter((v): v is number => v !== null);
              const st = showStats && ys.length > 0 ? replicateStats(ys) : null;
              return (
                <tr key={ri} className="border-b border-rule/60 last:border-0">
                  <td className="num px-3 py-1 text-[14px] text-ink-faint">{ri + 1}</td>
                  <td className="px-2 py-1">
                    <NumberInput ariaLabel={`X fila ${ri + 1}`} value={r.x ?? undefined} onChange={(v) => setCell(ri, 'x', v)} />
                  </td>
                  {r.ys.map((y, ci) => (
                    <td key={ci} className="px-2 py-1">
                      <NumberInput ariaLabel={`${draft.replicateColumns[ci]} fila ${ri + 1}`} value={y ?? undefined} onChange={(v) => setCell(ri, ci, v)} />
                    </td>
                  ))}
                  {showStats && (
                    <>
                      <td className="border-l border-rule px-3 py-1 text-right">{st ? <Num v={st.mean} /> : null}</td>
                      <td className="px-3 py-1 text-right">{st ? <Num v={st.s} sig={3} /> : null}</td>
                      <td className="px-3 py-1 text-right">{st ? <Num v={st.rsd} sig={3} /> : null}</td>
                      <td className="px-3 py-1 text-right">{st ? (typeof st.ciHalfWidth === 'number' ? <span className="num">± {fmt(st.ciHalfWidth, { sig: 3 })}</span> : <Num v={st.ciHalfWidth} />) : null}</td>
                    </>
                  )}
                  <td className="px-2 py-1">
                    <Button variant="danger" aria-label={`Quitar nivel ${ri + 1}`} onClick={() => update((c) => ({ ...c, rows: c.rows.filter((_, i) => i !== ri) }))}>✕</Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PasteModal open={pasteOpen} onClose={() => setPasteOpen(false)} onApply={(header, rows) => {
        const width = Math.max(2, ...rows.map((r) => r.length));
        const repCount = width - 1;
        update((c) => ({
          ...c,
          xLabel: header?.[0] || c.xLabel,
          replicateColumns: Array.from({ length: repCount }, (_, j) => header?.[j + 1] || c.replicateColumns[j] || `Réplica ${j + 1}`),
          rows: rows.map((r) => ({ x: r[0] ?? null, ys: Array.from({ length: repCount }, (_, j) => r[j + 1] ?? null) })),
        }));
        setPasteOpen(false);
      }} />
    </CalStep>
  );
}

function PasteModal({ open, onClose, onApply }: { open: boolean; onClose: () => void; onApply: (header: string[] | null, rows: (number | null)[][]) => void }) {
  const [text, setText] = useState('');
  const parsed = text.trim() ? parsePastedGrid(text) : null;
  return (
    <Modal open={open} title="Pegar tabla desde Excel o CSV" onClose={onClose}>
      <p className="text-[15px] text-ink-soft">Primera columna: concentración (X). Columnas siguientes: réplicas de la señal. Se acepta coma decimal y una fila de encabezado.</p>
      <textarea className="input num mt-3 h-44" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'Concentración\tAbs 1\tAbs 2\n0,00005\t0,212\t0,215\n0,0001\t0,437\t0,431'} aria-label="Datos pegados" />
      {parsed && (
        <div className="mt-3 text-[15px]">
          <p className="text-ink-soft">
            {parsed.rows.length} filas · {Math.max(0, ...parsed.rows.map((r) => r.length))} columnas · separador “{parsed.delimiter === '\t' ? 'tab' : parsed.delimiter}”
            {parsed.header ? ' · con encabezado' : ''}
          </p>
          {parsed.invalid.length > 0 && <Notice tone="warn">{parsed.invalid.length} celda(s) no numéricas se dejarán vacías (ej. “{parsed.invalid[0]!.text}”).</Notice>}
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!parsed || parsed.rows.length === 0} onClick={() => { onApply(parsed!.header, parsed!.rows); setText(''); }}>
          Reemplazar tabla
        </Button>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Resultados ─────────────────────────────

function Results({ cal, a, update, fullStats }: { cal: Calibration; a: CalibrationAnalysis; update: (fn: (c: Calibration) => Calibration) => void; fullStats: boolean }) {
  const reg = a.regression;
  const xu = cal.xUnit;
  const yu = cal.yUnit;
  const slopeUnit = xu ? `${yu ? `${yu}·` : ''}(${xu})⁻¹` : '';
  const sSym = reg.lodMode === 'syx' ? 's_y/x' : 's_b';
  const fig = useMemo(() => calibrationFigure(a, axisTitle(cal.xLabel, xu), axisTitle(cal.yLabel, yu)), [a, cal.xLabel, cal.yLabel, xu, yu]);
  const rfig = useMemo(() => residualFigure(a, axisTitle(cal.xLabel, xu)), [a, cal.xLabel, xu]);

  const params: [string, number, string, number?][] = [
    ['Pendiente m', reg.m, slopeUnit],
    ['Ordenada b', reg.b, yu],
    ['R²', reg.R2, '', 6],
    ['r', reg.r, '', 6],
    ['s_y/x', reg.syx, yu],
    ['s_m', reg.sm, slopeUnit],
    ['s_b', reg.sb, yu],
    [`t(0,975; ${reg.df})`, reg.t, ''],
  ];
  const allSteps = [...a.regressionSteps, ...a.samples.flatMap((s) => s.steps)];

  return (
    <>
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="Curva de calibración" subtitle={equationText(reg)} className="min-w-0">
          <Suspense fallback={<div className="grid h-[420px] place-items-center text-[15px] text-ink-faint">Cargando gráfico…</div>}>
            <PlotView figure={fig} />
          </Suspense>
        </Card>
        {!fullStats ? (
          <Card title="Recta de calibración" subtitle={`Mínimos cuadrados con ${reg.n} niveles`} className="self-start">
            <div className="overflow-x-auto overflow-y-hidden py-2 text-[19px]">
              <MathTex display tex={equationLatex(reg)} fallback={equationText(reg)} />
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[16px]">
              <dt className="text-ink-soft">Pendiente m</dt>
              <dd className="text-right"><Num v={reg.m} />{slopeUnit && <span className="ml-1 text-[13px] text-ink-faint">{slopeUnit}</span>}</dd>
              <dt className="text-ink-soft">Ordenada b</dt>
              <dd className="text-right"><Num v={reg.b} />{yu && <span className="ml-1 text-[13px] text-ink-faint">{yu}</span>}</dd>
              <dt className="text-ink-soft">R²</dt>
              <dd className="text-right font-medium"><Num v={reg.R2} sig={6} /></dd>
            </dl>
            <p className="mt-4 text-[13px] text-ink-faint">Para ver s_y/x, s_m, s_b, intervalos de confianza, LOD, LOQ y residuos, activá el desarrollo estadístico completo.</p>
          </Card>
        ) : (
        <Card title="Regresión lineal (mínimos cuadrados)" subtitle={`n = ${reg.n} niveles · ν = ${reg.df}`} className="self-start">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
            {params.map(([k, v, u, sig]) => (
              <div key={k} className="contents">
                <dt className="text-ink-soft">{k}</dt>
                <dd className="text-right"><Num v={v} sig={sig} />{u && <span className="ml-1 text-[13px] text-ink-faint">{u}</span>}</dd>
              </div>
            ))}
            <dt className="text-ink-soft">IC 95 % de m</dt>
            <dd className="num text-right">{fmt(reg.ciM[0])} – {fmt(reg.ciM[1])}</dd>
            <dt className="text-ink-soft">IC 95 % de b</dt>
            <dd className="num text-right">{fmt(reg.ciB[0])} – {fmt(reg.ciB[1])}</dd>
          </dl>
          <div className="mt-4 rounded-lg border border-kmno/25 bg-kmno-soft/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="label text-kmno!">Cifras de mérito</span>
              <select aria-label="Desvío para LOD y LOQ" className="input w-auto py-0.5! text-[13px]" value={cal.lodMode}
                onChange={(e) => update((c) => ({ ...c, lodMode: e.target.value as Calibration['lodMode'] }))}>
                <option value="syx">con s_y/x</option>
                <option value="sb">con s_b</option>
              </select>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
              <dt>LOD = 3,3·{sSym}/m</dt>
              <dd className="text-right"><Num v={reg.lod} />{xu && <span className="ml-1 text-[13px] text-ink-faint">{xu}</span>}</dd>
              <dt>LOQ = 10·{sSym}/m</dt>
              <dd className="text-right"><Num v={reg.loq} />{xu && <span className="ml-1 text-[13px] text-ink-faint">{xu}</span>}</dd>
            </dl>
          </div>
        </Card>
        )}
      </div>

      {fullStats && (
      <>
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="Gráfico de residuos" subtitle={`Patrón de signos: ${a.diagnostics.residualSigns}`} className="min-w-0">
          <Suspense fallback={<div className="grid h-[260px] place-items-center text-[15px] text-ink-faint">Cargando gráfico…</div>}>
            <PlotView figure={rfig} height={260} />
          </Suspense>
        </Card>
        <Card title="Diagnóstico" className="self-start">
          <div className="flex flex-col gap-2 text-[15px]">
            {a.diagnostics.curvature.applicable ? (
              <p className="text-ink-soft">
                Prueba de curvatura (término cuadrático, α = {fmt(a.diagnostics.curvature.alpha!, { sig: 2 })}):
                t = <span className="num">{fmt(a.diagnostics.curvature.tStat!)}</span>, t crítico = <span className="num">{fmt(a.diagnostics.curvature.tCrit!)}</span>,
                p = <span className="num">{fmt(a.diagnostics.curvature.pValue!, { sig: 3 })}</span>.
              </p>
            ) : <p className="text-ink-faint">{a.diagnostics.curvature.reason}.</p>}
            {a.warnings.length === 0 ? <Notice tone="ok">Sin advertencias.</Notice> : <Warnings warnings={a.warnings} />}
          </div>
        </Card>
      </div>

      <StepBlock
        title={`Regresión lineal: ${cal.name}${a.samples.length ? ' e interpolación de muestras' : ''}`}
        kind="regression"
        inputs={{ calibrationId: cal.id, x: reg.x, y: reg.y, lodMode: reg.lodMode, samples: cal.samples }}
        steps={allSteps}
        defaultOpen={false}
      />
      </>
      )}
    </>
  );
}

// ───────────────────────────── Muestras ─────────────────────────────

function Samples({ draft, update, analysis, fullStats }: { draft: Calibration; update: (fn: (c: Calibration) => Calibration) => void; analysis: CalibrationAnalysis | null; fullStats: boolean }) {
  const setSample = (id: string, fn: (s: CalibrationSample) => CalibrationSample) =>
    update((c) => ({ ...c, samples: c.samples.map((s) => (s.id === id ? fn(s) : s)) }));
  const xu = draft.xUnit;
  return (
    <Card
      title="Muestras problema"
      subtitle={fullStats
        ? 'x0 = (ȳ0 − b)/m · s_x0 = (s_y/x/m)·√(1/M + 1/n + (ȳ0 − ȳ)²/(m²·Sxx)) · IC = x0 ± t·s_x0, todo × FD.'
        : 'x0 = (ȳ0 − b)/m, multiplicado por el factor de dilución. El ± es el intervalo de confianza del 95 %.'}
      actions={<Button onClick={() => update((c) => ({ ...c, samples: [...c.samples, repo.newSample(`Muestra ${c.samples.length + 1}`)] }))}>+ Muestra</Button>}
    >
      {draft.samples.length === 0 ? (
        <p className="text-[15px] text-ink-faint">Agregá una muestra incógnita con sus réplicas de señal y su factor de dilución.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {draft.samples.map((s) => {
            const res = analysis?.samples.find((x) => x.sampleId === s.id);
            const it = res?.interpolation;
            const sw = res?.warnings ?? [];
            return (
              <div key={s.id} className="rounded-lg border border-rule p-4">
                <div className="grid items-end gap-3 @2xl:grid-cols-[12rem_1fr_8rem_auto]">
                  <TextField label="Nombre" value={s.name} onChange={(v) => setSample(s.id, (x) => ({ ...x, name: v }))} />
                  <Field label={`Señal (${draft.yLabel || 'Y'}) — réplicas`}>
                    {() => (
                      <div className="flex flex-wrap items-center gap-2">
                        {s.replicates.map((r, j) => (
                          <div key={j} className="w-28">
                            <NumberInput ariaLabel={`${s.name} réplica ${j + 1}`} value={r ?? undefined}
                              onChange={(v) => setSample(s.id, (x) => ({ ...x, replicates: x.replicates.map((y, k) => (k === j ? (v === undefined || Number.isNaN(v) ? null : v) : y)) }))} />
                          </div>
                        ))}
                        <Button variant="ghost" onClick={() => setSample(s.id, (x) => ({ ...x, replicates: [...x.replicates, null] }))}>+ réplica</Button>
                        {s.replicates.length > 1 && <Button variant="ghost" onClick={() => setSample(s.id, (x) => ({ ...x, replicates: x.replicates.slice(0, -1) }))}>− réplica</Button>}
                      </div>
                    )}
                  </Field>
                  <Field label="Factor de dilución">
                    {(id) => <NumberInput id={id} value={s.dilutionFactor} onChange={(v) => setSample(s.id, (x) => ({ ...x, dilutionFactor: v !== undefined && v > 0 ? v : x.dilutionFactor }))} />}
                  </Field>
                  <Button variant="danger" onClick={() => update((c) => ({ ...c, samples: c.samples.filter((x) => x.id !== s.id) }))}>Quitar</Button>
                </div>
                {it && (
                  <div className={`mt-3 grid gap-3 text-[15px] @md:grid-cols-2 ${fullStats ? '@3xl:grid-cols-4' : '@3xl:grid-cols-3'}`}>
                    <Stat label={`ȳ0 (M = ${it.M})`} value={<Num v={it.y0} />} />
                    <Stat label="x0 en la solución medida" value={<><Num v={it.x0} /> <span className="text-[13px] text-ink-faint">± {fmt(it.ciHalfWidth)} {xu}</span></>} />
                    {fullStats && <Stat label="s_x0" value={<Num v={it.sx0} unit={xu} />} />}
                    <Stat strong label={`En la muestra (× ${fmt(it.dilutionFactor)})`} value={<><Num v={it.x0Original} /> <span className="text-[13px] text-ink-soft">± {fmt(it.ciHalfWidthOriginal)} {xu}</span></>} />
                  </div>
                )}
                {sw.length > 0 && <div className="mt-3"><Warnings warnings={sw} /></div>}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={`rounded-md px-3 py-2 ${strong ? 'bg-kmno-soft/60' : 'bg-paper-2/60'}`}>
      <div className="text-[13px] font-medium text-ink-soft">{label}</div>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}

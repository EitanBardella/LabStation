import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import { Button, Card, Field, Notice } from '../../components/ui';
import type { AnnexEntry, Asset, Calibration } from '../../core/model';
import { arrayBufferToBase64, downloadBlob, DOCX_MIME, safeFilename } from '../../lib/binary';
import { axisTitle, DEFAULT_TEMPLATE_URL, generateReport } from '../../report/renderDocx';
import { analyzeCalibration } from '../../core/calibration/analyze';
import { buildReportData } from '../../core/report/reportData';
import { projectReportOptions, REPORT_BLOCKS } from '../../core/report/options';
import { stripDelimiterDeep } from '../../core/report/xmlLiteral';
import { calibrationFigure } from '../../plot/calibrationFigure';
import { figureToPngBase64 } from '../../plot/toPng';
import { FullStatsSwitch, Switch } from '../../components/FullStatsSwitch';
import { A4Preview } from './A4Preview';
import { DocxTemplateError } from '../../report/sandboxFrame';
import { projectLabel } from '../workspace/ProjectBar';

const TAGS: [string, string][] = [
  ['{materia} {cuatrimestre} {comision} {turno} {fecha} {grupo}', 'Encabezado'],
  ['{parrafos(objetivo)}', 'Texto con un párrafo de Word real por línea (también para integrantes, procedimiento, etc.)'],
  ['{ecuacion_omml} {r2_omml}', 'Recta y R² como ecuaciones nativas de Word (ponelas solas en un párrafo)'],
  ['{FOR e IN anexo} {$e.numero}. {$e.titulo} {FOR st IN $e.pasos} {$st.titulo} {$st.formula_omml} {$st.sustitucion} = {$st.resultado} {$st.unidad} {END-FOR st} {END-FOR e}', 'Anexo estructurado con fórmulas OMML'],
  ['{IF mostrar_objetivo} … {END-IF}', 'Bloques según los switches del Informe: mostrar_encabezado, _objetivo, _marco_teorico, _procedimiento, _resultados, _calibracion, _muestras, _graficos, _conclusiones, _anexo'],
  ['{IF desarrollo_completo} {FOR prm IN parametros} {$prm.nombre} {$prm.simbolo_omml} = {$prm.valor} {END-FOR prm} {END-IF}', 'Parámetros estadísticos (solo con desarrollo completo)'],
  ['{integrantes}', '“Nombre; LU: …” uno por línea'],
  ['{FOR i IN integrantes_lista} … {$i.nombre} {$i.lu} … {END-FOR i}', 'Integrantes como lista'],
  ['{numero_tp} {titulo_tp}', 'Número y título del TP'],
  ['{objetivo} {marco_teorico} {procedimiento} {resultados_discusion} {conclusiones}', 'Secciones'],
  ['{anexo_calculos}', 'Anexo de cálculos paso a paso'],
  ['{FOR fila IN tabla_calibracion} … {$fila.x} {$fila.media} {$fila.s} … {END-FOR fila}', 'Tabla (filas separadas para FOR / END-FOR). Campos: nivel, x, replicas, media, s, rsd, y_ajustada, residuo'],
  ['{IMAGE grafico_calibracion()}', 'Gráfico PNG de la curva (16 cm de ancho)'],
  ['{ecuacion} {r2} {r} {s_yx} {s_m} {s_b} {lod} {loq} {advertencias}', 'Parámetros de la regresión'],
  ['{FOR mu IN tabla_muestras} … {$mu.muestra} {$mu.concentracion} {$mu.ic95_muestra} … {END-FOR mu}', 'Muestras interpoladas'],
  ['{IF hay_calibracion} … {END-IF}', 'Bloque condicional si hay curva'],
  ['{FOR g IN graficos} {IMAGE imagen_grafico($g.id)} {$g.titulo} {END-FOR g}', 'Gráficos enviados al TP desde la mesada (espectros, titulaciones)'],
  ['{IF hay_graficos} … {END-IF}', 'Bloque condicional si hay gráficos'],
];

export function ReportView() {
  const { project, notify } = useApp();
  const projectId = project?.id;
  const cals = useLiveQuery(() => (projectId ? repo.db.calibrations.where('projectId').equals(projectId).toArray() : []), [projectId], [] as Calibration[]);
  const templates = useLiveQuery(
    () => (projectId ? repo.db.assets.where('projectId').equals(projectId).filter((a) => a.kind === 'template').toArray() : []),
    [projectId], [] as Asset[],
  );
  const annex = useLiveQuery(() => (projectId ? repo.db.annexEntries.where('projectId').equals(projectId).sortBy('order') : []), [projectId], [] as AnnexEntry[]);
  const [calId, setCalId] = useState<string>('auto');
  const [templateId, setTemplateId] = useState<string>('default');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chartAssets = useLiveQuery(
    () => (projectId ? repo.db.assets.where('projectId').equals(projectId).filter((a) => a.kind === 'chart-png').toArray() : []),
    [projectId], [] as Asset[],
  );

  const calibrationPick = calId === 'none' ? undefined : calId === 'auto' ? cals[0] : cals.find((c) => c.id === calId);
  const analysis = useMemo(() => (calibrationPick ? analyzeCalibration(calibrationPick) : null), [calibrationPick]);
  const [chartPng, setChartPng] = useState<string | null>(null);
  useEffect(() => {
    setChartPng(null);
    if (!calibrationPick || !analysis?.ok) return;
    let alive = true;
    const c = calibrationPick;
    const t = window.setTimeout(async () => {
      const fig = calibrationFigure(analysis.analysis, axisTitle(c.xLabel, c.xUnit), axisTitle(c.yLabel, c.yUnit));
      const png = await figureToPngBase64(fig, 1000, 640, 1.5);
      if (alive) setChartPng(png);
    }, 350);
    return () => { alive = false; window.clearTimeout(t); };
  }, [calibrationPick, analysis]);

  const options = useMemo(() => (project ? projectReportOptions(project) : null), [project]);
  const preview = useMemo(() => {
    if (!project || !options) return null;
    const calib = calibrationPick && analysis?.ok ? { cal: calibrationPick, analysis: analysis.analysis } : undefined;
    return stripDelimiterDeep(buildReportData(project, annex, calib, new Set(chartAssets.map((a) => a.id)), options));
  }, [project, options, annex, calibrationPick, analysis, chartAssets]);
  const chartMap = useMemo(() => Object.fromEntries(chartAssets.map((a) => [a.id, a.dataBase64])), [chartAssets]);

  if (!project || !options || !preview) return <Notice tone="info">Abrí o creá un TP para generar su informe.</Notice>;

  const calibration = calibrationPick;
  const template = templates.find((t) => t.id === templateId);

  async function upload(file: File) {
    if (!/\.docx$/i.test(file.name)) {
      notify('La plantilla debe ser un archivo .docx', 'bad');
      return;
    }
    const buf = await file.arrayBuffer();
    const a = await repo.putAsset({ projectId: project!.id, kind: 'template', name: file.name, mime: DOCX_MIME, dataBase64: arrayBufferToBase64(buf) });
    setTemplateId(a.id);
    notify(`Plantilla “${file.name}” guardada en el TP (viaja en el .labpack).`);
  }

  async function generate() {
    setBusy(true);
    setErrors(null);
    try {
      const out = await generateReport({ project: project!, annex, calibration, template, chartAssets, options: options! });
      if (calibration && out.chartPng) {
        await repo.putAsset({ id: `chart-${calibration.id}`, projectId: project!.id, kind: 'chart-png', name: `${safeFilename(calibration.name)}.png`, mime: 'image/png', dataBase64: out.chartPng });
      }
      const name = `${safeFilename(projectLabel(project!))}_informe.docx`;
      downloadBlob(out.blob, name);
      out.warnings.forEach((w) => notify(w, 'info'));
      notify(`Informe generado: ${name}`);
    } catch (e) {
      setErrors(e instanceof DocxTemplateError ? e.errors : [e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] xl:items-start">
      <div className="flex flex-col gap-6">
        <Card title="Generar informe .docx" subtitle={projectLabel(project)}>
          <div className="flex flex-col gap-4">
            <Field label="Plantilla">
              {(id) => (
                <select id={id} className="input" value={template ? templateId : 'default'} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="default">Plantilla por defecto de LabStation</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => fileRef.current?.click()}>Subir plantilla propia (.docx)</Button>
              <Button variant="ghost" onClick={async () => {
                const res = await fetch(DEFAULT_TEMPLATE_URL);
                downloadBlob(await res.blob(), 'plantilla-labstation.docx');
              }}>Descargar plantilla por defecto</Button>
              {template && (
                <Button variant="danger" onClick={async () => { await repo.deleteAsset(template.id); setTemplateId('default'); }}>
                  Quitar “{template.name}”
                </Button>
              )}
              <input ref={fileRef} type="file" className="hidden" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
            </div>
            <Field label="Curva de calibración a incluir">
              {(id) => (
                <select id={id} className="input" value={calId} onChange={(e) => setCalId(e.target.value)}>
                  <option value="auto">{cals[0] ? `Automática (${cals[0].name})` : 'Ninguna (el TP no tiene curvas)'}</option>
                  {cals.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="none">No incluir curva</option>
                </select>
              )}
            </Field>
            <fieldset className="flex flex-col gap-3 rounded-lg border border-rule px-4 py-3">
              <legend className="px-1 text-[15px] font-semibold">Qué incluir</legend>
              <FullStatsSwitch hint={options.fullStats ? 'Suma parámetros, LOD/LOQ y el desarrollo completo de la regresión (una sola vez).' : 'Solo y = mx + b, R², tabla de patrones, gráfico y muestras. Se comparte con Calibración.'} />
              <div className="grid gap-x-4 gap-y-2.5 border-t border-rule pt-3 sm:grid-cols-2">
                {REPORT_BLOCKS.map((b) => (
                  <Switch key={b.id} label={b.label} checked={options.blocks[b.id]}
                    onChange={(v) => void repo.updateProject(project.id, { reportOptions: { ...options, blocks: { ...options.blocks, [b.id]: v } } })} />
                ))}
              </div>
            </fieldset>
            <p className="text-[15px] text-ink-soft">
              Se incluyen {preview.anexo.length} cálculo(s) en el Anexo{calibration ? ', la tabla de calibración, el gráfico (PNG alta resolución) y las muestras' : ''}{annex.some((e) => e.chartAssetId) ? ` y ${annex.filter((e) => e.chartAssetId).length} gráfico(s) en la sección Gráficos` : ''}.
            </p>
            <Button variant="primary" disabled={busy} onClick={generate}>{busy ? 'Generando…' : 'Generar y descargar .docx'}</Button>
            {errors && (
              <Notice tone="bad">
                <p className="font-medium">La plantilla no se pudo procesar:</p>
                <ul className="num mt-1 list-disc pl-5 text-[13px]">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                <p className="mt-2 text-[13px]">Revisá que las etiquetas usen llaves {'{ }'} y que cada FOR / IF tenga su END-FOR / END-IF.</p>
              </Notice>
            )}
          </div>
        </Card>
        <details className="card px-5 py-3">
          <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold">Etiquetas para una plantilla propia</summary>
          <p className="text-[13px] text-ink-soft">Escribilas tal cual en tu .docx (Word). Delimitador: {'{ }'}.</p>
          <ul className="flex flex-col divide-y divide-rule/70 text-[15px]">
            {TAGS.map(([tag, desc]) => (
              <li key={tag} className="py-2">
                <code className="num block text-[12.5px] text-kmno">{tag}</code>
                <span className="text-[13px] text-ink-soft">{desc}</span>
              </li>
            ))}
          </ul>
        </details>
        <Notice tone="info">
          <strong>Seguridad:</strong> las etiquetas de una plantilla .docx se evalúan como JavaScript. LabStation las procesa en un entorno
          aislado (iframe sin acceso a tus datos guardados ni a la red), así que una plantilla de terceros no puede leer ni enviar tus TPs.
          Aun así, usá plantillas de fuentes en las que confíes.
        </Notice>
      </div>
      <section aria-labelledby="preview-title" className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="preview-title" className="text-[17px] font-semibold">Vista previa A4</h2>
          <span className="text-[13px] text-ink-faint">Se actualiza con cada cambio del TP</span>
        </div>
        {template && (
          <Notice tone="warn">La vista previa muestra la plantilla de LabStation; “{template.name}” puede diferir en formato.</Notice>
        )}
        <div className="rounded-lg bg-paper-2 p-3 sm:p-5 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto">
          <A4Preview data={preview} chartPng={chartPng} charts={chartMap} />
        </div>
      </section>
    </div>
  );
}

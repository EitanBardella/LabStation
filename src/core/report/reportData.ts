/**
 * Objeto de datos plano para docx-templates. Las claves coinciden con las etiquetas
 * de la plantilla: {materia}, {turno}, …, {anexo_calculos}, FOR fila IN tabla_calibracion.
 * La imagen ({IMAGE grafico_calibracion()}) la agrega la capa de UI, que tiene el PNG.
 *
 * Las ecuaciones viajan en LaTeX (`*_latex`): la vista previa las dibuja con KaTeX y la capa de
 * informe (src/report) completa los `*_omml` con XML nativo de Word antes de renderizar.
 * Este módulo es puro: no convierte a OMML.
 */
import { fmt } from '../format';
import { isNA, type Maybe } from '../types';
import type { AnnexEntry, Calibration, Project, ReportOptions } from '../model';
import type { CalibrationAnalysis } from '../calibration/analyze';
import { equationLatex, equationText } from '../calibration/regression';
import { stepLatex } from '../math/formulaToLatex';
import { annexToText } from './annex';
import { selectAnnexEntries } from './annexSelection';
import { projectReportOptions } from './options';

export interface CalibrationTableRow {
  nivel: string;
  x: string;
  replicas: string;
  media: string;
  s: string;
  rsd: string;
  y_ajustada: string;
  residuo: string;
}

export interface SampleTableRow {
  muestra: string;
  senal: string;
  x0: string;
  s_x0: string;
  ic95: string;
  fd: string;
  concentracion: string;
  ic95_muestra: string;
  advertencias: string;
}

/** Gráfico del anexo para {FOR g IN graficos}…{IMAGE imagen_grafico($g.id)}…{END-FOR g}. */
export interface ChartRef {
  /** id del asset chart-png. */
  id: string;
  titulo: string;
}

/** Parámetro estadístico con su símbolo (solo con desarrollo completo). */
export interface ParamRow {
  nombre: string;
  simbolo_latex: string;
  /** Símbolo en OMML en línea (lo completa la capa de informe). */
  simbolo_omml: string;
  valor: string;
}

export interface AnnexStepRow {
  titulo: string;
  formula: string;
  formula_latex: string;
  formula_omml: string;
  sustitucion: string;
  resultado: string;
  unidad: string;
}

export interface AnnexRow {
  numero: string;
  titulo: string;
  pasos: AnnexStepRow[];
}

export interface ReportData {
  materia: string;
  cuatrimestre: string;
  comision: string;
  turno: string;
  fecha: string;
  grupo: string;
  integrantes: string;
  integrantes_lista: { nombre: string; lu: string }[];
  numero_tp: string;
  titulo_tp: string;
  objetivo: string;
  marco_teorico: string;
  procedimiento: string;
  resultados_discusion: string;
  conclusiones: string;
  anexo_calculos: string;
  anexo: AnnexRow[];
  tabla_calibracion: CalibrationTableRow[];
  tabla_muestras: SampleTableRow[];
  calibracion_titulo: string;
  calibracion_x: string;
  calibracion_y: string;
  ecuacion: string;
  ecuacion_latex: string;
  ecuacion_omml: string;
  r2: string;
  r2_latex: string;
  r2_omml: string;
  r: string;
  s_yx: string;
  s_m: string;
  s_b: string;
  lod: string;
  loq: string;
  parametros: ParamRow[];
  advertencias: string;
  hay_calibracion: boolean;
  hay_replicas: boolean;
  graficos: ChartRef[];
  hay_graficos: boolean;
  desarrollo_completo: boolean;
  mostrar_encabezado: boolean;
  mostrar_objetivo: boolean;
  mostrar_marco_teorico: boolean;
  mostrar_procedimiento: boolean;
  mostrar_resultados: boolean;
  mostrar_calibracion: boolean;
  mostrar_muestras: boolean;
  mostrar_graficos: boolean;
  mostrar_conclusiones: boolean;
  mostrar_anexo: boolean;
}

const NA_TEXT = 'no aplica';
const fm = (v: Maybe<number>): string => (isNA(v) ? NA_TEXT : fmt(v));

function annexRows(entries: readonly AnnexEntry[]): AnnexRow[] {
  return entries.map((e, i) => ({
    numero: String(i + 1),
    titulo: e.title,
    pasos: e.steps.map((s) => ({
      titulo: s.title,
      formula: s.formula,
      formula_latex: stepLatex(s),
      formula_omml: '',
      sustitucion: s.substitution,
      resultado: s.result,
      unidad: s.unit,
    })),
  }));
}

/**
 * @param availableChartIds ids de assets chart-png existentes; si se indica, se omiten las
 *   entradas cuyo gráfico ya no está.
 * @param options qué incluir; por defecto, las opciones guardadas en el proyecto.
 */
export function buildReportData(
  project: Project,
  annexEntries: readonly AnnexEntry[],
  calibration?: { cal: Calibration; analysis: CalibrationAnalysis },
  availableChartIds?: ReadonlySet<string>,
  options: ReportOptions = projectReportOptions(project),
): ReportData {
  const h = project.header;
  const s = project.sections;
  const blk = options.blocks;
  const full = options.fullStats;
  const integrantes = h.integrantes
    .filter((m) => m.nombre.trim() || m.lu.trim())
    .map((m) => ({ nombre: m.nombre.trim(), lu: m.lu.trim() }));

  const reg = calibration?.analysis.regression;
  const selected = selectAnnexEntries({
    entries: annexEntries,
    fullStats: full,
    calibration: calibration && reg
      ? { cal: calibration.cal, x: reg.x, y: reg.y, steps: [...calibration.analysis.regressionSteps, ...calibration.analysis.samples.flatMap((x) => x.steps)] }
      : undefined,
  });
  const anexo = annexRows(selected);

  const firstFigure = calibration && blk.calibracion ? 2 : 1;
  const graficos: ChartRef[] = [...annexEntries]
    .sort((a, b) => a.order - b.order)
    .filter((e) => e.chartAssetId && (!availableChartIds || availableChartIds.has(e.chartAssetId)))
    .map((e, i) => ({ id: e.chartAssetId!, titulo: `Figura ${firstFigure + i}. ${e.title}` }));

  const base = {
    // Recortados: un campo con solo espacios no debe dejar una línea "Comisión:" vacía en el encabezado.
    materia: h.materia.trim(),
    cuatrimestre: h.cuatrimestre.trim(),
    comision: (h.comision ?? '').trim(),
    turno: h.turno.trim(),
    fecha: h.fecha.trim(),
    grupo: h.grupo.trim(),
    integrantes: integrantes.map((m) => (m.lu ? `${m.nombre}; LU: ${m.lu}` : m.nombre)).join('\n'),
    integrantes_lista: integrantes,
    numero_tp: h.numero_tp,
    titulo_tp: h.titulo_tp,
    objetivo: s.objetivo,
    marco_teorico: s.marco_teorico,
    procedimiento: s.procedimiento,
    resultados_discusion: s.resultados_discusion,
    conclusiones: s.conclusiones,
    anexo_calculos: annexToText(selected),
    anexo,
    graficos,
    hay_graficos: graficos.length > 0,
    desarrollo_completo: full,
    mostrar_encabezado: blk.encabezado,
    mostrar_objetivo: blk.objetivo && s.objetivo.trim() !== '',
    mostrar_marco_teorico: blk.marco_teorico && s.marco_teorico.trim() !== '',
    mostrar_procedimiento: blk.procedimiento && s.procedimiento.trim() !== '',
    mostrar_resultados: blk.resultados,
    mostrar_graficos: blk.graficos && graficos.length > 0,
    mostrar_conclusiones: blk.conclusiones,
    mostrar_anexo: blk.anexo && anexo.length > 0,
  };

  if (!calibration || !reg) {
    return {
      ...base,
      tabla_calibracion: [], tabla_muestras: [],
      calibracion_titulo: '', calibracion_x: '', calibracion_y: '',
      ecuacion: '', ecuacion_latex: '', ecuacion_omml: '',
      r2: '', r2_latex: '', r2_omml: '',
      r: '', s_yx: '', s_m: '', s_b: '', lod: '', loq: '', parametros: [],
      advertencias: '', hay_calibracion: false, hay_replicas: false,
      mostrar_calibracion: false, mostrar_muestras: false,
    };
  }

  const { cal, analysis } = calibration;
  const xu = cal.xUnit ? ` ${cal.xUnit}` : '';
  const hayReplicas = reg.levelStats.some((st) => st.values.length > 1);
  const tabla_calibracion = reg.x.map((x, i): CalibrationTableRow => {
    const st = reg.levelStats[i]!;
    return {
      nivel: String(i + 1),
      x: fmt(x),
      replicas: st.values.map((v) => fmt(v)).join('; '),
      media: fmt(st.mean),
      s: hayReplicas ? fm(st.s) : '—',
      rsd: hayReplicas ? fm(st.rsd) : '—',
      y_ajustada: fmt(reg.yHat[i]!),
      residuo: fmt(reg.residuals[i]!),
    };
  });
  const tabla_muestras = analysis.samples.map(({ interpolation: it, warnings }): SampleTableRow => ({
    muestra: it.name,
    senal: fmt(it.y0),
    x0: fmt(it.x0),
    s_x0: fmt(it.sx0),
    ic95: `${fmt(it.x0)} ± ${fmt(it.ciHalfWidth)}`,
    fd: fmt(it.dilutionFactor),
    concentracion: fmt(it.x0Original),
    ic95_muestra: `${fmt(it.x0Original)} ± ${fmt(it.ciHalfWidthOriginal)}`,
    advertencias: warnings.map((w) => w.message).join(' '),
  }));
  const sym = reg.lodMode === 'syx' ? 's_y/x' : 's_b';
  const symTex = reg.lodMode === 'syx' ? 's_{y/x}' : 's_b';
  const lod = `${fmt(reg.lod)}${xu} (3.3·${sym}/m)`;
  const loq = `${fmt(reg.loq)}${xu} (10·${sym}/m)`;
  const parametros: ParamRow[] = full
    ? [
        { nombre: 'Coeficiente de correlación', simbolo_latex: 'r', simbolo_omml: '', valor: fmt(reg.r, { sig: 6 }) },
        { nombre: 'Desvío estándar residual', simbolo_latex: 's_{y/x}', simbolo_omml: '', valor: fmt(reg.syx) },
        { nombre: 'Desvío de la pendiente', simbolo_latex: 's_m', simbolo_omml: '', valor: fmt(reg.sm) },
        { nombre: 'Desvío de la ordenada', simbolo_latex: 's_b', simbolo_omml: '', valor: fmt(reg.sb) },
        { nombre: 'Límite de detección', simbolo_latex: `\\mathrm{LOD} = \\frac{3.3\\,${symTex}}{m}`, simbolo_omml: '', valor: `${fmt(reg.lod)}${xu}` },
        { nombre: 'Límite de cuantificación', simbolo_latex: `\\mathrm{LOQ} = \\frac{10\\,${symTex}}{m}`, simbolo_omml: '', valor: `${fmt(reg.loq)}${xu}` },
      ]
    : [];
  return {
    ...base,
    tabla_calibracion,
    tabla_muestras,
    calibracion_titulo: cal.name,
    calibracion_x: `${cal.xLabel}${cal.xUnit ? ` (${cal.xUnit})` : ''}`,
    calibracion_y: `${cal.yLabel}${cal.yUnit ? ` (${cal.yUnit})` : ''}`,
    ecuacion: equationText(reg),
    ecuacion_latex: equationLatex(reg),
    ecuacion_omml: '',
    r2: fmt(reg.R2, { sig: 6 }),
    r2_latex: `R^2 = ${fmt(reg.R2, { sig: 6 })}`,
    r2_omml: '',
    r: fmt(reg.r, { sig: 6 }),
    s_yx: fmt(reg.syx),
    s_m: fmt(reg.sm),
    s_b: fmt(reg.sb),
    lod,
    loq,
    parametros,
    advertencias: full ? analysis.warnings.map((w) => `• ${w.message}`).join('\n') : '',
    hay_calibracion: true,
    hay_replicas: hayReplicas,
    mostrar_calibracion: blk.calibracion,
    mostrar_muestras: blk.muestras && tabla_muestras.length > 0,
  };
}

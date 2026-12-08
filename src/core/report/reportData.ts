/**
 * Objeto de datos plano para docx-templates. Las claves coinciden con las etiquetas
 * de la plantilla: {materia}, {turno}, …, {anexo_calculos}, FOR fila IN tabla_calibracion.
 * La imagen ({IMAGE grafico_calibracion()}) la agrega la capa de UI, que tiene el PNG.
 */
import { fmt } from '../format';
import { isNA, type Maybe } from '../types';
import type { AnnexEntry, Calibration, Project } from '../model';
import type { CalibrationAnalysis } from '../calibration/analyze';
import { equationText } from '../calibration/regression';
import { annexToText } from './annex';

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

export interface ReportData {
  materia: string;
  cuatrimestre: string;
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
  tabla_calibracion: CalibrationTableRow[];
  tabla_muestras: SampleTableRow[];
  calibracion_titulo: string;
  calibracion_x: string;
  calibracion_y: string;
  ecuacion: string;
  r2: string;
  r: string;
  s_yx: string;
  s_m: string;
  s_b: string;
  lod: string;
  loq: string;
  advertencias: string;
  hay_calibracion: boolean;
  graficos: ChartRef[];
  hay_graficos: boolean;
}

const NA_TEXT = 'no aplica';
const fm = (v: Maybe<number>): string => (isNA(v) ? NA_TEXT : fmt(v));

/**
 * @param availableChartIds ids de assets chart-png existentes; si se indica, se omiten las
 *   entradas cuyo gráfico ya no está.
 */
export function buildReportData(
  project: Project,
  annexEntries: readonly AnnexEntry[],
  calibration?: { cal: Calibration; analysis: CalibrationAnalysis },
  availableChartIds?: ReadonlySet<string>,
): ReportData {
  const h = project.header;
  const s = project.sections;
  const integrantes = h.integrantes
    .filter((m) => m.nombre.trim() || m.lu.trim())
    .map((m) => ({ nombre: m.nombre.trim(), lu: m.lu.trim() }));

  const base = {
    materia: h.materia,
    cuatrimestre: h.cuatrimestre,
    turno: h.turno,
    fecha: h.fecha,
    grupo: h.grupo,
    integrantes: integrantes.map((m) => (m.lu ? `${m.nombre}; LU: ${m.lu}` : m.nombre)).join('\n'),
    integrantes_lista: integrantes,
    numero_tp: h.numero_tp,
    titulo_tp: h.titulo_tp,
    objetivo: s.objetivo,
    marco_teorico: s.marco_teorico,
    procedimiento: s.procedimiento,
    resultados_discusion: s.resultados_discusion,
    conclusiones: s.conclusiones,
    anexo_calculos: annexToText(annexEntries),
  };
  const firstFigure = calibration ? 2 : 1;
  const graficos: ChartRef[] = [...annexEntries]
    .sort((a, b) => a.order - b.order)
    .filter((e) => e.chartAssetId && (!availableChartIds || availableChartIds.has(e.chartAssetId)))
    .map((e, i) => ({ id: e.chartAssetId!, titulo: `Figura ${firstFigure + i}. ${e.title}` }));
  const charts = { graficos, hay_graficos: graficos.length > 0 };

  if (!calibration) {
    return {
      ...base,
      tabla_calibracion: [], tabla_muestras: [],
      calibracion_titulo: '', calibracion_x: '', calibracion_y: '',
      ecuacion: '', r2: '', r: '', s_yx: '', s_m: '', s_b: '', lod: '', loq: '',
      advertencias: '', hay_calibracion: false,
      ...charts,
    };
  }

  const { cal, analysis } = calibration;
  const reg = analysis.regression;
  const xu = cal.xUnit ? ` ${cal.xUnit}` : '';
  const tabla_calibracion = reg.x.map((x, i): CalibrationTableRow => {
    const st = reg.levelStats[i]!;
    return {
      nivel: String(i + 1),
      x: fmt(x),
      replicas: st.values.map((v) => fmt(v)).join('; '),
      media: fmt(st.mean),
      s: fm(st.s),
      rsd: fm(st.rsd),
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
  return {
    ...base,
    tabla_calibracion,
    tabla_muestras,
    calibracion_titulo: cal.name,
    calibracion_x: `${cal.xLabel}${cal.xUnit ? ` (${cal.xUnit})` : ''}`,
    calibracion_y: `${cal.yLabel}${cal.yUnit ? ` (${cal.yUnit})` : ''}`,
    ecuacion: equationText(reg),
    r2: fmt(reg.R2, { sig: 6 }),
    r: fmt(reg.r, { sig: 6 }),
    s_yx: fmt(reg.syx),
    s_m: fmt(reg.sm),
    s_b: fmt(reg.sb),
    lod: `${fmt(reg.lod)}${xu} (3.3·${sym}/m)`,
    loq: `${fmt(reg.loq)}${xu} (10·${sym}/m)`,
    advertencias: analysis.warnings.map((w) => `• ${w.message}`).join('\n'),
    hay_calibracion: true,
    ...charts,
  };
}

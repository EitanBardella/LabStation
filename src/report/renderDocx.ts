/**
 * Orquesta la generación del informe: datos (core) + gráfico PNG (Plotly) + plantilla → .docx,
 * ejecutando docx-templates en el iframe aislado.
 */
import type { AnnexEntry, Asset, Calibration, Project, ReportOptions } from '../core/model';
import { analyzeCalibration } from '../core/calibration/analyze';
import { buildReportData } from '../core/report/reportData';
import { calibrationFigure } from '../plot/calibrationFigure';
import { figureToPngBase64 } from '../plot/toPng';
import { base64ToArrayBuffer, DOCX_MIME, pngSize } from '../lib/binary';
import { renderInSandbox, type ReportImage } from './sandboxFrame';
import { attachOmml } from './ommlData';

/** Plantilla servida desde public/, bajo la subruta de publicación (BASE_URL termina en '/'). */
export const DEFAULT_TEMPLATE_URL = `${import.meta.env.BASE_URL}templates/informe-default.docx`;

const IMG_W_PX = 1000;
const IMG_H_PX = 640;
const IMG_W_CM = 16;

export async function loadDefaultTemplate(): Promise<ArrayBuffer> {
  const res = await fetch(DEFAULT_TEMPLATE_URL);
  if (!res.ok) throw new Error('No se pudo leer la plantilla por defecto');
  return res.arrayBuffer();
}

export interface GenerateInput {
  project: Project;
  annex: AnnexEntry[];
  calibration?: Calibration;
  template?: Asset;
  /** Assets chart-png del proyecto (gráficos enviados al TP desde la mesada). */
  chartAssets?: Asset[];
  /** Qué incluir; por defecto, project.reportOptions. */
  options?: ReportOptions;
}

export interface GenerateOutput {
  blob: Blob;
  /** PNG del gráfico (base64) para guardarlo como asset del proyecto. */
  chartPng: string | null;
  warnings: string[];
}

export async function generateReport(input: GenerateInput): Promise<GenerateOutput> {
  const warnings: string[] = [];
  let calib: Parameters<typeof buildReportData>[2];
  let image: ReportImage | null = null;
  if (input.calibration) {
    const res = analyzeCalibration(input.calibration);
    if (res.ok) {
      calib = { cal: input.calibration, analysis: res.analysis };
      const c = input.calibration;
      const fig = calibrationFigure(res.analysis, axisTitle(c.xLabel, c.xUnit), axisTitle(c.yLabel, c.yUnit));
      const base64 = await figureToPngBase64(fig, IMG_W_PX, IMG_H_PX, 3);
      image = { base64, widthCm: IMG_W_CM, heightCm: (IMG_W_CM * IMG_H_PX) / IMG_W_PX };
    } else {
      warnings.push(`La curva "${input.calibration.name}" no se incluyó: ${res.error}`);
    }
  }
  const charts: Record<string, ReportImage> = {};
  for (const a of input.chartAssets ?? []) {
    if (a.kind !== 'chart-png') continue;
    const size = pngSize(a.dataBase64) ?? { width: IMG_W_PX, height: IMG_H_PX };
    charts[a.id] = { base64: a.dataBase64, widthCm: IMG_W_CM, heightCm: (IMG_W_CM * size.height) / size.width };
  }
  const data = attachOmml(buildReportData(input.project, input.annex, calib, new Set(Object.keys(charts)), input.options));
  const template = input.template ? base64ToArrayBuffer(input.template.dataBase64) : await loadDefaultTemplate();
  const out = await renderInSandbox(template, data, image, charts);
  return { blob: new Blob([out], { type: DOCX_MIME }), chartPng: image?.base64 ?? null, warnings };
}

export function axisTitle(label: string, unit: string): string {
  return unit ? `${label} (${unit})` : label;
}

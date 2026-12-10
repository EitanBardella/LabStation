/**
 * Qué incluye el informe. Se guarda en project.reportOptions (opcional: los TPs anteriores
 * a la Fase 3 no lo tienen) y lo comparten la pestaña Calibración y la pestaña Informe.
 */
import type { Project, ReportBlock, ReportOptions } from '../model';

export const REPORT_BLOCKS: { id: ReportBlock; label: string }[] = [
  { id: 'encabezado', label: 'Encabezado (materia, grupo, integrantes)' },
  { id: 'objetivo', label: 'Objetivo' },
  { id: 'marco_teorico', label: 'Marco teórico' },
  { id: 'procedimiento', label: 'Procedimiento' },
  { id: 'resultados', label: 'Resultados y discusión' },
  { id: 'calibracion', label: 'Curva de calibración (tabla, recta, R², gráfico)' },
  { id: 'muestras', label: 'Muestras interpoladas' },
  { id: 'graficos', label: 'Gráficos de la mesada' },
  { id: 'conclusiones', label: 'Conclusiones' },
  { id: 'anexo', label: 'Anexo de cálculos' },
];

export const FULL_STATS_LABEL = 'Incluir desarrollo estadístico completo y anexo de cálculos (LOD, LOQ, desvíos, sumas de cuadrados)';

export const defaultReportOptions = (): ReportOptions => ({
  fullStats: false,
  blocks: Object.fromEntries(REPORT_BLOCKS.map((b) => [b.id, true])) as Record<ReportBlock, boolean>,
});

/** Completa opciones parciales (o ausentes) con los valores por defecto. */
export function resolveReportOptions(raw?: { fullStats?: boolean; blocks?: Partial<Record<ReportBlock, boolean>> } | null): ReportOptions {
  const d = defaultReportOptions();
  return {
    fullStats: raw?.fullStats ?? d.fullStats,
    blocks: { ...d.blocks, ...(raw?.blocks ?? {}) },
  };
}

export const projectReportOptions = (p: Pick<Project, 'reportOptions'>): ReportOptions => resolveReportOptions(p.reportOptions);

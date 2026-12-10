/**
 * Modelo de datos persistente (compartido por Dexie, .labpack y la UI).
 * Fechas como ISO-8601. Celdas vacías como null (JSON no admite NaN).
 */
import type { CalcStep } from './types';
import type { LodMode } from './calibration/regression';

export interface Member {
  nombre: string;
  lu: string;
}

export interface ProjectHeader {
  materia: string;
  cuatrimestre: string;
  turno: string;
  fecha: string;
  grupo: string;
  integrantes: Member[];
  numero_tp: string;
  titulo_tp: string;
  /** Comisión del curso (opcional: no existe en TPs creados antes de la Fase 3). */
  comision?: string;
}

export interface ProjectSections {
  objetivo: string;
  marco_teorico: string;
  procedimiento: string;
  resultados_discusion: string;
  conclusiones: string;
}

export interface Project {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Último export .labpack (null si nunca se respaldó). */
  lastBackupAt: string | null;
  header: ProjectHeader;
  sections: ProjectSections;
  /** Qué incluye el informe; si falta se usan los valores por defecto (ver core/report/options). */
  reportOptions?: ReportOptions;
  /** Texto original de la guía importada, para consultarla junto al formulario (opcional). */
  guide?: GuideSource;
}

export interface GuideSource {
  fileName: string;
  /** Texto extraído del .pdf / .docx, tal cual (sin la estructura del parser). */
  text: string;
  importedAt: string;
}

export type ReportBlock =
  | 'encabezado' | 'objetivo' | 'marco_teorico' | 'procedimiento' | 'resultados'
  | 'calibracion' | 'muestras' | 'graficos' | 'conclusiones' | 'anexo';

export interface ReportOptions {
  /** Desarrollo estadístico completo (s_y/x, s_m, s_b, IC, LOD, LOQ y pasos de la regresión). */
  fullStats: boolean;
  blocks: Record<ReportBlock, boolean>;
}

export interface AnnexEntry {
  id: string;
  projectId: string;
  order: number;
  /** Tipo de cálculo, ej. "molarity", "dilution-battery", "regression". */
  kind: string;
  title: string;
  inputs: Record<string, unknown>;
  steps: CalcStep[];
  createdAt: string;
  /** Gráfico (asset chart-png) que acompaña al cálculo en el informe. */
  chartAssetId?: string;
}

export interface CalibrationRow {
  x: number | null;
  ys: (number | null)[];
}

export interface CalibrationSample {
  id: string;
  name: string;
  replicates: (number | null)[];
  dilutionFactor: number;
}

export interface Calibration {
  id: string;
  projectId: string;
  name: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  /** Nombres de las columnas de réplicas (ej. ["Abs 1", "Abs 2"]). */
  replicateColumns: string[];
  rows: CalibrationRow[];
  lodMode: LodMode;
  samples: CalibrationSample[];
}

/** 'colony-plate' y 'micro-protocol' existen desde schemaVersion 3 (módulo de Microbiología). */
export type DatasetKind = 'spectrum' | 'titration' | 'colony-plate' | 'micro-protocol';

export interface DatasetRow {
  x: number | null;
  y: number | null;
}

/** Serie (x, y) de un instrumento: barrido espectral o curva de titulación. */
export interface Dataset {
  id: string;
  projectId: string;
  kind: DatasetKind;
  name: string;
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  rows: DatasetRow[];
  /** Opciones propias de la herramienta (ej. tramos de conductimetría). */
  meta: Record<string, unknown>;
  updatedAt: string;
}

export type AssetKind = 'chart-png' | 'image' | 'template';

export interface Asset {
  id: string;
  projectId: string;
  kind: AssetKind;
  name: string;
  mime: string;
  dataBase64: string;
}

export const emptyHeader = (): ProjectHeader => ({
  materia: '', cuatrimestre: '', turno: '', fecha: '', grupo: '',
  integrantes: [], numero_tp: '', titulo_tp: '', comision: '',
});

export const emptySections = (): ProjectSections => ({
  objetivo: '', marco_teorico: '', procedimiento: '', resultados_discusion: '', conclusiones: '',
});

/**
 * Serialización / validación de archivos .labpack (JSON).
 * Funciones puras: el acceso a Dexie y la descarga del archivo viven fuera de core.
 */
import type { ZodIssue } from 'zod';
import type { AnnexEntry, Asset, Calibration, Dataset, Project } from '../model';
import { LABPACK_FORMAT, LABPACK_SCHEMA_VERSION, labpackV3Schema } from './schema';

export interface ProjectBundle {
  project: Project;
  annexEntries: AnnexEntry[];
  calibrations: Calibration[];
  assets: Asset[];
  /** Series de instrumentos (desde schemaVersion 2). */
  datasets?: Dataset[];
}

export interface Labpack extends ProjectBundle {
  datasets: Dataset[];
  format: typeof LABPACK_FORMAT;
  schemaVersion: typeof LABPACK_SCHEMA_VERSION;
  appVersion: string;
  exportedAt: string;
}

export const LABPACK_EXTENSION = '.labpack';
export const LABPACK_MIME = 'application/json';

export function buildLabpack(bundle: ProjectBundle, appVersion: string, exportedAt: string): Labpack {
  return {
    format: LABPACK_FORMAT,
    schemaVersion: LABPACK_SCHEMA_VERSION,
    appVersion,
    exportedAt,
    project: { ...bundle.project, lastBackupAt: exportedAt },
    annexEntries: [...bundle.annexEntries].sort((a, b) => a.order - b.order),
    calibrations: bundle.calibrations,
    assets: bundle.assets,
    datasets: bundle.datasets ?? [],
  };
}

export function stringifyLabpack(pack: Labpack): string {
  return JSON.stringify(pack, null, 2);
}

export type ParseResult =
  | { ok: true; pack: Labpack; migratedFrom?: number }
  | { ok: false; errors: string[] };

/**
 * Migraciones: clave = versión de origen, devuelve el objeto en la versión siguiente.
 */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 → v2: no había datasets ni gráficos asociados a entradas del anexo.
  1: (raw) => ({ ...raw, schemaVersion: 2, datasets: [] }),
  // v2 → v3: solo se amplían los tipos de dataset (Microbiología); los datos v2 son válidos tal cual.
  2: (raw) => ({ ...raw, schemaVersion: 3 }),
};

function issueToText(i: ZodIssue): string {
  const path = i.path.length ? i.path.join('.') : '(raíz)';
  return `${path}: ${i.message}`;
}

export function parseLabpack(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['El archivo no es JSON válido.'] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: ['El archivo no contiene un objeto .labpack.'] };
  }
  let obj = raw as Record<string, unknown>;
  if (obj.format !== LABPACK_FORMAT) {
    return { ok: false, errors: ['No es un archivo .labpack (falta "format": "labpack").'] };
  }
  const version = obj.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, errors: ['schemaVersion ausente o inválido.'] };
  }
  if (version > LABPACK_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [`El archivo fue creado con una versión más nueva de LabStation (schemaVersion ${version}; esta app soporta hasta ${LABPACK_SCHEMA_VERSION}). Actualizá la app.`],
    };
  }
  let v = version;
  while (v < LABPACK_SCHEMA_VERSION) {
    const migrate = MIGRATIONS[v];
    if (!migrate) return { ok: false, errors: [`No hay migración disponible desde schemaVersion ${v}.`] };
    obj = migrate(obj);
    v++;
  }
  const parsed = labpackV3Schema.safeParse(obj);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.slice(0, 20).map(issueToText) };
  }
  const pack = parsed.data as Labpack;
  return version === LABPACK_SCHEMA_VERSION ? { ok: true, pack } : { ok: true, pack, migratedFrom: version };
}

/**
 * Reasigna todos los ids (proyecto y entidades) para importar como copia
 * sin pisar un proyecto existente.
 */
export function remapIds(bundle: ProjectBundle, newId: () => string): ProjectBundle {
  const pid = newId();
  const assetIds = new Map(bundle.assets.map((a) => [a.id, newId()]));
  return {
    project: { ...bundle.project, id: pid },
    annexEntries: bundle.annexEntries.map((e) => ({
      ...e, id: newId(), projectId: pid,
      ...(e.chartAssetId ? { chartAssetId: assetIds.get(e.chartAssetId) ?? e.chartAssetId } : {}),
    })),
    calibrations: bundle.calibrations.map((c) => ({
      ...c,
      id: newId(),
      projectId: pid,
      samples: c.samples.map((s) => ({ ...s, id: newId() })),
    })),
    assets: bundle.assets.map((a) => ({ ...a, id: assetIds.get(a.id)!, projectId: pid })),
    datasets: (bundle.datasets ?? []).map((d) => {
      const img = d.meta.imageAssetId;
      const meta = typeof img === 'string' && assetIds.has(img) ? { ...d.meta, imageAssetId: assetIds.get(img)! } : d.meta;
      return { ...d, id: newId(), projectId: pid, meta };
    }),
  };
}

/**
 * Acceso a datos (Dexie). Toda la lógica de formato .labpack vive en core/labpack.
 */
import { db as defaultDb, type LabStationDB } from './schema';
import {
  emptyHeader, emptySections,
  type AnnexEntry, type Asset, type Calibration, type CalibrationSample, type Dataset, type DatasetKind, type Project,
} from '../core/model';
import type { CalcStep } from '../core/types';
import {
  buildLabpack, parseLabpack, remapIds, stringifyLabpack,
  type Labpack, type ProjectBundle,
} from '../core/labpack/serialize';

export const newId = (): string => crypto.randomUUID();
const now = (): string => new Date().toISOString();

export const ACTIVE_PROJECT_KEY = 'activeProjectId';

export function createRepo(db: LabStationDB = defaultDb) {
  async function touch(projectId: string): Promise<void> {
    await db.projects.update(projectId, { updatedAt: now() });
  }

  const repo = {
    db,

    // ─────────── Proyectos ───────────
    async createProject(partial?: Partial<Pick<Project, 'header' | 'sections' | 'guide'>>): Promise<Project> {
      const t = now();
      const p: Project = {
        id: newId(),
        createdAt: t,
        updatedAt: t,
        lastBackupAt: null,
        header: { ...emptyHeader(), ...partial?.header },
        sections: { ...emptySections(), ...partial?.sections },
        ...(partial?.guide ? { guide: partial.guide } : {}),
      };
      await db.projects.add(p);
      await repo.setActiveProject(p.id);
      return p;
    },

    async updateProject(id: string, patch: Partial<Pick<Project, 'header' | 'sections' | 'reportOptions' | 'guide'>>): Promise<void> {
      await db.projects.update(id, { ...patch, updatedAt: now() });
    },

    async deleteProject(id: string): Promise<void> {
      await db.transaction('rw', [db.projects, db.annexEntries, db.calibrations, db.assets, db.datasets], async () => {
        await db.annexEntries.where('projectId').equals(id).delete();
        await db.calibrations.where('projectId').equals(id).delete();
        await db.assets.where('projectId').equals(id).delete();
        await db.datasets.where('projectId').equals(id).delete();
        await db.projects.delete(id);
      });
    },

    async setActiveProject(id: string | null): Promise<void> {
      await db.settings.put({ key: ACTIVE_PROJECT_KEY, value: id });
    },

    async getActiveProjectId(): Promise<string | null> {
      const row = await db.settings.get(ACTIVE_PROJECT_KEY);
      return typeof row?.value === 'string' ? row.value : null;
    },

    // ─────────── Anexo de cálculos ───────────
    async addAnnexEntry(projectId: string, kind: string, title: string, inputs: Record<string, unknown>, steps: CalcStep[], chartAssetId?: string): Promise<AnnexEntry> {
      const last = await db.annexEntries.where('projectId').equals(projectId).sortBy('order');
      const order = (last.at(-1)?.order ?? 0) + 1;
      const e: AnnexEntry = {
        id: newId(), projectId, order, kind, title, inputs: toPlain(inputs), steps, createdAt: now(),
        ...(chartAssetId ? { chartAssetId } : {}),
      };
      await db.annexEntries.add(e);
      await touch(projectId);
      return e;
    },

    /**
     * Agrega una entrada o, si es la regresión de una curva que ya está en el Anexo
     * (mismo inputs.calibrationId), la reemplaza conservando su posición: cada curva una vez.
     */
    async upsertAnnexEntry(projectId: string, kind: string, title: string, inputs: Record<string, unknown>, steps: CalcStep[], chartAssetId?: string): Promise<{ entry: AnnexEntry; replaced: boolean }> {
      const calId = kind === 'regression' && typeof inputs.calibrationId === 'string' ? inputs.calibrationId : null;
      if (calId) {
        const existing = await db.annexEntries.where('projectId').equals(projectId)
          .filter((e) => e.kind === 'regression' && e.inputs.calibrationId === calId).first();
        if (existing) {
          const entry: AnnexEntry = { ...existing, title, inputs: toPlain(inputs), steps, createdAt: now(), ...(chartAssetId ? { chartAssetId } : {}) };
          await db.annexEntries.put(entry);
          await touch(projectId);
          return { entry, replaced: true };
        }
      }
      return { entry: await repo.addAnnexEntry(projectId, kind, title, inputs, steps, chartAssetId), replaced: false };
    },

    async deleteAnnexEntry(id: string): Promise<void> {
      const e = await db.annexEntries.get(id);
      await db.annexEntries.delete(id);
      // El gráfico asociado solo pertenece a esta entrada.
      if (e?.chartAssetId) await db.assets.delete(e.chartAssetId);
      if (e) await touch(e.projectId);
    },

    async moveAnnexEntry(id: string, direction: -1 | 1): Promise<void> {
      const e = await db.annexEntries.get(id);
      if (!e) return;
      const list = await db.annexEntries.where('projectId').equals(e.projectId).sortBy('order');
      const i = list.findIndex((x) => x.id === id);
      const j = i + direction;
      const other = list[j];
      if (!other) return;
      await db.transaction('rw', db.annexEntries, async () => {
        await db.annexEntries.update(e.id, { order: other.order });
        await db.annexEntries.update(other.id, { order: e.order });
      });
      await touch(e.projectId);
    },

    // ─────────── Calibraciones ───────────
    async createCalibration(projectId: string, partial?: Partial<Omit<Calibration, 'id' | 'projectId'>>): Promise<Calibration> {
      const c: Calibration = {
        id: newId(),
        projectId,
        name: 'Curva de calibración',
        xLabel: 'Concentración',
        xUnit: 'mol/L',
        yLabel: 'Absorbancia',
        yUnit: '',
        replicateColumns: ['Réplica 1'],
        rows: Array.from({ length: 5 }, () => ({ x: null, ys: [null] })),
        lodMode: 'syx',
        samples: [],
        ...partial,
      };
      await db.calibrations.add(c);
      await touch(projectId);
      return c;
    },

    async saveCalibration(c: Calibration): Promise<void> {
      await db.calibrations.put(c);
      await touch(c.projectId);
    },

    async deleteCalibration(id: string): Promise<void> {
      const c = await db.calibrations.get(id);
      await db.calibrations.delete(id);
      if (c) await touch(c.projectId);
    },

    newSample(name: string, replicates = 1): CalibrationSample {
      return { id: newId(), name, replicates: Array.from({ length: replicates }, () => null), dilutionFactor: 1 };
    },

    // ─────────── Series de instrumentos ───────────
    async getDataset(projectId: string, kind: DatasetKind): Promise<Dataset | undefined> {
      const list = await db.datasets.where('projectId').equals(projectId).filter((d) => d.kind === kind).toArray();
      return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    },

    async saveDataset(d: Omit<Dataset, 'id' | 'updatedAt'> & { id?: string }): Promise<Dataset> {
      const full: Dataset = { ...d, id: d.id ?? newId(), meta: toPlain(d.meta), updatedAt: now() };
      await db.datasets.put(full);
      await touch(full.projectId);
      return full;
    },

    // ─────────── Assets ───────────
    async putAsset(asset: Omit<Asset, 'id'> & { id?: string }): Promise<Asset> {
      const a: Asset = { ...asset, id: asset.id ?? newId() };
      await db.assets.put(a);
      await touch(a.projectId);
      return a;
    },

    async getAsset(id: string): Promise<Asset | undefined> {
      return db.assets.get(id);
    },

    async deleteAsset(id: string): Promise<void> {
      await db.assets.delete(id);
    },

    // ─────────── .labpack ───────────
    async getBundle(projectId: string): Promise<ProjectBundle> {
      const project = await db.projects.get(projectId);
      if (!project) throw new Error('Proyecto inexistente');
      const [annexEntries, calibrations, assets, datasets] = await Promise.all([
        db.annexEntries.where('projectId').equals(projectId).sortBy('order'),
        db.calibrations.where('projectId').equals(projectId).toArray(),
        db.assets.where('projectId').equals(projectId).toArray(),
        db.datasets.where('projectId').equals(projectId).toArray(),
      ]);
      return { project, annexEntries, calibrations, assets, datasets };
    },

    /** Arma el .labpack y marca el respaldo (lastBackupAt). */
    async exportLabpack(projectId: string, appVersion: string): Promise<{ pack: Labpack; text: string }> {
      const bundle = await repo.getBundle(projectId);
      const t = now();
      const pack = buildLabpack(bundle, appVersion, t);
      // lastBackupAt se guarda sin tocar updatedAt: así "sin cambios desde el respaldo" es verificable
      await db.projects.update(projectId, { lastBackupAt: t });
      return { pack, text: stringifyLabpack(pack) };
    },

    /**
     * Importa un .labpack ya validado.
     * mode 'replace': pisa el proyecto con el mismo id. mode 'copy': ids nuevos.
     */
    async importBundle(bundle: ProjectBundle, mode: 'replace' | 'copy'): Promise<string> {
      const b = mode === 'copy' ? remapIds(bundle, newId) : bundle;
      await db.transaction('rw', [db.projects, db.annexEntries, db.calibrations, db.assets, db.datasets], async () => {
        const id = b.project.id;
        await db.annexEntries.where('projectId').equals(id).delete();
        await db.calibrations.where('projectId').equals(id).delete();
        await db.assets.where('projectId').equals(id).delete();
        await db.datasets.where('projectId').equals(id).delete();
        await db.projects.put(b.project);
        await db.annexEntries.bulkPut(b.annexEntries);
        await db.calibrations.bulkPut(b.calibrations);
        await db.assets.bulkPut(b.assets);
        await db.datasets.bulkPut(b.datasets ?? []);
      });
      await repo.setActiveProject(b.project.id);
      return b.project.id;
    },

    async importLabpackText(text: string, mode: 'replace' | 'copy' | 'auto' = 'auto'):
      Promise<{ ok: true; projectId: string; replacedExisting: boolean } | { ok: false; errors: string[] } | { ok: 'conflict'; bundle: ProjectBundle }> {
      const parsed = parseLabpack(text);
      if (!parsed.ok) return parsed;
      const exists = !!(await db.projects.get(parsed.pack.project.id));
      if (exists && mode === 'auto') return { ok: 'conflict', bundle: parsed.pack };
      const projectId = await repo.importBundle(parsed.pack, mode === 'auto' ? 'replace' : mode);
      return { ok: true, projectId, replacedExisting: exists && mode === 'replace' };
    },
  };
  return repo;
}

/** Deja solo datos serializables en JSON (descarta funciones, NaN → null). */
function toPlain(v: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'number' && !Number.isFinite(val) ? null : val)));
}

export type Repo = ReturnType<typeof createRepo>;
export const repo = createRepo();

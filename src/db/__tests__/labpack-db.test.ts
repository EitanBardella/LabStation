import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { LabStationDB } from '../schema';
import { createRepo } from '../repo';
import { dilutionBattery } from '../../core/solutions/dilution';
import { parseLabpack } from '../../core/labpack/serialize';

let counter = 0;
const dbs: LabStationDB[] = [];
function freshRepo() {
  const db = new LabStationDB(`test-${++counter}-${Date.now()}`);
  dbs.push(db);
  return createRepo(db);
}

afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete();
});

async function seed(repo: ReturnType<typeof createRepo>) {
  const p = await repo.createProject({
    header: {
      materia: 'M', cuatrimestre: '2C', turno: 'Noche', fecha: '2026-12-08', grupo: '1',
      integrantes: [{ nombre: 'Ana', lu: '1' }], numero_tp: '2', titulo_tp: 'Espectroscopía UV-Vis KMnO4',
    },
  });
  const b = dilutionBattery({ stockConc: 1e-3, unit: 'mol/L', finalV_mL: 100, aliquots_mL: [5, 10, 15, 20, 25] });
  await repo.addAnnexEntry(p.id, 'dilution-battery', 'Batería', { ...b.inputs }, b.steps);
  await repo.addAnnexEntry(p.id, 'note', 'Segundo', { x: NaN }, []);
  await repo.createCalibration(p.id, {
    rows: [{ x: 5e-5, ys: [0.212, null] }, { x: 1e-4, ys: [0.437, 0.44] }],
    replicateColumns: ['A1', 'A2'],
    samples: [{ id: 's1', name: 'M1', replicates: [0.5], dilutionFactor: 10 }],
  });
  await repo.putAsset({ projectId: p.id, kind: 'template', name: 'plantilla.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', dataBase64: 'UEsDBA==' });
  return p.id;
}

describe('Dexie ↔ .labpack ida y vuelta (fake-indexeddb)', () => {
  it('exportar desde una base e importar en otra reproduce el proyecto completo', async () => {
    const a = freshRepo();
    const pid = await seed(a);
    const before = await a.getBundle(pid);
    const { text } = await a.exportLabpack(pid, '0.1.0');
    expect(parseLabpack(text).ok).toBe(true);
    const afterExport = await a.db.projects.get(pid);
    expect(afterExport!.lastBackupAt).not.toBeNull();

    const b = freshRepo();
    const res = await b.importLabpackText(text);
    expect(res.ok).toBe(true);
    const imported = await b.getBundle(pid);
    expect(imported.annexEntries).toEqual(before.annexEntries);
    expect(imported.calibrations).toEqual(before.calibrations);
    expect(imported.assets).toEqual(before.assets);
    expect(imported.project.header).toEqual(before.project.header);
    expect(imported.project.sections).toEqual(before.project.sections);
    expect(imported.project.lastBackupAt).toBe(afterExport!.lastBackupAt);
    expect(await b.getActiveProjectId()).toBe(pid);
    // NaN en inputs se guarda como null
    expect(imported.annexEntries[1]!.inputs).toEqual({ x: null });
  });

  it('importar sobre un proyecto existente: conflicto → copia con ids nuevos o reemplazo', async () => {
    const a = freshRepo();
    const pid = await seed(a);
    const { text } = await a.exportLabpack(pid, '0.1.0');

    expect((await a.importLabpackText(text)).ok).toBe('conflict');

    const copy = await a.importLabpackText(text, 'copy');
    expect(copy.ok).toBe(true);
    if (copy.ok !== true) return;
    expect(copy.projectId).not.toBe(pid);
    expect(await a.db.projects.count()).toBe(2);
    expect(await a.db.annexEntries.where('projectId').equals(copy.projectId).count()).toBe(2);

    await a.updateProject(pid, { sections: { objetivo: 'cambiado', marco_teorico: '', procedimiento: '', resultados_discusion: '', conclusiones: '' } });
    const rep = await a.importLabpackText(text, 'replace');
    expect(rep.ok).toBe(true);
    expect((await a.db.projects.get(pid))!.sections.objetivo).toBe('');
    expect(await a.db.projects.count()).toBe(2);
    expect(await a.db.annexEntries.where('projectId').equals(pid).count()).toBe(2);
  });

  it('la guía original importada viaja en el .labpack', async () => {
    const a = freshRepo();
    const guide = { fileName: 'Guia_Quimica.pdf', text: 'TRABAJO PRÁCTICO N° 1\nObjetivo\nDeterminar sulfatos.', importedAt: '2026-12-10T12:00:00.000Z' };
    const p = await a.createProject({ guide });
    const { text } = await a.exportLabpack(p.id, '0.1.0');
    const b = freshRepo();
    const res = await b.importLabpackText(text);
    expect(res.ok).toBe(true);
    expect((await b.db.projects.get(p.id))?.guide).toEqual(guide);
  });

  it('un archivo inválido no modifica la base', async () => {
    const a = freshRepo();
    await seed(a);
    const r = await a.importLabpackText('{"format":"labpack","schemaVersion":1}');
    expect(r.ok).toBe(false);
    expect(await a.db.projects.count()).toBe(1);
  });

  it('borrar proyecto elimina sus entidades', async () => {
    const a = freshRepo();
    const pid = await seed(a);
    await a.deleteProject(pid);
    expect(await a.db.annexEntries.count()).toBe(0);
    expect(await a.db.calibrations.count()).toBe(0);
    expect(await a.db.assets.count()).toBe(0);
  });
});

describe('Dexie v2', () => {
  it('abre una base creada con la versión 1 sin perder datos y agrega la tabla datasets', async () => {
    const Dexie = (await import('dexie')).default;
    const name = `legacy-${Date.now()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      projects: 'id, updatedAt', annexEntries: 'id, projectId, order', calibrations: 'id, projectId',
      assets: 'id, projectId, kind', settings: 'key',
    });
    await v1.table('projects').add({ id: 'old', createdAt: 'a', updatedAt: 'a', lastBackupAt: null, header: {}, sections: {} });
    v1.close();

    const db2 = new LabStationDB(name);
    dbs.push(db2);
    const r = createRepo(db2);
    expect(db2.verno).toBe(2);
    expect((await db2.projects.get('old'))?.id).toBe('old');
    const d = await r.saveDataset({
      projectId: 'old', kind: 'titration', name: 'Titulación', xLabel: 'V', xUnit: 'mL', yLabel: 'pH', yUnit: '',
      rows: [{ x: 1, y: NaN }], meta: { range: [0, 1] },
    });
    expect((await r.getDataset('old', 'titration'))?.id).toBe(d.id);
  });

  it('exporta e importa datasets y gráficos del anexo', async () => {
    const a = freshRepo();
    const pid = await seed(a);
    const chart = await a.putAsset({ projectId: pid, kind: 'chart-png', name: 'espectro.png', mime: 'image/png', dataBase64: 'iVBORw0KGgo=' });
    await a.addAnnexEntry(pid, 'spectral-scan', 'Barrido', {}, [], chart.id);
    await a.saveDataset({ projectId: pid, kind: 'spectrum', name: 'Barrido', xLabel: 'λ', xUnit: 'nm', yLabel: 'A', yUnit: '', rows: [{ x: 540, y: 1.099 }], meta: {} });
    const { text } = await a.exportLabpack(pid, '0.2.0');
    const b = freshRepo();
    expect((await b.importLabpackText(text)).ok).toBe(true);
    const bundle = await b.getBundle(pid);
    expect(bundle.datasets).toHaveLength(1);
    expect(bundle.annexEntries.at(-1)!.chartAssetId).toBe(chart.id);
    await b.deleteAnnexEntry(bundle.annexEntries.at(-1)!.id);
    expect(await b.db.assets.get(chart.id)).toBeUndefined();
  });

  it('reenviar la regresión de una misma curva reemplaza la entrada en vez de duplicarla', async () => {
    const repo = freshRepo();
    const p = await repo.createProject();
    const step = { title: 't', formula: 'f', substitution: 's', result: '1', unit: '', value: 1 };
    await repo.addAnnexEntry(p.id, 'molarity', 'Molaridad', {}, [step]);
    const first = await repo.upsertAnnexEntry(p.id, 'regression', 'Regresión lineal: Curva A', { calibrationId: 'cal-a' }, [step]);
    const second = await repo.upsertAnnexEntry(p.id, 'regression', 'Regresión lineal: Curva A (v2)', { calibrationId: 'cal-a' }, [step, step]);
    expect(first.replaced).toBe(false);
    expect(second.replaced).toBe(true);
    const entries = await repo.db.annexEntries.where('projectId').equals(p.id).sortBy('order');
    expect(entries.map((e) => e.title)).toEqual(['Molaridad', 'Regresión lineal: Curva A (v2)']);
    expect(entries[1]!.order).toBe(first.entry.order);
    await repo.upsertAnnexEntry(p.id, 'regression', 'Regresión lineal: Curva B', { calibrationId: 'cal-b' }, [step]);
    expect(await repo.db.annexEntries.where('projectId').equals(p.id).count()).toBe(3);
  });
});

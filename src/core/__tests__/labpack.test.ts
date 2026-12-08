import { describe, expect, it } from 'vitest';
import { buildLabpack, parseLabpack, remapIds, stringifyLabpack, type ProjectBundle } from '../labpack/serialize';
import { dilutionBattery } from '../solutions/dilution';
import { emptyHeader, emptySections } from '../model';

function sampleBundle(): ProjectBundle {
  const battery = dilutionBattery({ stockConc: 1e-3, unit: 'mol/L', finalV_mL: 100, aliquots_mL: [5, 10] });
  return {
    project: {
      id: 'p1',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
      lastBackupAt: null,
      header: { ...emptyHeader(), numero_tp: '2', titulo_tp: 'Espectroscopía UV-Vis KMnO4', integrantes: [{ nombre: 'A', lu: '1' }] },
      sections: { ...emptySections(), objetivo: 'Texto con "comillas" y\nsalto de línea' },
    },
    annexEntries: [
      { id: 'a2', projectId: 'p1', order: 2, kind: 'note', title: 'Segundo', inputs: {}, steps: [], createdAt: '2026-12-02T10:00:00.000Z' },
      { id: 'a1', projectId: 'p1', order: 1, kind: 'dilution-battery', title: 'Batería', inputs: { ...battery.inputs }, steps: battery.steps, createdAt: '2026-12-02T10:00:00.000Z' },
    ],
    calibrations: [{
      id: 'c1', projectId: 'p1', name: 'Curva', xLabel: 'C', xUnit: 'mol/L', yLabel: 'A', yUnit: '',
      replicateColumns: ['A1', 'A2'],
      rows: [{ x: 5e-5, ys: [0.212, null] }, { x: null, ys: [null, null] }],
      lodMode: 'syx',
      samples: [{ id: 's1', name: 'M1', replicates: [0.5], dilutionFactor: 10 }],
    }],
    assets: [{ id: 'img1', projectId: 'p1', kind: 'chart-png', name: 'curva.png', mime: 'image/png', dataBase64: 'iVBORw0KGgo=' }],
  };
}

describe('.labpack: ida y vuelta', () => {
  it('build → stringify → parse conserva todo (incluye null, \\n y valores exactos)', () => {
    const bundle = sampleBundle();
    const pack = buildLabpack(bundle, '0.1.0', '2026-12-08T12:00:00.000Z');
    const parsed = parseLabpack(stringifyLabpack(pack));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pack).toEqual(pack);
    expect(parsed.pack.schemaVersion).toBe(2);
    expect(parsed.pack.project.lastBackupAt).toBe('2026-12-08T12:00:00.000Z');
    expect(parsed.pack.annexEntries.map((e) => e.id)).toEqual(['a1', 'a2']);
    expect(parsed.pack.annexEntries[0]!.steps[0]!.value).toBe(5e-5);
  });
});

describe('.labpack: validación al importar', () => {
  const good = () => JSON.parse(stringifyLabpack(buildLabpack(sampleBundle(), '0.1.0', '2026-12-08T12:00:00.000Z')));

  it('rechaza JSON inválido', () => {
    expect(parseLabpack('{nope')).toMatchObject({ ok: false });
  });
  it('rechaza si no es labpack', () => {
    expect(parseLabpack(JSON.stringify({ hello: 1 }))).toMatchObject({ ok: false });
  });
  it('rechaza schemaVersion futuro con mensaje claro', () => {
    const r = parseLabpack(JSON.stringify({ ...good(), schemaVersion: 99 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('más nueva');
  });
  it('rechaza schemaVersion ausente', () => {
    const { schemaVersion: _omit, ...rest } = good();
    expect(parseLabpack(JSON.stringify(rest))).toMatchObject({ ok: false });
  });
  it('informa la ruta del campo inválido', () => {
    const bad = good();
    bad.calibrations[0].lodMode = 'xyz';
    const r = parseLabpack(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('calibrations.0.lodMode');
  });
  it('rechaza entidades de otro proyecto', () => {
    const bad = good();
    bad.assets[0].projectId = 'otro';
    expect(parseLabpack(JSON.stringify(bad))).toMatchObject({ ok: false });
  });
  it('rechaza base64 inválido en assets', () => {
    const bad = good();
    bad.assets[0].dataBase64 = '***';
    expect(parseLabpack(JSON.stringify(bad))).toMatchObject({ ok: false });
  });
});

describe('.labpack: importar como copia', () => {
  it('reasigna todos los ids y mantiene las referencias', () => {
    let i = 0;
    const copy = remapIds(sampleBundle(), () => `n${++i}`);
    expect(copy.project.id).toBe('n1');
    expect(copy.annexEntries.every((e) => e.projectId === 'n1')).toBe(true);
    expect(copy.calibrations[0]!.projectId).toBe('n1');
    expect(copy.calibrations[0]!.samples[0]!.id).not.toBe('s1');
    expect(copy.assets[0]!.projectId).toBe('n1');
  });
});

describe('.labpack v2: datasets y migración desde v1', () => {
  const dataset = {
    id: 'd1', projectId: 'p1', kind: 'spectrum' as const, name: 'Barrido', xLabel: 'λ', xUnit: 'nm', yLabel: 'A', yUnit: '',
    rows: [{ x: 540, y: 1.099 }, { x: null, y: null }], meta: { note: 'x' }, updatedAt: '2026-12-08T10:00:00.000Z',
  };

  it('ida y vuelta con datasets y chartAssetId', () => {
    const b = sampleBundle();
    b.annexEntries[0]!.chartAssetId = 'img1';
    const pack = buildLabpack({ ...b, datasets: [dataset] }, '0.2.0', '2026-12-08T12:00:00.000Z');
    const parsed = parseLabpack(stringifyLabpack(pack));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pack.datasets).toEqual([dataset]);
    expect(parsed.pack.annexEntries.find((e) => e.id === 'a2')!.chartAssetId).toBe('img1');
  });

  it('importa un archivo v1 y lo migra a v2 sin perder datos', () => {
    const v2 = buildLabpack(sampleBundle(), '0.1.0', '2026-12-08T12:00:00.000Z');
    const { datasets: _d, ...rest } = v2;
    const v1 = { ...rest, schemaVersion: 1 };
    const parsed = parseLabpack(JSON.stringify(v1));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.migratedFrom).toBe(1);
    expect(parsed.pack.schemaVersion).toBe(2);
    expect(parsed.pack.datasets).toEqual([]);
    expect(parsed.pack.calibrations).toEqual(v2.calibrations);
    expect(parsed.pack.annexEntries).toEqual(v2.annexEntries);
  });

  it('rechaza un chartAssetId que no apunta a ningún asset', () => {
    const b = sampleBundle();
    b.annexEntries[0]!.chartAssetId = 'no-existe';
    const r = parseLabpack(stringifyLabpack(buildLabpack(b, '0.2.0', '2026-12-08T12:00:00.000Z')));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toContain('chartAssetId');
  });

  it('la copia reasigna ids de datasets y mantiene la referencia al gráfico', () => {
    const b = sampleBundle();
    b.annexEntries[0]!.chartAssetId = 'img1';
    let n = 0;
    const copy = remapIds({ ...b, datasets: [dataset] }, () => `n${++n}`);
    const entry = copy.annexEntries.find((e) => e.title === 'Segundo')!;
    expect(copy.assets.map((a) => a.id)).toContain(entry.chartAssetId);
    expect(copy.datasets![0]!.id).not.toBe('d1');
    expect(copy.datasets![0]!.projectId).toBe(copy.project.id);
  });
});

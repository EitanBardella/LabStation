import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createReport, listCommands } from 'docx-templates';
import JSZip from 'jszip';
import { analyzeCalibration } from '../../core/calibration/analyze';
import { buildReportData } from '../../core/report/reportData';
import { buildTP2 } from '../../example/tp2';
import { buildJsContext } from '../jsContext';

const file = readFileSync(new URL('../../../public/templates/informe-default.docx', import.meta.url));
const template = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
// PNG 1×1 válido
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Plantilla .docx por defecto', () => {
  it('declara todas las etiquetas pedidas', async () => {
    const cmds = (await listCommands(template, ['{', '}'])).map((c) => c.raw.trim());
    for (const tag of [
      'materia', 'turno', 'fecha', 'grupo', 'integrantes', 'numero_tp', 'titulo_tp', 'objetivo',
      'marco_teorico', 'procedimiento', 'resultados_discusion', 'conclusiones', 'anexo_calculos',
    ]) {
      expect(cmds).toContain(`INS ${tag}`); // {tag} es la forma corta de INS
    }
    expect(cmds).toContain('IMAGE grafico_calibracion()');
    expect(cmds).toContain('FOR fila IN tabla_calibracion');
    expect(cmds).toContain('INS $fila.media');
    // Gráficos del anexo: la expresión con $g.id no choca con el delimitador { }
    expect(cmds).toContain('FOR g IN graficos');
    expect(cmds).toContain('IMAGE imagen_grafico($g.id)');
    expect(cmds).toContain('INS $g.titulo');
    expect(cmds).toContain('END-FOR g');
  });

  it('se renderiza con los datos del ejemplo TP2 (tabla, imagen y anexo)', async () => {
    const tp2 = buildTP2(() => 'id');
    const res = analyzeCalibration(tp2.calibration);
    if (!res.ok) throw new Error(res.error);
    const data = buildReportData(tp2.project, tp2.annexEntries, { cal: tp2.calibration, analysis: res.analysis });
    const out = await createReport({
      template: new Uint8Array(template),
      data,
      cmdDelimiter: ['{', '}'],
      additionalJsContext: {
        grafico_calibracion: () => ({ width: 16, height: 10.24, data: PNG_1PX, extension: '.png' }),
      },
      failFast: false,
    });
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Espectroscopía UV-Vis KMnO4');
    expect(xml).toContain('y = 3474 x + 0.07550');
    expect(xml).toContain('0.976047');
    expect(xml).toContain('no aplica');
    expect(xml).toContain('Matraz 5');
    expect(xml).toContain('Posible curvatura');
    expect(xml).not.toMatch(/\{(FOR|END-FOR|IF|END-IF|IMAGE|\$fila)/);
    expect(Object.keys(zip.files).some((f) => f.startsWith('word/media/') && f.endsWith('.png'))).toBe(true);
    // 5 filas de datos en la tabla de calibración
    expect((xml.match(/5\.000×10⁻⁵/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('renderiza {FOR g IN graficos}…{IMAGE imagen_grafico($g.id)}…{END-FOR g} con el contexto real del iframe', async () => {
    const tp2 = buildTP2(() => 'id');
    const annex = [
      ...tp2.annexEntries,
      { id: 'e1', projectId: tp2.project.id, order: 10, kind: 'spectral-scan', title: 'Barrido espectral KMnO4', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-a' },
      { id: 'e2', projectId: tp2.project.id, order: 11, kind: 'titration', title: 'Curva de titulación', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-b' },
      { id: 'e3', projectId: tp2.project.id, order: 12, kind: 'nernst', title: 'Sin gráfico disponible', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-borrado' },
    ];
    const img = { base64: PNG_1PX, widthCm: 16, heightCm: 10 };
    const charts = { 'chart-a': img, 'chart-b': img };
    const data = buildReportData(tp2.project, annex, undefined, new Set(Object.keys(charts)));
    expect(data.graficos.map((g) => g.titulo)).toEqual(['Figura 1. Barrido espectral KMnO4', 'Figura 2. Curva de titulación']);
    const out = await createReport({
      template: new Uint8Array(template),
      data,
      cmdDelimiter: ['{', '}'],
      additionalJsContext: buildJsContext(null, charts),
      failFast: false,
    });
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('Figura 1. Barrido espectral KMnO4');
    expect(xml).toContain('Figura 2. Curva de titulación');
    expect(xml).not.toContain('Figura 3.');
    expect(xml).not.toMatch(/\{(FOR|END-FOR|IF|END-IF|IMAGE|\$g)/);
    expect(Object.keys(zip.files).filter((f) => f.startsWith('word/media/') && f.endsWith('.png'))).toHaveLength(2);
  });
});

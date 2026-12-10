import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createReport, listCommands } from 'docx-templates';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { analyzeCalibration } from '../../core/calibration/analyze';
import { buildReportData, type ReportData } from '../../core/report/reportData';
import { resolveReportOptions } from '../../core/report/options';
import { XML_DELIM } from '../../core/report/xmlLiteral';
import { buildTP2 } from '../../example/tp2';
import { buildJsContext, type ReportImage } from '../jsContext';
import { attachOmml } from '../ommlData';
import { splitRichLines } from '../../core/report/subheadings';

const file = readFileSync(new URL('../../../public/templates/informe-default.docx', import.meta.url));
const template = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
// PNG 1×1 válido
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const IMG: ReportImage = { base64: PNG_1PX, widthCm: 16, heightCm: 10.24 };

/** Igual que el iframe aislado: mismo delimitador de XML, mismo contexto y OMML adjunto. */
async function render(data: ReportData, charts: Record<string, ReportImage> = {}) {
  const out = await createReport({
    template: new Uint8Array(template),
    data: attachOmml(data),
    cmdDelimiter: ['{', '}'],
    literalXmlDelimiter: XML_DELIM,
    additionalJsContext: buildJsContext(IMG, charts, XML_DELIM, splitRichLines),
    failFast: false,
  });
  const zip = await JSZip.loadAsync(out);
  return { zip, xml: await zip.file('word/document.xml')!.async('string') };
}

function wellFormed(xml: string): boolean {
  let ok = true;
  new DOMParser({ onError: (level) => { if (level !== 'warning') ok = false; } }).parseFromString(xml, 'text/xml');
  return ok;
}

function tp2Data(opts: Parameters<typeof resolveReportOptions>[0] = {}, mutate?: (p: ReturnType<typeof buildTP2>) => void) {
  const tp2 = buildTP2(() => 'id');
  mutate?.(tp2);
  const res = analyzeCalibration(tp2.calibration);
  if (!res.ok) throw new Error(res.error);
  return buildReportData(tp2.project, tp2.annexEntries, { cal: tp2.calibration, analysis: res.analysis }, undefined, resolveReportOptions(opts));
}

describe('Plantilla .docx por defecto', () => {
  it('declara las etiquetas principales', async () => {
    const cmds = (await listCommands(template, ['{', '}'])).map((c) => c.raw.trim());
    for (const tag of ['materia', 'cuatrimestre', 'comision', 'turno', 'fecha', 'grupo', 'numero_tp', 'titulo_tp', 'ecuacion_omml', 'r2_omml']) {
      expect(cmds).toContain(`INS ${tag}`); // {tag} es la forma corta de INS
    }
    for (const f of ['objetivo', 'marco_teorico', 'procedimiento', 'resultados_discusion', 'conclusiones']) {
      expect(cmds).toContain(`INS parrafos(${f})`);
    }
    // Integrantes: un párrafo por persona, sin detección de subtítulos.
    expect(cmds).toContain("INS parrafos(integrantes, '', false)");
    expect(cmds).toContain('IMAGE grafico_calibracion()');
    expect(cmds).toContain('FOR fila IN tabla_calibracion');
    expect(cmds).toContain('FOR e IN anexo');
    expect(cmds).toContain('FOR st IN $e.pasos');
    expect(cmds).toContain('INS $st.formula_omml');
    // Gráficos del anexo: la expresión con $g.id no choca con el delimitador { }
    expect(cmds).toContain('FOR g IN graficos');
    expect(cmds).toContain('IMAGE imagen_grafico($g.id)');
    expect(cmds).toContain('END-FOR g');
  });

  it('estilos formales: Title, Heading1/2, Normal con interlineado 1,15 y espaciado posterior', async () => {
    const zip = await JSZip.loadAsync(file);
    const styles = await zip.file('word/styles.xml')!.async('string');
    expect(styles).toMatch(/w:styleId="Title"/);
    expect(styles).toMatch(/w:styleId="Heading1"/);
    expect(styles).toMatch(/w:styleId="Heading2"/);
    expect(styles).toMatch(/w:styleId="Caption"/);
    expect(styles).toMatch(/<w:spacing[^>]*w:line="276"/);
    expect(styles).toMatch(/<w:spacing[^>]*w:after="160"/);
  });

  it('por defecto (sin desarrollo completo): recta y R² en OMML, sin LOD/LOQ ni regresión en el anexo', async () => {
    const data = tp2Data();
    const { zip, xml } = await render(data);
    expect(wellFormed(xml)).toBe(true);
    expect(xml).toContain('Espectroscopía UV-Vis KMnO4');
    expect(xml).toContain('<m:oMathPara');
    expect((xml.match(/<m:oMathPara /g) ?? []).length).toBe(2); // ecuación de la recta y R²
    expect(xml).not.toContain('LOD');
    expect(xml).not.toContain('Regresión lineal');
    expect(xml).toContain('Batería de patrones'); // cálculo de mesada: queda
    expect(xml).toContain('Anexo de cálculos');
    expect(xml).not.toMatch(/\{(FOR|END-FOR|IF|END-IF|IMAGE|\$fila|parrafos)/);
    expect(xml).not.toContain(XML_DELIM);
    expect(Object.keys(zip.files).some((f) => f.startsWith('word/media/') && f.endsWith('.png'))).toBe(true);
  });

  it('con desarrollo completo: parámetros, LOD y la regresión una sola vez', async () => {
    const data = tp2Data({ fullStats: true });
    const { xml } = await render(data);
    expect(wellFormed(xml)).toBe(true);
    expect(xml).toContain('Límite de detección');
    expect(xml).toContain('0.976047');
    expect(xml).toContain('Posible curvatura');
    expect((xml.match(/Pendiente/g) ?? []).length).toBe(1);
    expect(data.anexo.filter((e) => /regresi/i.test(e.titulo))).toHaveLength(1);
  });

  it('sin réplicas: la tabla de patrones no tiene columnas s ni RSD', async () => {
    const data = tp2Data();
    expect(data.hay_replicas).toBe(false);
    const { xml } = await render(data);
    expect(xml).not.toContain('RSD %');
  });

  it('{parrafos()} genera un <w:p> real por línea y escapa el texto', async () => {
    const data = tp2Data({}, (tp) => {
      tp.project.sections.objetivo = 'Primer párrafo con <signos> & más.\nSegundo párrafo ⟦lx⟧</w:t> intento de inyección.';
    });
    const { xml } = await render(data);
    expect(wellFormed(xml)).toBe(true);
    expect(xml).toMatch(/Primer párrafo con &lt;signos&gt; &amp; más\.<\/w:t><\/w:r><\/w:p><w:p><w:r><w:t xml:space="preserve">Segundo párrafo/);
    expect(xml).toContain('&lt;/w:t&gt; intento de inyección');
  });

  it('los subtítulos internos del procedimiento salen en negrita, con aire arriba y keepNext', async () => {
    const data = tp2Data({}, (tp) => {
      tp.project.sections.procedimiento = 'Reactivos\nSolución patrón de KMnO4.\n2.I. Sensibilidad y acidez.\nMedir a 525 nm.\n**Marcado a mano**\nÚltimo paso.';
    });
    const { xml } = await render(data);
    expect(wellFormed(xml)).toBe(true);
    const bold = '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">';
    expect(xml).toContain(`${bold}Reactivos</w:t>`);
    expect(xml).toContain(`<w:pPr><w:keepNext/><w:spacing w:before="120" w:after="40"/></w:pPr>${bold}2.I. Sensibilidad y acidez.</w:t>`);
    expect(xml).toContain(`${bold}Marcado a mano</w:t>`);
    expect(xml).not.toContain('**');
    expect(xml).not.toContain(`${bold}Medir a 525 nm.`);
  });

  it('encabezado: los campos vacíos o con espacios no dejan líneas sueltas', async () => {
    const data = tp2Data({}, (tp) => {
      Object.assign(tp.project.header, { materia: '  ', comision: ' ', turno: '', grupo: '' });
    });
    const { xml } = await render(data);
    expect(xml).not.toMatch(/Comisión: |Turno: |Grupo: /);
    expect(xml).toContain('Cuatrimestre: ');
  });

  it('bloques desactivados no aparecen', async () => {
    const data = tp2Data({ blocks: { objetivo: false, anexo: false, calibracion: false } });
    const { xml } = await render(data);
    expect(xml).not.toContain('>Objetivo<');
    expect(xml).not.toContain('Anexo de cálculos');
    expect(xml).not.toContain('<m:oMathPara');
  });

  it('renderiza {FOR g IN graficos}…{IMAGE imagen_grafico($g.id)}…{END-FOR g} con el contexto real del iframe', async () => {
    const tp2 = buildTP2(() => 'id');
    const annex = [
      ...tp2.annexEntries,
      { id: 'e1', projectId: tp2.project.id, order: 10, kind: 'spectral-scan', title: 'Barrido espectral KMnO4', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-a' },
      { id: 'e2', projectId: tp2.project.id, order: 11, kind: 'titration', title: 'Curva de titulación', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-b' },
      { id: 'e3', projectId: tp2.project.id, order: 12, kind: 'nernst', title: 'Sin gráfico disponible', inputs: {}, steps: [], createdAt: '2026-12-08T10:00:00.000Z', chartAssetId: 'chart-borrado' },
    ];
    const charts = { 'chart-a': IMG, 'chart-b': IMG };
    const data = buildReportData(tp2.project, annex, undefined, new Set(Object.keys(charts)));
    expect(data.graficos.map((g) => g.titulo)).toEqual(['Figura 1. Barrido espectral KMnO4', 'Figura 2. Curva de titulación']);
    const { zip, xml } = await render(data, charts);
    expect(xml).toContain('Figura 1. Barrido espectral KMnO4');
    expect(xml).toContain('Figura 2. Curva de titulación');
    expect(xml).not.toContain('Figura 3.');
    expect(xml).not.toMatch(/\{(FOR|END-FOR|IF|END-IF|IMAGE|\$g)/);
    expect(Object.keys(zip.files).filter((f) => f.startsWith('word/media/') && f.endsWith('.png'))).toHaveLength(2);
  });

  it('el pie numera las páginas «Página X de Y»', async () => {
    const zip = await JSZip.loadAsync(new Uint8Array(template));
    const footers = Object.keys(zip.files).filter((n) => /^word\/footer\d*\.xml$/.test(n));
    expect(footers.length).toBeGreaterThan(0);
    const xml = (await Promise.all(footers.map((n) => zip.file(n)!.async('string')))).join('');
    expect(xml).toMatch(/PAGE/);
    expect(xml).toMatch(/NUMPAGES/);
    expect(xml).toContain('Página ');
  });
});

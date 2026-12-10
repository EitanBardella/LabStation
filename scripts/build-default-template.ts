/**
 * Genera public/templates/informe-default.docx: plantilla por defecto para docx-templates
 * (cmdDelimiter ['{', '}']). Cada etiqueta va en un único "run" para que Word no la fragmente.
 *
 * Jerarquía con estilos de Word reales (Title, Heading1, Heading2, Normal, Caption):
 * Normal = Calibri 11, interlineado 1,15 (line 276) y 8 pt después (after 160 twips).
 * Los textos largos usan {parrafos(...)} (un <w:p> por línea) y las ecuaciones llegan como
 * OMML ({ecuacion_omml}, {r2_omml}, {$p.formula_omml}).
 *
 * Uso: npx vite-node scripts/build-default-template.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableRow, TextRun, WidthType,
} from 'docx';

const FONT = 'Calibri';
const INK = '1E2433';
/** Márgenes de 2,5 cm (1418 twips): la vista previa A4 usa los mismos. */
const MARGIN = 1418;

const p = (text: string, opts: { bold?: boolean; center?: boolean; style?: string; size?: number; keepNext?: boolean } = {}) =>
  new Paragraph({
    style: opts.style,
    alignment: opts.center ? AlignmentType.CENTER : undefined,
    keepNext: opts.keepNext,
    children: [new TextRun({ text, bold: opts.bold, size: opts.size })],
  });

/** Párrafo de control ({IF …}, {END-IF}, {FOR …}): docx-templates lo elimina del resultado. */
const ctl = (cmd: string) => new Paragraph({ children: [new TextRun({ text: cmd })] });

/** Etiqueta en negrita + valor (cada uno en su run). */
const labeled = (label: string, tag: string) =>
  new Paragraph({ children: [new TextRun({ text: label, bold: true }), new TextRun({ text: tag })] });

/** Línea de encabezado que solo aparece si el campo tiene valor. */
const labeledIf = (label: string, field: string) => [ctl(`{IF ${field}}`), new Paragraph({ style: 'HeaderInfo', children: [new TextRun({ text: label, bold: true }), new TextRun({ text: `{${field}}` })] }), ctl('{END-IF}')];

const h1 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text })] });
const h2 = (text: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text })] });
const caption = (text: string, center = false) => p(text, { style: 'Caption', center });

const border = { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6' };
const borders = { top: border, bottom: border, left: border, right: border };

const cell = (text: string, header = false) =>
  new TableCell({
    borders,
    shading: header ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EEF1EE' } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new Paragraph({
      style: 'TableText',
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text, bold: header })],
    })],
  });

/** Tabla con fila de encabezado, fila FOR, fila de datos y fila END-FOR (patrón de docx-templates). */
function loopTable(headers: string[], loopVar: string, list: string, fields: string[]): Table {
  const n = headers.length;
  const pad = (first: string) => [cell(first), ...Array.from({ length: n - 1 }, () => cell(''))];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((h) => cell(h, true)) }),
      new TableRow({ children: pad(`{FOR ${loopVar} IN ${list}}`) }),
      new TableRow({ children: fields.map((f) => cell(`{$${loopVar}.${f}}`)) }),
      new TableRow({ children: pad(`{END-FOR ${loopVar}}`) }),
    ],
  });
}

/** Párrafo centrado que solo contiene una ecuación OMML en modo display. */
const equation = (tag: string) => new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: tag })] });

/** Sección de texto: título + párrafos reales, solo si el bloque está activo y tiene contenido. */
const section = (title: string, flag: string, field: string) => [
  ctl(`{IF ${flag}}`),
  h1(title),
  p(`{parrafos(${field})}`),
  ctl('{END-IF}'),
];

const doc = new Document({
  creator: 'LabStation',
  title: 'Plantilla de informe — LabStation',
  styles: {
    default: {
      document: {
        run: { font: FONT, size: 22, color: INK },
        paragraph: { spacing: { line: 276, after: 160 } },
      },
      title: {
        run: { font: FONT, size: 36, bold: true, color: INK },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 240, after: 80, line: 240 } },
      },
      heading1: {
        run: { font: FONT, size: 28, bold: true, color: INK },
        paragraph: { spacing: { before: 360, after: 120, line: 240 }, keepNext: true, keepLines: true },
      },
      heading2: {
        run: { font: FONT, size: 24, bold: true, color: INK },
        paragraph: { spacing: { before: 240, after: 80, line: 240 }, keepNext: true, keepLines: true },
      },
    },
    paragraphStyles: [
      {
        id: 'Subtitle', name: 'Subtitle', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 26, color: '4A5163' },
        paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 360 } },
      },
      {
        id: 'Caption', name: 'caption', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 18, italics: true, color: '4A5163' },
        paragraph: { spacing: { before: 60, after: 200, line: 240 } },
      },
      {
        id: 'HeaderInfo', name: 'Header info', basedOn: 'Normal', next: 'Normal',
        paragraph: { spacing: { after: 40, line: 240 } },
      },
      {
        id: 'TableText', name: 'Table text', basedOn: 'Normal',
        run: { size: 19 },
        paragraph: { spacing: { after: 0, line: 240 } },
      },
      {
        id: 'StepTitle', name: 'Step title', basedOn: 'Normal', next: 'Normal',
        run: { bold: true, size: 20 },
        paragraph: { spacing: { before: 120, after: 0 }, keepNext: true },
      },
      {
        id: 'StepBody', name: 'Step body', basedOn: 'Normal',
        run: { size: 20 },
        paragraph: { spacing: { after: 60 }, indent: { left: 284 } },
      },
    ],
  },
  sections: [
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      // «Página X de Y» (campos PAGE y NUMPAGES): lo exige el Protocolo de Análisis (Manual 118, pág. 11, ítem 14).
      footers: {
        default: new Footer({
          children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ size: 18, color: '7C8493', children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] })],
          })],
        }),
      },
      children: [
        ctl('{IF mostrar_encabezado}'),
        ctl('{IF materia}'),
        p('{materia}', { bold: true, style: 'HeaderInfo', size: 24 }),
        ctl('{END-IF}'),
        ...labeledIf('Cuatrimestre: ', 'cuatrimestre'),
        ...labeledIf('Comisión: ', 'comision'),
        ...labeledIf('Turno: ', 'turno'),
        ...labeledIf('Fecha: ', 'fecha'),
        ...labeledIf('Grupo: ', 'grupo'),
        ctl('{IF integrantes}'),
        p('Integrantes:', { bold: true, style: 'HeaderInfo' }),
        p("{parrafos(integrantes, '', false)}", { style: 'HeaderInfo' }),
        ctl('{END-IF}'),
        ctl('{END-IF}'),

        p('Trabajo Práctico N° {numero_tp}', { style: 'Title' }),
        p('{titulo_tp}', { style: 'Subtitle' }),

        ...section('Objetivo', 'mostrar_objetivo', 'objetivo'),
        ...section('Marco teórico', 'mostrar_marco_teorico', 'marco_teorico'),
        ...section('Procedimiento', 'mostrar_procedimiento', 'procedimiento'),

        ctl('{IF mostrar_resultados}'),
        h1('Resultados y discusión'),
        p('{parrafos(resultados_discusion)}'),
        ctl('{END-IF}'),

        ctl('{IF mostrar_calibracion}'),
        h2('{calibracion_titulo}'),
        caption('Tabla 1. Patrones de calibración.'),
        ctl('{IF hay_replicas}'),
        loopTable(
          ['Nivel', '{calibracion_x}', 'Réplicas', 'Señal media', 's', 'RSD %'],
          'fila', 'tabla_calibracion',
          ['nivel', 'x', 'replicas', 'media', 's', 'rsd'],
        ),
        ctl('{END-IF}'),
        ctl('{IF !hay_replicas}'),
        loopTable(['Nivel', '{calibracion_x}', '{calibracion_y}'], 'fila', 'tabla_calibracion', ['nivel', 'x', 'media']),
        ctl('{END-IF}'),
        equation('{ecuacion_omml}'),
        equation('{r2_omml}'),
        ctl('{IF desarrollo_completo}'),
        ctl('{FOR prm IN parametros}'),
        new Paragraph({ children: [new TextRun({ text: '{$prm.nombre}: ' }), new TextRun({ text: '{$prm.simbolo_omml}' }), new TextRun({ text: ' = {$prm.valor}' })] }),
        ctl('{END-FOR prm}'),
        ctl('{END-IF}'),
        new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new TextRun({ text: '{IMAGE grafico_calibracion()}' })] }),
        caption('Figura 1. Curva de calibración con banda de confianza al 95 %.', true),
        ctl('{IF mostrar_muestras}'),
        caption('Tabla 2. Muestras interpoladas (concentración ± semiamplitud del IC 95 %).'),
        ctl('{IF desarrollo_completo}'),
        loopTable(
          ['Muestra', 'Señal media', 'x₀', 's(x₀)', 'IC 95 %', 'FD', 'Concentración', 'IC 95 % muestra'],
          'mu', 'tabla_muestras',
          ['muestra', 'senal', 'x0', 's_x0', 'ic95', 'fd', 'concentracion', 'ic95_muestra'],
        ),
        ctl('{END-IF}'),
        ctl('{IF !desarrollo_completo}'),
        loopTable(['Muestra', 'Señal media', 'FD', 'Concentración ± IC 95 %'], 'mu', 'tabla_muestras', ['muestra', 'senal', 'fd', 'ic95_muestra']),
        ctl('{END-IF}'),
        ctl('{END-IF}'),
        ctl('{IF desarrollo_completo}'),
        p("{parrafos(advertencias, '', false)}", { style: 'Caption' }),
        ctl('{END-IF}'),
        ctl('{END-IF}'),

        ctl('{IF mostrar_graficos}'),
        h2('Gráficos'),
        ctl('{FOR g IN graficos}'),
        new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new TextRun({ text: '{IMAGE imagen_grafico($g.id)}' })] }),
        caption('{$g.titulo}', true),
        ctl('{END-FOR g}'),
        ctl('{END-IF}'),

        ...section('Conclusiones', 'mostrar_conclusiones', 'conclusiones'),

        ctl('{IF mostrar_anexo}'),
        h1('Anexo de cálculos'),
        ctl('{FOR e IN anexo}'),
        h2('{$e.numero}. {$e.titulo}'),
        ctl('{FOR st IN $e.pasos}'),
        p('{$st.titulo}', { style: 'StepTitle' }),
        new Paragraph({ style: 'StepBody', children: [new TextRun({ text: '{$st.formula_omml}' })] }),
        new Paragraph({ style: 'StepBody', children: [new TextRun({ text: '{$st.sustitucion} = ' }), new TextRun({ text: '{$st.resultado}', bold: true }), new TextRun({ text: ' {$st.unidad}' })] }),
        ctl('{END-FOR st}'),
        ctl('{END-FOR e}'),
        ctl('{END-IF}'),
      ],
    },
  ],
});

const outDir = new URL('../public/templates/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const buf = await Packer.toBuffer(doc);
writeFileSync(new URL('informe-default.docx', outDir), buf);
console.log(`informe-default.docx generado (${buf.length} bytes)`);

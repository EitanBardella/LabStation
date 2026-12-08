/**
 * Genera public/templates/informe-default.docx: plantilla por defecto para docx-templates
 * (cmdDelimiter ['{', '}']). Cada etiqueta va en un único "run" para que Word no la fragmente.
 * Estructura del encabezado inspirada en el formato de informes UADE (sin datos personales).
 *
 * Uso: npx vite-node scripts/build-default-template.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import {
  AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, Table, TableCell,
  TableRow, TextRun, WidthType,
} from 'docx';

const FONT = 'Calibri';

const p = (text: string, opts: { bold?: boolean; center?: boolean; size?: number; after?: number } = {}) =>
  new Paragraph({
    alignment: opts.center ? AlignmentType.CENTER : AlignmentType.LEFT,
    spacing: { after: opts.after ?? 80 },
    children: [new TextRun({ text, bold: opts.bold, font: FONT, size: opts.size ?? 22 })],
  });

/** Párrafo con etiqueta + texto fijo (la etiqueta en su propio run). */
const labeled = (label: string, tag: string) =>
  new Paragraph({
    spacing: { after: 60 },
    children: [
      new TextRun({ text: label, bold: true, font: FONT, size: 22 }),
      new TextRun({ text: tag, font: FONT, size: 22 }),
    ],
  });

const heading = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    children: [new TextRun({ text, bold: true, font: FONT, size: 26 })],
  });

const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const borders = { top: border, bottom: border, left: border, right: border };

const cell = (text: string, bold = false) =>
  new TableCell({
    borders,
    children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text, bold, font: FONT, size: 18 })] })],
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

const doc = new Document({
  creator: 'LabStation',
  title: 'Plantilla de informe — LabStation',
  styles: { default: { document: { run: { font: FONT, size: 22 } } } },
  sections: [
    {
      properties: { page: { margin: { top: 1418, bottom: 1418, left: 1418, right: 1418 } } },
      children: [
        p('{materia} {cuatrimestre}', { bold: true }),
        p('{turno}', { bold: true }),
        labeled('FECHA: ', '{fecha}'),
        labeled('GRUPO: ', '{grupo}'),
        p('INTEGRANTES:', { bold: true, after: 40 }),
        p('{integrantes}'),
        p('', { after: 120 }),
        p('TRABAJO PRÁCTICO N° {numero_tp}', { bold: true, center: true, size: 28 }),
        p('{titulo_tp}', { bold: true, center: true, size: 28, after: 240 }),

        heading('Objetivo'),
        p('{objetivo}'),
        heading('Marco teórico'),
        p('{marco_teorico}'),
        heading('Procedimiento'),
        p('{procedimiento}'),
        heading('Resultados y discusión'),
        p('{resultados_discusion}'),

        p('{IF hay_calibracion}'),
        p('{calibracion_titulo}', { bold: true }),
        p('Tabla 1. Patrones de calibración (señal = media de réplicas de cada nivel).', { size: 18 }),
        loopTable(
          ['Nivel', '{calibracion_x}', 'Réplicas', 'Media', 's', 'RSD %', 'ŷ', 'Residuo'],
          'fila', 'tabla_calibracion',
          ['nivel', 'x', 'replicas', 'media', 's', 'rsd', 'y_ajustada', 'residuo'],
        ),
        p(''),
        labeled('Ecuación: ', '{ecuacion}'),
        labeled('R² = ', '{r2}'),
        labeled('r = ', '{r}'),
        labeled('s_y/x = ', '{s_yx}'),
        labeled('s_m = ', '{s_m}'),
        labeled('s_b = ', '{s_b}'),
        labeled('LOD = ', '{lod}'),
        labeled('LOQ = ', '{loq}'),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '{IMAGE grafico_calibracion()}', font: FONT })] }),
        p('Figura 1. Curva de calibración con banda de confianza al 95 %.', { center: true, size: 18 }),
        p('Tabla 2. Muestras interpoladas (IC 95 % = x0 ± t·s_x0; FD = factor de dilución).', { size: 18 }),
        loopTable(
          ['Muestra', 'Señal media', 'x0', 's_x0', 'IC 95 %', 'FD', 'Concentración', 'IC 95 % muestra'],
          'mu', 'tabla_muestras',
          ['muestra', 'senal', 'x0', 's_x0', 'ic95', 'fd', 'concentracion', 'ic95_muestra'],
        ),
        p('{advertencias}', { size: 18 }),
        p('{END-IF}'),

        p('{IF hay_graficos}'),
        p('Gráficos', { bold: true }),
        p('{FOR g IN graficos}'),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '{IMAGE imagen_grafico($g.id)}', font: FONT })] }),
        p('{$g.titulo}', { center: true, size: 18, after: 200 }),
        p('{END-FOR g}'),
        p('{END-IF}'),

        heading('Conclusiones'),
        p('{conclusiones}'),
        heading('Anexo de cálculos'),
        p('{anexo_calculos}', { size: 18 }),
      ],
    },
  ],
});

const outDir = new URL('../public/templates/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const buf = await Packer.toBuffer(doc);
writeFileSync(new URL('informe-default.docx', outDir), buf);
console.log(`informe-default.docx generado (${buf.length} bytes)`);

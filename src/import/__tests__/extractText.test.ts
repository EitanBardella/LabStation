import { describe, expect, it } from 'vitest';
import { Document, Packer, Paragraph } from 'docx';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { detectGuideKind, docxToText, GuideExtractError, pdfToText, SCANNED_PDF_MESSAGE } from '../extractText';
import { parseGuide } from '../../core/parser/guideParser';

/** Guía sintética de dos TPs (texto de prueba, no contenido teórico). */
const LINES = [
  'TRABAJO PRÁCTICO N° 1: Preparación de soluciones',
  'Objetivos:',
  'Objetivo del primer práctico.',
  'Procedimiento',
  'Paso único del primer práctico.',
  'TRABAJO PRÁCTICO N° 2: Espectrofotometría UV-Visible',
  'Objetivo',
  'Objetivo del segundo práctico.',
  'Marco teórico',
  'Fundamento del segundo práctico.',
  'Desarrollo experimental',
  'Desarrollo del segundo práctico.',
  'Cuestionario',
  'Pregunta que no se importa.',
];

function expectTwoTPs(text: string) {
  const r = parseGuide(text);
  expect(r.blocks.map((b) => [b.numero_tp, b.titulo_tp])).toEqual([
    ['1', 'Preparación de soluciones'],
    ['2', 'Espectrofotometría UV-Visible'],
  ]);
  const tp2 = r.blocks[1]!;
  expect(tp2.sections.objetivo).toBe('Objetivo del segundo práctico.');
  expect(tp2.sections.marco_teorico).toBe('Fundamento del segundo práctico.');
  expect(tp2.sections.procedimiento).toBe('Desarrollo del segundo práctico.');
  expect(JSON.stringify(r)).not.toContain('Pregunta');
}

const toArrayBuffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/** PDF 1.4 mínimo con una página, Helvetica y WinAnsiEncoding (permite Á y °). */
function buildPdf(lines: string[]): Uint8Array {
  const esc = (s: string) => s.replace(/([\()])/g, '\$1');
  const stream = ['BT', '/F1 11 Tf', '14 TL', '56 780 Td', ...lines.map((l, i) => `${i ? 'T* ' : ''}(${esc(l)}) Tj`), 'ET'].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

describe('Extracción de texto de guías (Node)', () => {
  it('DOCX con varios TPs → mammoth → parser', async () => {
    const doc = new Document({ sections: [{ children: LINES.map((t) => new Paragraph(t)) }] });
    const buf = await Packer.toBuffer(doc);
    const text = await docxToText(toArrayBuffer(new Uint8Array(buf)));
    expectTwoTPs(text);
  });

  it('PDF con varios TPs → pdf.js (legacy) → líneas → parser', async () => {
    const text = await pdfToText(pdfjs, toArrayBuffer(buildPdf(LINES)));
    expect(text.split('\n')[0]).toBe('TRABAJO PRÁCTICO N° 1: Preparación de soluciones');
    expectTwoTPs(text);
  });

  it('PDF sin texto (escaneado) → mensaje claro', async () => {
    await expect(pdfToText(pdfjs, toArrayBuffer(buildPdf([])))).rejects.toThrow(GuideExtractError);
    await expect(pdfToText(pdfjs, toArrayBuffer(buildPdf([])))).rejects.toThrow(SCANNED_PDF_MESSAGE);
  });

  it('detecta el tipo por la firma del archivo', () => {
    expect(detectGuideKind('guia.pdf', new TextEncoder().encode('%PDF-1.7'))).toBe('pdf');
    expect(detectGuideKind('guia.docx', new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('docx');
    expect(detectGuideKind('guia.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBeNull();
  });
});

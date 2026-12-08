/**
 * Extracción de texto de guías de TP (.pdf / .docx) 100 % local.
 * pdf.js y mammoth se cargan bajo demanda (import dinámico) para no pesar en el arranque.
 */
import { pagesToText, type PdfTextItem } from '../core/parser/pdfLines';

export class GuideExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GuideExtractError';
  }
}

export const SCANNED_PDF_MESSAGE = 'El PDF no tiene texto seleccionable (parece escaneado). El reconocimiento de texto (OCR) no está disponible sin conexión: probá con la versión .docx de la guía o copiá el texto a mano.';

/** Subconjunto de la API de pdf.js que se usa (sirve para el build moderno y el legacy). */
interface PdfJsLike {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean; disableFontFace?: boolean }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
    }>;
    destroy(): Promise<void>;
  };
}

interface RawTextItem { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean }

/** Lee todas las páginas con pdf.js y las convierte en líneas de texto. */
export async function pdfToText(pdfjs: PdfJsLike, data: ArrayBuffer): Promise<string> {
  // isEvalSupported: false → no se compila código a partir del PDF (mitigación CVE-2024-4367)
  const task = pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: true });
  try {
    const doc = await task.promise;
    const pages: PdfTextItem[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items
        .filter((it): it is RawTextItem => typeof (it as RawTextItem).str === 'string')
        .map((it) => ({
          str: it.str!,
          x: it.transform?.[4] ?? 0,
          y: it.transform?.[5] ?? 0,
          width: it.width,
          height: it.height || Math.abs(it.transform?.[3] ?? 10),
          hasEOL: it.hasEOL,
        })));
    }
    const text = pagesToText(pages);
    if (text.replace(/\s/g, '').length < 20) throw new GuideExtractError(SCANNED_PDF_MESSAGE);
    return text;
  } finally {
    await task.destroy();
  }
}

/** Texto plano de un .docx (párrafos separados por líneas en blanco). */
export async function docxToText(data: ArrayBuffer): Promise<string> {
  const mammoth = (await import('mammoth')).default;
  // En el navegador mammoth lee un ArrayBuffer; en Node (tests) necesita un Buffer.
  const NodeBuffer = (globalThis as { Buffer?: { from(a: ArrayBuffer): unknown } }).Buffer;
  const input = { arrayBuffer: data, ...(NodeBuffer ? { buffer: NodeBuffer.from(data) } : {}) };
  const res = await mammoth.extractRawText(input);
  return res.value;
}

export type GuideFileKind = 'pdf' | 'docx';

export function detectGuideKind(name: string, head: Uint8Array): GuideFileKind | null {
  const ascii = String.fromCharCode(...head.subarray(0, 5));
  if (ascii.startsWith('%PDF')) return 'pdf';
  if (head[0] === 0x50 && head[1] === 0x4b) return /\.docx$/i.test(name) || !/\.\w+$/.test(name) ? 'docx' : null; // ZIP
  return null;
}

/** Punto de entrada en el navegador: detecta el tipo y extrae el texto. */
export async function extractGuideText(file: File): Promise<{ kind: GuideFileKind; text: string }> {
  const data = await file.arrayBuffer();
  const kind = detectGuideKind(file.name, new Uint8Array(data.slice(0, 8)));
  if (!kind) throw new GuideExtractError('Formato no admitido: elegí un archivo .pdf o .docx (los .doc antiguos no se pueden leer; guardalo como .docx).');
  if (kind === 'docx') {
    const text = await docxToText(data);
    if (!text.trim()) throw new GuideExtractError('El .docx no tiene texto.');
    return { kind, text };
  }
  const [pdfjs, { PDF_WORKER_URL }] = await Promise.all([import('pdfjs-dist'), import('./pdfWorker')]);
  pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
  return { kind, text: await pdfToText(pdfjs as unknown as PdfJsLike, data) };
}

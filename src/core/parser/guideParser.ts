/**
 * Parser determinista de guías de trabajos prácticos (sin red ni IA).
 * Recibe el texto plano extraído de un PDF o DOCX y detecta, para cada
 * "TRABAJO PRÁCTICO N° X", el número, el título, el objetivo, el marco
 * teórico y el procedimiento; del preámbulo, la materia, el cuatrimestre, el año y la comisión.
 */
import { metaFromFileName, parseGuideMeta, type GuideMeta } from './guideMeta';

export type GuideField = 'objetivo' | 'marco_teorico' | 'procedimiento';

export interface GuideBlock {
  numero_tp: string;
  titulo_tp: string;
  sections: Record<GuideField, string>;
  /** Qué campos se detectaron en el texto. */
  found: Record<GuideField | 'numero_tp' | 'titulo_tp', boolean>;
}

export interface GuideParseResult {
  blocks: GuideBlock[];
  /** Metadatos del encabezado de la guía (comunes a todos los TPs). */
  meta: GuideMeta;
}

const TP_HEADER = /^(?:TRABAJO\s+PR[AÁ]CTICO|T\.?\s?P\.?)\s*(?:N(?:ro)?\s*[°ºo.]*\s*)?(\d{1,2})\b\s*[:.\-–—]?\s*(.*)$/i;

type HeadingKind = GuideField | 'stop';

// Plural opcional escrito como "s", "/s" o "(s)": Objetivo/s, Objetivo(s), Objetivos.
const PL = String.raw`(?:s|\s*\/\s*s|\(s\))?`;

const HEADINGS: { kind: HeadingKind; re: RegExp }[] = [
  { kind: 'objetivo', re: new RegExp(String.raw`^(?:objetivo${PL}|prop[oó]sito${PL})(?:\s+(?:generales?|espec[ií]ficos?|del\s+(?:trabajo\s+pr[aá]ctico|tp|pr[aá]ctico)))?`, 'i') },
  { kind: 'marco_teorico', re: /^(?:marco\s+te[oó]rico|fundamentos?(?:\s+te[oó]ricos?)?|introducci[oó]n(?:\s+te[oó]rica)?|consideraciones\s+te[oó]ricas)/i },
  { kind: 'procedimiento', re: /^(?:desarrollo(?:\s+experimental)?|parte\s+experimental|marcha\s+anal[ií]tica|procedimientos?(?:\s+experimental(?:es)?)?|t[eé]cnicas?(?:\s+operatorias?)?|metodolog[ií]a(?:\s+experimental)?|materiales\s+y\s+(?:reactivos|m[eé]todos|equipos)|materiales|aparatos(?:\s+y\s+reactivos)?|reactivos(?:\s+y\s+materiales)?|equipos(?:\s+y\s+materiales)?)/i },
  { kind: 'stop', re: /^(?:resultados|expresi[oó]n\s+de\s+(?:los\s+)?resultados|datos\s+y\s+resultados|c[aá]lculos|cuestionario|bibliograf[ií]a|referencias|conclusi[oó]n(?:es)?|informe|preguntas|anexo|tratamiento\s+de\s+(?:los\s+)?datos|evaluaci[oó]n)/i },
];

/**
 * Numeración de encabezados: romana (I., II.), arábiga de uno o más niveles (1., 2.1., 2.II.)
 * o letra (a., b), C.). Siempre seguida de un separador, para no confundir "a la" con "a.".
 */
const NUMBERING = /^(?:(?:\d{1,2}|[IVX]{1,4}|[a-hA-H])(?:\s*\.\s*(?:\d{1,2}|[IVX]{1,4}))*\s*[.)\-–]\s*)/;

/** Normaliza el texto: espacios especiales, cortes con guion y numeración de página. */
export function normalizeGuideText(text: string): string[] {
  const t = text
    .replace(/\r\n?/g, '\n')
    .replace(/[   \t]/g, ' ')
    .replace(/­/g, '')
    .replace(/(\p{L})-\n\s*(\p{Ll})/gu, '$1$2');
  return t.split('\n')
    .map((l) => l.replace(/ {2,}/g, ' ').trim())
    .filter((l) => !/^(?:p[aá]gina\s*)?\d{1,3}(?:\s*(?:de|\/)\s*\d{1,3})?$/i.test(l));
}

interface Heading { kind: HeadingKind; label: string; rest: string }

/** Detecta si una línea es un encabezado de sección. */
export function matchHeading(line: string): Heading | null {
  const body = line.replace(NUMBERING, '');
  const numbered = body.length < line.length;
  for (const h of HEADINGS) {
    const m = h.re.exec(body);
    if (!m) continue;
    const label = m[0].trim();
    const after = body.slice(m[0].length);
    // "Objetivo: …", "I. Objetivo. …": el texto que sigue al separador ya es contenido.
    const sep = /^\s*[:.]\s*(.*)$/.exec(after);
    if (sep) return { kind: h.kind, label, rest: sep[1]!.trim() };
    const rest = after.trim();
    // Sin separador: la línea tiene que ser solo el encabezado…
    if (rest === '' || /^(?:utilizad[oa]s|empleados?|necesarios?)$/i.test(rest)) {
      return { kind: h.kind, label: body.trim(), rest: '' };
    }
    // …salvo que esté numerado y el PDF haya pegado el párrafo a continuación ("I. OBJETIVO Determinar …").
    if (numbered && h.kind !== 'stop' && rest.length >= 25 && /^\p{Lu}/u.test(rest) && /^\p{Lu}+$/u.test(label.replace(/[\s/()]/g, ''))) {
      return { kind: h.kind, label, rest };
    }
  }
  return null;
}

const BULLET = /^(?:[-–•·*▪◦]|\d{1,2}[.)]|[a-h][.)])\s/;

/** Une líneas cortadas por el ancho de página en párrafos; respeta viñetas y líneas en blanco. */
export function reflow(lines: readonly string[]): string {
  const paras: string[] = [];
  let cur = '';
  const flush = () => { if (cur) paras.push(cur); cur = ''; };
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') { flush(); continue; }
    if (cur === '') { cur = line; continue; }
    if (BULLET.test(line) || /[.:;!?]$/.test(cur)) { flush(); cur = line; continue; }
    cur += ` ${line}`;
  }
  flush();
  return paras.join('\n');
}

const emptyBlock = (numero: string, titulo: string): GuideBlock => ({
  numero_tp: numero,
  titulo_tp: titulo,
  sections: { objetivo: '', marco_teorico: '', procedimiento: '' },
  found: { numero_tp: numero !== '', titulo_tp: titulo !== '', objetivo: false, marco_teorico: false, procedimiento: false },
});

function parseBody(lines: readonly string[], block: GuideBlock): void {
  type Part = { kind: GuideField; label: string; lines: string[] };
  const parts: Part[] = [];
  let current: Part | null = null;
  for (const line of lines) {
    const h = line ? matchHeading(line) : null;
    if (h) {
      if (h.kind === 'stop') { current = null; continue; }
      current = { kind: h.kind, label: h.label, lines: h.rest ? [h.rest] : [] };
      parts.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  for (const kind of ['objetivo', 'marco_teorico', 'procedimiento'] as const) {
    const ps = parts.filter((p) => p.kind === kind);
    if (ps.length === 0) continue;
    const texts = ps.map((p) => ({ label: p.label, text: reflow(p.lines) })).filter((p) => p.text !== '');
    if (texts.length === 0) continue;
    block.found[kind] = true;
    block.sections[kind] = texts.length === 1
      ? texts[0]!.text
      : texts.map((p) => `${p.label.replace(/:$/, '')}\n${p.text}`).join('\n\n');
  }
}

const blockScore = (b: GuideBlock) => b.sections.objetivo.length + b.sections.marco_teorico.length + b.sections.procedimiento.length;

/**
 * Divide el texto en bloques de TP y extrae los campos de cada uno. Si el texto no trae la
 * materia o el año, se intentan deducir del nombre del archivo (guías de TP sueltas).
 */
export function parseGuide(text: string, opts: { fileName?: string } = {}): GuideParseResult {
  const lines = normalizeGuideText(text);
  const starts: { index: number; numero: string; rest: string }[] = [];
  lines.forEach((l, i) => {
    const m = TP_HEADER.exec(l);
    if (m && l.length <= 160) starts.push({ index: i, numero: m[1]!, rest: m[2]!.trim() });
  });

  const meta = parseGuideMeta(lines.slice(0, starts.length ? Math.min(starts[0]!.index, 30) || 30 : 30));
  if (opts.fileName && (!meta.materia || !meta.anio)) {
    const fromName = metaFromFileName(opts.fileName);
    if (!meta.materia && fromName.materia) { meta.materia = fromName.materia; meta.found.materia = true; }
    if (!meta.anio && fromName.anio) { meta.anio = fromName.anio; meta.found.anio = true; }
  }

  if (starts.length === 0) {
    const b = emptyBlock('', '');
    parseBody(lines, b);
    return { blocks: [b], meta };
  }

  const blocks: GuideBlock[] = [];
  starts.forEach((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1]!.index : lines.length;
    let bodyStart = s.index + 1;
    // Título: resto de la línea (sin puntos de índice) o la línea siguiente no vacía.
    let titulo = s.rest.replace(/\s*\.{3,}.*$/, '').replace(/^[“"«]|[”"»]$/g, '').trim();
    if (!titulo) {
      while (bodyStart < end && lines[bodyStart] === '') bodyStart++;
      const next = lines[bodyStart];
      if (next !== undefined && bodyStart < end && !matchHeading(next)) {
        titulo = next.replace(/^[“"«]|[”"»]$/g, '').trim();
        bodyStart++;
      }
    }
    const b = emptyBlock(s.numero, titulo);
    parseBody(lines.slice(bodyStart, end), b);
    blocks.push(b);
  });

  // Un mismo número puede aparecer en un índice: se conserva el bloque con más contenido.
  const byNumber = new Map<string, GuideBlock>();
  for (const b of blocks) {
    const prev = byNumber.get(b.numero_tp);
    if (!prev || blockScore(b) > blockScore(prev)) byNumber.set(b.numero_tp, b);
  }
  return { blocks: [...byNumber.values()].sort((a, b) => Number(a.numero_tp) - Number(b.numero_tp)), meta };
}

export type GuideOutlineItem =
  | { type: 'heading'; id: string; kind: GuideField | 'stop' | 'tp'; text: string }
  | { type: 'para'; id: string; text: string };

/**
 * La guía original como encabezados y párrafos, para leerla dentro de la app: los encabezados
 * (TP, objetivo, procedimiento, …) permiten saltar a cada parte.
 */
export function guideOutline(text: string): GuideOutlineItem[] {
  const lines = normalizeGuideText(text);
  const items: GuideOutlineItem[] = [];
  let buf: string[] = [];
  let n = 0;
  const flush = () => {
    for (const p of reflow(buf).split('\n').filter(Boolean)) items.push({ type: 'para', id: `g${n++}`, text: p });
    buf = [];
  };
  for (const line of lines) {
    const tp = line.length <= 160 ? TP_HEADER.exec(line) : null;
    const h = tp ? null : line ? matchHeading(line) : null;
    if (tp || h) {
      flush();
      items.push({ type: 'heading', id: `g${n++}`, kind: tp ? 'tp' : h!.kind, text: line });
      if (h?.rest) buf.push(h.rest);
      continue;
    }
    buf.push(line);
  }
  flush();
  return items;
}

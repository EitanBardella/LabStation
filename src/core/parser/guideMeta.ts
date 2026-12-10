/**
 * Metadatos de una guía de TP (materia, cuatrimestre, año, comisión) a partir del
 * preámbulo: las líneas antes del primer "TRABAJO PRÁCTICO N° X" (o las primeras 30).
 * Heurística determinista: rótulos explícitos primero, vocabulario académico después.
 */

export interface GuideMeta {
  materia: string;
  /** "1°" o "2°" (vacío si no figura). */
  cuatrimestre: string;
  anio: string;
  comision: string;
  found: { materia: boolean; cuatrimestre: boolean; anio: boolean; comision: boolean };
}

const LABELED_SUBJECT = /^(?:materia|asignatura|c[aá]tedra|curso|espacio\s+curricular)\s*[:\-–—]\s*(.+)$/i;
const SUBJECT_WORDS = /\b(?:qu[ií]mica|f[ií]sica|an[aá]lisis|fisicoqu[ií]mica|bioqu[ií]mica|instrumental|laboratorio\s+de|biolog[ií]a|microbiolog[ií]a|farmacolog[ií]a|farmacognosia|toxicolog[ií]a|bromatolog[ií]a|electroqu[ií]mica|espectroscop[ií]a|operaciones\s+unitarias|termodin[aá]mica|matem[aá]tica)\b/i;
const INSTITUTION = /\b(?:universidad|facultad|departamento|instituto|escuela|colegio|carrera\s+de|licenciatura|ingenier[ií]a\s+en|secretar[ií]a)\b/i;
const NOT_SUBJECT = /\b(?:gu[ií]a|trabajos?\s+pr[aá]cticos?|t\.?\s?p\.?\s*n|cuatrimestre|comisi[oó]n|ciclo\s+lectivo|docentes?|profesor|jtp|ayudantes?)\b/i;

const CUATRI = /\b(1|2|primer|segundo)\s*(?:er|ro|°|º|do|o)?\s*cuatrimestre\b|\bcuatrimestre\s*(?:n[°º.]?\s*)?[:\-–]?\s*(1|2)\b/i;
const YEAR_CTX = /(?:ciclo\s+lectivo|a[ñn]o|cuatrimestre)[^\d]{0,30}((?:19|20)\d{2})\b/i;
const YEAR = /\b((?:19|20)\d{2})\b/;
const COMISION = /\bcomisi[oó]n\s*(?:n[°º.]?\s*|nro\.?\s*)?[:\-–]?\s*([A-Z0-9][\w-]{0,8})/i;

/** Quita separadores al principio/final de un fragmento ("Química – 2° C" → partes). */
const clean = (s: string) => s.replace(/^[\s\-–—|·•:,]+|[\s\-–—|·•:,]+$/g, '').replace(/\s{2,}/g, ' ');

/** "Guía Experimental de Química Analítica" → "Química Analítica" (el título de la guía nombra la materia). */
const GUIDE_PREFIX = /^gu[ií]a(?:\s+(?:experimental|pr[aá]ctica|de\s+trabajos?\s+pr[aá]cticos?|de\s+laboratorio|de\s+pr[aá]cticas))*\s+(?:de|para)\s+(?:la\s+|el\s+)?/i;

/** Primer fragmento de la línea con vocabulario de asignatura (las líneas suelen ir "Materia – 2° Cuatrimestre"). */
function subjectFrom(line: string): string | null {
  const parts = line.split(/\s+[\-–—|·•]\s+|\s{3,}/).map(clean).filter(Boolean);
  for (const raw of parts) {
    const part = clean(raw.replace(GUIDE_PREFIX, ''));
    if (part.length > 90 || INSTITUTION.test(part) || NOT_SUBJECT.test(part)) continue;
    if (SUBJECT_WORDS.test(part)) return part;
  }
  return null;
}

/** Palabras que suelen escribirse sin tilde en nombres de archivo. */
const ACCENTED: Record<string, string> = {
  quimica: 'Química', analitica: 'Analítica', fisica: 'Física', fisicoquimica: 'Fisicoquímica', bioquimica: 'Bioquímica',
  organica: 'Orgánica', inorganica: 'Inorgánica', biologia: 'Biología', microbiologia: 'Microbiología',
  farmacologia: 'Farmacología', toxicologia: 'Toxicología', bromatologia: 'Bromatología', electroquimica: 'Electroquímica',
  espectroscopia: 'Espectroscopía', analisis: 'Análisis', tecnica: 'Técnica', termodinamica: 'Termodinámica',
  matematica: 'Matemática', guia: 'Guía', practico: 'Práctico', practicos: 'Prácticos', practica: 'Práctica',
};
const CONNECTORS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en']);
const FILE_STOP = /^(?:tp\d*|trabajos?|pr[aá]cticos?|n[°º]?|nro|cuatrimestre|comisi[oó]n|version|v\d+|final|borrador|copia|\d+)$/i;

/**
 * Materia y año a partir del nombre del archivo, para guías sueltas cuyo texto no los trae.
 * "Guia_Experimental_de_Quimica_Analitica_2023.pdf" → { materia: "Química Analítica", anio: "2023" }.
 */
export function metaFromFileName(fileName: string): { materia: string; anio: string } {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_.\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const anio = YEAR.exec(base)?.[1] ?? '';
  const words = base.replace(YEAR, ' ').split(' ').filter(Boolean).map((w) => {
    const lower = w.toLowerCase();
    if (ACCENTED[lower]) return ACCENTED[lower];
    if (CONNECTORS.has(lower)) return lower;
    if (/^[IVX]+$/.test(w)) return w; // "Química II"
    return w.charAt(0).toUpperCase() + w.slice(1);
  });
  const start = words.findIndex((w) => SUBJECT_WORDS.test(w));
  if (start < 0) return { materia: '', anio };
  const taken: string[] = [];
  for (const w of words.slice(start)) {
    if (FILE_STOP.test(w) || /^gu[ií]a$/i.test(w)) break;
    taken.push(w);
  }
  while (taken.length && CONNECTORS.has(taken[taken.length - 1]!)) taken.pop();
  return { materia: taken.join(' '), anio };
}

export function parseGuideMeta(preamble: readonly string[]): GuideMeta {
  const lines = preamble.map((l) => l.trim()).filter(Boolean).slice(0, 30);
  const meta: GuideMeta = {
    materia: '', cuatrimestre: '', anio: '', comision: '',
    found: { materia: false, cuatrimestre: false, anio: false, comision: false },
  };

  for (const l of lines) {
    const m = LABELED_SUBJECT.exec(l);
    if (m) { meta.materia = clean(m[1]!); break; }
  }
  if (!meta.materia) {
    for (const l of lines) {
      const s = subjectFrom(l);
      if (s) { meta.materia = s; break; }
    }
  }

  const text = lines.join('\n');
  const c = CUATRI.exec(text);
  if (c) {
    const raw = (c[1] ?? c[2] ?? '').toLowerCase();
    meta.cuatrimestre = raw === '1' || raw === 'primer' ? '1°' : '2°';
  }
  const y = YEAR_CTX.exec(text) ?? YEAR.exec(text);
  if (y) meta.anio = y[1]!;
  const k = COMISION.exec(text);
  if (k) meta.comision = k[1]!.toUpperCase() === k[1] ? k[1]! : k[1]!.toUpperCase();

  meta.found = { materia: meta.materia !== '', cuatrimestre: meta.cuatrimestre !== '', anio: meta.anio !== '', comision: meta.comision !== '' };
  return meta;
}

/** Texto para el campo "cuatrimestre" del TP: "2° cuatrimestre 2026", "2026" o "". */
export function cuatrimestreText(meta: Pick<GuideMeta, 'cuatrimestre' | 'anio'>): string {
  if (meta.cuatrimestre && meta.anio) return `${meta.cuatrimestre} cuatrimestre ${meta.anio}`;
  if (meta.cuatrimestre) return `${meta.cuatrimestre} cuatrimestre`;
  return meta.anio;
}

/**
 * Parseo de datos pegados desde Excel (TSV) o CSV (coma o punto y coma).
 * Acepta coma decimal cuando el separador de campos no es la coma.
 */

export type Delimiter = '\t' | ';' | ',';

export function detectDelimiter(text: string): Delimiter {
  const firstLines = text.split(/\r?\n/).slice(0, 10).join('\n');
  if (firstLines.includes('\t')) return '\t';
  if (firstLines.includes(';')) return ';';
  return ',';
}

/** Divide en filas y celdas (soporta comillas dobles estilo CSV). */
export function splitTable(text: string, delimiter: Delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/**
 * Convierte texto a número. Admite "0,437", "1.5e-4", "1,5E-04", "1.5×10^-4", "1.5x10-4".
 * Devuelve null si está vacío y NaN si no es numérico.
 */
export function parseNumber(raw: string, decimalComma: boolean): number | null {
  let s = raw.trim().replace(/\s+/g, '').replace(/−/g, '-');
  if (s === '') return null;
  s = s.replace(/[×x·*]10\^?([+-]?\d+)$/i, 'e$1');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Ambos presentes: el último es el separador decimal, el otro es de miles
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = decimalComma || (s.match(/,/g) ?? []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export interface ParsedGrid {
  header: string[] | null;
  rows: (number | null)[][];
  delimiter: Delimiter;
  /** Celdas no numéricas encontradas (fila, columna, texto) fuera del encabezado. */
  invalid: { row: number; col: number; text: string }[];
}

export function parsePastedGrid(text: string): ParsedGrid {
  const delimiter = detectDelimiter(text);
  const decimalComma = delimiter !== ',';
  const table = splitTable(text, delimiter);
  let header: string[] | null = null;
  let body = table;
  const first = table[0];
  // Es encabezado si ninguna celda no vacía de la primera fila es numérica
  const nonEmpty = first?.filter((c) => c.trim() !== '') ?? [];
  if (first && nonEmpty.length > 0 && nonEmpty.every((c) => Number.isNaN(parseNumber(c, decimalComma)))) {
    header = first.map((c) => c.trim());
    body = table.slice(1);
  }
  const invalid: ParsedGrid['invalid'] = [];
  const rows = body.map((r, ri) =>
    r.map((c, ci) => {
      const v = parseNumber(c, decimalComma);
      if (v !== null && Number.isNaN(v)) {
        invalid.push({ row: ri, col: ci, text: c });
        return null;
      }
      return v;
    }),
  );
  return { header, rows, delimiter, invalid };
}

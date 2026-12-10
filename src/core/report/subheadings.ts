/**
 * Subtítulos internos de las secciones de texto libre (objetivo, procedimiento, …).
 *
 * Las guías traen rótulos dentro de una sección ("Aparatos", "Reactivos", "2.I. Sensibilidad y
 * acidez.", "Preparación de la serie de diluciones.") que en el informe deben verse como
 * subtítulos y no como texto corriente. El usuario también puede marcarlos a mano con
 * "**Subtítulo**" o "### Subtítulo".
 *
 * IMPORTANTE: la función es autocontenida (no usa nada fuera de su cuerpo) porque se serializa
 * con toString() dentro del iframe aislado que genera el .docx (ver report/sandboxFrame). La vista
 * previa A4 usa la misma función, así que ambas marcan las mismas líneas.
 */
export interface RichLine {
  text: string;
  /** La línea es un subtítulo interno (negrita, con aire arriba y unida al párrafo siguiente). */
  sub: boolean;
}

export function splitRichLines(input: unknown): RichLine[] {
  const MAX = 85;
  // Rótulos habituales de una guía de laboratorio (solos en la línea).
  const LABEL = /^(?:aparatos?|materiales?|reactivos?|equipos?|instrumental|insumos|drogas|soluciones?|muestras?|procedimientos?|t[eé]cnicas?(?:\s+operatorias?)?|marcha\s+anal[ií]tica|parte\s+experimental|desarrollo(?:\s+experimental)?|objetivos?|fundamentos?(?:\s+te[oó]ricos?)?|c[aá]lculos|observaciones|precauciones|preparaci[oó]n\s+de\b.*|esquema\s+de\b.*)$/i;
  // Numeración de subsección: 2.1. / 2.I. / 2.II / III.
  const MULTI = /^(?:\d{1,2}\s*\.\s*(?:\d{1,2}|[IVX]{1,4})(?:\s*\.\s*(?:\d{1,2}|[IVX]{1,4}))*\.?|[IVX]{1,4}\.)\s+\S/;
  // Letra: a. / b) — los pasos ("a. Pesar 4 g de NaOH.") quedan como texto: sin cifras y ≤ 6 palabras.
  const LETTER = /^[a-hA-H][.)]\s+(.+)$/;
  const MD_BOLD = /^\*\*(.+?)\*\*:?$/;
  const MD_HASH = /^#{1,6}\s+(.+?)\s*#*$/;

  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const out: RichLine[] = [];
  const lines = String(input == null ? '' : input).split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') continue;
    const md = MD_BOLD.exec(line) || MD_HASH.exec(line);
    if (md) { out.push({ text: md[1]!.trim(), sub: true }); continue; }
    let sub = false;
    if (line.length < MAX) {
      const bare = line.replace(/[.:]\s*$/, '');
      const letter = LETTER.exec(line);
      if (LABEL.test(bare)) sub = true;
      else if (MULTI.test(line)) sub = true;
      else if (letter) sub = words(letter[1]!) <= 6 && !/\d/.test(letter[1]!);
      // "Soluciones a preparar:" — rótulo corto que presenta una lista.
      else if (/:$/.test(line) && words(line) <= 10) sub = true;
    }
    out.push({ text: line, sub });
  }
  return out;
}

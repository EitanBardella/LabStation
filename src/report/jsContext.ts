/**
 * Funciones que la plantilla puede invocar: {IMAGE grafico_calibracion()},
 * {IMAGE imagen_grafico($g.id)} y {parrafos(objetivo)} (un párrafo <w:p> real por línea).
 * `delim` es el literalXmlDelimiter configurado en createReport (ver core/report/xmlLiteral). Se serializa con toString() dentro del iframe
 * aislado (no puede depender de nada externo) y se reutiliza en los tests de Node.
 */
export interface ReportImage {
  base64: string;
  widthCm: number;
  heightCm: number;
}

/** Línea de texto con su marca de subtítulo (ver core/report/subheadings). */
type SplitLines = (text: unknown) => { text: string; sub: boolean }[];

export function buildJsContext(image: ReportImage | null, charts: Record<string, ReportImage>, delim: string, splitLines: SplitLines) {
  function toDocx(im: ReportImage | null | undefined) {
    if (!im) return undefined;
    return { width: im.widthCm, height: im.heightCm, data: im.base64, extension: '.png' };
  }
  return {
    grafico_calibracion: function () { return toDocx(image); },
    imagen_grafico: function (id: string) {
      return toDocx(Object.prototype.hasOwnProperty.call(charts, id) ? charts[id] : undefined);
    },
    /**
     * Divide el texto en párrafos reales: cierra el <w:p> actual y abre otro por cada línea
     * (estilo opcional, ej. "ListParagraph"). Los subtítulos internos ("Reactivos", "2.1. …",
     * "**…**") salen en negrita, con 6 pt arriba y unidos al párrafo siguiente. El texto queda
     * fuera de los delimitadores, así que docx-templates lo escapa. Con subtitulos=false (lista de
     * integrantes) cada línea es un párrafo común.
     */
    parrafos: function (text: unknown, estilo?: string, subtitulos?: boolean) {
      const lines = splitLines(text).map(function (l) { return subtitulos === false ? { text: l.text, sub: false } : l; });
      const pStyle = estilo ? '<w:pStyle w:val="' + String(estilo).replace(/[^\w-]/g, '') + '"/>' : '';
      const pPr = pStyle ? '<w:pPr>' + pStyle + '</w:pPr>' : '';
      const subPPr = '<w:pPr>' + pStyle + '<w:keepNext/><w:spacing w:before="120" w:after="40"/></w:pPr>';
      const openRun = function (bold: boolean) { return '<w:r>' + (bold ? '<w:rPr><w:b/></w:rPr>' : '') + '<w:t xml:space="preserve">'; };
      let out = '';
      lines.forEach(function (l, i) {
        if (i === 0) {
          // La primera línea va en el párrafo de la plantilla; si es subtítulo, en un run en negrita.
          out += l.sub ? delim + '</w:t></w:r>' + openRun(true) + delim + l.text : l.text;
          return;
        }
        out += delim + '</w:t></w:r></w:p><w:p>' + (l.sub ? subPPr : pPr) + openRun(l.sub) + delim + l.text;
      });
      return out;
    },
  };
}

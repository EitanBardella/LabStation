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

export function buildJsContext(image: ReportImage | null, charts: Record<string, ReportImage>, delim: string) {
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
     * (estilo opcional, ej. "ListParagraph"). El texto queda fuera de los delimitadores, así
     * que docx-templates lo escapa.
     */
    parrafos: function (text: unknown, estilo?: string) {
      const lines = String(text == null ? '' : text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l !== ''; });
      const pPr = estilo ? '<w:pPr><w:pStyle w:val="' + String(estilo).replace(/[^\w-]/g, '') + '"/></w:pPr>' : '';
      const br = delim + '</w:t></w:r></w:p><w:p>' + pPr + '<w:r><w:t xml:space="preserve">' + delim;
      return lines.join(br);
    },
  };
}

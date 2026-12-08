/**
 * Funciones que la plantilla puede invocar: {IMAGE grafico_calibracion()} e
 * {IMAGE imagen_grafico($g.id)}. Se serializa con toString() dentro del iframe
 * aislado (no puede depender de nada externo) y se reutiliza en los tests de Node.
 */
export interface ReportImage {
  base64: string;
  widthCm: number;
  heightCm: number;
}

export function buildJsContext(image: ReportImage | null, charts: Record<string, ReportImage>) {
  function toDocx(im: ReportImage | null | undefined) {
    if (!im) return undefined;
    return { width: im.widthCm, height: im.heightCm, data: im.base64, extension: '.png' };
  }
  return {
    grafico_calibracion: function () { return toDocx(image); },
    imagen_grafico: function (id: string) {
      return toDocx(Object.prototype.hasOwnProperty.call(charts, id) ? charts[id] : undefined);
    },
  };
}

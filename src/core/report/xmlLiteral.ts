/**
 * XML crudo para docx-templates (opción literalXmlDelimiter). Lo que una etiqueta devuelve
 * entre dos delimitadores se escribe tal cual DENTRO del <w:t> donde estaba la etiqueta; el
 * resto se escapa. Por eso una ecuación cierra el run actual, inserta <m:oMath> y reabre otro.
 *
 * El delimitador es una secuencia que no aparece en texto de usuario (y se elimina de todos
 * los datos con stripDelimiter): con el "||" por defecto, un "||" tipeado rompía el informe.
 */
export const XML_DELIM = '⟦lx⟧';

/** Fragmento de XML crudo. */
export const lit = (xml: string): string => `${XML_DELIM}${xml}${XML_DELIM}`;

/** Quita el delimitador de un texto de usuario. */
export const stripDelimiter = (s: string): string => (s.includes(XML_DELIM) ? s.split(XML_DELIM).join('') : s);

const CLOSE_RUN = '</w:t></w:r>';
const OPEN_RUN = '<w:r><w:t xml:space="preserve">';

/** Inserta OMML (m:oMath o m:oMathPara) en el párrafo actual. */
export const injectOmml = (omml: string): string => (omml ? lit(`${CLOSE_RUN}${omml}${OPEN_RUN}`) : '');

/** Cierra el párrafo actual y abre uno nuevo (con estilo opcional). */
export function paragraphBreak(style?: string): string {
  const pPr = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : '';
  return lit(`${CLOSE_RUN}</w:p><w:p>${pPr}${OPEN_RUN}`);
}

/** Recorre un objeto de datos y quita el delimitador de todos los strings (texto de usuario). */
export function stripDelimiterDeep<T>(value: T): T {
  if (typeof value === 'string') return stripDelimiter(value) as T;
  if (Array.isArray(value)) return value.map(stripDelimiterDeep) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripDelimiterDeep(v)])) as T;
  }
  return value;
}

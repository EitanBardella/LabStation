/**
 * Completa los campos `*_omml` de ReportData con ecuaciones nativas de Word (OMML), ya
 * envueltas como XML crudo para docx-templates. Antes, quita el delimitador de XML de todo
 * el texto de usuario para que nadie pueda inyectar XML desde un campo del TP.
 */
import type { ReportData } from '../core/report/reportData';
import { injectOmml, stripDelimiterDeep } from '../core/report/xmlLiteral';
import { latexToOmml } from './math/latexToOmml';

export function attachOmml(raw: ReportData): ReportData {
  const data = stripDelimiterDeep(raw);
  return {
    ...data,
    ecuacion_omml: injectOmml(latexToOmml(data.ecuacion_latex, true)),
    r2_omml: injectOmml(latexToOmml(data.r2_latex, true)),
    parametros: data.parametros.map((p) => ({ ...p, simbolo_omml: injectOmml(latexToOmml(p.simbolo_latex)) })),
    anexo: data.anexo.map((e) => ({
      ...e,
      pasos: e.pasos.map((s) => ({ ...s, formula_omml: injectOmml(latexToOmml(s.formula_latex)) || s.formula })),
    })),
  };
}

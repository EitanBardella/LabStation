import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { latexToOmml } from '../math/latexToOmml';
import { mathmlToOmml, OMML_NS } from '../math/mathmlToOmml';
import { formulaToLatex } from '../../core/math/formulaToLatex';

function wellFormed(xml: string): boolean {
  let ok = true;
  new DOMParser({ onError: () => { ok = false; } }).parseFromString(xml, 'text/xml');
  return ok;
}

describe('LaTeX → OMML', () => {
  it('x0 = (ȳ0 − b)/m: fracción, barra y subíndices', () => {
    const o = latexToOmml('x_0=\\frac{\\bar{y}_0-b}{m}');
    expect(o.startsWith(`<m:oMath xmlns:m="${OMML_NS}">`)).toBe(true);
    expect(o).toContain('<m:f><m:num>');
    expect(o).toContain('<m:bar>');
    expect(o).toContain('<m:sSub><m:e>');
    expect(wellFormed(o)).toBe(true);
  });
  it('raíz, sombrero y potencia', () => {
    const o = latexToOmml('s_{y/x}=\\sqrt{\\frac{\\sum (y_i-\\hat{y}_i)^2}{n-2}}');
    expect(o).toContain('<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr>');
    expect(o).toContain('<m:acc><m:accPr><m:chr m:val="\u0302"/>');
    expect(o).toContain('<m:sSup>');
    expect(wellFormed(o)).toBe(true);
  });
  it('modo display: m:oMathPara centrado', () => {
    const o = latexToOmml('y = mx + b', true);
    expect(o).toMatch(/^<m:oMathPara xmlns:m="[^"]+"><m:oMathParaPr><m:jc m:val="center"\/>/);
    expect(wellFormed(o)).toBe(true);
  });
  it('escapa caracteres XML del texto', () => {
    const o = mathmlToOmml('<math><mi>a</mi><mo>&lt;</mo><mi>b</mi></math>');
    expect(o).toContain('<m:t xml:space="preserve">&lt;</m:t>');
    expect(wellFormed(o)).toBe(true);
  });
  it('identificadores de varias letras y números en redonda', () => {
    const o = latexToOmml('\\mathrm{LOD}=3.3');
    expect(o).toContain('<m:rPr><m:sty m:val="p"/></m:rPr><m:t xml:space="preserve">LOD</m:t>');
  });
  it('LaTeX inválido devuelve vacío en lugar de lanzar', () => {
    expect(latexToOmml('\\frac{')).toBe('');
  });
  it('todas las fórmulas de regresión convierten a OMML bien formado', () => {
    for (const f of ['Sxx = Σ(xᵢ − x̄)²', 'm = Sxy / Sxx', 'r = Sxy / √(Sxx · Syy)', 's_b = s_y/x · √(Σxᵢ² / (n · Sxx))', 'E = E⁰ − (2.303·R·T / n·F) · log Q']) {
      const o = latexToOmml(formulaToLatex(f));
      expect(o, f).not.toBe('');
      expect(wellFormed(o), f).toBe(true);
    }
  });
});

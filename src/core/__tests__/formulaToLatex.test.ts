import { describe, expect, it } from 'vitest';
import { formulaToLatex, stepLatex } from '../math/formulaToLatex';

describe('formulaToLatex', () => {
  it('fracciones con numerador de varios factores', () => {
    expect(formulaToLatex('C1 = C2 · V2 / V1')).toBe('C_{1} = \\frac{C_{2} \\cdot V_{2}}{V_{1}}');
  });
  it('barras, sumatorias y subíndices Unicode', () => {
    expect(formulaToLatex('x̄ = Σxᵢ / n')).toBe('\\bar{x} = \\frac{\\sum x_{i}}{n}');
    expect(formulaToLatex('b = ȳ − m · x̄')).toBe('b = \\bar{y} - m \\cdot \\bar{x}');
  });
  it('raíces y s_y/x', () => {
    expect(formulaToLatex('s_y/x = √(SSres / (n − 2))')).toBe('s_{y/x} = \\sqrt{\\frac{\\mathrm{SSres}}{n - 2}}');
    expect(formulaToLatex('s_m = s_y/x / √Sxx')).toBe('s_{m} = \\frac{s_{y/x}}{\\sqrt{\\mathrm{Sxx}}}');
  });
  it('superíndices y exponentes', () => {
    expect(formulaToLatex('R² = 1 − SSres / Syy')).toBe('R^{2} = 1 - \\frac{\\mathrm{SSres}}{\\mathrm{Syy}}');
    expect(formulaToLatex('T = 10⁻ᴬ')).toBe('T = {10}^{-A}');
  });
  it('unidades entre paréntesis y corchetes', () => {
    expect(formulaToLatex('c(mol/L) = c(mg/L) / (1000 · Mr)')).toBe('c (\\mathrm{mol/L}) = \\frac{c (\\mathrm{mg/L})}{1000 \\cdot \\mathrm{Mr}}');
    expect(formulaToLatex('Q = [red] / [ox]')).toBe('Q = \\frac{[\\mathrm{red}]}{[\\mathrm{ox}]}');
  });
  it('palabras en castellano como texto', () => {
    expect(formulaToLatex('λmax = λ tal que A(λ) es máxima')).toContain('\\text{ tal }');
  });
  it('stepLatex prefiere el LaTeX propio', () => {
    expect(stepLatex({ formula: 'a / b', latex: 'x' })).toBe('x');
    expect(stepLatex({ formula: 'a / b' })).toBe('\\frac{a}{b}');
  });
});

import { describe, expect, it } from 'vitest';
import { concentrationEquivalences, parseConcUnit } from '../solutions/equivalences';

const get = (list: { unit: string; value: number }[], u: string) => list.find((e) => e.unit === u)?.value;

describe('Equivalencias de concentración', () => {
  it('reconoce la escritura habitual de las unidades', () => {
    expect(parseConcUnit('M')).toBe('mol/L');
    expect(parseConcUnit('mol/L')).toBe('mol/L');
    expect(parseConcUnit('mmol/L')).toBe('mmol/L');
    expect(parseConcUnit('ppm')).toBe('mg/L');
    expect(parseConcUnit('% m/V')).toBe('% m/V');
    expect(parseConcUnit('mg/kg')).toBeNull();
  });
  it('dentro de la familia molar sin masa molar', () => {
    const e = concentrationEquivalences(0.1, 'mol/L');
    expect(get(e, 'mmol/L')).toBeCloseTo(100, 10);
    expect(get(e, 'µmol/L')).toBeCloseTo(1e5, 6);
    expect(get(e, 'mg/L')).toBeUndefined();
  });
  it('molar → másica con la masa molar (KMnO4, Mr = 158.034)', () => {
    const e = concentrationEquivalences(1e-3, 'mol/L', 158.034);
    expect(get(e, 'g/L')).toBeCloseTo(0.158034, 9);
    expect(get(e, 'mg/L')).toBeCloseTo(158.034, 6);
    expect(get(e, 'µg/mL')).toBeCloseTo(158.034, 6);
    expect(get(e, '% m/V')).toBeCloseTo(0.0158034, 9);
  });
  it('% m/V → g/L y mol/L', () => {
    const e = concentrationEquivalences(0.9, '% m/V', 58.44);
    expect(get(e, 'g/L')).toBeCloseTo(9, 10);
    expect(get(e, 'mol/L')).toBeCloseTo(9 / 58.44, 10);
  });
  it('unidad desconocida o valor no finito → sin equivalencias', () => {
    expect(concentrationEquivalences(1, 'N')).toEqual([]);
    expect(concentrationEquivalences(NaN, 'mol/L')).toEqual([]);
  });
});

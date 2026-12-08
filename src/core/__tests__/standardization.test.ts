import { describe, expect, it } from 'vitest';
import { primaryStandardMass, realNormality, standardizationSeries } from '../solutions/standardization';
import { roundTo } from '../format';
import { expectRel } from './helpers';

const Na2CO3 = { Mr: 105.9888, theta: 2 };

describe('Test obligatorio 3: estandarización de HCl con Na2CO3', () => {
  it('masa de Na2CO3 para gastar 19.0 mL de HCl 0.1 N → 0.1007 g', () => {
    const r = primaryStandardMass({ ...Na2CO3, N_nominal: 0.1, V_expected_mL: 19.0 });
    expect(roundTo(r.value, 4)).toBe(0.1007);
    expectRel(r.value, 0.1 * 0.019 * 105.9888 / 2, 1e-14); // sin redondeos intermedios
  });

  it('normalidad real con 0.1013 g y 17.6 mL → 0.1086 N', () => {
    const r = realNormality({ ...Na2CO3, mass_g: 0.1013, V_spent_mL: 17.6, N_nominal: 0.1 });
    expect(roundTo(r.value.N, 4)).toBe(0.1086);
    expectRel(r.value.N, (0.1013 * 2) / 105.9888 / 0.0176, 1e-14);
    expect(roundTo(r.value.factor!, 4)).toBe(1.0861);
  });

  it('el desarrollo muestra peso equivalente, equivalentes y normalidad', () => {
    const r = realNormality({ ...Na2CO3, mass_g: 0.1013, V_spent_mL: 17.6 });
    expect(r.steps.map((s) => s.title)).toEqual([
      'Peso equivalente del patrón',
      'Equivalentes de patrón',
      'Conversión de volumen',
      'Normalidad real del titulante',
    ]);
    expect(r.steps[0]!.result).toBe('52.99');
  });

  it('corrección por pureza del patrón', () => {
    const r = primaryStandardMass({ ...Na2CO3, purityPct: 99.5, N_nominal: 0.1, V_expected_mL: 19.0 });
    expectRel(r.value, (0.1 * 0.019 * 105.9888) / 2 / 0.995, 1e-14);
  });

  it('serie de valoraciones: media, s y factor', () => {
    const r = standardizationSeries({
      ...Na2CO3,
      N_nominal: 0.1,
      trials: [
        { mass_g: 0.1013, V_spent_mL: 17.6 },
        { mass_g: 0.1013, V_spent_mL: 17.6 },
      ],
    });
    expect(r.value.trials).toHaveLength(2);
    expect(roundTo(r.value.stats.mean, 4)).toBe(0.1086);
    expect(r.value.stats.s).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { cascadeDilution, dilution, dilutionBattery, dilutionBatteryFromTargets } from '../solutions/dilution';
import { CalcInputError } from '../types';
import { expectRel } from './helpers';

describe('Test obligatorio 1: batería de diluciones KMnO4', () => {
  const r = dilutionBattery({
    stockConc: 1.0e-3,
    unit: 'mol/L',
    finalV_mL: 100.0,
    aliquots_mL: [5, 10, 15, 20, 25],
  });
  const expected = [5.0e-5, 1.0e-4, 1.5e-4, 2.0e-4, 2.5e-4];

  it('concentraciones de los 5 matraces', () => {
    expect(r.value).toHaveLength(5);
    r.value.forEach((item, i) => expectRel(item.conc, expected[i]!, 1e-12));
  });

  it('genera un paso de desarrollo por matraz con fórmula y reemplazo', () => {
    expect(r.steps).toHaveLength(5);
    expect(r.steps[0]!.formula).toBe('C = C_patrón · V_alícuota / V_final');
    expect(r.steps[0]!.substitution).toContain('5.000 mL');
    expect(r.steps[0]!.substitution).toContain('100.0 mL');
    expect(r.warnings).toHaveLength(0);
  });

  it('factor de dilución de cada matraz', () => {
    expect(r.value.map((i) => i.dilutionFactor)).toEqual([20, 10, 100 / 15, 5, 4]);
  });

  it('inversa: alícuotas desde concentraciones objetivo', () => {
    const inv = dilutionBatteryFromTargets({ stockConc: 1.0e-3, unit: 'mol/L', finalV_mL: 100, targets: expected });
    inv.value.forEach((item, i) => expectRel(item.aliquot_mL, [5, 10, 15, 20, 25][i]!, 1e-12));
  });
});

describe('C1·V1 = C2·V2', () => {
  it('despeja cada una de las cuatro variables', () => {
    expectRel(dilution({ C1: 1e-3, V1_mL: 10, V2_mL: 100, unit: 'M' }).value.C2, 1e-4, 1e-14);
    expectRel(dilution({ C1: 1e-3, C2: 1e-4, V2_mL: 100, unit: 'M' }).value.V1_mL, 10, 1e-14);
    expectRel(dilution({ V1_mL: 10, C2: 1e-4, V2_mL: 100, unit: 'M' }).value.C1, 1e-3, 1e-14);
    expectRel(dilution({ C1: 1e-3, V1_mL: 10, C2: 1e-4, unit: 'M' }).value.V2_mL, 100, 1e-14);
  });

  it('exige exactamente una incógnita', () => {
    expect(() => dilution({ C1: 1, unit: 'M' })).toThrow(CalcInputError);
    expect(() => dilution({ C1: 1, V1_mL: 1, C2: 1, V2_mL: 1, unit: 'M' })).toThrow(CalcInputError);
  });

  it('advierte si C2 > C1', () => {
    const r = dilution({ C1: 1, V1_mL: 10, C2: 2, unit: 'M' });
    expect(r.warnings.map((w) => w.code)).toContain('concentration-exceeds-stock');
  });
});

describe('Diluciones en cascada', () => {
  it('cada etapa parte de la anterior', () => {
    const r = cascadeDilution({
      stockConc: 1000,
      unit: 'mg/L',
      stages: [
        { aliquot_mL: 10, finalV_mL: 100 },
        { aliquot_mL: 10, finalV_mL: 100 },
        { aliquot_mL: 5, finalV_mL: 50 },
      ],
    });
    expect(r.value.map((i) => i.conc)).toEqual([100, 10, 1]);
    expect(r.value.map((i) => i.dilutionFactor)).toEqual([10, 100, 1000]);
  });
});

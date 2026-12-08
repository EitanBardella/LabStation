/**
 * Preparación a partir de un reactivo líquido concentrado (pureza % p/p y densidad).
 */
import { CalcInputError, type CalcResult, type CalcStep, type Warning } from '../types';
import { q } from '../format';
import { step } from '../steps';

export interface ConcentratedReagentInput {
  /** Pureza del reactivo, % p/p. */
  purityPct: number;
  /** Densidad del reactivo, g/mL. */
  density_g_mL: number;
  /** Masa molar, g/mol. */
  Mr: number;
  /** Concentración objetivo. */
  targetConc: number;
  targetUnit: 'M' | 'N';
  /** Factor de equivalencia (requerido si targetUnit = 'N'). */
  theta?: number;
  /** Volumen final a preparar, mL. */
  targetV_mL: number;
}

export interface ConcentratedReagentOut {
  /** Molaridad del reactivo concentrado, mol/L. */
  stockM: number;
  /** Molaridad objetivo, mol/L. */
  targetM: number;
  /** Volumen de reactivo a medir, mL. */
  volumeToMeasure_mL: number;
  /** Masa equivalente de reactivo comercial (solución), g. */
  reagentMass_g: number;
}

export function concentratedReagent(
  input: ConcentratedReagentInput,
): CalcResult<ConcentratedReagentOut, ConcentratedReagentInput> {
  const { purityPct, density_g_mL: rho, Mr, targetConc, targetUnit, targetV_mL } = input;
  if (!(purityPct > 0 && purityPct <= 100)) throw new CalcInputError('La pureza debe estar entre 0 y 100 %', 'purityPct');
  if (!(rho > 0)) throw new CalcInputError('La densidad debe ser > 0', 'density_g_mL');
  if (!(Mr > 0)) throw new CalcInputError('Mr debe ser > 0', 'Mr');
  if (!(targetConc > 0)) throw new CalcInputError('La concentración objetivo debe ser > 0', 'targetConc');
  if (!(targetV_mL > 0)) throw new CalcInputError('El volumen final debe ser > 0', 'targetV_mL');

  const steps: CalcStep[] = [];
  const warnings: Warning[] = [];
  const stockM = (purityPct / 100) * rho * 1000 / Mr;
  steps.push(step(
    'Molaridad del reactivo concentrado',
    'C_conc = (pureza/100) · ρ · 1000 / Mr',
    `C_conc = (${q(purityPct, '%')}/100) · ${q(rho, 'g/mL')} · 1000 mL/L / ${q(Mr, 'g/mol')}`,
    stockM, 'mol/L',
  ));

  let targetM = targetConc;
  if (targetUnit === 'N') {
    const theta = input.theta;
    if (!(theta !== undefined && theta > 0)) throw new CalcInputError('Falta el factor de equivalencia θ', 'theta');
    targetM = targetConc / theta;
    steps.push(step('Molaridad objetivo', 'M = N / θ', `M = ${q(targetConc, 'eq/L')} / ${q(theta, 'eq/mol')}`, targetM, 'mol/L'));
  }

  const vol = (targetM * targetV_mL) / stockM;
  steps.push(step(
    'Volumen de reactivo concentrado a medir',
    'V_conc = C_final · V_final / C_conc',
    `V_conc = ${q(targetM, 'mol/L')} · ${q(targetV_mL, 'mL')} / ${q(stockM, 'mol/L')}`,
    vol, 'mL',
  ));
  const reagentMass = vol * rho;
  steps.push(step('Masa equivalente de reactivo', 'm = V_conc · ρ', `m = ${q(vol, 'mL')} · ${q(rho, 'g/mL')}`, reagentMass, 'g'));

  if (targetM > stockM) {
    warnings.push({ code: 'concentration-exceeds-stock', message: 'La concentración objetivo supera a la del reactivo concentrado.' });
  }
  return { value: { stockM, targetM, volumeToMeasure_mL: vol, reagentMass_g: reagentMass }, inputs: input, steps, warnings };
}

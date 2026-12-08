/** Conversiones explícitas de unidades. Internamente: volumen en L, masa en g. */

export type VolumeUnit = 'L' | 'mL' | 'µL';
export type MassUnit = 'kg' | 'g' | 'mg' | 'µg';

const VOLUME_TO_L: Record<VolumeUnit, number> = { L: 1, mL: 1e-3, 'µL': 1e-6 };
const MASS_TO_G: Record<MassUnit, number> = { kg: 1e3, g: 1, mg: 1e-3, 'µg': 1e-6 };

export const toL = (v: number, u: VolumeUnit): number => v * VOLUME_TO_L[u];
export const fromL = (v: number, u: VolumeUnit): number => v / VOLUME_TO_L[u];
export const toG = (m: number, u: MassUnit): number => m * MASS_TO_G[u];
export const fromG = (m: number, u: MassUnit): number => m / MASS_TO_G[u];

export const mLtoL = (v: number): number => v / 1000;
export const LtomL = (v: number): number => v * 1000;

/**
 * Tablas de Número Más Probable transcriptas del Manual UADE 118 (Cuaderno 118, 2024).
 * No agregar filas que no estén en el manual: lo que falta se calcula en mpn.ts y se rotula.
 */

/**
 * Anexo I.3 (pág. 144): serie 3×3. Índice NMP para 1 mL de 10⁻¹, 10⁻² y 10⁻³ (0,1; 0,01 y
 * 0,001 g de muestra). El manual no trae intervalos de confianza ni las filas 0-0-0 y 3-3-3.
 * Fórmula del manual: NMP/g = NMP tabla × inversa de la dilución de la serie del medio / 100.
 */
export const MPN_3X3_TABLE: Readonly<Record<string, number>> = {
  '0-1-0': 3.0,
  '1-0-0': 3.6, '1-1-0': 7.3, '1-2-0': 11, '1-2-1': 15, '1-3-0': 16, '1-3-1': 20,
  '2-0-0': 9.1, '2-0-1': 14, '2-1-0': 14, '2-1-1': 20, '2-2-0': 21, '2-2-1': 28, '2-3-0': 29, '2-3-1': 36,
  '3-0-0': 23, '3-0-1': 39, '3-0-2': 64, '3-0-3': 95, '3-1-0': 43, '3-1-1': 75, '3-1-2': 120,
  '3-2-0': 93, '3-2-1': 150, '3-2-2': 210, '3-2-3': 290, '3-3-0': 240, '3-3-1': 460, '3-3-2': 1100,
};

export interface TenTubeRow {
  index: number;
  /** Límites de confianza del 95 % (exactos, según el manual); null si no figuran. */
  lower: number | null;
  upper: number | null;
  /** Fila con un error de impresión en el manual. */
  erratum?: string;
}

/**
 * Anexo I.2 (pág. 143): 10 tubos con 10 mL de medio doble concentración sembrados con 10 mL de
 * muestra cada uno. NMP/100 mL. Fila 0: «< 1,1» (límite superior 3,4); fila 10: «> 23» (inferior 13).
 */
export const MPN_10_TUBES: Readonly<Record<number, TenTubeRow>> = {
  0: { index: 1.1, lower: null, upper: 3.4 },
  1: { index: 1.1, lower: 0.051, upper: 5.9 },
  2: { index: 2.2, lower: 0.37, upper: 8.2 },
  3: { index: 3.6, lower: 0.91, upper: 9.7 },
  4: { index: 5.1, lower: 1.6, upper: 13 },
  5: { index: 6.9, lower: 2.5, upper: 15 },
  // El manual imprime «9,2 | 3 | 3,6»: un límite superior menor que el índice es una errata.
  6: { index: 9.2, lower: null, upper: null, erratum: 'El intervalo de confianza de esta fila no está disponible: la tabla del Manual 118 (Anexo I.2) tiene una errata (límite superior 3,6 < índice 9,2).' },
  7: { index: 12, lower: 4.8, upper: 24 },
  8: { index: 16, lower: 5.8, upper: 34 },
  9: { index: 23, lower: 8.1, upper: 53 },
  10: { index: 23, lower: 13, upper: null },
};

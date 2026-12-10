/**
 * Criterios microbiológicos del Código Alimentario Argentino y tolerancias SENASA, transcriptos del
 * Manual UADE 118 (2024). Cada preset cita artículo y página del manual. No agregar valores que no
 * figuren en el manual: para otros estándares está el preset «Personalizado».
 *
 * Los límites expresados como «Mayor de X» (helados, Art. 1078) o como un único valor (pescados,
 * SENASA) se modelan como planes de 2 clases con n = 1, c = 0.
 */
import type { Criterion } from './samplingPlan';

export interface FoodPreset {
  id: string;
  group: 'Agua' | 'Lácteos' | 'Cárnicos' | 'Aves y pescados' | 'Personalizado';
  label: string;
  /** Norma citada en el informe, ej. "CAA, Art. 596". */
  source: string;
  /** Página del Manual 118 (numeración impresa). */
  page: number;
  matrix: 'g' | 'mL';
  criteria: Criterion[];
  note?: string;
}

type C = Omit<Criterion, 'id'>;
const three = (parameter: string, unit: string, n: number, c: number, m: number, M: number, extra: Partial<C> = {}): C => ({ parameter, unit, kind: '3-class', n, c, m, M, ...extra });
const two = (parameter: string, unit: string, n: number, c: number, m: number, extra: Partial<C> = {}): C => ({ parameter, unit, kind: '2-class', n, c, m, ...extra });
const absence = (parameter: string, amount: string, n: number, extra: Partial<C> = {}): C => ({ parameter, unit: `en ${amount}`, kind: 'presence', n, c: 0, ...extra });
const withIds = (list: C[]): Criterion[] => list.map((c, i) => ({ ...c, id: `c${i + 1}` }));

const SALMONELLA_25 = (n: number) => absence('Salmonella spp.', '25 g', n);
const LISTERIA_25 = (n: number) => absence('Listeria monocytogenes', '25 g', n);

// Art. 605, requisitos comunes de Salmonella y Listeria (n = 5, c = 0).
const cheese = (ct: [number, number, number], c45: [number, number, number], st: [number, number, number], extra: C[] = []): Criterion[] => withIds([
  three('Coliformes (30 °C)', 'UFC/g', 5, ct[0], ct[1], ct[2]),
  three('Coliformes (45 °C)', 'UFC/g', 5, c45[0], c45[1], c45[2]),
  three('Estafilococos coagulasa (+)', 'UFC/g', 5, st[0], st[1], st[2]),
  ...extra,
]);

// Art. 302: los embutidos y no embutidos frescos/cocidos comparten criterios (pág. 58–59).
const chacinadoFresco = (): Criterion[] => withIds([
  three('Escherichia coli', 'NMP/g', 5, 2, 1e2, 1e3),
  three('Estafilococos coagulasa positiva', 'UFC/g', 5, 2, 1e2, 1e3),
  three('Anaerobios sulfito reductores', 'UFC/g', 5, 2, 1e2, 1e3),
  absence('E. coli O157:H7/NM', '65 g', 5),
  absence('E. coli no O157 (STEC)', '65 g', 5),
  absence('Salmonella spp.', '10 g', 5),
]);
const chacinadoCocido = (): Criterion[] => withIds([
  three('Aerobios mesófilos', 'UFC/g', 5, 2, 1e4, 1e5),
  two('Escherichia coli', 'NMP/g', 5, 0, 3, { mStrict: true }),
  three('Estafilococos coagulasa positiva', 'UFC/g', 5, 1, 1e2, 1e3),
  three('Hongos y levaduras', 'UFC/g', 5, 2, 1e2, 1e3),
  three('Anaerobios sulfito reductores', 'UFC/g', 5, 1, 1e2, 1e3),
  absence('E. coli O157:H7/NM', '65 g', 5),
  SALMONELLA_25(5),
  LISTERIA_25(5),
]);

// Pollos, tolerancias SENASA (pág. 62): columnas húmedos, secos, trozado, subproducto crudo, rebozado.
const pollo = (
  mes: [number, number], ent: [number, number], ct: [number, number], ec: [number, number],
  sa: [number, number], asr: [number, number], hl: [number, number],
): Criterion[] => withIds([
  three('Aerobios mesófilos', 'UFC/g', 5, 2, mes[0], mes[1]),
  three('Enterobacterias', 'UFC/g', 5, 2, ent[0], ent[1]),
  three('Coliformes totales', 'UFC/g', 5, 2, ct[0], ct[1]),
  three('Escherichia coli', 'NMP/g', 5, 2, ec[0], ec[1]),
  three('Staphylococcus aureus coagulasa (+)', 'UFC/g', 5, 2, sa[0], sa[1]),
  three('Anaerobios sulfito reductores', 'UFC/g', 5, 2, asr[0], asr[1]),
  three('Hongos y levaduras', 'UFC/g', 5, 2, hl[0], hl[1]),
  SALMONELLA_25(5),
]);

const helado = (mes: number, ct: number, staph: number): Criterion[] => withIds([
  two('Bacterias mesófilas aerobias (PCA, 30 °C, 72 h)', 'UFC/g', 1, 0, mes),
  two('Bacterias coliformes', 'UFC/g', 1, 0, 1e2 * ct),
  two('Bacterias coliformes fecales', 'UFC/g', 1, 0, 1),
  two('Staphylococcus aureus coagulasa positiva', 'UFC/g', 1, 0, staph),
  absence('Salmonella', '50 g', 1),
  two('Hongos y levaduras', 'UFC/g', 1, 0, 100, {
    informative: 'Cuando el recuento de hongos y levaduras supera 100/g solo puede recomendarse verificar las prácticas de elaboración y la calidad de las materias primas; no es un indicador habilitante para declarar al producto No Apto (CAA Art. 1078, Res. 23/95).',
  }),
]);

export const CAA_PRESETS: FoodPreset[] = [
  {
    id: 'agua-982', group: 'Agua', label: 'Agua potable (opción 1: presencia/ausencia)', source: 'CAA, Art. 982', page: 16, matrix: 'mL',
    criteria: withIds([
      absence('Bacterias coliformes', '100 mL', 1),
      absence('Escherichia coli', '100 mL', 1),
      absence('Pseudomonas aeruginosa', '100 mL', 1),
      two('Bacterias mesófilas (microorganismos cultivables)', 'UFC/mL', 1, 0, 500),
    ]),
  },
  {
    id: 'agua-982-nmp', group: 'Agua', label: 'Agua potable (opción 2: NMP)', source: 'CAA, Art. 982', page: 16, matrix: 'mL',
    criteria: withIds([
      two('Bacterias coliformes', 'NMP/100 mL', 1, 0, 1.1, { mStrict: true }),
      absence('Escherichia coli', '100 mL', 1),
      two('Pseudomonas aeruginosa', 'NMP/100 mL', 1, 0, 1.8, { mStrict: true }),
      two('Bacterias mesófilas (microorganismos cultivables)', 'UFC/mL', 1, 0, 500),
    ]),
  },
  {
    id: 'leche-558', group: 'Lácteos', label: 'Leche entera pasteurizada', source: 'CAA, Art. 558', page: 25, matrix: 'mL',
    criteria: withIds([
      three('Aerobios mesófilos', 'UFC/mL', 5, 2, 1e3, 1e4),
      three('Enterobacterias', 'UFC/mL', 5, 2, 3, 10),
      three('Estafilococos coagulasa positivo', 'UFC/mL', 5, 1, 3, 10),
    ]),
  },
  {
    id: 'leche-polvo-567', group: 'Lácteos', label: 'Leche en polvo', source: 'CAA, Art. 567', page: 26, matrix: 'g',
    criteria: withIds([
      three('Aerobios mesófilos viables', 'UFC/g', 5, 2, 30000, 100000),
      two('Enterobacterias', 'UFC/g', 5, 0, 10),
      three('Estafilococos coagulasa (+)', 'UFC/g', 5, 1, 10, 100),
      SALMONELLA_25(10),
    ]),
  },
  {
    id: 'manteca-596', group: 'Lácteos', label: 'Manteca', source: 'CAA, Art. 596', page: 26, matrix: 'g',
    criteria: withIds([
      three('Coliformes totales', 'UFC/g', 5, 2, 10, 100),
      three('Coliformes (45 °C)', 'UFC/g', 5, 2, 3, 10, { mStrict: true }),
      three('Estafilococos coagulasa (+)', 'UFC/g', 5, 1, 10, 100),
      SALMONELLA_25(5),
    ]),
  },
  { id: 'queso-605-a', group: 'Lácteos', label: 'Quesos de baja humedad (< 36 %)', source: 'CAA, Art. 605 (A)', page: 27, matrix: 'g',
    criteria: cheese([2, 200, 1000], [2, 100, 500], [2, 100, 1000], [SALMONELLA_25(5)]) },
  { id: 'queso-605-b', group: 'Lácteos', label: 'Quesos de mediana humedad (36–46 %)', source: 'CAA, Art. 605 (B)', page: 27, matrix: 'g',
    criteria: cheese([2, 1000, 5000], [2, 100, 500], [2, 100, 1000], [SALMONELLA_25(5), LISTERIA_25(5)]) },
  { id: 'queso-605-c', group: 'Lácteos', label: 'Quesos de alta humedad (46–55 %)', source: 'CAA, Art. 605 (C)', page: 28, matrix: 'g',
    criteria: cheese([2, 5000, 10000], [2, 1000, 5000], [2, 100, 1000], [SALMONELLA_25(5), LISTERIA_25(5)]),
    note: 'Excepto Cuartirolo, Cremoso, Criollo y Minas Frescal.' },
  { id: 'queso-605-d', group: 'Lácteos', label: 'Quesos Cuartirolo, Cremoso, Criollo y Minas Frescal', source: 'CAA, Art. 605 (D)', page: 28, matrix: 'g',
    criteria: cheese([2, 10000, 100000], [2, 1000, 5000], [2, 100, 1000], [SALMONELLA_25(5), LISTERIA_25(5)]) },
  { id: 'queso-605-e', group: 'Lácteos', label: 'Quesos de muy alta humedad con bacterias lácticas viables (> 55 %)', source: 'CAA, Art. 605 (E)', page: 28, matrix: 'g',
    criteria: cheese([3, 100, 1000], [2, 10, 100], [2, 10, 100], [three('Hongos y levaduras', 'UFC/g', 5, 2, 500, 5000), SALMONELLA_25(5), LISTERIA_25(5)]) },
  { id: 'queso-605-f', group: 'Lácteos', label: 'Quesos de muy alta humedad sin bacterias lácticas viables (> 55 %)', source: 'CAA, Art. 605 (F)', page: 29, matrix: 'g',
    criteria: cheese([2, 100, 1000], [2, 50, 500], [1, 100, 500], [three('Hongos y levaduras', 'UFC/g', 5, 2, 500, 5000), SALMONELLA_25(5), LISTERIA_25(5)]) },
  { id: 'queso-605-g', group: 'Lácteos', label: 'Queso rallado', source: 'CAA, Art. 605 (G)', page: 29, matrix: 'g',
    criteria: cheese([2, 200, 1000], [2, 10, 1000], [2, 100, 1000], [three('Hongos y levaduras', 'UFC/g', 5, 2, 500, 5000), SALMONELLA_25(5)]) },
  {
    id: 'queso-605-h', group: 'Lácteos', label: 'Quesos fundidos, reelaborados o procesados por UHT/UAT', source: 'CAA, Art. 605 (H)', page: 29, matrix: 'g',
    criteria: withIds([
      three('Coliformes (30 °C)', 'UFC/g', 5, 2, 10, 100),
      three('Coliformes (45 °C)', 'UFC/g', 5, 2, 3, 10, { mStrict: true }),
      three('Estafilococos coagulasa (+)', 'UFC/g', 5, 2, 100, 1000),
    ]),
  },
  {
    id: 'yogur-576', group: 'Lácteos', label: 'Yogur (leches fermentadas)', source: 'CAA, Art. 576', page: 30, matrix: 'g',
    criteria: withIds([
      three('Coliformes (30 °C)', 'UFC/g', 5, 2, 10, 100),
      three('Coliformes (45 °C)', 'UFC/g', 5, 2, 3, 10, { mStrict: true }),
      three('Hongos y levaduras', 'UFC/g', 5, 2, 50, 200),
    ]),
  },
  { id: 'helado-1078-i', group: 'Lácteos', label: 'Helados de elaboración industrial', source: 'CAA, Art. 1078 (I)', page: 30, matrix: 'g', criteria: helado(1e5, 1, 1e2) },
  { id: 'helado-1078-ii', group: 'Lácteos', label: 'Helados de elaboración artesanal', source: 'CAA, Art. 1078 (II)', page: 30, matrix: 'g', criteria: helado(2e5, 1.5, 5e2) },
  {
    id: 'crema-585bis', group: 'Lácteos', label: 'Crema de leche pasteurizada', source: 'CAA, Art. 585 bis', page: 31, matrix: 'g',
    criteria: withIds([
      three('Aerobios mesófilos', 'UFC/g', 5, 2, 10000, 100000),
      three('Coliformes totales', 'UFC/g', 5, 2, 10, 100),
      three('Coliformes (45 °C)', 'UFC/g', 5, 2, 3, 10, { mStrict: true }),
      three('Estafilococos coagulasa (+)', 'UFC/g', 5, 1, 10, 100),
    ]),
  },
  {
    id: 'dulce-leche-592', group: 'Lácteos', label: 'Dulce de leche', source: 'CAA, Art. 592', page: 32, matrix: 'g',
    criteria: withIds([
      three('Estafilococos coagulasa positiva', 'UFC/g', 5, 2, 10, 100),
      three('Hongos y levaduras', 'UFC/g', 5, 2, 50, 100),
    ]),
  },
  {
    id: 'carne-picada-255', group: 'Cárnicos', label: 'Carne picada fresca', source: 'CAA, Art. 255', page: 57, matrix: 'g',
    criteria: withIds([
      three('Aerobios mesófilos', 'UFC/g', 5, 3, 1e6, 1e7),
      three('Escherichia coli', 'UFC/g', 5, 2, 100, 500),
      three('Estafilococos coagulasa positivos', 'UFC/g', 5, 2, 1e2, 1e3),
      SALMONELLA_25(5),
      absence('E. coli O157:H7/NM', '65 g', 5),
      absence('STEC no O157', '65 g', 5),
    ]),
  },
  { id: 'chacinado-302-fresco', group: 'Cárnicos', label: 'Chacinados frescos (embutidos y no embutidos)', source: 'CAA, Art. 302', page: 58, matrix: 'g', criteria: chacinadoFresco() },
  {
    id: 'chacinado-302-seco', group: 'Cárnicos', label: 'Chacinados embutidos secos', source: 'CAA, Art. 302', page: 58, matrix: 'g',
    criteria: withIds([
      two('Escherichia coli', 'NMP/g', 5, 0, 3, { mStrict: true }),
      three('Estafilococos coagulasa positiva', 'UFC/g', 5, 1, 1e2, 1e3),
      three('Anaerobios sulfito reductores', 'UFC/g', 5, 1, 1e2, 1e3),
      absence('E. coli O157:H7/NM', '65 g', 5),
      absence('E. coli no O157 (STEC)', '65 g', 5),
      SALMONELLA_25(5),
      LISTERIA_25(5),
    ]),
  },
  { id: 'chacinado-302-cocido', group: 'Cárnicos', label: 'Chacinados cocidos (embutidos y no embutidos)', source: 'CAA, Art. 302', page: 58, matrix: 'g', criteria: chacinadoCocido() },
  {
    id: 'salazon-286bis', group: 'Cárnicos', label: 'Salazones cocidas (ej. jamón cocido)', source: 'CAA, Art. 286 bis', page: 60, matrix: 'g',
    criteria: withIds([
      three('Coliformes', 'NMP/g', 5, 2, 10, 1e2),
      three('Estafilococos coagulasa positiva', 'NMP/g', 5, 1, 10, 1e2),
      three('Hongos y levaduras', 'UFC/g', 5, 2, 1e2, 1e3),
      three('Anaerobios sulfito reductores', 'UFC/g', 5, 1, 1e2, 1e3),
      LISTERIA_25(5),
      SALMONELLA_25(5),
      absence('E. coli O157:H7/NM', '65 g', 5),
    ]),
  },
  {
    id: 'salazon-286tris', group: 'Cárnicos', label: 'Salazones crudas', source: 'CAA, Art. 286 tris', page: 61, matrix: 'g',
    criteria: withIds([
      three('Coliformes', 'NMP/g', 5, 2, 10, 1e2),
      three('Estafilococos coagulasa positiva', 'NMP/g', 5, 1, 10, 1e2),
      three('Hongos y levaduras', 'UFC/g', 5, 2, 1e2, 1e3),
      three('Anaerobios sulfito reductores', 'UFC/g', 5, 1, 1e2, 1e3),
      LISTERIA_25(5),
      SALMONELLA_25(5),
    ]),
  },
  { id: 'pollo-humedo', group: 'Aves y pescados', label: 'Pollos húmedos en planta', source: 'SENASA (tolerancias para pollos)', page: 62, matrix: 'g',
    criteria: pollo([1e5, 1e6], [1000, 5000], [100, 1000], [20, 100], [50, 100], [20, 50], [1000, 5000]) },
  { id: 'pollo-seco', group: 'Aves y pescados', label: 'Pollos secos en planta', source: 'SENASA (tolerancias para pollos)', page: 62, matrix: 'g',
    criteria: pollo([1e5, 1e6], [1000, 5000], [100, 1000], [50, 100], [50, 100], [20, 50], [3000, 10000]) },
  { id: 'pollo-trozado', group: 'Aves y pescados', label: 'Pollo trozado en planta', source: 'SENASA (tolerancias para pollos)', page: 62, matrix: 'g',
    criteria: pollo([1e5, 1e6], [2000, 10000], [100, 1000], [100, 500], [50, 100], [50, 100], [3000, 10000]) },
  { id: 'pollo-subproducto-crudo', group: 'Aves y pescados', label: 'Subproducto de pollo congelado crudo', source: 'SENASA (tolerancias para pollos)', page: 62, matrix: 'g',
    criteria: pollo([1e5, 1e6], [1000, 5000], [100, 1000], [50, 100], [50, 100], [10, 50], [3000, 10000]) },
  { id: 'pollo-rebozado', group: 'Aves y pescados', label: 'Subproducto de pollo congelado rebozado', source: 'SENASA (tolerancias para pollos)', page: 62, matrix: 'g',
    criteria: pollo([50000, 100000], [1000, 3000], [100, 500], [10, 50], [50, 100], [10, 50], [3000, 5000]) },
  {
    id: 'pescado-271', group: 'Aves y pescados', label: 'Pescados frescos (tolerancias SENASA)', source: 'CAA, Art. 271 / SENASA', page: 63, matrix: 'g',
    note: 'SENASA fija un valor máximo por parámetro, sin plan de muestreo: se evalúa una unidad (n = 1, c = 0).',
    criteria: withIds([
      two('Aerobios mesófilos', 'UFC/g', 1, 0, 1e6),
      two('Enterobacterias', 'UFC/g', 1, 0, 200),
      two('Coliformes', 'UFC/g', 1, 0, 100),
      two('Enterococos', 'UFC/g', 1, 0, 100),
      two('Anaerobios sulfito reductores', 'UFC/g', 1, 0, 20),
      two('Flora micótica total', 'UFC/g', 1, 0, 600),
      two('Levaduras', 'UFC/g', 1, 0, 500),
      absence('Escherichia coli', '0,1 g', 1),
      absence('Salmonella spp.', '25 g', 1),
      two('Staphylococcus aureus coagulasa positiva', 'UFC/g', 1, 0, 100, { mStrict: true }),
    ]),
  },
  {
    id: 'moluscos-275tris', group: 'Aves y pescados', label: 'Moluscos bivalvos y gasterópodos', source: 'CAA, Art. 275 tris', page: 63, matrix: 'g',
    criteria: withIds([three('Escherichia coli', 'NMP/g', 5, 1, 2.3, 7), SALMONELLA_25(5)]),
  },
  { id: 'moluscos-275quater', group: 'Aves y pescados', label: 'Moluscos cocidos', source: 'CAA, Art. 275 quater', page: 63, matrix: 'g', criteria: withIds([SALMONELLA_25(5)]) },
  {
    id: 'crustaceos-274', group: 'Aves y pescados', label: 'Crustáceos cocidos', source: 'CAA, Art. 274', page: 63, matrix: 'g',
    criteria: withIds([SALMONELLA_25(5), three('Estafilococos coagulasa positiva', 'UFC/g', 5, 2, 1e2, 1e3), LISTERIA_25(5)]),
  },
];

/** Preset editable para estándares internos. */
export const customPreset = (criteria: Criterion[] = []): FoodPreset => ({
  id: 'custom', group: 'Personalizado', label: 'Personalizado (n, c, m, M)', source: 'estándar interno', page: 0, matrix: 'g',
  criteria: criteria.length ? criteria : [{ id: 'c1', parameter: 'Parámetro', unit: 'UFC/g', kind: '3-class', n: 5, c: 2, m: 10, M: 100 }],
});

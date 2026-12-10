/** Navegación de la mesada: 5 categorías, cada una con sus herramientas. */
export type CategoryId = 'solutions' | 'uvvis' | 'chrom' | 'electro' | 'micro';

export type ToolId =
  | 'solutions' | 'concentrated' | 'dilution' | 'battery' | 'cascade' | 'standardization'
  | 'lambert-beer' | 'transmittance' | 'scan'
  | 'tlc' | 'efficiency' | 'separation' | 'symmetry' | 'quantification'
  | 'nernst' | 'titration'
  | 'colonies' | 'plate-count' | 'mpn' | 'sampling';

export interface Category {
  id: CategoryId;
  label: string;
  short: string;
  tools: { id: ToolId; label: string }[];
}

export const CATEGORIES: Category[] = [
  {
    id: 'solutions', label: 'Soluciones y valoraciones', short: 'Soluciones',
    tools: [
      { id: 'solutions', label: 'Concentraciones' },
      { id: 'concentrated', label: 'Reactivo concentrado' },
      { id: 'dilution', label: 'Dilución C₁V₁ = C₂V₂' },
      { id: 'battery', label: 'Batería de patrones' },
      { id: 'cascade', label: 'Diluciones en cascada' },
      { id: 'standardization', label: 'Estandarización' },
    ],
  },
  {
    id: 'uvvis', label: 'Espectroscopía UV-Vis', short: 'UV-Vis',
    tools: [
      { id: 'lambert-beer', label: 'Lambert-Beer' },
      { id: 'transmittance', label: 'A ↔ T' },
      { id: 'scan', label: 'Barrido espectral' },
    ],
  },
  {
    id: 'chrom', label: 'Cromatografía', short: 'Cromatografía',
    tools: [
      { id: 'tlc', label: 'Capa fina (Rf)' },
      { id: 'efficiency', label: 'Eficiencia (N, HETP)' },
      { id: 'separation', label: "Separación (k', α, Rs)" },
      { id: 'symmetry', label: 'Simetría del pico' },
      { id: 'quantification', label: 'Cuantificación' },
    ],
  },
  {
    id: 'electro', label: 'Potenciometría y conductimetría', short: 'Electroquímica',
    tools: [
      { id: 'nernst', label: 'Ecuación de Nernst' },
      { id: 'titration', label: 'Curva de titulación' },
    ],
  },
  {
    id: 'micro', label: 'Microbiología de alimentos', short: 'Microbiología',
    tools: [
      { id: 'colonies', label: 'Contador visual de colonias' },
      { id: 'plate-count', label: 'Recuento en placa (UFC)' },
      { id: 'mpn', label: 'Número Más Probable (NMP)' },
      { id: 'sampling', label: 'Planes de muestreo y criterios CAA' },
    ],
  },
];

export const categoryOf = (tool: ToolId): Category => CATEGORIES.find((c) => c.tools.some((t) => t.id === tool))!;

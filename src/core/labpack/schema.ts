import { z } from 'zod';

export const LABPACK_FORMAT = 'labpack' as const;
export const LABPACK_SCHEMA_VERSION = 2 as const;

const iso = z.string().min(1);
const nullableNumber = z.number().finite().nullable();

export const calcStepSchema = z.object({
  title: z.string(),
  formula: z.string(),
  substitution: z.string(),
  result: z.string(),
  unit: z.string(),
  value: z.number(),
  latex: z.string().optional(),
});

const reportBlockFlags = z.object({
  encabezado: z.boolean(), objetivo: z.boolean(), marco_teorico: z.boolean(), procedimiento: z.boolean(),
  resultados: z.boolean(), calibracion: z.boolean(), muestras: z.boolean(), graficos: z.boolean(),
  conclusiones: z.boolean(), anexo: z.boolean(),
}).partial();

export const projectSchema = z.object({
  id: z.string().min(1),
  createdAt: iso,
  updatedAt: iso,
  lastBackupAt: iso.nullable(),
  header: z.object({
    materia: z.string(),
    cuatrimestre: z.string(),
    turno: z.string(),
    fecha: z.string(),
    grupo: z.string(),
    integrantes: z.array(z.object({ nombre: z.string(), lu: z.string() })),
    numero_tp: z.string(),
    titulo_tp: z.string(),
    comision: z.string().optional(),
  }),
  sections: z.object({
    objetivo: z.string(),
    marco_teorico: z.string(),
    procedimiento: z.string(),
    resultados_discusion: z.string(),
    conclusiones: z.string(),
  }),
  reportOptions: z.object({ fullStats: z.boolean().optional(), blocks: reportBlockFlags.optional() }).optional(),
  guide: z.object({ fileName: z.string(), text: z.string(), importedAt: iso }).optional(),
});

export const annexEntrySchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  order: z.number().finite(),
  kind: z.string(),
  title: z.string(),
  inputs: z.record(z.unknown()),
  steps: z.array(calcStepSchema),
  createdAt: iso,
  chartAssetId: z.string().min(1).optional(),
});

export const calibrationSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string(),
  xLabel: z.string(),
  xUnit: z.string(),
  yLabel: z.string(),
  yUnit: z.string(),
  replicateColumns: z.array(z.string()),
  rows: z.array(z.object({ x: nullableNumber, ys: z.array(nullableNumber) })),
  lodMode: z.enum(['syx', 'sb']),
  samples: z.array(z.object({
    id: z.string().min(1),
    name: z.string(),
    replicates: z.array(nullableNumber),
    dilutionFactor: z.number().finite().positive(),
  })),
});

export const assetSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  kind: z.enum(['chart-png', 'image', 'template']),
  name: z.string(),
  mime: z.string(),
  dataBase64: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/, 'base64 inválido'),
});

export const datasetSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  kind: z.enum(['spectrum', 'titration']),
  name: z.string(),
  xLabel: z.string(),
  xUnit: z.string(),
  yLabel: z.string(),
  yUnit: z.string(),
  rows: z.array(z.object({ x: nullableNumber, y: nullableNumber })),
  meta: z.record(z.unknown()),
  updatedAt: iso,
});

type Owned = { projectId: string };
function sameProject(pack: { project: { id: string } } & Record<string, unknown>, ctx: z.RefinementCtx, keys: string[]) {
  const pid = pack.project.id;
  for (const key of keys) {
    (pack[key] as Owned[]).forEach((item, i) => {
      if (item.projectId !== pid) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key, i, 'projectId'], message: 'No pertenece al proyecto del archivo' });
      }
    });
  }
}

const packBase = {
  format: z.literal(LABPACK_FORMAT),
  appVersion: z.string(),
  exportedAt: iso,
  project: projectSchema,
  annexEntries: z.array(annexEntrySchema),
  calibrations: z.array(calibrationSchema),
  assets: z.array(assetSchema),
};

/** v2: agrega datasets (espectros y titulaciones) y chartAssetId en el anexo. */
export const labpackV2Schema = z.object({
  ...packBase,
  schemaVersion: z.literal(2),
  datasets: z.array(datasetSchema),
}).superRefine((pack, ctx) => {
  sameProject(pack, ctx, ['annexEntries', 'calibrations', 'assets', 'datasets']);
  const assetIds = new Set(pack.assets.map((a) => a.id));
  pack.annexEntries.forEach((e, i) => {
    if (e.chartAssetId && !assetIds.has(e.chartAssetId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['annexEntries', i, 'chartAssetId'], message: 'Referencia a un gráfico inexistente' });
    }
  });
});

export type LabpackV2 = z.infer<typeof labpackV2Schema>;

export const labpackV1Schema = z.object({
  ...packBase,
  schemaVersion: z.literal(1),
}).superRefine((pack, ctx) => sameProject(pack, ctx, ['annexEntries', 'calibrations', 'assets']));

export type LabpackV1 = z.infer<typeof labpackV1Schema>;

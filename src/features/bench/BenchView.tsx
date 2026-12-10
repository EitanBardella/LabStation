import { useEffect, useState, type ComponentType } from 'react';
import { useApp } from '../../state/AppState';
import { Segmented } from '../../components/ui';
import { CATEGORIES, categoryOf, type CategoryId, type ToolId } from './nav';
import { BatteryTool, CascadeTool, ConcentratedTool, DilutionTool, SolutionsTool, StandardizationTool } from './tools/solutions';
import { LambertBeerTool, SpectralScanTool, TransmittanceTool } from './tools/spectroscopy';
import { EfficiencyTool, QuantificationTool, SeparationTool, SymmetryTool, TLCTool } from './tools/chromatography';
import { NernstTool, TitrationTool } from './tools/electrochem';
import { ColonyCounterTool, MpnTool, PlateCountTool, SamplingPlanTool } from './tools/microbiology';

const TOOLS: Record<ToolId, ComponentType> = {
  solutions: SolutionsTool, concentrated: ConcentratedTool, dilution: DilutionTool,
  battery: BatteryTool, cascade: CascadeTool, standardization: StandardizationTool,
  'lambert-beer': LambertBeerTool, transmittance: TransmittanceTool, scan: SpectralScanTool,
  tlc: TLCTool, efficiency: EfficiencyTool, separation: SeparationTool, symmetry: SymmetryTool, quantification: QuantificationTool,
  nernst: NernstTool, titration: TitrationTool,
  colonies: ColonyCounterTool, 'plate-count': PlateCountTool, mpn: MpnTool, sampling: SamplingPlanTool,
};

const STORAGE_KEY = 'labstation.bench.tool';
const LAST_BY_CAT_KEY = 'labstation.bench.lastByCategory';

function initialTool(): ToolId {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  return saved && saved in TOOLS ? (saved as ToolId) : 'solutions';
}

/** Última herramienta usada en cada categoría: al volver a una categoría se retoma donde estaba. */
function lastByCategory(): Partial<Record<CategoryId, ToolId>> {
  try {
    return JSON.parse(localStorage.getItem(LAST_BY_CAT_KEY) ?? '{}') as Partial<Record<CategoryId, ToolId>>;
  } catch {
    return {};
  }
}

export function BenchView() {
  const [tool, setToolState] = useState<ToolId>(initialTool);
  const setTool = (t: ToolId) => {
    setToolState(t);
    localStorage.setItem(STORAGE_KEY, t);
    localStorage.setItem(LAST_BY_CAT_KEY, JSON.stringify({ ...lastByCategory(), [categoryOf(t).id]: t }));
  };
  // El contador de colonias transfiere un conteo: abrir la herramienta de destino.
  const { benchHandoff } = useApp();
  useEffect(() => {
    if (benchHandoff && benchHandoff.tool !== tool) setTool(benchHandoff.tool);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [benchHandoff]);
  const cat = categoryOf(tool);
  const Tool = TOOLS[tool];

  const openCategory = (id: CategoryId) => {
    const c = CATEGORIES.find((x) => x.id === id)!;
    const last = lastByCategory()[id];
    setTool(last && c.tools.some((t) => t.id === last) ? last : c.tools[0]!.id);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Segmented label="Categoría de herramientas" value={cat.id}
          className="grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none sm:[&>*:last-child:nth-child(odd)]:col-span-1"
          options={CATEGORIES.map((c) => ({ id: c.id, label: c.label, short: c.short }))}
          onChange={openCategory} />
        <div role="tablist" aria-label={`Herramientas de ${cat.label}`}
          className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {cat.tools.map((t) => {
            const active = t.id === tool;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={active} onClick={() => setTool(t.id)}
                className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-medium transition-colors ${active ? 'border-kmno bg-kmno text-white' : 'border-rule bg-card text-ink-soft hover:border-ink-faint hover:text-ink'}`}>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-w-0" role="tabpanel" aria-label={cat.tools.find((t) => t.id === tool)?.label}>
        <Tool key={tool} />
      </div>
    </div>
  );
}

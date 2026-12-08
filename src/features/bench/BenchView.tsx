import { useState, type ComponentType } from 'react';
import { Segmented } from '../../components/ui';
import { CATEGORIES, categoryOf, type ToolId } from './nav';
import { BatteryTool, CascadeTool, ConcentratedTool, DilutionTool, SolutionsTool, StandardizationTool } from './tools/solutions';
import { LambertBeerTool, SpectralScanTool, TransmittanceTool } from './tools/spectroscopy';
import { EfficiencyTool, QuantificationTool, SeparationTool, SymmetryTool, TLCTool } from './tools/chromatography';
import { NernstTool, TitrationTool } from './tools/electrochem';

const TOOLS: Record<ToolId, ComponentType> = {
  solutions: SolutionsTool, concentrated: ConcentratedTool, dilution: DilutionTool,
  battery: BatteryTool, cascade: CascadeTool, standardization: StandardizationTool,
  'lambert-beer': LambertBeerTool, transmittance: TransmittanceTool, scan: SpectralScanTool,
  tlc: TLCTool, efficiency: EfficiencyTool, separation: SeparationTool, symmetry: SymmetryTool, quantification: QuantificationTool,
  nernst: NernstTool, titration: TitrationTool,
};

const STORAGE_KEY = 'labstation.bench.tool';

function initialTool(): ToolId {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  return saved && saved in TOOLS ? (saved as ToolId) : 'solutions';
}

export function BenchView() {
  const [tool, setToolState] = useState<ToolId>(initialTool);
  const setTool = (t: ToolId) => { setToolState(t); localStorage.setItem(STORAGE_KEY, t); };
  const cat = categoryOf(tool);
  const Tool = TOOLS[tool];
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      {/* Escritorio: índice lateral por categoría */}
      <nav aria-label="Herramientas de la mesada" className="sticky top-4 hidden lg:block">
        {CATEGORIES.map((c) => (
          <div key={c.id} className="mb-4">
            <h2 className="px-3 pb-1 text-[13px] font-semibold text-ink">{c.label}</h2>
            <ul>
              {c.tools.map((t) => {
                const active = t.id === tool;
                return (
                  <li key={t.id}>
                    <button type="button" aria-current={active ? 'page' : undefined} onClick={() => setTool(t.id)}
                      className={`flex min-h-11 w-full items-center rounded-md border-l-[3px] px-3 text-left text-[15px] transition-colors ${active ? 'border-kmno bg-card font-medium text-ink' : 'border-transparent text-ink-soft hover:bg-card/70 hover:text-ink'}`}>
                      {t.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Tablet y móvil: categoría segmentada + herramientas en chips */}
      <div className="flex flex-col gap-3 lg:hidden">
        <Segmented label="Categoría" value={cat.id}
          options={CATEGORIES.map((c) => ({ id: c.id, label: c.label, short: c.short }))}
          onChange={(id) => setTool(CATEGORIES.find((c) => c.id === id)!.tools[0]!.id)} />
        <div role="tablist" aria-label={cat.label} className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {cat.tools.map((t) => {
            const active = t.id === tool;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={active} onClick={() => setTool(t.id)}
                className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-medium transition-colors ${active ? 'border-kmno bg-kmno text-white' : 'border-rule bg-card text-ink-soft hover:text-ink'}`}>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-w-0">
        <Tool key={tool} />
      </div>
    </div>
  );
}

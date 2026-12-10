import { useState } from 'react';
import { fmt } from '../core/format';
import { concentrationEquivalences, parseConcUnit } from '../core/solutions/equivalences';
import { NumberInput } from './ui';

/**
 * El resultado expresado en otras unidades de concentración. Si la unidad es molar y no se
 * conoce la masa molar, permite ingresarla para ver también g/L, mg/L, µg/mL y % m/V.
 */
export function UnitEquivalences({ value, unit, Mr }: { value: number | undefined; unit: string; Mr?: number }) {
  const [localMr, setLocalMr] = useState<number | undefined>();
  const from = parseConcUnit(unit);
  if (value === undefined || !Number.isFinite(value) || !from) return null;
  const mr = Mr ?? localMr;
  const list = concentrationEquivalences(value, unit, mr);
  return (
    <section aria-label="Equivalencias de unidades" className="rounded-lg border border-rule bg-card px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">Equivalencias</h3>
        {Mr === undefined && (
          <label className="flex items-center gap-2 text-[13px] text-ink-soft">
            Masa molar
            <NumberInput className="w-28 py-1!" ariaLabel="Masa molar para equivalencias" value={localMr} onChange={(n) => setLocalMr(n !== undefined && Number.isFinite(n) ? n : undefined)} placeholder="g/mol" />
          </label>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-1.5">
        {list.map((e) => (
          <div key={e.unit} className="flex items-baseline justify-between gap-2 border-b border-rule/60 py-1">
            <dt className="text-[13px] text-ink-soft">{e.unit}</dt>
            <dd className="num text-[15px]">{fmt(e.value, { sig: 4 })}</dd>
          </div>
        ))}
      </dl>
      {mr === undefined && <p className="mt-2 text-[13px] text-ink-faint">Ingresá la masa molar para ver también las unidades másicas.</p>}
      {list.some((e) => e.unit === 'mg/L') && <p className="mt-1 text-[13px] text-ink-faint">mg/L ≈ ppm en solución acuosa diluida (ρ ≈ 1 g/mL).</p>}
    </section>
  );
}

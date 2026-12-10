/** Piezas compartidas por las herramientas de Microbiología. */
import { useCallback } from 'react';
import { repo } from '../../../../db/repo';
import { useApp } from '../../../../state/AppState';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** "10⁻²" o "tal cual" para k = 0. */
export const dilLabel = (k: number) => (k === 0 ? 'Tal cual (10⁰)' : `10⁻${[...String(k)].map((d) => SUP[Number(d)]).join('')}`);

/** Contador táctil: − valor + con objetivos de 48 px. */
export function Stepper({ label, value, min, max, onChange, hint }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; hint?: string;
}) {
  const btn = 'grid h-12 w-12 place-items-center rounded-md border border-rule bg-card text-[22px] font-semibold text-ink disabled:opacity-40 active:bg-paper-2';
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-ink-soft">{label}</span>
      <div className="flex items-center gap-2" role="group" aria-label={label}>
        <button type="button" className={btn} aria-label={`Restar uno a ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
        <output className="num w-12 text-center text-[26px] font-medium text-ink" aria-live="polite">{value}</output>
        <button type="button" className={btn} aria-label={`Sumar uno a ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
      </div>
      {hint && <span className="text-[13px] text-ink-faint">{hint}</span>}
    </div>
  );
}

export type SectionKey = 'resultados_discusion' | 'conclusiones';
export const SECTION_LABEL: Record<SectionKey, string> = { resultados_discusion: 'Resultados y discusión', conclusiones: 'Conclusiones' };

/** Agrega un párrafo al final de una sección del TP activo (no reemplaza lo escrito). */
export function useAppendToSection() {
  const { project, notify } = useApp();
  return useCallback(async (key: SectionKey, text: string) => {
    if (!project) { notify('Creá o abrí un TP primero.', 'bad'); return; }
    const prev = project.sections[key].trimEnd();
    await repo.updateProject(project.id, { sections: { ...project.sections, [key]: prev ? `${prev}\n\n${text}` : text } });
    notify(`Agregado a ${SECTION_LABEL[key]} del TP.`);
  }, [project, notify]);
}

/** Selector nativo con el estilo de los inputs. */
export function Select<T extends string>({ id, value, onChange, options, ariaLabel }: {
  id?: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; ariaLabel?: string;
}) {
  return (
    <select id={id} aria-label={ariaLabel} className="input" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

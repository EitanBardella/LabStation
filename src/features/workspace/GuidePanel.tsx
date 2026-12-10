/**
 * La guía original, para consultarla al lado del formulario: saltos a cada parte y búsqueda.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { GuideSource } from '../../core/model';
import { guideOutline, type GuideOutlineItem } from '../../core/parser/guideParser';

const JUMP_LABEL: Partial<Record<Extract<GuideOutlineItem, { type: 'heading' }>['kind'], string>> = {
  objetivo: 'Objetivo',
  marco_teorico: 'Marco teórico',
  procedimiento: 'Procedimiento',
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function highlight(text: string, re: RegExp | null): ReactNode {
  if (!re) return text;
  const parts = text.split(re);
  return parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className="rounded-sm bg-warn-soft px-0.5 text-ink">{p}</mark> : p));
}

export function GuidePanel({ guide }: { guide: GuideSource }) {
  const items = useMemo(() => guideOutline(guide.text), [guide.text]);
  const scroller = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);

  const re = useMemo(() => (query.trim().length >= 2 ? new RegExp(`(${escapeRe(query.trim())})`, 'gi') : null), [query]);
  const hits = useMemo(() => (re ? items.filter((i) => i.text.match(re)).map((i) => i.id) : []), [items, re]);

  // Primera aparición de cada tipo de sección (para los saltos rápidos).
  const jumps = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((i): i is Extract<GuideOutlineItem, { type: 'heading' }> => {
      if (i.type !== 'heading' || !JUMP_LABEL[i.kind] || seen.has(i.kind)) return false;
      seen.add(i.kind);
      return true;
    });
  }, [items]);

  const go = (id: string) => {
    const el = scroller.current?.querySelector(`[data-gid="${id}"]`);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const step = (d: 1 | -1) => {
    if (hits.length === 0) return;
    const next = (hit + d + hits.length) % hits.length;
    setHit(next);
    go(hits[next]!);
  };

  return (
    <section aria-labelledby="guide-panel-title" className="card flex flex-col overflow-hidden lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]">
      <div className="flex flex-col gap-3 border-b border-rule px-4 py-3">
        <div>
          <h2 id="guide-panel-title" className="text-[17px] font-semibold">Guía original</h2>
          <p className="truncate text-[13px] text-ink-soft" title={guide.fileName}>{guide.fileName}</p>
        </div>
        {jumps.length > 0 && (
          <div className="flex flex-wrap gap-2" aria-label="Ir a una parte de la guía">
            {jumps.map((j) => (
              <button key={j.id} type="button" onClick={() => go(j.id)}
                className="min-h-9 rounded-full border border-rule bg-card px-3 text-[13px] font-medium text-ink-soft hover:border-kmno/60 hover:text-ink">
                {JUMP_LABEL[j.kind]}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="guide-search">Buscar en la guía</label>
          <input id="guide-search" type="search" className="input min-h-10! py-1.5!" placeholder="Buscar en la guía (ej. alícuota)"
            value={query} onChange={(e) => { setQuery(e.target.value); setHit(0); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }} />
          {re && (
            <>
              <span className="num shrink-0 text-[13px] text-ink-soft" aria-live="polite">
                {hits.length ? `${hit + 1}/${hits.length}` : '0'}
              </span>
              <button type="button" aria-label="Coincidencia anterior" disabled={!hits.length} onClick={() => step(-1)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-rule text-ink-soft hover:text-ink disabled:opacity-40">↑</button>
              <button type="button" aria-label="Coincidencia siguiente" disabled={!hits.length} onClick={() => step(1)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-rule text-ink-soft hover:text-ink disabled:opacity-40">↓</button>
            </>
          )}
        </div>
      </div>
      <div ref={scroller} className="max-h-[60vh] overflow-y-auto px-4 py-3 lg:max-h-none lg:flex-1">
        {items.map((i) => (i.type === 'heading' ? (
          <h3 key={i.id} data-gid={i.id}
            className={`scroll-mt-2 ${i.kind === 'tp' ? 'mb-2 mt-1 text-[16px]' : 'mb-1 mt-4 text-[15px]'} font-semibold ${hits[hit] === i.id ? 'text-kmno' : 'text-ink'}`}>
            {highlight(i.text, re)}
          </h3>
        ) : (
          <p key={i.id} data-gid={i.id} className="mb-2 scroll-mt-2 text-[14.5px] leading-relaxed text-ink-soft">{highlight(i.text, re)}</p>
        )))}
      </div>
    </section>
  );
}

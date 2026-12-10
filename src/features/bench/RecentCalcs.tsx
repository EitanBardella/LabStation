/**
 * "Cálculos recientes en este TP": lo enviado al informe desde la Mesada o la Calibración,
 * del más nuevo al más viejo, para tener trazabilidad sin salir de la herramienta.
 */
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import type { AnnexEntry } from '../../core/model';
import { StepList } from '../../components/StepBlock';
import { relative } from '../workspace/ProjectBar';

const SHOWN = 6;

export function RecentCalcs() {
  const { project, setView } = useApp();
  const projectId = project?.id;
  const entries = useLiveQuery(
    () => (projectId ? repo.db.annexEntries.where('projectId').equals(projectId).toArray() : []),
    [projectId], [] as AnnexEntry[],
  );
  const [openId, setOpenId] = useState<string | null>(null);
  if (!project) return null;
  const recent = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, SHOWN);
  const now = Date.now();

  return (
    <details className="group rounded-lg border border-rule bg-card" open={entries.length > 0}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block text-[11px] text-ink-soft transition-transform group-open:rotate-90">▶</span>
          Cálculos recientes en este TP
        </span>
        <span className="num text-[13px] font-normal text-ink-faint">{entries.length}</span>
      </summary>
      <div className="border-t border-rule">
        {recent.length === 0 ? (
          <p className="px-4 py-3 text-[14px] text-ink-soft">Todavía no enviaste cálculos al informe de este TP.</p>
        ) : (
          <ul className="divide-y divide-rule/70">
            {recent.map((e) => (
              <li key={e.id}>
                <button type="button" aria-expanded={openId === e.id} onClick={() => setOpenId(openId === e.id ? null : e.id)}
                  className="grid min-h-12 w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-2 text-left hover:bg-paper">
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium">{e.title}</span>
                    <span className="block text-[13px] text-ink-faint">{e.steps.length} pasos{e.chartAssetId ? ', con gráfico' : ''}</span>
                  </span>
                  <span className="text-[13px] text-ink-faint">{relative(e.createdAt, now)}</span>
                </button>
                {openId === e.id && <div className="border-t border-rule/70 bg-paper/50 px-4"><StepList steps={e.steps} /></div>}
              </li>
            ))}
          </ul>
        )}
        {entries.length > 0 && (
          <div className="border-t border-rule px-4 py-2">
            <button type="button" onClick={() => setView('workspace')} className="min-h-10 text-[13px] font-medium text-kmno hover:underline">
              Ordenar o quitar en Trabajo práctico ({entries.length} en total)
            </button>
          </div>
        )}
      </div>
    </details>
  );
}

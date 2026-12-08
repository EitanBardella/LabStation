import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo, ACTIVE_PROJECT_KEY } from '../db/repo';
import type { Project } from '../core/model';
import type { CalcStep } from '../core/types';
import { safeFilename } from '../lib/binary';

export interface Toast {
  id: number;
  tone: 'ok' | 'bad' | 'info';
  text: string;
}

interface AppState {
  /** undefined = cargando; null = sin proyecto activo. */
  project: Project | null | undefined;
  projects: Project[];
  toasts: Toast[];
  notify: (text: string, tone?: Toast['tone']) => void;
  /** chartPng: PNG en base64 del gráfico que acompaña al cálculo (se guarda como asset). */
  sendToAnnex: (kind: string, title: string, inputs: Record<string, unknown>, steps: CalcStep[], chartPng?: string) => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const activeId = useLiveQuery(async () => {
    const row = await repo.db.settings.get(ACTIVE_PROJECT_KEY);
    return typeof row?.value === 'string' ? row.value : null;
  }, [], undefined as string | null | undefined);
  const projects = useLiveQuery(() => repo.db.projects.orderBy('updatedAt').reverse().toArray(), [], [] as Project[]);
  const project = useLiveQuery(
    async () => (activeId ? (await repo.db.projects.get(activeId)) ?? null : activeId === null ? null : undefined),
    [activeId],
    undefined as Project | null | undefined,
  );

  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const sendToAnnex = useCallback<AppState['sendToAnnex']>(async (kind, title, inputs, steps, chartPng) => {
    if (!project) {
      notify('Primero creá o abrí un TP en la pestaña “Trabajo práctico”.', 'bad');
      return;
    }
    let chartAssetId: string | undefined;
    if (chartPng) {
      const asset = await repo.putAsset({ projectId: project.id, kind: 'chart-png', name: `${safeFilename(title)}.png`, mime: 'image/png', dataBase64: chartPng });
      chartAssetId = asset.id;
    }
    await repo.addAnnexEntry(project.id, kind, title, inputs, steps, chartAssetId);
    notify(chartPng ? `Enviado al TP con su gráfico: ${title}` : `Enviado al Anexo de Cálculos: ${title}`);
  }, [project, notify]);

  const value = useMemo(() => ({ project, projects, toasts, notify, sendToAnnex }), [project, projects, toasts, notify, sendToAnnex]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppStateProvider');
  return v;
}

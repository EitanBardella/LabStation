import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo, ACTIVE_PROJECT_KEY } from '../db/repo';
import type { Project } from '../core/model';
import type { CalcStep } from '../core/types';
import { safeFilename } from '../lib/binary';

/** Campos de un TP completados desde una guía (estado de sesión, no se persiste). */
export interface Autofill {
  projectId: string;
  fileName: string;
  fields: string[];
}

export type View = 'workspace' | 'bench' | 'calibration' | 'report' | 'help';

/** Conteo de una placa enviado del contador visual a Recuento en placa (UFC). */
export interface BenchHandoff {
  tool: 'plate-count';
  /** Dilución 10⁻ᵏ y volumen sembrado de la placa contada. */
  k: number;
  volumeMl: number;
  /** Placa N° (0 = primera) dentro de esa dilución. */
  plateIndex: number;
  categories: string[];
  /** Colonias por categoría (dentro del área contada). */
  counts: number[];
  /** Si se contó una fracción de la placa: factor de área y descripción. */
  fraction?: { factor: number; label: string };
}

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
  /** Pantalla de inicio (hub de TPs) abierta a pedido, aunque haya un TP activo. */
  hubOpen: boolean;
  setHubOpen: (open: boolean) => void;
  autofill: Autofill | null;
  setAutofill: (a: Autofill | null) => void;
  view: View;
  setView: (v: View) => void;
  /** Curva a mostrar al abrir Calibración (p. ej. recién creada desde la Mesada). */
  calibrationFocus: string | null;
  setCalibrationFocus: (id: string | null) => void;
  benchHandoff: BenchHandoff | null;
  setBenchHandoff: (h: BenchHandoff | null) => void;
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
  const [hubOpen, setHubOpen] = useState(false);
  const [autofill, setAutofill] = useState<Autofill | null>(null);
  const [view, setView] = useState<View>('workspace');
  const [calibrationFocus, setCalibrationFocus] = useState<string | null>(null);
  const [benchHandoff, setBenchHandoff] = useState<BenchHandoff | null>(null);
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
    const { replaced } = await repo.upsertAnnexEntry(project.id, kind, title, inputs, steps, chartAssetId);
    notify(replaced ? `Actualizado en el informe (reemplaza la versión anterior): ${title}`
      : chartPng ? `Enviado al informe con su gráfico: ${title}` : `Enviado al informe: ${title}`);
  }, [project, notify]);

  const value = useMemo(
    () => ({ project, projects, toasts, notify, sendToAnnex, hubOpen, setHubOpen, autofill, setAutofill, view, setView, calibrationFocus, setCalibrationFocus, benchHandoff, setBenchHandoff }),
    [project, projects, toasts, notify, sendToAnnex, hubOpen, autofill, view, calibrationFocus, benchHandoff],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppStateProvider');
  return v;
}

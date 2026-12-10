import { useEffect, useMemo, useRef, useState, lazy, Suspense, type ReactNode } from 'react';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import type { Dataset, DatasetKind, DatasetRow } from '../../core/model';
import type { Figure } from '../../plot/calibrationFigure';
import { Card } from '../../components/ui';
import { CalcInputError } from '../../core/types';
import { parseNumber } from '../../core/tabular/parsePaste';
import { RecentCalcs } from './RecentCalcs';

/** Ejecuta un cálculo capturando errores de entrada para mostrarlos sin romper la UI. */
export function useCalc<T>(fn: () => T, deps: unknown[]): { result: T | null; error: string | null } {
  return useMemo(() => {
    try {
      return { result: fn(), error: null };
    } catch (e) {
      if (e instanceof CalcInputError) return { result: null, error: e.message };
      throw e;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Formulario a la izquierda; lectura y desarrollo a la derecha (escritorio).
 * En tablet y móvil se apilan y la lectura queda fija al pie mientras se edita el formulario.
 */
export function ToolLayout({ form, readout, result, title, subtitle }: {
  form: ReactNode; readout?: ReactNode; result: ReactNode; title: string; subtitle?: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <Card title={title} subtitle={subtitle} className="lg:row-span-2">{form}</Card>
      {readout && (
        <div className="sticky bottom-[76px] z-20 grid md:bottom-2 grid-cols-2 gap-2 rounded-lg bg-paper/90 p-1 shadow-[0_-4px_16px_rgb(30_36_51/0.10)] backdrop-blur lg:static lg:col-start-2 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
          {readout}
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2">
        <div className="flex min-w-0 flex-col gap-4" aria-live="polite">{result}</div>
        <RecentCalcs />
      </div>
    </div>
  );
}

/** Lista de números separados por ; espacios o saltos de línea (la coma es decimal). */
export function parseList(text: string): number[] {
  return text.split(/[;\s]+/).map((s) => parseNumber(s, true)).filter((v): v is number => v !== null);
}

// ───────────── Serie de datos persistida en el TP activo ─────────────

const LazyPlot = lazy(() => import('../../plot/PlotView'));

export function Chart({ figure, height = 380 }: { figure: Figure; height?: number }) {
  return (
    <div className="card overflow-hidden p-2">
      <Suspense fallback={<div className="flex items-center justify-center text-[13px] text-ink-faint" style={{ height }}>Cargando gráfico…</div>}>
        <LazyPlot figure={figure} height={height} />
      </Suspense>
    </div>
  );
}

type DatasetDefaults = Omit<Dataset, 'id' | 'projectId' | 'updatedAt' | 'kind'>;

/**
 * Filas (x, y) y opciones de una herramienta. Si hay un TP activo se guardan en él
 * (tabla datasets, viajan en el .labpack); si no, quedan en memoria.
 */
export function useProjectDataset(kind: DatasetKind, defaults: () => DatasetDefaults) {
  const { project } = useApp();
  const projectId = project?.id;
  const [data, setData] = useState<DatasetDefaults & { id?: string }>(defaults);
  const loadedFor = useRef<string | null | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (projectId === undefined) return;
    let cancelled = false;
    loadedFor.current = undefined;
    (async () => {
      const d = projectId ? await repo.getDataset(projectId, kind) : undefined;
      if (cancelled) return;
      setData(d ? { ...d } : defaults());
      loadedFor.current = projectId ?? null;
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, kind]);

  const update = (patch: Partial<DatasetDefaults>) => {
    setData((prev) => {
      const next = { ...prev, ...patch };
      if (projectId && loadedFor.current === projectId) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(async () => {
          const saved = await repo.saveDataset({ ...next, kind, projectId });
          setData((cur) => (cur.id ? cur : { ...cur, id: saved.id }));
        }, 500);
      }
      return next;
    });
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const rows = data.rows;
  const setRows = (r: DatasetRow[]) => update({ rows: r });
  return { data, rows, setRows, update };
}

export const emptyRows = (n: number): DatasetRow[] => Array.from({ length: n }, () => ({ x: null, y: null }));

export const validPoints = (rows: readonly DatasetRow[]) =>
  rows.filter((r): r is { x: number; y: number } => r.x !== null && r.y !== null && Number.isFinite(r.x) && Number.isFinite(r.y));

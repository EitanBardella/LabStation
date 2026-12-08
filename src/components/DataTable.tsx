import type { ClipboardEvent } from 'react';
import { parsePastedGrid } from '../core/tabular/parsePaste';
import type { DatasetRow } from '../core/model';
import { Button, NumberInput } from './ui';

/**
 * Tabla editable de dos columnas (x, y). Pegar un bloque copiado de Excel o de un CSV
 * sobre cualquier celda reemplaza las filas desde esa posición.
 */
export function DataTable({ rows, onChange, xLabel, yLabel, minRows = 3 }: {
  rows: DatasetRow[];
  onChange: (rows: DatasetRow[]) => void;
  xLabel: string;
  yLabel: string;
  minRows?: number;
}) {
  const set = (i: number, patch: Partial<DatasetRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toNull = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? null : v);

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n;]/.test(text.trim())) return; // un solo valor: pegado normal
    e.preventDefault();
    const target = e.target as HTMLElement;
    const start = Number(target.closest<HTMLElement>('[data-row]')?.dataset.row ?? 0);
    const grid = parsePastedGrid(text);
    const pasted = grid.rows
      .map((r) => ({ x: r[0] ?? null, y: r[1] ?? null }))
      .filter((r) => r.x !== null || r.y !== null);
    if (pasted.length === 0) return;
    const next = [...rows.slice(0, start), ...pasted, ...rows.slice(start + pasted.length)];
    onChange(next);
  };

  return (
    <div onPaste={onPaste} className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-md border border-rule">
        <table className="w-full table-fixed border-collapse text-[15px]">
          <thead className="bg-paper-2 text-left">
            <tr>
              <th scope="col" className="w-10 px-2 py-2 text-[13px] font-medium text-ink-faint">#</th>
              <th scope="col" className="px-2 py-2 text-[13px] font-medium text-ink-soft">{xLabel}</th>
              <th scope="col" className="px-2 py-2 text-[13px] font-medium text-ink-soft">{yLabel}</th>
              <th scope="col" className="w-12"><span className="sr-only">Quitar</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} data-row={i} className="border-t border-rule">
                <td className="num px-2 text-[13px] text-ink-faint">{i + 1}</td>
                <td className="p-1">
                  <NumberInput ariaLabel={`${xLabel}, fila ${i + 1}`} value={r.x ?? undefined} onChange={(v) => set(i, { x: toNull(v) })} />
                </td>
                <td className="p-1">
                  <NumberInput ariaLabel={`${yLabel}, fila ${i + 1}`} value={r.y ?? undefined} onChange={(v) => set(i, { y: toNull(v) })} />
                </td>
                <td className="p-1 text-center">
                  <Button variant="ghost" aria-label={`Quitar fila ${i + 1}`} disabled={rows.length <= minRows}
                    onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => onChange([...rows, { x: null, y: null }])}>Agregar fila</Button>
        <span className="text-[13px] text-ink-faint">Podés pegar dos columnas copiadas de Excel sobre cualquier celda.</span>
      </div>
    </div>
  );
}

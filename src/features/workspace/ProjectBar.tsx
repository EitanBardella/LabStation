import { useEffect, useRef, useState, type ReactNode } from 'react';
import { repo, newId } from '../../db/repo';
import { useApp } from '../../state/AppState';
import { Button, Modal, Notice } from '../../components/ui';
import { downloadBlob, safeFilename } from '../../lib/binary';
import { LABPACK_EXTENSION, LABPACK_MIME, type ProjectBundle } from '../../core/labpack/serialize';
import { buildTP2 } from '../../example/tp2';
import type { Project } from '../../core/model';

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

export function relative(iso: string, now: number): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

export function projectLabel(p: Project): string {
  const n = p.header.numero_tp ? `TP${p.header.numero_tp}` : 'TP';
  return `${n} · ${p.header.titulo_tp || 'Sin título'}`;
}

function BackupIndicator({ project }: { project: Project }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, []);
  const last = project.lastBackupAt;
  const dirty = !last || new Date(project.updatedAt) > new Date(last);
  // Dos estados distintos: el guardado local es automático; el respaldo externo depende de exportar.
  return (
    <div role="status" className="flex flex-col gap-0.5 text-[12.5px] font-medium leading-tight">
      <span className="inline-flex items-center gap-1.5 text-ok" title="Cada cambio se guarda solo en este navegador">
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Guardado en este navegador
      </span>
      {dirty ? (
        <span className="inline-flex items-center gap-1.5 text-warn"
          title={last ? `Último .labpack exportado: ${new Date(last).toLocaleString('es-AR')}` : 'Todavía no exportaste un .labpack de este TP'}>
          <span className="mx-[3px] h-1.5 w-1.5 rounded-full bg-warn" aria-hidden />
          {last ? `Sin exportar .labpack (último ${relative(last, now)})` : 'Sin exportar .labpack'}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-ink-soft" title={`Último .labpack exportado: ${new Date(last).toLocaleString('es-AR')}`}>
          <span className="mx-[3px] h-1.5 w-1.5 rounded-full bg-ink-faint" aria-hidden />
          .labpack exportado {relative(last, now)}
        </span>
      )}
    </div>
  );
}

export function ProjectBar() {
  const { project, projects, notify, setHubOpen } = useApp();
  const labpack = useLabpackImport();

  async function exportPack() {
    if (!project) return;
    const { text } = await repo.exportLabpack(project.id, __APP_VERSION__);
    const name = `${safeFilename(projectLabel(project))}${LABPACK_EXTENSION}`;
    downloadBlob(new Blob([text], { type: LABPACK_MIME }), name);
    notify(`Respaldo exportado: ${name}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
      <label className="sr-only" htmlFor="project-select">Trabajo práctico activo</label>
      <select
        id="project-select"
        className="input max-w-72"
        value={project?.id ?? ''}
        onChange={(e) => { setHubOpen(false); void repo.setActiveProject(e.target.value || null); }}
      >
        {!project && <option value="">— Ningún TP abierto —</option>}
        {projects.map((p) => <option key={p.id} value={p.id}>{projectLabel(p)}</option>)}
      </select>
      <Button onClick={() => setHubOpen(true)}>Nuevo TP</Button>
      <span className="mx-1 hidden h-5 w-px bg-rule md:block" aria-hidden />
      <Button variant="primary" disabled={!project} onClick={exportPack}>Exportar .labpack</Button>
      <Button onClick={labpack.open}>Importar .labpack</Button>
      {labpack.element}
      {project && <BackupIndicator project={project} />}
    </div>
  );
}

/** Importar un .labpack (selector de archivo + resolución de conflictos), reutilizable. */
export function useLabpackImport(onImported?: () => void): { open: () => void; element: ReactNode } {
  const { notify } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [conflict, setConflict] = useState<ProjectBundle | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);

  async function importFile(file: File) {
    const text = await file.text();
    const r = await repo.importLabpackText(text);
    if (r.ok === true) { notify('TP importado correctamente.'); onImported?.(); }
    else if (r.ok === 'conflict') setConflict(r.bundle);
    else setImportErrors(r.errors);
  }

  async function resolveConflict(mode: 'replace' | 'copy') {
    if (!conflict) return;
    await repo.importBundle(conflict, mode);
    setConflict(null);
    notify(mode === 'replace' ? 'TP reemplazado con el contenido del archivo.' : 'TP importado como copia.');
    onImported?.();
  }

  const element = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".labpack,application/json"
        className="hidden"
        aria-label="Archivo .labpack"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importFile(f);
        }}
      />
      <Modal open={conflict !== null} title="Este TP ya existe en este dispositivo" onClose={() => setConflict(null)}>
        <p className="text-[15px] text-ink-soft">
          El archivo contiene <strong className="text-ink">{conflict ? projectLabel(conflict.project) : ''}</strong>, que ya está guardado acá.
          ¿Querés reemplazar la versión local o importarlo como una copia separada?
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setConflict(null)}>Cancelar</Button>
          <Button onClick={() => resolveConflict('copy')}>Importar como copia</Button>
          <Button variant="primary" onClick={() => resolveConflict('replace')}>Reemplazar local</Button>
        </div>
      </Modal>
      <Modal open={importErrors !== null} title="No se pudo importar el archivo" onClose={() => setImportErrors(null)}>
        <Notice tone="bad">El archivo no es un .labpack válido. No se modificó nada.</Notice>
        <ul className="num mt-3 max-h-60 list-disc overflow-auto pl-5 text-[13px] text-ink-soft">
          {importErrors?.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      </Modal>
    </>
  );
  return { open: () => fileRef.current?.click(), element };
}

/** Carga el ejemplo TP2 (datos de la consigna y barrido real) como TP activo. */
export function useLoadExample() {
  const { notify, setHubOpen, setView } = useApp();
  return async () => {
    setHubOpen(false);
    setView('workspace');
    const tp2 = buildTP2(newId);
    await repo.importBundle({ project: tp2.project, annexEntries: tp2.annexEntries, calibrations: [tp2.calibration], assets: [], datasets: [tp2.spectrum] }, 'replace');
    notify('Ejemplo TP2 (Espectroscopía UV-Vis KMnO4) cargado.');
  };
}

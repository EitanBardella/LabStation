/**
 * Pantalla de inicio: cargar la guía del TP (arrastrar y soltar o elegir archivo), empezar en
 * blanco, cargar el ejemplo, importar un .labpack o abrir un TP guardado en este navegador.
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import { Button, Notice } from '../../components/ui';
import { parseGuide, type GuideBlock, type GuideParseResult } from '../../core/parser/guideParser';
import { cuatrimestreText } from '../../core/parser/guideMeta';
import { projectFromGuide } from '../../core/parser/guideToProject';
import { projectLabel, relative, useLabpackImport, useLoadExample } from '../workspace/ProjectBar';

const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const blockLabel = (b: GuideBlock) => (b.numero_tp ? `TP N° ${b.numero_tp}${b.titulo_tp ? ` · ${b.titulo_tp}` : ''}` : 'Documento completo (sin encabezados de TP)');

type Phase =
  | { k: 'idle' }
  | { k: 'reading'; name: string }
  | { k: 'choose'; name: string; text: string; parsed: GuideParseResult; selected: number }
  | { k: 'error'; message: string };

export function HubView() {
  const { projects, project, setHubOpen, setAutofill, setView, notify } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const [over, setOver] = useState(false);
  const loadExample = useLoadExample();
  const labpack = useLabpackImport(() => setHubOpen(false));

  // Un archivo soltado fuera de la zona no debe abrirse en la pestaña (se perdería la app).
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, []);

  async function create(parsed: GuideParseResult, index: number, fileName: string, text: string) {
    const draft = projectFromGuide(parsed.blocks[index]!, parsed.meta);
    const p = await repo.createProject({
      header: draft.header as never,
      sections: draft.sections as never,
      guide: { fileName, text, importedAt: new Date().toISOString() },
    });
    setAutofill({ projectId: p.id, fileName, fields: draft.filled });
    setHubOpen(false);
    setView('workspace');
    setPhase({ k: 'idle' });
    notify(`TP creado desde “${fileName}”: revisá los campos completados.`);
  }

  async function onFile(file: File) {
    setPhase({ k: 'reading', name: file.name });
    try {
      // Valida el tipo por contenido (no por extensión) y da un mensaje claro si no es .pdf/.docx
      const { extractGuideText } = await import('../../import/extractText');
      const { text } = await extractGuideText(file);
      const parsed = parseGuide(text, { fileName: file.name });
      if (parsed.blocks.length === 1) await create(parsed, 0, file.name, text);
      else setPhase({ k: 'choose', name: file.name, text, parsed, selected: 0 });
    } catch (e) {
      setPhase({ k: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void onFile(f);
  }

  const sorted = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const now = Date.now();

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
      <section aria-labelledby="hub-title" className="flex flex-col gap-5 lg:col-span-7">
        <div>
          <h2 id="hub-title" className="text-[34px] font-semibold leading-[1.1] tracking-tight">Empezá por la guía del práctico</h2>
          <p className="mt-1 max-w-[60ch] text-[17px] text-ink-soft">
            LabStation lee la guía en este dispositivo y completa materia, cuatrimestre, número, título, objetivo y procedimiento. Después solo revisás.
          </p>
        </div>

        {phase.k === 'choose' ? (
          <ChooseBlock
            phase={phase}
            onSelect={(i) => setPhase({ ...phase, selected: i })}
            onCreate={() => void create(phase.parsed, phase.selected, phase.name, phase.text)}
            onOther={() => fileRef.current?.click()}
          />
        ) : (
          <div
            onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
            onDrop={onDrop}
            className={`relative flex min-h-[380px] flex-col items-center justify-center gap-5 rounded-2xl border-2 border-dashed px-8 py-14 text-center sm:px-12 transition-colors ${over ? 'border-kmno bg-kmno-soft/70' : 'border-ink-faint/50 bg-card/80 hover:border-kmno/60'}`}
          >
            <GuideGlyph active={over || phase.k === 'reading'} />
            {phase.k === 'reading' ? (
              <p className="text-[19px] font-medium" role="status">Leyendo “{phase.name}”…</p>
            ) : (
              <>
                <p className="text-[24px] font-semibold leading-tight">{over ? 'Soltá el archivo para leerlo' : 'Arrastrá acá la guía (.pdf o .docx)'}</p>
                <p className="text-[15px] text-ink-soft">o</p>
                <Button variant="primary" size="lg" onClick={() => fileRef.current?.click()}>Seleccionar archivo</Button>
                <p className="max-w-[46ch] text-[13px] text-ink-faint">
                  El texto se extrae sin conexión (pdf.js y mammoth locales). Un PDF escaneado no tiene texto seleccionable y no se puede leer.
                </p>
              </>
            )}
            {phase.k === 'error' && <div className="w-full max-w-lg text-left"><Notice tone="bad">{phase.message}</Notice></div>}
          </div>
        )}
        <input ref={fileRef} type="file" className="hidden" accept={ACCEPT} aria-label="Guía del TP"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f); }} />

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={async () => { await repo.createProject(); setHubOpen(false); setView('workspace'); }}>Empezar un TP en blanco</Button>
          <Button onClick={loadExample}>Cargar ejemplo TP2</Button>
          <Button onClick={labpack.open}>Importar .labpack</Button>
          {project && <Button variant="ghost" onClick={() => setHubOpen(false)}>Volver a {projectLabel(project)}</Button>}
          {labpack.element}
        </div>
      </section>

      <section aria-labelledby="saved-title" className="flex flex-col gap-3 lg:col-span-5 lg:pt-[7.25rem]">
        <h2 id="saved-title" className="text-[17px] font-semibold">TPs guardados en este navegador</h2>
        {sorted.length === 0 ? (
          <p className="rounded-lg border border-rule bg-card px-4 py-5 text-[15px] text-ink-soft">
            Todavía no hay TPs. Los que crees quedan acá, guardados solo en este navegador.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-card">
            {sorted.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`grid min-h-16 w-full grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-3 py-2.5 text-left hover:bg-paper ${p.id === project?.id ? 'bg-kmno-soft/40' : ''}`}
                  onClick={async () => { await repo.setActiveProject(p.id); setHubOpen(false); setView('workspace'); }}
                >
                  <span className="num grid h-11 place-items-center rounded-md border border-kmno/30 text-[15px] font-medium text-kmno">
                    {p.header.numero_tp ? `TP${p.header.numero_tp}` : 'TP'}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">{p.header.titulo_tp || 'Sin título'}</span>
                    <span className="block truncate text-[13px] text-ink-soft">
                      {[p.header.materia, p.header.cuatrimestre].filter(Boolean).join(', ') || 'Sin materia'}
                    </span>
                  </span>
                  <span className="text-right text-[13px] text-ink-faint">{relative(p.updatedAt, now)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[13px] text-ink-faint">
          Si se borran los datos del navegador, el .labpack exportado es la única copia. Exportalo al terminar cada clase.
        </p>
      </section>
    </div>
  );
}

function ChooseBlock({ phase, onSelect, onCreate, onOther }: {
  phase: Extract<Phase, { k: 'choose' }>;
  onSelect: (i: number) => void;
  onCreate: () => void;
  onOther: () => void;
}) {
  const { meta, blocks } = phase.parsed;
  const detected = [meta.materia, cuatrimestreText(meta), meta.comision && `Comisión ${meta.comision}`].filter(Boolean);
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-rule bg-card p-5">
      <div>
        <p className="text-[17px] font-semibold">“{phase.name}” tiene {blocks.length} trabajos prácticos. ¿Cuál vas a hacer?</p>
        {detected.length > 0 && <p className="mt-1 text-[15px] text-ink-soft">Detectado en el encabezado: {detected.join(', ')}.</p>}
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Trabajo práctico</legend>
        {blocks.map((b, i) => (
          <label key={i} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-[15px] ${i === phase.selected ? 'border-kmno bg-kmno-soft' : 'border-rule hover:border-ink-faint'}`}>
            <input type="radio" name="hub-block" className="h-5 w-5 accent-[var(--color-kmno)]" checked={i === phase.selected} onChange={() => onSelect(i)} />
            <span>{blockLabel(b)}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="lg" onClick={onCreate}>Crear el TP con este práctico</Button>
        <Button variant="ghost" onClick={onOther}>Elegir otro archivo</Button>
      </div>
    </div>
  );
}

/** Hoja con renglones y esquina doblada: la guía impresa que se trae al laboratorio. */
function GuideGlyph({ active }: { active: boolean }) {
  return (
    <svg width="96" height="112" viewBox="0 0 72 84" aria-hidden className={active ? 'text-kmno' : 'text-ink-soft'}>
      <path d="M8 4h38l18 18v56a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="white" stroke="currentColor" strokeWidth="2.5" />
      <path d="M46 4v16a2 2 0 0 0 2 2h16" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <g stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.55">
        <line x1="16" y1="36" x2="54" y2="36" />
        <line x1="16" y1="46" x2="54" y2="46" />
        <line x1="16" y1="56" x2="44" y2="56" />
      </g>
      <path d="M36 64v14m0 0-6-6m6 6 6-6" fill="none" stroke="var(--color-kmno)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

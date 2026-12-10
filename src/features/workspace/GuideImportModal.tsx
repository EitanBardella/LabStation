import { useRef, useState } from 'react';
import { Button, Modal, Notice } from '../../components/ui';
import { parseGuide, type GuideBlock, type GuideField } from '../../core/parser/guideParser';
import { cuatrimestreText, type GuideMeta } from '../../core/parser/guideMeta';
import type { ProjectHeader, ProjectSections, GuideSource } from '../../core/model';

type HeaderKey = 'materia' | 'cuatrimestre' | 'comision' | 'numero_tp' | 'titulo_tp';
type FieldKey = HeaderKey | GuideField;
const isHeader = (k: FieldKey): k is HeaderKey => ['materia', 'cuatrimestre', 'comision', 'numero_tp', 'titulo_tp'].includes(k);

const FIELDS: { key: FieldKey; label: string; long: boolean }[] = [
  { key: 'materia', label: 'Materia', long: false },
  { key: 'cuatrimestre', label: 'Cuatrimestre y año', long: false },
  { key: 'comision', label: 'Comisión', long: false },
  { key: 'numero_tp', label: 'Número de TP', long: false },
  { key: 'titulo_tp', label: 'Título del TP', long: false },
  { key: 'objetivo', label: 'Objetivo', long: true },
  { key: 'marco_teorico', label: 'Marco teórico', long: true },
  { key: 'procedimiento', label: 'Procedimiento', long: true },
];

export interface GuidePatch {
  header: Partial<Pick<ProjectHeader, HeaderKey>>;
  sections: Partial<Pick<ProjectSections, GuideField>>;
  /** Texto original de la guía, para consultarla al lado del formulario. */
  guide: GuideSource;
}

type Draft = Record<FieldKey, { value: string; use: boolean }>;

function fieldValue(b: GuideBlock, meta: GuideMeta, key: FieldKey): string {
  switch (key) {
    case 'materia': return meta.materia;
    case 'cuatrimestre': return cuatrimestreText(meta);
    case 'comision': return meta.comision;
    case 'numero_tp': return b.numero_tp;
    case 'titulo_tp': return b.titulo_tp;
    default: return b.sections[key];
  }
}

function fieldFound(b: GuideBlock, meta: GuideMeta, key: FieldKey): boolean {
  if (key === 'materia' || key === 'comision') return meta.found[key];
  if (key === 'cuatrimestre') return meta.found.cuatrimestre || meta.found.anio;
  return b.found[key];
}

function draftFrom(b: GuideBlock, meta: GuideMeta): Draft {
  const v = (key: FieldKey) => fieldValue(b, meta, key);
  return Object.fromEntries(FIELDS.map((f) => [f.key, { value: v(f.key), use: v(f.key).trim() !== '' }])) as Draft;
}

const blockLabel = (b: GuideBlock) => (b.numero_tp ? `TP N° ${b.numero_tp}${b.titulo_tp ? ` — ${b.titulo_tp}` : ''}` : 'Documento completo (sin encabezados de TP)');

export function GuideImportModal({ open, onClose, header, sections, onApply }: {
  open: boolean;
  onClose: () => void;
  header: ProjectHeader;
  sections: ProjectSections;
  onApply: (patch: GuidePatch) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [guideText, setGuideText] = useState('');
  const [blocks, setBlocks] = useState<GuideBlock[]>([]);
  const [meta, setMeta] = useState<GuideMeta | null>(null);
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState<'replace' | 'append'>('replace');

  const reset = () => { setBlocks([]); setDraft(null); setError(null); setFileName(''); setSelected(0); };

  async function onFile(file: File) {
    reset();
    setBusy(true);
    setFileName(file.name);
    try {
      const { extractGuideText } = await import('../../import/extractText');
      const { text } = await extractGuideText(file);
      const parsed = parseGuide(text, { fileName: file.name });
      setGuideText(text);
      setBlocks(parsed.blocks);
      setMeta(parsed.meta);
      // Si el TP abierto ya tiene número, se preselecciona ese bloque
      const match = parsed.blocks.findIndex((b) => b.numero_tp && b.numero_tp === header.numero_tp.trim());
      const idx = match >= 0 ? match : 0;
      setSelected(idx);
      setDraft(draftFrom(parsed.blocks[idx]!, parsed.meta));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const choose = (i: number) => { setSelected(i); if (meta) setDraft(draftFrom(blocks[i]!, meta)); };
  const current = (key: FieldKey) => (isHeader(key) ? header[key] ?? '' : sections[key]);
  const chosen = draft ? FIELDS.filter((f) => draft[f.key].use) : [];

  function apply() {
    if (!draft) return;
    const patch: GuidePatch = { header: {}, sections: {}, guide: { fileName, text: guideText, importedAt: new Date().toISOString() } };
    for (const f of FIELDS) {
      const d = draft[f.key];
      if (!d.use) continue;
      const value = d.value.trim();
      if (isHeader(f.key)) {
        patch.header[f.key] = value;
      } else {
        const prev = sections[f.key].trim();
        patch.sections[f.key] = mode === 'append' && prev ? `${prev}\n\n${value}` : value;
      }
    }
    onApply(patch);
    reset();
    onClose();
  }

  return (
    <Modal open={open} wide title="Importar guía de TP" onClose={() => { reset(); onClose(); }}>
      <div className="flex flex-col gap-4">
        <p className="text-[15px] text-ink-soft">
          Elegí la guía en PDF o Word. El texto se lee en este dispositivo, sin conexión, y vas a poder revisar y corregir cada campo antes de aplicarlo al TP.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Leyendo la guía…' : fileName ? 'Elegir otro archivo' : 'Elegir archivo .pdf o .docx'}
          </Button>
          {fileName && !busy && <span className="text-[15px] text-ink-soft">{fileName}</span>}
          <input ref={fileRef} type="file" className="hidden" aria-label="Archivo de la guía"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f); }} />
        </div>
        {error && <Notice tone="bad">{error}</Notice>}

        {blocks.length > 1 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-[15px] font-semibold">La guía tiene {blocks.length} trabajos prácticos: elegí cuál importar</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {blocks.map((b, i) => (
                <label key={i} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-[15px] ${i === selected ? 'border-kmno bg-kmno-soft' : 'border-rule bg-card hover:border-ink-faint'}`}>
                  <input type="radio" name="guide-block" className="h-5 w-5 accent-[var(--color-kmno)]" checked={i === selected} onChange={() => choose(i)} />
                  <span>{blockLabel(b)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {draft && (
          <>
            {blocks[selected] && !(['objetivo', 'marco_teorico', 'procedimiento'] as const).some((k) => blocks[selected]!.found[k]) && (
              <Notice tone="warn">No se reconocieron encabezados de sección (Objetivo, Marco teórico, Procedimiento…). Revisá la guía o copiá el texto a mano.</Notice>
            )}
            <div className="flex flex-col gap-3">
              {FIELDS.map((f) => {
                const d = draft[f.key];
                const id = `guide-${f.key}`;
                const now = current(f.key);
                return (
                  <section key={f.key} className="rounded-md border border-rule bg-card">
                    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-1.5">
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-semibold">
                        <input type="checkbox" className="h-5 w-5 accent-[var(--color-kmno)]" checked={d.use}
                          onChange={(e) => setDraft({ ...draft, [f.key]: { ...d, use: e.target.checked } })} />
                        {f.label}
                      </label>
                      {blocks[selected] && meta && !fieldFound(blocks[selected]!, meta, f.key) && <span className="text-[13px] text-warn">No encontrado en la guía</span>}
                    </header>
                    <div className={`grid gap-3 p-3 ${f.long ? 'lg:grid-cols-2' : 'sm:grid-cols-2'}`}>
                      <div className="flex flex-col gap-1">
                        <label htmlFor={id} className="label">Texto importado (editable)</label>
                        {f.long
                          ? <textarea id={id} rows={6} className="input resize-y leading-relaxed" value={d.value} disabled={!d.use}
                              onChange={(e) => setDraft({ ...draft, [f.key]: { ...d, value: e.target.value } })} />
                          : <input id={id} className="input" value={d.value} disabled={!d.use}
                              onChange={(e) => setDraft({ ...draft, [f.key]: { ...d, value: e.target.value } })} />}
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="label">Contenido actual del TP</span>
                        <div className={`overflow-auto whitespace-pre-wrap rounded-md border border-dashed border-rule bg-paper px-3 py-2 text-[15px] text-ink-soft ${f.long ? 'max-h-40 min-h-11' : 'min-h-11'}`}>
                          {now.trim() ? now : <span className="text-ink-faint">vacío</span>}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            <fieldset className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <legend className="mb-1 text-[15px] font-semibold">Si la sección del TP ya tiene texto</legend>
              {([['replace', 'Reemplazar'], ['append', 'Agregar al final']] as const).map(([v, label]) => (
                <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px]">
                  <input type="radio" name="guide-mode" className="h-5 w-5 accent-[var(--color-kmno)]" checked={mode === v} onChange={() => setMode(v)} />
                  {label}
                </label>
              ))}
              <span className="text-[13px] text-ink-faint">Los datos del encabezado (materia, cuatrimestre, comisión, número y título) siempre se reemplazan.</span>
            </fieldset>

            <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-rule bg-card px-5 py-3">
              <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Cancelar</Button>
              <Button variant="primary" size="lg" disabled={chosen.length === 0} onClick={apply}>
                Aplicar {chosen.length} {chosen.length === 1 ? 'campo' : 'campos'} al TP
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

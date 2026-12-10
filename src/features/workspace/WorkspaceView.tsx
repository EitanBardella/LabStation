import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { repo } from '../../db/repo';
import { useApp } from '../../state/AppState';
import { Button, Card, Notice, TextArea, TextField } from '../../components/ui';
import { StepList } from '../../components/StepBlock';
import type { AnnexEntry, Project, ProjectHeader, ProjectSections } from '../../core/model';
import { projectLabel } from './ProjectBar';
import { GuideImportModal, type GuidePatch } from './GuideImportModal';
import { GuidePanel } from './GuidePanel';

const SECTIONS: { key: keyof ProjectSections; label: string; rows: number }[] = [
  { key: 'objetivo', label: 'Objetivo', rows: 3 },
  { key: 'marco_teorico', label: 'Marco teórico', rows: 6 },
  { key: 'procedimiento', label: 'Procedimiento', rows: 6 },
  { key: 'resultados_discusion', label: 'Resultados y discusión', rows: 6 },
  { key: 'conclusiones', label: 'Conclusiones', rows: 4 },
];

export function WorkspaceView() {
  const { project } = useApp();
  if (project === undefined) return null;
  if (project === null) return null; // sin TP activo se muestra la pantalla de inicio (HubView)
  return <Workspace project={project} />;
}

function Workspace({ project }: { project: Project }) {
  const { autofill, setAutofill } = useApp();
  const marks = autofill && autofill.projectId === project.id ? autofill : null;
  const isMarked = (k: string) => !!marks?.fields.includes(k);
  /** Al editar un campo completado desde la guía, deja de marcarse. */
  const unmark = (k: string) => {
    if (!marks || !marks.fields.includes(k)) return;
    const fields = marks.fields.filter((f) => f !== k);
    setAutofill(fields.length ? { ...marks, fields } : null);
  };
  const [header, setHeader] = useState<ProjectHeader>(project.header);
  const [sections, setSections] = useState<ProjectSections>(project.sections);
  const pending = useRef<number | null>(null);
  const latest = useRef({ header, sections });
  latest.current = { header, sections };

  // Re-sincroniza desde la base si cambió afuera (import, otro TP) y no hay edición pendiente
  useEffect(() => {
    if (pending.current === null) {
      setHeader(project.header);
      setSections(project.sections);
    }
  }, [project]);

  // Guardado con debounce; al desmontar se guarda lo pendiente
  useEffect(() => () => {
    if (pending.current !== null) {
      window.clearTimeout(pending.current);
      void repo.updateProject(project.id, latest.current);
    }
  }, [project.id]);

  function schedule() {
    if (pending.current !== null) window.clearTimeout(pending.current);
    pending.current = window.setTimeout(async () => {
      pending.current = null;
      await repo.updateProject(project.id, latest.current);
    }, 450);
  }
  const setH = <K extends keyof ProjectHeader>(k: K, v: ProjectHeader[K]) => {
    setHeader((h) => ({ ...h, [k]: v }));
    unmark(k);
    schedule();
  };
  const setS = (k: keyof ProjectSections, v: string) => {
    setSections((s) => ({ ...s, [k]: v }));
    unmark(k);
    schedule();
  };
  const [importOpen, setImportOpen] = useState(false);
  const applyGuide = (patch: GuidePatch) => {
    setHeader((h) => ({ ...h, ...patch.header }));
    setSections((s) => ({ ...s, ...patch.sections }));
    void repo.updateProject(project.id, { guide: patch.guide });
    schedule();
  };

  const form = (
      <div className="flex flex-col gap-6">
        {marks && (
          <Notice tone="info">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Completado desde <strong>{marks.fileName}</strong>: revisá los {marks.fields.length} campos marcados “de la guía” y corregí lo que haga falta.</span>
              <Button variant="ghost" onClick={() => setAutofill(null)}>Listo, quitar marcas</Button>
            </div>
          </Notice>
        )}
        <Card title="Encabezado del informe" subtitle="Formato de informes UADE: se vuelca en las etiquetas de la plantilla .docx.">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Materia" value={header.materia} onChange={(v) => setH('materia', v)} marked={isMarked('materia')} />
            <TextField label="Cuatrimestre" value={header.cuatrimestre} onChange={(v) => setH('cuatrimestre', v)} placeholder="ej. 1° cuatrimestre 2026" marked={isMarked('cuatrimestre')} />
            <TextField label="Comisión" value={header.comision ?? ''} onChange={(v) => setH('comision', v)} placeholder="ej. B" marked={isMarked('comision')} />
            <TextField label="Turno" value={header.turno} onChange={(v) => setH('turno', v)} placeholder="ej. Lunes turno noche" />
            <TextField label="Fecha" value={header.fecha} onChange={(v) => setH('fecha', v)} placeholder="dd/mm/aaaa" />
            <TextField label="Grupo" value={header.grupo} onChange={(v) => setH('grupo', v)} />
            <div className="grid grid-cols-[8.5rem_1fr] gap-3 sm:col-span-2">
              <TextField label="N° TP" value={header.numero_tp} onChange={(v) => setH('numero_tp', v)} marked={isMarked('numero_tp')} />
              <TextField label="Título del TP" value={header.titulo_tp} onChange={(v) => setH('titulo_tp', v)} marked={isMarked('titulo_tp')} />
            </div>
          </div>
          <Members members={header.integrantes} onChange={(m) => setH('integrantes', m)} />
        </Card>

        <Card title="Secciones del informe"
          actions={<Button onClick={() => setImportOpen(true)}>Importar guía de TP (.pdf / .docx)</Button>}>
          <div className="flex flex-col gap-4">
            {SECTIONS.map((s) => (
              <TextArea key={s.key} label={s.label} rows={s.rows} value={sections[s.key]} onChange={(v) => setS(s.key, v)} marked={isMarked(s.key)} />
            ))}
          </div>
        </Card>
        <DangerZone project={project} />
        <GuideImportModal open={importOpen} onClose={() => setImportOpen(false)} header={header} sections={sections} onApply={applyGuide} />
      </div>
  );

  // Con guía importada: la guía original a la izquierda (consulta) y el formulario a la derecha.
  if (project.guide) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5"><GuidePanel guide={project.guide} /></div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
          {form}
          <AnnexPanel projectId={project.id} sticky={false} />
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      {form}
      <AnnexPanel projectId={project.id} />
    </div>
  );
}

function Members({ members, onChange }: { members: ProjectHeader['integrantes']; onChange: (m: ProjectHeader['integrantes']) => void }) {
  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center justify-between">
        <span className="label">Integrantes</span>
        <Button onClick={() => onChange([...members, { nombre: '', lu: '' }])}>Agregar integrante</Button>
      </div>
      {members.length === 0 && <p className="text-[15px] text-ink-faint">Sin integrantes cargados.</p>}
      <ul className="flex flex-col gap-2">
        {members.map((m, i) => (
          <li key={i} className="grid grid-cols-[1fr_9rem_auto] items-center gap-2">
            <input className="input" aria-label={`Nombre del integrante ${i + 1}`} placeholder="Apellido y nombre" value={m.nombre}
              onChange={(e) => onChange(members.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
            <input className="input num" aria-label={`LU del integrante ${i + 1}`} placeholder="LU" value={m.lu}
              onChange={(e) => onChange(members.map((x, j) => (j === i ? { ...x, lu: e.target.value } : x)))} />
            <Button variant="danger" aria-label={`Quitar integrante ${i + 1}`} onClick={() => onChange(members.filter((_, j) => j !== i))}>✕</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AnnexPanel({ projectId, sticky = true }: { projectId: string; sticky?: boolean }) {
  const entries = useLiveQuery(() => repo.db.annexEntries.where('projectId').equals(projectId).sortBy('order'), [projectId], [] as AnnexEntry[]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card
      title="Anexo de Cálculos"
      subtitle="Lo que envíes desde la Mesada o la Calibración aparece acá, en el orden del informe."
      className={sticky ? 'self-start xl:sticky xl:top-4' : ''}
    >
      {entries.length === 0 ? (
        <p className="text-[15px] text-ink-faint">Todavía no hay cálculos. Usá “Enviar al informe” en la Mesada o en la Calibración.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <li key={e.id} className="rounded-md border border-rule bg-card">
              <div className="flex items-center gap-2 px-3 py-2">
                <span className="num w-6 text-[13px] text-ink-faint">{i + 1}.</span>
                <button type="button" className="min-h-11 flex-1 text-left text-[15px] font-medium" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                  {e.title}
                  <span className="ml-2 text-[13px] font-normal text-ink-faint">{e.steps.length} pasos{e.chartAssetId ? ', con gráfico' : ''}</span>
                </button>
                <Button variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => repo.moveAnnexEntry(e.id, -1)}>↑</Button>
                <Button variant="ghost" aria-label="Bajar" disabled={i === entries.length - 1} onClick={() => repo.moveAnnexEntry(e.id, 1)}>↓</Button>
                <Button variant="danger" aria-label="Quitar del anexo" onClick={() => repo.deleteAnnexEntry(e.id)}>✕</Button>
              </div>
              {open === e.id && <div className="border-t border-rule px-3"><StepList steps={e.steps} /></div>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function DangerZone({ project }: { project: Project }) {
  return (
    <div className="flex justify-end">
      <Button
        variant="danger"
        onClick={async () => {
          if (window.confirm(`¿Eliminar “${projectLabel(project)}” de este navegador? Se borran sus cálculos, curvas y plantillas. No se puede deshacer (salvo que tengas un .labpack).`)) {
            await repo.deleteProject(project.id);
            await repo.setActiveProject(null);
          }
        }}
      >
        Eliminar este TP
      </Button>
    </div>
  );
}

import { useState } from 'react';
import type { CalcStep, Warning } from '../core/types';
import { useApp } from '../state/AppState';
import { Button, Warnings } from './ui';
import type { Figure } from '../plot/calibrationFigure';
import { figureToPngBase64 } from '../plot/toPng';
import { stepLatex } from '../core/math/formulaToLatex';
import { MathTex } from './MathTex';

/** Desarrollo paso a paso: fórmula → reemplazo → resultado, con envío al Anexo. */
export function StepList({ steps }: { steps: CalcStep[] }) {
  return (
    <ol className="flex flex-col divide-y divide-rule/70">
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[1.75rem_1fr] gap-x-2 py-3">
          <span className="num pt-0.5 text-[13px] text-ink-faint">{i + 1}.</span>
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-ink-soft">{s.title}</div>
            <div className="mt-1 overflow-x-auto overflow-y-hidden py-1 text-[16px] text-ink"><MathTex tex={stepLatex(s)} fallback={s.formula} /></div>
            <div className="mt-0.5 break-words text-[15px] text-ink-soft">
              {s.substitution} <span className="text-ink">=</span>{' '}
              <strong className="num font-medium text-kmno">{s.result}</strong>
              {s.unit && <span className="ml-1 text-[13px] text-ink-soft">{s.unit}</span>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function StepBlock({ title, kind, inputs, steps, warnings = [], defaultOpen = true, chart }: {
  title: string;
  kind: string;
  inputs: Record<string, unknown>;
  steps: CalcStep[];
  warnings?: Warning[];
  defaultOpen?: boolean;
  /** Si se indica, el gráfico se exporta a PNG y viaja con el cálculo al informe. */
  chart?: Figure;
}) {
  const { sendToAnnex, project } = useApp();
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-lg border border-rule bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-2">
        <button type="button" className="flex min-h-11 items-center gap-2 px-1 text-[15px] font-semibold text-ink" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className={`inline-block text-[11px] transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden>▶</span>
          Desarrollo paso a paso
          <span className="text-[13px] font-normal text-ink-faint">{steps.length} pasos</span>
        </button>
        <Button
          size="lg"
          variant="primary"
          disabled={busy || steps.length === 0}
          title={project ? `Agregar al anexo de cálculos de “${project.header.titulo_tp || 'TP sin título'}”` : 'Creá o abrí un TP primero'}
          onClick={async () => {
            setBusy(true);
            try {
              const png = chart ? await figureToPngBase64(chart, 1000, 640, 3) : undefined;
              await sendToAnnex(kind, title, inputs, steps, png);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Enviando…' : chart ? 'Enviar al informe con el gráfico' : 'Enviar al informe'}
        </Button>
      </div>
      {open && (
        <div className="flex flex-col gap-3 px-4 pb-2 pt-1">
          <StepList steps={steps} />
          <Warnings warnings={warnings} />
        </div>
      )}
    </div>
  );
}

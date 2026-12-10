/**
 * Diagramas de flujo de la Ayuda. Cada nodo con destino es un botón que abre esa pestaña.
 */
import type { KeyboardEvent, ReactNode } from 'react';

export type Target = 'hub' | 'workspace' | 'bench' | 'calibration' | 'report';

export interface FlowNode {
  title: string;
  sub: string;
  icon: IconName;
  to?: Target;
}

type IconName = 'doc' | 'cpu' | 'fields' | 'form' | 'readout' | 'steps' | 'report' | 'points' | 'line' | 'sample' | 'stack' | 'page' | 'docx' | 'browser' | 'file' | 'people';

const W = 180;
const H = 112;
const GAP = 46;

/** Pictogramas de 28×28 dibujados con trazo, en el color del tema. */
function Icon({ name }: { name: IconName }) {
  const c = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const paths: Record<IconName, ReactNode> = {
    doc: <><path {...c} d="M7 3h10l5 5v17H7z" /><path {...c} d="M17 3v5h5M10 13h9M10 17h9M10 21h6" /></>,
    cpu: <><rect {...c} x="7" y="7" width="14" height="14" rx="2" /><path {...c} d="M11 3v4M17 3v4M11 21v4M17 21v4M3 11h4M3 17h4M21 11h4M21 17h4" /></>,
    fields: <><rect {...c} x="4" y="5" width="20" height="5" rx="1" /><rect {...c} x="4" y="13" width="20" height="5" rx="1" /><path {...c} d="M4 23h12" /></>,
    form: <><rect {...c} x="4" y="4" width="20" height="20" rx="2" /><path {...c} d="M8 10h12M8 14h8M8 18h10" /></>,
    readout: <><rect {...c} x="3" y="7" width="22" height="14" rx="2" /><path {...c} d="M7 17v-6l3 4 3-4v6M17 11h4M17 17h4" /></>,
    steps: <><path {...c} d="M5 7h2M5 14h2M5 21h2M11 7h12M11 14h12M11 21h8" /></>,
    report: <><path {...c} d="M7 3h14v22H7z" /><path {...c} d="M11 9h6M11 13h6M11 17h3" /><path {...c} d="M3 15l4 0M5 13l2 2-2 2" /></>,
    points: <><path {...c} d="M4 4v20h20" /><circle cx="9" cy="19" r="1.8" fill="currentColor" /><circle cx="14" cy="14" r="1.8" fill="currentColor" /><circle cx="19" cy="9" r="1.8" fill="currentColor" /></>,
    line: <><path {...c} d="M4 4v20h20" /><path {...c} d="M7 21L23 6" /><circle cx="12" cy="16" r="1.6" fill="currentColor" /><circle cx="18" cy="11" r="1.6" fill="currentColor" /></>,
    sample: <><path {...c} d="M11 3h6M12 3v9l-6 11a1.5 1.5 0 0 0 1.3 2h13.4A1.5 1.5 0 0 0 22 23L16 12V3" /><path {...c} d="M9 18h10" /></>,
    stack: <><path {...c} d="M14 4l10 5-10 5-10-5z" /><path {...c} d="M4 14l10 5 10-5M4 19l10 5 10-5" /></>,
    page: <><rect {...c} x="6" y="3" width="16" height="22" rx="1" /><path {...c} d="M10 8h8M10 12h8M12 17h4" /></>,
    docx: <><path {...c} d="M7 3h10l5 5v17H7z" /><path {...c} d="M10 13l1.5 6 2.5-5 2.5 5 1.5-6" /></>,
    browser: <><rect {...c} x="3" y="5" width="22" height="18" rx="2" /><path {...c} d="M3 10h22M7 7.5h0M10 7.5h0" /></>,
    file: <><path {...c} d="M7 3h10l5 5v17H7z" /><path {...c} d="M17 3v5h5M11 15h7M14.5 11.5v7" /></>,
    people: <><circle {...c} cx="10" cy="10" r="3.5" /><circle {...c} cx="19" cy="11" r="3" /><path {...c} d="M4 23c0-4 3-6 6-6s6 2 6 6M16 17.5c3 0 6 1.5 6 5.5" /></>,
  };
  return <g>{paths[name]}</g>;
}

const LABEL: Record<Target, string> = {
  hub: 'Inicio', workspace: 'Trabajo práctico', bench: 'Mesada', calibration: 'Calibración', report: 'Informe',
};

export function FlowDiagram({ title, nodes, onNavigate, bidirectional = false }: {
  title: string;
  nodes: FlowNode[];
  onNavigate: (t: Target) => void;
  /** Flechas en ambos sentidos (intercambio de respaldos). */
  bidirectional?: boolean;
}) {
  const width = nodes.length * W + (nodes.length - 1) * GAP + 8;
  const height = H + 34;
  const key = (t: Target) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigate(t); }
  };
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full max-w-[860px]" role="group" aria-label={title}>
        <defs>
          <marker id="help-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="var(--color-kmno)" />
          </marker>
        </defs>
        {nodes.slice(1).map((_, i) => {
          const x1 = 4 + (i + 1) * W + i * GAP + 4;
          const x2 = x1 + GAP - 8;
          return (
            <line key={i} x1={x1} y1={4 + H / 2} x2={x2} y2={4 + H / 2} stroke="var(--color-kmno)" strokeWidth="2"
              markerEnd="url(#help-arrow)" markerStart={bidirectional ? 'url(#help-arrow)' : undefined} />
          );
        })}
        {nodes.map((n, i) => {
          const x = 4 + i * (W + GAP);
          const body = (
            <>
              <rect x={x} y={4} width={W} height={H} rx="8" className={n.to ? 'fill-card stroke-kmno/50 group-hover:fill-kmno-soft group-focus-visible:fill-kmno-soft' : 'fill-paper-2 stroke-rule'} strokeWidth="1.5" />
              <g transform={`translate(${x + 14} 16)`} className="text-kmno"><Icon name={n.icon} /></g>
              <text x={x + 14} y={66} className="fill-ink text-[15px] font-semibold">{n.title}</text>
              <text x={x + 14} y={86} className="fill-ink-soft text-[12.5px]">{n.sub}</text>
              {n.to && <text x={x + 14} y={H + 26} className="fill-kmno text-[12.5px] font-medium underline">Ir a {LABEL[n.to]}</text>}
            </>
          );
          return n.to ? (
            <g key={i} role="button" tabIndex={0} aria-label={`${n.title}: ir a ${LABEL[n.to]}`} className="group cursor-pointer outline-none"
              onClick={() => onNavigate(n.to!)} onKeyDown={key(n.to)}>
              {body}
            </g>
          ) : <g key={i}>{body}</g>;
        })}
      </svg>
    </figure>
  );
}

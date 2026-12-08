import { fmt } from '../core/format';

/**
 * Lectura tipo display de instrumento: magnitud arriba, valor grande en mono y
 * unidad al lado, con un filete borgoña a la izquierda.
 */
export function Readout({ label, value, unit, sig = 5, text, tone = 'accent' }: {
  label: string;
  value?: number;
  unit?: string;
  sig?: number;
  /** Texto a mostrar en lugar de un número (ej. "no aplica"). */
  text?: string;
  tone?: 'accent' | 'cyan';
}) {
  const rule = tone === 'cyan' ? 'border-l-cyan' : 'border-l-kmno';
  return (
    <div className={`readout min-w-0 rounded-md border border-rule border-l-[3px] ${rule} bg-card px-3 py-2 sm:px-4 sm:py-3`} role="status" aria-label={label}>
      <div className="text-[13px] font-medium leading-snug text-ink-soft">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className="num text-[21px] leading-tight font-medium tracking-tight text-ink sm:text-[30px]">
          {text ?? (value === undefined ? '—' : fmt(value, { sig }))}
        </span>
        {unit && <span className="text-[15px] text-ink-soft">{unit}</span>}
      </div>
    </div>
  );
}

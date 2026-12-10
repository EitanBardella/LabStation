import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { parseNumber } from '../core/tabular/parsePaste';
import { fmt } from '../core/format';
import { isNA, type Maybe, type Warning } from '../core/types';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary', size = 'md', className = '', ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap';
  // md ≥ 44 px y lg = 48 px de alto: objetivos táctiles para usar con guantes en la mesada
  const sizes = size === 'sm' ? 'min-h-9 px-3 text-[13px]' : size === 'lg' ? 'min-h-12 px-5 text-[15px]' : 'min-h-11 px-4 text-[15px]';
  const variants: Record<Variant, string> = {
    primary: 'bg-kmno text-white hover:bg-kmno-dark',
    secondary: 'border border-rule bg-card text-ink hover:border-ink-faint hover:bg-paper',
    ghost: 'text-ink-soft hover:bg-paper-2 hover:text-ink',
    danger: 'text-bad hover:bg-bad-soft',
  };
  return <button type="button" className={`${base} ${sizes} ${variants[variant]} ${className}`} {...props} />;
}

export function Field({ label, hint, children, className = '', mark }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string; mark?: boolean }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="label">{label}{mark && <GuideMark />}</label>
      {children(id)}
      {hint && <span className="text-[13px] text-ink-faint">{hint}</span>}
    </div>
  );
}

/** Marca de "completado desde la guía" junto a la etiqueta de un campo. */
export function GuideMark() {
  return <span className="ml-2 rounded-sm bg-kmno-soft px-1.5 py-0.5 text-[12.5px] font-medium text-kmno">de la guía</span>;
}

const MARKED = 'border-kmno/50 bg-kmno-soft/25';

export function TextField({ label, value, onChange, placeholder, hint, className, marked }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: ReactNode; className?: string;
  /** Completado automáticamente desde la guía (se muestra hasta que el usuario lo edita). */
  marked?: boolean;
}) {
  return (
    <Field label={label} hint={hint} className={className} mark={marked}>
      {(id) => <input id={id} className={`input ${marked ? MARKED : ''}`} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function TextArea({ label, value, onChange, rows = 4, placeholder, marked }: {
  label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; marked?: boolean;
}) {
  return (
    <Field label={label} mark={marked}>
      {(id) => (
        <textarea id={id} rows={rows} className={`input resize-y leading-relaxed ${marked ? MARKED : ''}`} value={value} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/**
 * Entrada numérica que acepta coma decimal y notación ×10ⁿ / e.
 * Mantiene el texto escrito por el usuario; informa número, undefined (vacío) o NaN (inválido).
 */
export function NumberInput({ value, onChange, placeholder, className = '', ariaLabel, id, highlight }: {
  value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string;
  className?: string; ariaLabel?: string; id?: string; highlight?: boolean;
}) {
  const [text, setText] = useState(value === undefined || Number.isNaN(value) ? '' : String(value));
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => {
    // Sincroniza solo cuando el valor externo contradice al texto escrito.
    // Un texto a medio escribir ("1e", "−") no se pisa.
    const p = parseNumber(textRef.current, true);
    if (value === undefined) {
      if (p !== null && !Number.isNaN(p)) setText('');
    } else if (!Number.isNaN(value) && p !== value) {
      setText(String(value));
    }
  }, [value]);
  const parsed = parseNumber(text, true);
  const invalid = parsed !== null && Number.isNaN(parsed);
  return (
    <input
      id={id}
      inputMode="decimal"
      aria-label={ariaLabel}
      aria-invalid={invalid}
      className={`input num ${invalid ? 'border-bad! bg-bad-soft' : ''} ${highlight ? 'border-kmno! bg-kmno-soft/60 placeholder:not-italic placeholder:font-medium placeholder:text-kmno!' : ''} ${className}`}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        textRef.current = e.target.value;
        const v = parseNumber(e.target.value, true);
        onChange(v === null ? undefined : v);
      }}
    />
  );
}

export function NumberField({ label, unit, value, onChange, placeholder, hint, highlight }: {
  label: string; unit?: string; value: number | undefined; onChange: (v: number | undefined) => void;
  placeholder?: string; hint?: ReactNode; highlight?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="flex items-center gap-2">
          <NumberInput id={id} value={value} onChange={onChange} placeholder={placeholder} highlight={highlight} />
          {unit && <span className="min-w-14 text-[13px] text-ink-soft">{unit}</span>}
        </div>
      )}
    </Field>
  );
}

export function Card({ title, actions, children, className = '', subtitle }: {
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-rule px-5 py-3.5">
          <div>
            {title && <h2 className="text-[17px] font-semibold leading-snug text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-ink-soft">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'ok' | 'info'; children: ReactNode }) {
  const tones = {
    warn: 'border-warn/30 bg-warn-soft text-warn',
    bad: 'border-bad/30 bg-bad-soft text-bad',
    ok: 'border-ok/30 bg-ok-soft text-ok',
    info: 'border-cyan/25 bg-cyan-soft text-cyan',
  } as const;
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-[15px] ${tones[tone]}`}>{children}</div>;
}

export function Warnings({ warnings }: { warnings: Warning[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {warnings.map((w, i) => <Notice key={`${w.code}-${i}`} tone="warn">{w.message}</Notice>)}
    </div>
  );
}

/** Muestra un número formateado o "no aplica". */
export function Num({ v, sig, unit }: { v: Maybe<number> | undefined; sig?: number; unit?: string }) {
  if (v === undefined) return <span className="text-ink-faint">—</span>;
  if (isNA(v)) return <span className="text-ink-faint italic" title={v.reason}>no aplica</span>;
  return <span className="num">{fmt(v, { sig })}{unit ? <span className="ml-1 font-sans text-ink-soft">{unit}</span> : null}</span>;
}

export function Tabs<T extends string>({ tabs, value, onChange, size = 'md' }: {
  tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md';
}) {
  return (
    <div role="tablist" className={`flex gap-1 ${size === 'sm' ? 'flex-wrap gap-2' : 'scrollbar-none overflow-x-auto border-b border-rule'}`}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button key={t.id} role="tab" aria-selected={active} type="button" onClick={() => onChange(t.id)}
            className={size === 'sm'
              ? `min-h-10 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${active ? 'border-ink bg-ink text-paper' : 'border-rule bg-card text-ink-soft hover:border-ink-faint hover:text-ink'}`
              : `-mb-px min-h-11 border-b-2 px-3.5 text-[15px] font-medium transition-colors ${active ? 'border-kmno text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ open, title, children, onClose, wide = false }: { open: boolean; title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose}
      className={`m-auto ${wide ? 'w-[min(1100px,96vw)]' : 'w-[min(640px,92vw)]'} max-h-[92dvh] overflow-y-auto rounded-lg border border-rule bg-card p-0 text-ink shadow-2xl backdrop:bg-ink/40`}>
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-rule bg-card px-5 py-2">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <Button variant="ghost" onClick={onClose} aria-label="Cerrar">✕</Button>
      </header>
      {open && <div className="p-5">{children}</div>}
    </dialog>
  );
}

/** Estado vacío: qué falta y, si hay datos verificables, un atajo para cargarlos. */
export function EmptyState({ children, onExample, exampleLabel = 'Cargar ejemplo' }: {
  children: ReactNode; onExample?: () => void; exampleLabel?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-ink-faint/50 bg-card/70 px-6 py-10 text-center">
      <IdleDisplay />
      <p className="max-w-[46ch] text-[15px] text-ink-soft">{children}</p>
      {onExample && <Button onClick={onExample}>{exampleLabel}</Button>}
    </div>
  );
}

/** Display de instrumento sin lectura: el resultado aparece cuando están los datos. */
function IdleDisplay() {
  return (
    <svg width="132" height="64" viewBox="0 0 132 64" aria-hidden className="text-ink-faint">
      <rect x="1.5" y="1.5" width="129" height="61" rx="6" fill="white" stroke="currentColor" strokeWidth="2" />
      <rect x="10" y="10" width="112" height="32" rx="3" fill="var(--color-paper-2)" />
      <rect x="10" y="10" width="3" height="32" fill="var(--color-kmno)" />
      <g fill="currentColor" opacity="0.7">
        <rect x="34" y="24" width="14" height="4" rx="1" />
        <rect x="54" y="24" width="14" height="4" rx="1" />
        <rect x="74" y="24" width="14" height="4" rx="1" />
        <rect x="94" y="24" width="14" height="4" rx="1" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="2" opacity="0.6">
        <circle cx="20" cy="52" r="3" />
        <circle cx="32" cy="52" r="3" />
        <path d="M84 52h38" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Control segmentado (≥ 48 px). */
export function Segmented<T extends string>({ options, value, onChange, label, className = 'auto-cols-fr grid-flow-col' }: {
  options: { id: T; label: string; short?: string }[]; value: T; onChange: (v: T) => void; label: string;
  /** Distribución de la grilla (por defecto, una fila de columnas iguales). */
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={`grid gap-1 rounded-lg border border-rule bg-paper-2 p-1 ${className}`}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button key={o.id} type="button" role="tab" aria-selected={active} onClick={() => onChange(o.id)}
            className={`min-h-12 rounded-md px-2 text-[13px] font-medium leading-tight transition-colors sm:text-[15px] ${active ? 'bg-card text-ink shadow-[0_1px_2px_rgb(30_36_51/0.12)]' : 'text-ink-soft hover:text-ink'}`}>
            {o.short ? <><span className="sm:hidden">{o.short}</span><span className="hidden sm:inline">{o.label}</span></> : o.label}
          </button>
        );
      })}
    </div>
  );
}

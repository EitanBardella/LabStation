/**
 * "Modo laboratorio": navegación inferior fija en pantallas chicas (< 768 px), con botones
 * amplios para cambiar de sección con una mano y guantes puestos.
 */
import type { ReactNode } from 'react';
import type { View } from '../state/AppState';

const ITEMS: { id: View; label: string; icon: ReactNode }[] = [
  {
    id: 'workspace', label: 'Guía / TP',
    icon: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h5" /></>,
  },
  {
    id: 'bench', label: 'Mesada',
    icon: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" /><path d="M7.5 15h9" /></>,
  },
  {
    id: 'calibration', label: 'Calibración',
    icon: <><path d="M4 4v16h16" /><path d="M7 17L19 7" /><circle cx="10" cy="14" r="1.2" fill="currentColor" /><circle cx="15" cy="10" r="1.2" fill="currentColor" /></>,
  },
  {
    id: 'report', label: 'Informe',
    icon: <><path d="M6 3h12v18H6z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  },
];

export function BottomNav({ active, onChange }: { active: View | null; onChange: (v: View) => void }) {
  return (
    <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {ITEMS.map((it) => {
          const on = it.id === active;
          return (
            <li key={it.id}>
              <button type="button" aria-current={on ? 'page' : undefined} onClick={() => onChange(it.id)}
                className={`flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 text-[12.5px] font-medium ${on ? 'text-kmno' : 'text-ink-soft'}`}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {it.icon}
                </svg>
                {it.label}
                <span aria-hidden className={`mt-0.5 h-0.5 w-6 rounded-full ${on ? 'bg-kmno' : 'bg-transparent'}`} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

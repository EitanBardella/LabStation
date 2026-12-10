/**
 * Switch "desarrollo estadístico completo": un solo valor por TP (project.reportOptions.fullStats),
 * compartido por Calibración y el Informe.
 */
import { useId } from 'react';
import { repo } from '../db/repo';
import { useApp } from '../state/AppState';
import { FULL_STATS_LABEL, projectReportOptions } from '../core/report/options';

export function useFullStats(): [boolean, (v: boolean) => void] {
  const { project } = useApp();
  const opts = project ? projectReportOptions(project) : null;
  const set = (v: boolean) => {
    if (!project || !opts) return;
    void repo.updateProject(project.id, { reportOptions: { ...opts, fullStats: v } });
  };
  return [opts?.fullStats ?? false, set];
}

export function Switch({ checked, onChange, label, hint, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-45 ${checked ? 'border-kmno bg-kmno' : 'border-ink-faint/60 bg-paper-2'}`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
      <label htmlFor={id} className="cursor-pointer text-[15px] leading-snug text-ink">
        {label}
        {hint && <span className="mt-0.5 block text-[13px] text-ink-soft">{hint}</span>}
      </label>
    </div>
  );
}

export function FullStatsSwitch({ hint }: { hint?: string }) {
  const [on, set] = useFullStats();
  return <Switch checked={on} onChange={set} label={FULL_STATS_LABEL} hint={hint} />;
}

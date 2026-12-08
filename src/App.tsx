import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AppStateProvider, useApp } from './state/AppState';
import { ProjectBar } from './features/workspace/ProjectBar';
import { WorkspaceView } from './features/workspace/WorkspaceView';
import { BenchView } from './features/bench/BenchView';
import { CalibrationView } from './features/calibration/CalibrationView';
import { ReportView } from './features/report/ReportView';
import { Button, Tabs } from './components/ui';

type View = 'workspace' | 'bench' | 'calibration' | 'report';

const VIEWS: { id: View; label: string }[] = [
  { id: 'workspace', label: 'Trabajo práctico' },
  { id: 'bench', label: 'Mesada' },
  { id: 'calibration', label: 'Calibración' },
  { id: 'report', label: 'Informe' },
];

export default function App() {
  return (
    <AppStateProvider>
      <Shell />
    </AppStateProvider>
  );
}

function Shell() {
  const [view, setView] = useState<View>('workspace');
  return (
    <div className="notebook-bg min-h-dvh">
      <header className="border-b border-rule bg-card">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img src="./favicon.svg" alt="" className="h-9 w-9" />
            <div>
              <h1 className="text-[21px] font-semibold leading-tight tracking-tight">LabStation</h1>
              <p className="text-[13px] text-ink-soft">Trabajos prácticos de laboratorio, sin conexión</p>
            </div>
          </div>
          <ProjectBar />
        </div>
        <nav aria-label="Secciones" className="mx-auto mt-2 max-w-[1400px] px-4 sm:px-6">
          <Tabs tabs={VIEWS} value={view} onChange={setView} />
        </nav>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6">
        {view === 'workspace' && <WorkspaceView />}
        {view === 'bench' && <BenchView />}
        {view === 'calibration' && <CalibrationView />}
        {view === 'report' && <ReportView />}
      </main>
      <footer className="mx-auto max-w-[1400px] px-4 pb-8 text-[13px] text-ink-faint sm:px-6">
        LabStation v{__APP_VERSION__}. Los cálculos se hacen en este dispositivo con fórmulas deterministas y los datos se guardan solo en este navegador.
      </footer>
      <Toasts />
      <PwaStatus />
    </div>
  );
}

function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[min(520px,92vw)] -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`pointer-events-auto rounded-lg px-4 py-3 text-[15px] shadow-lg ${t.tone === 'bad' ? 'bg-bad text-white' : t.tone === 'info' ? 'bg-cyan text-white' : 'bg-ink text-paper'}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

function PwaStatus() {
  const { offlineReady: [offlineReady, setOfflineReady], needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW();
  if (!offlineReady && !needRefresh) return null;
  return (
    <div role="status" className="card fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 px-4 py-3 text-[15px] shadow-lg">
      <span>{needRefresh ? 'Hay una versión nueva de LabStation.' : 'LabStation está lista para usarse sin conexión.'}</span>
      {needRefresh && <Button variant="primary" onClick={() => updateServiceWorker(true)}>Actualizar</Button>}
      <Button variant="ghost" onClick={() => { setOfflineReady(false); setNeedRefresh(false); }}>Cerrar</Button>
    </div>
  );
}

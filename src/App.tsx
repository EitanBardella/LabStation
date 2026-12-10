import { useRegisterSW } from 'virtual:pwa-register/react';
import { AppStateProvider, useApp, type View } from './state/AppState';
import { ProjectBar } from './features/workspace/ProjectBar';
import { WorkspaceView } from './features/workspace/WorkspaceView';
import { BenchView } from './features/bench/BenchView';
import { CalibrationView } from './features/calibration/CalibrationView';
import { ReportView } from './features/report/ReportView';
import { HubView } from './features/hub/HubView';
import { HelpView } from './features/help/HelpView';
import { Button, Tabs } from './components/ui';

/** Un único contenedor para header, pestañas, contenido y pie: los bordes izquierdos coinciden. */
const SHELL = 'mx-auto w-full max-w-7xl px-4 sm:px-6';

const VIEWS: { id: View; label: string }[] = [
  { id: 'workspace', label: 'Trabajo práctico' },
  { id: 'bench', label: 'Mesada' },
  { id: 'calibration', label: 'Calibración' },
  { id: 'report', label: 'Informe' },
  { id: 'help', label: 'Ayuda' },
];

export default function App() {
  return (
    <AppStateProvider>
      <Shell />
    </AppStateProvider>
  );
}

function Shell() {
  const { view, setView, project, hubOpen, setHubOpen } = useApp();
  // Sin TP activo (o al tocar "Nuevo TP") se muestra la pantalla de inicio; Ayuda siempre está disponible.
  const showHub = view !== 'help' && (project === null || hubOpen);
  return (
    <div className="notebook-bg min-h-dvh">
      <header className="border-b border-rule bg-card">
        <div className={`${SHELL} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-4`}>
          <div className="flex shrink-0 items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-9 w-9" />
            <div>
              <h1 className="text-[21px] font-semibold leading-tight tracking-tight">LabStation</h1>
              <p className="text-[13px] text-ink-soft">Trabajos prácticos de laboratorio, sin conexión</p>
            </div>
          </div>
          <ProjectBar />
        </div>
        <nav aria-label="Secciones" className={`${SHELL} mt-3`}>
          <Tabs tabs={VIEWS} value={showHub ? ('' as View) : view} onChange={(v) => { setHubOpen(false); setView(v); }} />
        </nav>
      </header>
      <main className={`${SHELL} py-6 sm:py-8`}>
        {showHub ? <HubView /> : (
          <>
            {view === 'workspace' && <WorkspaceView />}
            {view === 'bench' && <BenchView />}
            {view === 'calibration' && <CalibrationView />}
            {view === 'report' && <ReportView />}
            {view === 'help' && <HelpView />}
          </>
        )}
      </main>
      <footer className={`${SHELL} pb-8 text-[13px] text-ink-faint`}>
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

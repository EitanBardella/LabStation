/**
 * Ayuda: cinco secciones, cada una con una explicación corta, los pasos y un diagrama cuyos
 * nodos llevan a la pestaña correspondiente.
 */
import { useApp } from '../../state/AppState';
import { FlowDiagram, type FlowNode, type Target } from './diagrams';

interface Section {
  id: string;
  title: string;
  intro: string;
  steps: string[];
  nodes: FlowNode[];
  bidirectional?: boolean;
  note?: string;
}

const SECTIONS: Section[] = [
  {
    id: 'guia',
    title: 'Cargar la guía del TP',
    intro: 'LabStation lee la guía en tu dispositivo, sin conexión y sin enviar nada a internet, y completa el encabezado y las secciones del TP.',
    steps: [
      'Tocá “Nuevo TP” y arrastrá la guía (.pdf o .docx) a la zona punteada, o usá “Seleccionar archivo”.',
      'Si la guía trae varios prácticos, elegí cuál vas a hacer.',
      'En “Trabajo práctico”, revisá los campos marcados “de la guía”: materia, cuatrimestre, comisión, número, título, objetivo y procedimiento.',
      'Corregí lo que haga falta. La marca desaparece al editar cada campo.',
    ],
    nodes: [
      { title: 'Guía .pdf / .docx', sub: 'la que da la cátedra', icon: 'doc', to: 'hub' },
      { title: 'Lectura local', sub: 'pdf.js y mammoth', icon: 'cpu' },
      { title: 'Campos del TP', sub: 'para revisar', icon: 'fields', to: 'workspace' },
    ],
    note: 'Un PDF escaneado es una imagen y no tiene texto: en ese caso completá los campos a mano.',
  },
  {
    id: 'mesada',
    title: 'Mesada de cálculos',
    intro: 'Cada herramienta resuelve un cálculo de laboratorio. Completá los datos conocidos y dejá vacía la incógnita.',
    steps: [
      'Elegí la categoría arriba (soluciones, espectroscopía UV-Vis, cromatografía, electroquímica o microbiología) y después la herramienta.',
      'Cargá los datos en el formulario: acepta coma decimal y notación 1,5×10⁻³ o 1,5e-3.',
      'A la derecha ves el resultado, las equivalencias de unidades y el desarrollo paso a paso.',
      '“Enviar al informe” lo agrega al anexo de cálculos. Desde la batería de patrones, “Usar en Calibración” arma la curva.',
      'En Microbiología, el contador de colonias detecta las colonias de la foto dentro del círculo de la placa; revisá el resultado tocando para borrar o agregar marcas antes de transferir el conteo.',
    ],
    nodes: [
      { title: 'Formulario', sub: 'datos conocidos', icon: 'form', to: 'bench' },
      { title: 'Resultado', sub: 'y equivalencias', icon: 'readout' },
      { title: 'Paso a paso', sub: 'fórmula y reemplazo', icon: 'steps' },
      { title: 'Informe', sub: 'anexo de cálculos', icon: 'report', to: 'report' },
    ],
  },
  {
    id: 'calibracion',
    title: 'Calibración e interpolación',
    intro: 'Ajusta la recta por mínimos cuadrados con tus patrones y calcula la concentración de las muestras con su intervalo de confianza.',
    steps: [
      'Paso 1: nombrá las variables y sus unidades (por ejemplo, concentración en mol/L y absorbancia).',
      'Paso 2: cargá los patrones o pegá la tabla desde Excel. Con “+ Réplica” se suman columnas; ȳ, s, RSD e IC aparecen solo con dos o más réplicas.',
      'Paso 3: leé la ecuación y = mx + b y el R², y cargá la señal de cada muestra con su factor de dilución.',
      'El switch de desarrollo estadístico completo muestra s_y/x, s_m, s_b, LOD, LOQ y residuos. Es el mismo ajuste del Informe.',
    ],
    nodes: [
      { title: 'Patrones', sub: 'x conocido, señal y', icon: 'points', to: 'calibration' },
      { title: 'Recta y R²', sub: 'mínimos cuadrados', icon: 'line' },
      { title: 'Muestra', sub: 'señal ȳ₀', icon: 'sample' },
      { title: 'x₀ ± IC 95 %', sub: 'por el factor de dilución', icon: 'readout' },
    ],
  },
  {
    id: 'informe',
    title: 'Informe',
    intro: 'Arma el .docx con la plantilla de LabStation o con la tuya. Lo que ves en la vista previa A4 es lo que se genera.',
    steps: [
      'Elegí la curva a incluir y activá o desactivá cada bloque (objetivo, procedimiento, muestras, anexo…).',
      'Revisá la vista previa A4: tiene las mismas medidas, márgenes y estilos que el .docx.',
      'Las ecuaciones salen como ecuaciones nativas de Word, editables con doble clic.',
      'Con una plantilla propia, usá las etiquetas listadas en “Etiquetas para una plantilla propia”.',
    ],
    nodes: [
      { title: 'Datos del TP', sub: 'secciones y anexo', icon: 'stack', to: 'workspace' },
      { title: 'Curva y gráficos', sub: 'de Calibración', icon: 'line', to: 'calibration' },
      { title: 'Vista previa A4', sub: 'en vivo', icon: 'page', to: 'report' },
      { title: 'Archivo .docx', sub: 'para entregar', icon: 'docx' },
    ],
  },
  {
    id: 'respaldos',
    title: 'Respaldos .labpack',
    intro: 'Tus TPs se guardan solo en este navegador. El archivo .labpack es la copia completa del TP: secciones, cálculos, curvas, gráficos y plantilla.',
    steps: [
      'Al terminar cada clase, tocá “Exportar .labpack” en la barra superior.',
      'Para seguir en otra computadora o pasárselo a tu grupo, usá “Importar .labpack”.',
      'Si el TP ya existe, podés reemplazar la versión local o importarlo como copia.',
      'El indicador de respaldo avisa cuando hay cambios sin exportar.',
    ],
    nodes: [
      { title: 'Este navegador', sub: 'TPs guardados', icon: 'browser', to: 'hub' },
      { title: 'Archivo .labpack', sub: 'copia completa', icon: 'file' },
      { title: 'Tu grupo', sub: 'u otra computadora', icon: 'people' },
    ],
    bidirectional: true,
    note: 'Si se borran los datos del navegador y no exportaste, el TP se pierde.',
  },
];

export function HelpView() {
  const { setView, setHubOpen } = useApp();
  const go = (t: Target) => {
    if (t === 'hub') { setHubOpen(true); setView('workspace'); return; }
    setHubOpen(false);
    setView(t);
  };
  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label="Secciones de la ayuda" className="lg:sticky lg:top-4 lg:self-start">
        <ol className="flex flex-wrap gap-2 lg:flex-col lg:gap-0">
          {SECTIONS.map((s, i) => (
            <li key={s.id}>
              <a href={`#ayuda-${s.id}`} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-[15px] text-ink-soft hover:bg-card hover:text-ink">
                <span className="num text-[13px] text-kmno">{i + 1}</span>{s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="flex max-w-5xl flex-col gap-10">
        {SECTIONS.map((s, i) => (
          <section key={s.id} id={`ayuda-${s.id}`} aria-labelledby={`ayuda-${s.id}-t`} className="scroll-mt-4 border-b border-rule pb-10 last:border-0">
            <h2 id={`ayuda-${s.id}-t`} className="text-[23px] font-semibold tracking-tight">
              <span className="num mr-2 text-kmno">{i + 1}</span>{s.title}
            </h2>
            <p className="mt-1 max-w-[68ch] text-[16px] text-ink-soft">{s.intro}</p>
            <div className="mt-5 flex flex-col gap-5">
              <ol className="flex max-w-[72ch] list-decimal flex-col gap-2 pl-5 text-[15px] marker:text-kmno">
                {s.steps.map((st, j) => <li key={j} className="pl-1">{st}</li>)}
              </ol>
              <div className="max-w-[900px] rounded-lg border border-rule bg-card/70 p-4">
                <FlowDiagram title={`Diagrama: ${s.title}`} nodes={s.nodes} onNavigate={go} bidirectional={s.bidirectional} />
              </div>
            </div>
            {s.note && <p className="mt-4 text-[13px] text-ink-faint">{s.note}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

/**
 * Vista previa A4 del informe con la plantilla de LabStation: mismo ReportData que recibe
 * docx-templates, mismas medidas (210 mm, márgenes de 2,5 cm) y misma escala tipográfica que los
 * estilos del .docx (Normal 11 pt / 1,15 / 8 pt después, Title 18 pt, Heading 1 14 pt, Heading 2 12 pt,
 * Caption 9 pt). Las ecuaciones se dibujan con KaTeX a partir del mismo LaTeX que genera el OMML.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ReportData } from '../../core/report/reportData';
import { MathTex } from '../../components/MathTex';
import { splitRichLines } from '../../core/report/subheadings';

const SHEET_MM = 210;
const PAGE_MM = 297;
const MM_PX = 96 / 25.4;

const INK = '#1E2433';
const SOFT = '#4A5163';

const sheet: CSSProperties = {
  width: `${SHEET_MM}mm`,
  minHeight: `${PAGE_MM}mm`,
  padding: '25mm',
  boxSizing: 'border-box',
  fontFamily: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif',
  fontSize: '11pt',
  lineHeight: 1.15,
  color: INK,
  background: `#fff repeating-linear-gradient(to bottom, transparent 0, transparent calc(${PAGE_MM}mm - 1px), #c9ced6 calc(${PAGE_MM}mm - 1px), #c9ced6 ${PAGE_MM}mm)`,
};

const S = {
  p: { margin: '0 0 8pt' },
  info: { margin: '0 0 2pt' },
  title: { fontSize: '18pt', fontWeight: 700, textAlign: 'center', margin: '12pt 0 4pt', lineHeight: 1 },
  subtitle: { fontSize: '13pt', color: SOFT, textAlign: 'center', margin: '0 0 18pt' },
  h1: { fontSize: '14pt', fontWeight: 700, margin: '18pt 0 6pt', lineHeight: 1 },
  h2: { fontSize: '12pt', fontWeight: 700, margin: '12pt 0 4pt', lineHeight: 1 },
  caption: { fontSize: '9pt', fontStyle: 'italic', color: SOFT, margin: '3pt 0 10pt', lineHeight: 1 },
  stepTitle: { fontSize: '10pt', fontWeight: 700, margin: '6pt 0 0' },
  stepBody: { fontSize: '10pt', margin: '0 0 3pt', paddingLeft: '0.5cm' },
  eq: { textAlign: 'center', margin: '4pt 0 8pt' },
  // Igual que el .docx: negrita, 6 pt antes (spacing before=120) y 2 pt después.
  sub: { fontWeight: 700, margin: '6pt 0 2pt', breakAfter: 'avoid' },
} satisfies Record<string, CSSProperties>;

/** Un párrafo por línea, como {parrafos()} en el .docx; los subtítulos internos van en negrita. */
function Paras({ text, style = S.p, subtitles = true }: { text: string; style?: CSSProperties; subtitles?: boolean }) {
  const lines = splitRichLines(text);
  if (lines.length === 0) return <p style={{ ...style, color: '#9aa1ad', fontStyle: 'italic' }}>(sin texto)</p>;
  return <>{lines.map((l, i) => (
    <p key={i} style={subtitles && l.sub ? { ...style, ...S.sub, ...(i === 0 ? { marginTop: 0 } : {}) } : style}>{l.text}</p>
  ))}</>;
}

function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  const cell: CSSProperties = { border: '0.5pt solid #A6A6A6', padding: '2pt 5pt', fontSize: '9.5pt', lineHeight: 1 };
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', margin: '0 0 6pt' }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={{ ...cell, background: '#EEF1EE', fontWeight: 700, textAlign: 'left' }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={cell}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

function Labeled({ label, value }: { label: string; value: string }) {
  if (!value.trim()) return null;
  return <p style={S.info}><strong>{label}</strong>{value}</p>;
}

export function A4Preview({ data, chartPng, charts }: {
  data: ReportData;
  /** PNG (base64) de la curva de calibración. */
  chartPng: string | null;
  /** PNG (base64) de los gráficos de la mesada, por id de asset. */
  charts: Record<string, string>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(PAGE_MM * MM_PX);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / (SHEET_MM * MM_PX))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pages = Math.max(1, Math.ceil(height / (PAGE_MM * MM_PX) - 0.02));
  const d = data;

  return (
    <div ref={box} className="w-full">
      <div style={{ height: height * scale }} className="relative">
        <div
          ref={page}
          style={{ ...sheet, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          className="absolute left-0 top-0 shadow-[0_1px_3px_rgb(30_36_51/0.18),0_8px_24px_rgb(30_36_51/0.10)]"
          aria-label="Vista previa del informe en hoja A4"
        >
          {d.mostrar_encabezado && (
            <div style={{ marginBottom: '6pt' }}>
              {d.materia && <p style={{ ...S.info, fontWeight: 700, fontSize: '12pt' }}>{d.materia}</p>}
              <Labeled label="Cuatrimestre: " value={d.cuatrimestre} />
              <Labeled label="Comisión: " value={d.comision} />
              <Labeled label="Turno: " value={d.turno} />
              <Labeled label="Fecha: " value={d.fecha} />
              <Labeled label="Grupo: " value={d.grupo} />
              {d.integrantes.trim() && (
                <>
                  <p style={{ ...S.info, fontWeight: 700 }}>Integrantes:</p>
                  <Paras text={d.integrantes} style={S.info} subtitles={false} />
                </>
              )}
            </div>
          )}

          <p style={S.title}>Trabajo Práctico N° {d.numero_tp}</p>
          <p style={S.subtitle}>{d.titulo_tp}</p>

          {d.mostrar_objetivo && <><h1 style={S.h1}>Objetivo</h1><Paras text={d.objetivo} /></>}
          {d.mostrar_marco_teorico && <><h1 style={S.h1}>Marco teórico</h1><Paras text={d.marco_teorico} /></>}
          {d.mostrar_procedimiento && <><h1 style={S.h1}>Procedimiento</h1><Paras text={d.procedimiento} /></>}
          {d.mostrar_resultados && <><h1 style={S.h1}>Resultados y discusión</h1><Paras text={d.resultados_discusion} /></>}

          {d.mostrar_calibracion && (
            <>
              <h2 style={S.h2}>{d.calibracion_titulo}</h2>
              <p style={S.caption}>Tabla 1. Patrones de calibración.</p>
              {d.hay_replicas ? (
                <Table head={['Nivel', d.calibracion_x, 'Réplicas', 'Señal media', 's', 'RSD %']}
                  rows={d.tabla_calibracion.map((f) => [f.nivel, f.x, f.replicas, f.media, f.s, f.rsd])} />
              ) : (
                <Table head={['Nivel', d.calibracion_x, d.calibracion_y]} rows={d.tabla_calibracion.map((f) => [f.nivel, f.x, f.media])} />
              )}
              {d.ecuacion_latex && <div style={S.eq}><MathTex display tex={d.ecuacion_latex} fallback={d.ecuacion} /></div>}
              {d.r2_latex && <div style={S.eq}><MathTex display tex={d.r2_latex} fallback={`R² = ${d.r2}`} /></div>}
              {d.desarrollo_completo && d.parametros.map((prm) => (
                <p key={prm.nombre} style={S.p}>{prm.nombre}: <MathTex tex={prm.simbolo_latex} /> = {prm.valor}</p>
              ))}
              {chartPng ? (
                <div style={{ textAlign: 'center' }}><img src={`data:image/png;base64,${chartPng}`} alt="Curva de calibración" style={{ width: '16cm', maxWidth: '100%' }} /></div>
              ) : <p style={{ ...S.caption, textAlign: 'center' }}>(generando el gráfico…)</p>}
              <p style={{ ...S.caption, textAlign: 'center' }}>Figura 1. Curva de calibración con banda de confianza al 95 %.</p>
              {d.mostrar_muestras && (
                <>
                  <p style={S.caption}>Tabla 2. Muestras interpoladas (concentración ± semiamplitud del IC 95 %).</p>
                  {d.desarrollo_completo ? (
                    <Table head={['Muestra', 'Señal media', 'x₀', 's(x₀)', 'IC 95 %', 'FD', 'Concentración', 'IC 95 % muestra']}
                      rows={d.tabla_muestras.map((m) => [m.muestra, m.senal, m.x0, m.s_x0, m.ic95, m.fd, m.concentracion, m.ic95_muestra])} />
                  ) : (
                    <Table head={['Muestra', 'Señal media', 'FD', 'Concentración ± IC 95 %']}
                      rows={d.tabla_muestras.map((m) => [m.muestra, m.senal, m.fd, m.ic95_muestra])} />
                  )}
                </>
              )}
              {d.desarrollo_completo && d.advertencias.trim() && <Paras text={d.advertencias} style={S.caption} subtitles={false} />}
            </>
          )}

          {d.mostrar_graficos && (
            <>
              <h2 style={S.h2}>Gráficos</h2>
              {d.graficos.map((g) => (
                <div key={g.id}>
                  {charts[g.id] && <div style={{ textAlign: 'center' }}><img src={`data:image/png;base64,${charts[g.id]}`} alt={g.titulo} style={{ width: '16cm', maxWidth: '100%' }} /></div>}
                  <p style={{ ...S.caption, textAlign: 'center' }}>{g.titulo}</p>
                </div>
              ))}
            </>
          )}

          {d.mostrar_conclusiones && <><h1 style={S.h1}>Conclusiones</h1><Paras text={d.conclusiones} /></>}

          {d.mostrar_anexo && (
            <>
              <h1 style={S.h1}>Anexo de cálculos</h1>
              {d.anexo.map((e) => (
                <div key={e.numero}>
                  <h2 style={S.h2}>{e.numero}. {e.titulo}</h2>
                  {e.pasos.map((st, i) => (
                    <div key={i}>
                      <p style={S.stepTitle}>{st.titulo}</p>
                      <p style={S.stepBody}><MathTex tex={st.formula_latex} fallback={st.formula} /></p>
                      <p style={S.stepBody}>{st.sustitucion} = <strong>{st.resultado}</strong> {st.unidad}</p>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      <p className="mt-2 text-[13px] text-ink-faint">
        {pages} {pages === 1 ? 'página' : 'páginas'} aprox. Las líneas grises marcan dónde caería cada salto de página; Word puede cortar unas líneas antes o después.
      </p>
    </div>
  );
}

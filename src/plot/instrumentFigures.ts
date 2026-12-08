/**
 * Resultados instrumentales → figuras de Plotly (puro, sin importar Plotly).
 */
import type { Data } from 'plotly.js';
import { fmt, fmtExact } from '../core/format';
import type { SpectralScanValue } from '../core/instrumental/spectroscopy';
import type { SegmentIntersectionValue, TitrationDerivatives } from '../core/instrumental/electrochemistry';
import { FONT, INK, KMNO, SAMPLE, axis, type Figure } from './calibrationFigure';

const base = (xTitle: string, yTitle: string) => ({
  font: FONT,
  paper_bgcolor: '#ffffff',
  plot_bgcolor: '#ffffff',
  margin: { l: 70, r: 24, t: 40, b: 60 },
  xaxis: axis(xTitle),
  yaxis: axis(yTitle),
  legend: { orientation: 'h' as const, x: 0, y: -0.22, font: { size: 12 } },
});

/** Espectro de absorción con λmax anotado. */
export function spectrumFigure(scan: SpectralScanValue, xTitle = 'Longitud de onda (nm)', yTitle = 'Absorbancia'): Figure {
  const data: Data[] = [
    {
      x: scan.points.map((p) => p.x), y: scan.points.map((p) => p.y), type: 'scatter', mode: 'lines+markers',
      line: { color: KMNO, width: 2 }, marker: { color: INK, size: 7 }, name: 'Barrido',
      hovertemplate: 'λ = %{x} nm<br>A = %{y:.4g}<extra></extra>',
    },
  ];
  const layout = base(xTitle, yTitle);
  return {
    data,
    layout: {
      ...layout,
      showlegend: false,
      shapes: [{ type: 'line', x0: scan.lambdaMax, x1: scan.lambdaMax, yref: 'paper', y0: 0, y1: 1, line: { color: KMNO, width: 1, dash: 'dot' } }],
      annotations: [{
        x: scan.lambdaMax, y: scan.Amax, xref: 'x', yref: 'y', ax: 40, ay: -30, showarrow: true, arrowcolor: INK, arrowwidth: 1,
        text: `λmax = ${fmtExact(scan.lambdaMax)} nm<br>Amax = ${fmt(scan.Amax)}`, font: { size: 12, color: INK }, align: 'left',
        bgcolor: '#ffffff', bordercolor: '#d3dbd6', borderpad: 4,
      }],
    },
  };
}

/** Curva de titulación (eje izquierdo) y 1ª derivada (eje derecho), con Veq marcado. */
export function titrationFigure(
  t: TitrationDerivatives, xTitle: string, yTitle: string, segments?: SegmentIntersectionValue,
): Figure {
  const data: Data[] = [
    {
      x: t.points.map((p) => p.x), y: t.points.map((p) => p.y), type: 'scatter', mode: 'lines+markers',
      line: { color: INK, width: 2 }, marker: { color: INK, size: 6 }, name: yTitle,
      hovertemplate: 'V = %{x:.4g}<br>%{y:.4g}<extra></extra>',
    },
    {
      x: t.d1.map((p) => p.x), y: t.d1.map((p) => p.y), type: 'scatter', mode: 'lines+markers', yaxis: 'y2',
      line: { color: SAMPLE, width: 1.5, dash: 'dot' }, marker: { color: SAMPLE, size: 5, symbol: 'diamond' }, name: '1ª derivada ΔY/ΔV',
      hovertemplate: 'V̄ = %{x:.4g}<br>ΔY/ΔV = %{y:.4g}<extra></extra>',
    },
  ];
  const veq = segments?.x ?? t.veqD2 ?? t.veqD1;
  const shapes: NonNullable<Figure['layout']['shapes']> = [
    { type: 'line', x0: veq, x1: veq, yref: 'paper', y0: 0, y1: 1, line: { color: KMNO, width: 1.5, dash: 'dash' } },
  ];
  if (segments) {
    const xs = t.points.map((p) => p.x);
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    for (const [line, name] of [[segments.a, 'Tramo A'], [segments.b, 'Tramo B']] as const) {
      data.push({
        x: [lo, hi], y: [line.m * lo + line.b, line.m * hi + line.b], type: 'scatter', mode: 'lines',
        line: { color: KMNO, width: 1, dash: 'dot' }, name, hoverinfo: 'skip',
      });
    }
  }
  const layout = base(xTitle, yTitle);
  return {
    data,
    layout: {
      ...layout,
      margin: { l: 70, r: 70, t: 40, b: 60 },
      yaxis2: { ...axis('ΔY/ΔV'), overlaying: 'y', side: 'right', showgrid: false, zeroline: false, mirror: false, linecolor: SAMPLE, tickfont: { color: SAMPLE } },
      shapes,
      annotations: [{
        x: veq, y: 1, xref: 'x', yref: 'paper', yanchor: 'bottom', showarrow: false,
        text: `Veq = ${fmt(veq)} mL`, font: { size: 12, color: KMNO },
      }],
    },
  };
}

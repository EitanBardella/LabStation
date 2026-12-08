/**
 * Resultado del motor → figuras de Plotly (función pura, sin importar Plotly).
 */
import type { Data, Layout } from 'plotly.js';
import { isNA } from '../core/types';
import { fmt } from '../core/format';
import type { CalibrationAnalysis } from '../core/calibration/analyze';
import { equationText } from '../core/calibration/regression';

export interface Figure {
  data: Data[];
  layout: Partial<Layout>;
}

export const INK = '#1e2433';
export const KMNO = '#831843';
const BAND = 'rgba(131, 24, 67, 0.12)';
export const SAMPLE = '#1f6f8b';
export const FONT = { family: 'IBM Plex Sans, Segoe UI, Arial, sans-serif', color: INK, size: 13 };

export const axis = (title: string) => ({
  title: { text: title },
  zeroline: true,
  zerolinecolor: '#c3cdc8',
  gridcolor: '#e6ece8',
  linecolor: INK,
  mirror: true,
  ticks: 'outside' as const,
  exponentformat: 'power' as const,
});

export function calibrationFigure(a: CalibrationAnalysis, xTitle: string, yTitle: string): Figure {
  const reg = a.regression;
  const s = reg.levelStats.map((st) => (isNA(st.s) ? 0 : st.s));
  const hasReplicates = reg.levelStats.some((st) => !isNA(st.s));
  const data: Data[] = [
    { x: a.band.x, y: a.band.lower, mode: 'lines', line: { width: 0 }, hoverinfo: 'skip', showlegend: false, type: 'scatter' },
    {
      x: a.band.x, y: a.band.upper, mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: BAND,
      name: `Banda de confianza ${Math.round(reg.confidence * 100)} %`, hoverinfo: 'skip', type: 'scatter',
    },
    { x: a.band.x, y: a.band.yHat, mode: 'lines', line: { color: KMNO, width: 2 }, name: equationText(reg), hoverinfo: 'skip', type: 'scatter' },
    {
      x: reg.x, y: reg.y, mode: 'markers', type: 'scatter',
      marker: { color: INK, size: 9, symbol: 'circle' },
      name: hasReplicates ? 'Patrones (media ± s)' : 'Patrones',
      error_y: hasReplicates ? { type: 'data', array: s, visible: true, color: INK, thickness: 1.2, width: 5 } : { visible: false },
      hovertemplate: 'x = %{x:.4g}<br>y = %{y:.4g}<extra></extra>',
    },
  ];
  if (a.samples.length > 0) {
    data.push({
      x: a.samples.map((sm) => sm.interpolation.x0),
      y: a.samples.map((sm) => sm.interpolation.y0),
      text: a.samples.map((sm) => sm.interpolation.name),
      mode: 'text+markers' as const,
      textposition: 'top center',
      type: 'scatter',
      marker: { color: SAMPLE, size: 11, symbol: 'diamond' },
      name: 'Muestras (x0 ± IC 95 %)',
      error_x: { type: 'data', array: a.samples.map((sm) => sm.interpolation.ciHalfWidth), visible: true, color: SAMPLE, thickness: 1.5, width: 5 },
      hovertemplate: '%{text}<br>x0 = %{x:.4g}<br>ȳ0 = %{y:.4g}<extra></extra>',
    });
  }
  return {
    data,
    layout: {
      font: FONT,
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      margin: { l: 70, r: 20, t: 40, b: 60 },
      xaxis: axis(xTitle),
      yaxis: axis(yTitle),
      legend: { orientation: 'h', x: 0, y: -0.22, font: { size: 12 } },
      annotations: [{
        xref: 'paper', yref: 'paper', x: 0.02, y: 0.98, xanchor: 'left', yanchor: 'top', showarrow: false,
        text: `R² = ${fmt(reg.R2, { sig: 6 })}`, font: { size: 12, color: INK },
      }],
    },
  };
}

export function residualFigure(a: CalibrationAnalysis, xTitle: string): Figure {
  const reg = a.regression;
  const span = [Math.min(0, reg.xMin), reg.xMax];
  return {
    data: [
      { x: span, y: [0, 0], mode: 'lines', line: { color: '#9a917b', dash: 'dash', width: 1 }, hoverinfo: 'skip', showlegend: false, type: 'scatter' },
      {
        x: reg.x, y: reg.residuals, mode: 'markers', type: 'scatter',
        marker: { color: KMNO, size: 9 }, name: 'Residuos',
        hovertemplate: 'x = %{x:.4g}<br>residuo = %{y:.3g}<extra></extra>',
      },
    ],
    layout: {
      font: FONT,
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      margin: { l: 70, r: 20, t: 20, b: 55 },
      xaxis: axis(xTitle),
      yaxis: axis('Residuo (y − ŷ)'),
      showlegend: false,
    },
  };
}

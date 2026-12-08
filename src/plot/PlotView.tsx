import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-basic-dist-min';
import type { Figure } from './calibrationFigure';

const Plot = createPlotlyComponent(Plotly);

/** Se carga con React.lazy: el chunk de Plotly solo se descarga (o lee del precache) al graficar. */
export default function PlotView({ figure, height = 420 }: { figure: Figure; height?: number }) {
  return (
    <Plot
      data={figure.data}
      layout={{ ...figure.layout, autosize: true, height }}
      config={{
        responsive: true,
        displaylogo: false,
        modeBarButtonsToRemove: ['lasso2d', 'select2d'],
        toImageButtonOptions: { format: 'png', scale: 3, filename: 'curva-calibracion' },
      }}
      style={{ width: '100%' }}
      useResizeHandler
    />
  );
}

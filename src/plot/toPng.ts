import type { Figure } from './calibrationFigure';

/** Exporta una figura a PNG de alta resolución y devuelve el base64 (sin prefijo data:). */
export async function figureToPngBase64(fig: Figure, width = 1000, height = 640, scale = 3): Promise<string> {
  const Plotly = (await import('plotly.js-basic-dist-min')).default;
  const layout = { ...fig.layout, width, height };
  const url = await Plotly.toImage({ data: fig.data, layout }, { format: 'png', width, height, scale });
  const comma = url.indexOf(',');
  return url.slice(comma + 1);
}

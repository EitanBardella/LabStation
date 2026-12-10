/**
 * Dibujo y geometría del contador visual de colonias (Canvas 2D nativo, sin dependencias).
 * Las marcas se guardan normalizadas (0–1) respecto de la imagen, así no dependen de la resolución.
 */

import { sectorOf, type DetectMode, type DetectOptions, type Polarity } from '../../../../core/microbiology/colonyDetect';

export type GridMode = 'none' | 'quadrants' | 'octants' | 'cartesian';

/** auto: la puso la detección automática (se reemplaza al volver a detectar; las manuales quedan). */
export interface Mark { x: number; y: number; cat: number; auto?: boolean }

export interface DetectSettings {
  mode: DetectMode;
  polarity: Polarity;
  /** 0–1. */
  sensitivity: number;
  /** Tamaño mínimo de colonia y diámetro real del círculo, en mm (para pasar a píxeles). */
  minMm: number;
  plateMm: number;
  /** Categoría que reciben las colonias en modo general. */
  targetCat: number;
}

export interface PlateMeta {
  imageAssetId?: string;
  marks: Mark[];
  categories: string[];
  grid: GridMode;
  /** Círculo de la placa: centro normalizado (cx·W, cy·H) y radio normalizado a min(W, H). */
  circle: { cx: number; cy: number; r: number };
  /** Diámetro del marcador como fracción de min(W, H). */
  markerSize: number;
  active: number;
  k: number;
  volumeMl: number;
  plateIndex: number;
  detect: DetectSettings;
  /** Área de conteo (placas densas) y sector elegido dentro de las opciones de esa área. */
  area: CountArea;
  areaSector: number;
}

export type CountArea = 'full' | 'quadrant' | 'quadrants-opposite' | 'octants-opposite';

export const AREA_OPTIONS: { value: CountArea; label: string; factor: number; sectors: 4 | 8; picks: number[][]; pickLabels: string[] }[] = [
  { value: 'full', label: 'Placa completa (×1)', factor: 1, sectors: 4, picks: [[0, 1, 2, 3]], pickLabels: ['Toda la placa'] },
  { value: 'quadrant', label: '1 cuadrante (×4)', factor: 4, sectors: 4, picks: [[0], [1], [2], [3]], pickLabels: ['Cuadrante 1', 'Cuadrante 2', 'Cuadrante 3', 'Cuadrante 4'] },
  { value: 'quadrants-opposite', label: '2 cuadrantes opuestos (×2)', factor: 2, sectors: 4, picks: [[0, 2], [1, 3]], pickLabels: ['Cuadrantes 1 y 3', 'Cuadrantes 2 y 4'] },
  { value: 'octants-opposite', label: '2 octantes opuestos (×4)', factor: 4, sectors: 8, picks: [[0, 4], [1, 5], [2, 6], [3, 7]], pickLabels: ['Octantes 1 y 5', 'Octantes 2 y 6', 'Octantes 3 y 7', 'Octantes 4 y 8'] },
];

/** Área de conteo vigente, o null si es la placa completa. */
export function areaSpec(meta: PlateMeta): { sectors: 4 | 8; keep: number[]; factor: number; label: string } | null {
  const opt = AREA_OPTIONS.find((a) => a.value === meta.area);
  if (!opt || opt.value === 'full') return null;
  const i = Math.min(Math.max(0, meta.areaSector), opt.picks.length - 1);
  return { sectors: opt.sectors, keep: opt.picks[i]!, factor: opt.factor, label: `${opt.pickLabels[i]!.toLowerCase()}, ×${opt.factor}` };
}

/** ¿La marca cae en el área de conteo? (w, h: tamaño de la imagen en px). */
export function inArea(meta: PlateMeta, m: Mark, w: number, h: number): boolean {
  const a = areaSpec(meta);
  return !a || a.keep.includes(sectorOf(m.x * w, m.y * h, meta.circle.cx * w, meta.circle.cy * h, a.sectors));
}

export const defaultDetect = (): DetectSettings => ({ mode: 'general', polarity: 'both', sensitivity: 0.5, minMm: 0.6, plateMm: 90, targetCat: 0 });

export const CATEGORY_COLORS = ['#831843', '#1f6f8b', '#8a5a00', '#2e6b3f'] as const;
export const DEFAULT_CATEGORIES = ['Típicas', 'Atípicas', 'Presuntivas', 'Otras'];

export const defaultPlateMeta = (): PlateMeta => ({
  marks: [], categories: [...DEFAULT_CATEGORIES], grid: 'quadrants',
  circle: { cx: 0.5, cy: 0.5, r: 0.48 }, markerSize: 0.03, active: 0, k: 1, volumeMl: 1, plateIndex: 0,
  detect: defaultDetect(),
  area: 'full', areaSector: 0,
});

/** Vista: pantalla = imagen · scale + (tx, ty), en píxeles CSS del canvas. */
export interface View { scale: number; tx: number; ty: number }

export function fitView(imgW: number, imgH: number, boxW: number, boxH: number): View {
  const scale = Math.min(boxW / imgW, boxH / imgH);
  return { scale, tx: (boxW - imgW * scale) / 2, ty: (boxH - imgH * scale) / 2 };
}

/** Zoom alrededor de un punto de la pantalla, con límites. */
export function zoomAt(v: View, factor: number, px: number, py: number, minScale: number): View {
  const scale = Math.min(Math.max(v.scale * factor, minScale), minScale * 12);
  const f = scale / v.scale;
  return { scale, tx: px - (px - v.tx) * f, ty: py - (py - v.ty) * f };
}

export const toImage = (v: View, px: number, py: number) => ({ x: (px - v.tx) / v.scale, y: (py - v.ty) / v.scale });

/** Índice de la marca más cercana dentro del radio (en px de imagen), o -1. */
export function hitMark(marks: readonly Mark[], ix: number, iy: number, w: number, h: number, radius: number): number {
  let best = -1;
  let bestD = radius;
  marks.forEach((m, i) => {
    const d = Math.hypot(m.x * w - ix, m.y * h - iy);
    if (d <= bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Dibuja grilla y marcas en coordenadas de imagen (el contexto ya tiene la transformación). */
export interface OverlayOptions {
  /** Muestra el círculo de análisis aunque no haya grilla (en pantalla). */
  showArea?: boolean;
  /** Número dentro de cada marcador; si es false se dibujan puntos limpios. */
  numbers?: boolean;
  /** Índice de la marca bajo el mouse: muestra su número aunque numbers sea false. */
  hover?: number;
}

export function drawOverlay(ctx: CanvasRenderingContext2D, meta: PlateMeta, w: number, h: number, pxPerUnit: number, opts: OverlayOptions = {}) {
  const showArea = opts.showArea ?? false;
  const base = Math.min(w, h);
  const cx = meta.circle.cx * w;
  const cy = meta.circle.cy * h;
  const r = meta.circle.r * base;
  const line = 1.5 / pxPerUnit;

  // Sin grilla, en pantalla igual se muestra el círculo: es el área que analiza la detección.
  if (meta.grid === 'none' && showArea) {
    ctx.save();
    ctx.setLineDash([8 / pxPerUnit, 6 / pxPerUnit]);
    ctx.lineWidth = 3 / pxPerUnit;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5 / pxPerUnit;
    ctx.strokeStyle = 'rgba(30,36,51,0.85)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (meta.grid !== 'none') {
    ctx.save();
    ctx.lineWidth = line * 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.setLineDash([]);
    const stroke = (draw: () => void) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = line * 3;
      ctx.beginPath(); draw(); ctx.stroke();
      ctx.strokeStyle = 'rgba(30,36,51,0.85)';
      ctx.lineWidth = line;
      ctx.beginPath(); draw(); ctx.stroke();
    };
    stroke(() => ctx.arc(cx, cy, r, 0, Math.PI * 2));
    if (meta.grid === 'quadrants' || meta.grid === 'octants') {
      const n = meta.grid === 'quadrants' ? 4 : 8;
      stroke(() => {
        for (let i = 0; i < n; i++) {
          const a = (i * 2 * Math.PI) / n - Math.PI / 2;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
      });
      // Número de sector, para contar en orden.
      ctx.font = `600 ${Math.max(12 / pxPerUnit, base * 0.035)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) * 2 * Math.PI) / n - Math.PI / 2;
        const tx = cx + r * 0.86 * Math.cos(a);
        const ty = cy + r * 0.86 * Math.sin(a);
        ctx.lineWidth = line * 4;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.strokeText(String(i + 1), tx, ty);
        ctx.fillStyle = '#1e2433';
        ctx.fillText(String(i + 1), tx, ty);
      }
    } else if (meta.grid === 'cartesian') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      const step = r / 5;
      stroke(() => {
        for (let x = cx - 5 * step; x <= cx + 5 * step + 1e-6; x += step) { ctx.moveTo(x, cy - r); ctx.lineTo(x, cy + r); }
        for (let y = cy - 5 * step; y <= cy + 5 * step + 1e-6; y += step) { ctx.moveTo(cx - r, y); ctx.lineTo(cx + r, y); }
      });
      ctx.restore();
    }
    ctx.restore();
  }

  // Fracción de placa: se oscurece lo que queda fuera del área de conteo.
  const area = areaSpec(meta);
  if (area) {
    const step = (2 * Math.PI) / area.sectors;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    for (const k of area.keep) {
      const a0 = -Math.PI / 2 + k * step;
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a0 + step);
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(20,24,32,0.45)';
    ctx.fill('evenodd');
    ctx.lineWidth = 3 / pxPerUnit;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    for (const k of area.keep) {
      const a0 = -Math.PI / 2 + k * step;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a0, a0 + step); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  // Marcas: anillo de color con halo blanco y número dentro de su categoría. Con muchas marcas
  // (numbers = false) van puntos limpios con borde blanco fino, que no tapan las colonias.
  const rad = (meta.markerSize * base) / 2;
  const numbers = opts.numbers ?? true;
  const counters = meta.categories.map(() => 0);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(rad * 0.95, 9 / pxPerUnit)}px system-ui, sans-serif`;
  meta.marks.forEach((m, mi) => {
    const color = CATEGORY_COLORS[m.cat % CATEGORY_COLORS.length]!;
    const x = m.x * w;
    const y = m.y * h;
    const counted = inArea(meta, m, w, h);
    if (counted) counters[m.cat] = (counters[m.cat] ?? 0) + 1;
    ctx.globalAlpha = counted ? 1 : 0.35;
    const showNumber = counted && (numbers || opts.hover === mi);
    if (!numbers && opts.hover !== mi) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(rad * 0.4, 2.6 / pxPerUnit), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1 / pxPerUnit;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(rad * 0.45, 3 / pxPerUnit);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    ctx.lineWidth = Math.max(rad * 0.22, 1.6 / pxPerUnit);
    ctx.strokeStyle = color;
    ctx.stroke();
    if (showNumber && (rad * pxPerUnit >= 7 || opts.hover === mi)) {
      ctx.lineWidth = Math.max(rad * 0.25, 2 / pxPerUnit);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      const label = String(counters[m.cat]);
      ctx.strokeText(label, x, y);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y);
    }
  });
  ctx.restore();
}

/** Colonias por categoría dentro del área de conteo (w, h: tamaño de la imagen). */
export const countsByCategory = (meta: PlateMeta, w: number, h: number) =>
  meta.categories.map((_, i) => meta.marks.filter((m) => m.cat === i && inArea(meta, m, w, h)).length);

/** Con esta cantidad de marcas contadas o más, los marcadores van sin número (salvo zoom alto o mouse encima). */
export const NUMBER_LIMIT = 50;

/**
 * Reduce la foto a ≤ maxSide px de lado mayor (JPEG 0,85) para que IndexedDB y el .labpack
 * sigan livianos.
 */
export async function downscaleImage(file: Blob, maxSide = 1200): Promise<{ base64: string; mime: string; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * s);
  const height = Math.round(bmp.height * s);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const url = c.toDataURL('image/jpeg', 0.85);
  return { base64: url.slice(url.indexOf(',') + 1), mime: 'image/jpeg', width, height };
}

/** Placa marcada a resolución completa con una franja de leyenda abajo → PNG en base64. */
export function exportMarkedPlate(img: HTMLImageElement, meta: PlateMeta, caption: string): string {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const scale = Math.max(1, 1600 / Math.max(w, h));
  const counts = countsByCategory(meta, w, h);
  const counted = counts.reduce((a, b) => a + b, 0);
  const area = areaSpec(meta);
  const used = meta.categories.map((label, i) => ({ label, i, n: counts[i]! })).filter((c) => c.n > 0);
  const band = Math.round(96 * scale);
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale) + band;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, w, h);
  drawOverlay(ctx, meta, w, h, scale, { numbers: counted < NUMBER_LIMIT });
  ctx.restore();

  const y0 = Math.round(h * scale);
  ctx.fillStyle = '#1e2433';
  ctx.font = `600 ${Math.round(23 * scale)}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, 16 * scale, y0 + band * 0.3);
  ctx.font = `${Math.round(20 * scale)}px system-ui, sans-serif`;
  let x = 16 * scale;
  for (const u of used) {
    ctx.fillStyle = CATEGORY_COLORS[u.i % CATEGORY_COLORS.length]!;
    ctx.beginPath();
    ctx.arc(x + 9 * scale, y0 + band * 0.7, 8 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e2433';
    const t = `${u.label}: ${u.n}`;
    ctx.fillText(t, x + 24 * scale, y0 + band * 0.7);
    x += ctx.measureText(t).width + 40 * scale;
  }
  ctx.fillText(area ? `Total en ${area.label.split(',')[0]}: ${counted} → estimado en la placa: ${counted * area.factor}` : `Total: ${counted}`, x, y0 + band * 0.7);
  const url = c.toDataURL('image/png');
  return url.slice(url.indexOf(',') + 1);
}

/**
 * Recorta de la foto la caja del círculo de la placa y arma las opciones de la detección
 * (tamaños en mm → píxeles según el diámetro real del círculo).
 */
export function detectionInput(img: HTMLImageElement, meta: PlateMeta): { data: Uint8ClampedArray; width: number; height: number; offsetX: number; offsetY: number; opts: DetectOptions } {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const r = meta.circle.r * Math.min(W, H);
  const cx = meta.circle.cx * W;
  const cy = meta.circle.cy * H;
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(W, Math.ceil(cx + r));
  const y1 = Math.min(H, Math.ceil(cy + r));
  const width = Math.max(1, x1 - x0);
  const height = Math.max(1, y1 - y0);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, x0, y0, width, height, 0, 0, width, height);
  const pxPerMm = (2 * r) / Math.max(1, meta.detect.plateMm);
  const area = areaSpec(meta);
  const minDiameterPx = Math.max(2, meta.detect.minMm * pxPerMm);
  return {
    data: ctx.getImageData(0, 0, width, height).data, width, height, offsetX: x0, offsetY: y0,
    opts: {
      circle: { cx: cx - x0, cy: cy - y0, r }, mode: meta.detect.mode, polarity: meta.detect.polarity, sensitivity: meta.detect.sensitivity,
      // Una colonia madura grande entra (hasta 15 mm o 12 veces la mínima); más grande es un grumo.
      minDiameterPx, maxDiameterPx: Math.max(15 * pxPerMm, 12 * minDiameterPx),
      ...(area ? { area: { sectors: area.sectors, keep: area.keep } } : {}),
    },
  };
}

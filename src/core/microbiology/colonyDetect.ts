/**
 * Detección automática de colonias sobre la foto de una placa (análisis de píxeles, sin
 * dependencias ni red). Función pura sobre un buffer RGBA: el mismo píxel de entrada da
 * siempre las mismas colonias.
 *
 * 1. Máscara: solo el círculo de la placa, al 96 % del radio para dejar afuera el menisco y la
 *    pared de la caja de Petri, los reflejos del plástico y lo escrito con marcador.
 * 2. Luminancia y suavizado 3×3 dentro de la máscara.
 * 3. Umbral adaptativo local: fondo = media en una ventana mayor que la colonia más grande
 *    (imagen integral). Se hace en dos pasadas: la segunda excluye del fondo lo que la
 *    primera marcó como colonia, así una placa cargada no "arrastra" el fondo.
 *    Umbral = máx(k·σ, piso), σ = dispersión robusta (MAD) del contraste en el agar.
 * 4. Etiquetado de componentes conexas (8-vecinos) con histéresis (núcleo ≥ 1,5 × umbral) y
 *    filtros de área y forma.
 * 5. Colonias pegadas: una mancha de 1,8 a 4 veces el área mediana de la placa (o de 0,8 a 1,8
 *    si es alargada: dos colonias chicas) se divide entre sus máximos locales, separados por un
 *    "cuello" (distancia al borde × contraste).
 * 6. Modo halo (Baird-Parker): luminancia media de un anillo de 1,3 a 2,2 radios alrededor de
 *    cada colonia oscura contra el fondo local; si es claramente más clara, la colonia es típica.
 * 7. Área de conteo: con una fracción de placa (cuadrantes u octantes) solo se informan las
 *    colonias cuyo centro cae en los sectores elegidos (el fondo se estima con la placa entera).
 */

export type DetectMode = 'general' | 'halo';
export type Polarity = 'dark' | 'light' | 'both';

export interface DetectOptions {
  /** Círculo de la placa en píxeles de la imagen. */
  circle: { cx: number; cy: number; r: number };
  mode: DetectMode;
  /** Solo en modo general: colonias más oscuras, más claras que el agar, o ambas. */
  polarity?: Polarity;
  /** 0 (solo colonias muy contrastadas) a 1 (detecta las más tenues). */
  sensitivity: number;
  /** Diámetro mínimo y máximo de una colonia, en píxeles. Lo más grande se descarta como grumo. */
  minDiameterPx: number;
  maxDiameterPx: number;
  /** Fracción del radio que se analiza. Por defecto 0,96. */
  inset?: number;
  /** Fracción de placa: sectores de 4 u 8 (0 = el que empieza arriba, en sentido horario). */
  area?: { sectors: 4 | 8; keep: number[] };
}

export interface DetectedColony {
  /** Centroide en píxeles de la imagen. */
  x: number;
  y: number;
  area: number;
  /** Diámetro equivalente (círculo de igual área), en píxeles. */
  diameter: number;
  polarity: 'dark' | 'light';
  /** Contraste medio respecto del fondo local, en niveles de gris. */
  contrast: number;
  /** Solo en modo halo. */
  halo?: boolean;
  haloContrast?: number;
  /** Salió de dividir una mancha de colonias pegadas. */
  split?: boolean;
}

export interface DetectResult {
  colonies: DetectedColony[];
  discardedSmall: number;
  discardedLarge: number;
  discardedShape: number;
  /** Manchas de colonias pegadas que se dividieron, y colonias fuera del área de conteo. */
  splitBlobs: number;
  outsideArea: number;
  /** Nivel de gris típico del agar, dispersión del fondo y umbral usado. */
  agarLevel: number;
  noise: number;
  threshold: number;
}

interface Comp { area: number; sx: number; sy: number; minX: number; maxX: number; minY: number; maxY: number; sumD: number; peak: number; raw: number; sxx: number; syy: number; sxy: number }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function median(values: Float32Array | number[]): number {
  if (values.length === 0) return 0;
  const a = Float32Array.from(values).sort();
  const m = a.length >> 1;
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

export function detectColonies(rgba: ArrayLike<number>, width: number, height: number, o: DetectOptions): DetectResult {
  const N = width * height;
  if (!(width > 0 && height > 0) || rgba.length < N * 4) throw new Error('Imagen inválida para la detección.');
  if (!(o.circle.r > 0)) throw new Error('El círculo de la placa no tiene radio.');
  const sens = clamp01(o.sensitivity);
  const minD = Math.max(1, o.minDiameterPx);
  const maxD = Math.max(minD * 1.5, o.maxDiameterPx);
  const polarity: Polarity = o.mode === 'halo' ? 'dark' : o.polarity ?? 'both';
  const { cx, cy } = o.circle;
  const R = o.circle.r * (o.inset ?? 0.96);

  // 1. Máscara del círculo (y su caja, para no recorrer la imagen entera).
  const x0 = Math.max(0, Math.floor(cx - R));
  const x1 = Math.min(width - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R));
  const y1 = Math.min(height - 1, Math.ceil(cy + R));
  const mask = new Uint8Array(N);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= R * R) mask[y * width + x] = 1;
    }
  }

  // 2. Luminancia y suavizado 3×3 (solo con vecinos dentro de la máscara).
  const lum = new Float32Array(N);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      if (mask[i]) lum[i] = 0.299 * Number(rgba[4 * i]) + 0.587 * Number(rgba[4 * i + 1]) + 0.114 * Number(rgba[4 * i + 2]);
    }
  }
  const blur = new Float32Array(N);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      if (!mask[i]) continue;
      let s = 0;
      let n = 0;
      for (let yy = Math.max(y0, y - 1); yy <= Math.min(y1, y + 1); yy++) {
        for (let xx = Math.max(x0, x - 1); xx <= Math.min(x1, x + 1); xx++) {
          const j = yy * width + xx;
          if (mask[j]) { s += lum[j]!; n++; }
        }
      }
      blur[i] = s / n;
    }
  }

  // 3. Fondo local en dos pasadas y umbral.
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  // Ventana del fondo: mayor que una colonia grande, sin perder la adaptación a sombras.
  const hw = Math.max(8, Math.min(Math.round(maxD * 0.6), Math.round(R * 0.25)));
  const k = 7 - 5.5 * sens;
  const floor = 3 + 9 * (1 - sens);
  // Grilla del fondo: la caja del círculo ampliada hw px por lado (coordenadas virtuales).
  const ex0 = x0 - hw;
  const ey0 = y0 - hw;
  const ew = bw + 2 * hw;
  const eh = bh + 2 * hw;
  const sumI = new Float64Array((ew + 1) * (eh + 1));
  const cntI = new Float64Array((ew + 1) * (eh + 1));
  const bg = new Float32Array(N);
  const diff = new Float32Array(N);
  const fgDark = new Uint8Array(N);
  const fgLight = new Uint8Array(N);
  let excl: Uint8Array | null = null;
  let noise = 0;
  let thr = 0;
  let agar = 0;

  for (let pass = 0; pass < 2; pass++) {
    const use = (i: number) => mask[i] === 1 && (!excl || excl[i] === 0);
    // Nivel del agar (mediana) para lugares sin fondo suficiente alrededor.
    const sample: number[] = [];
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = y * width + x; if (use(i)) sample.push(blur[i]!); }
    agar = median(sample);
    // Imágenes integrales. Fuera del círculo el agar se extiende por reflexión radial impar
    // (v(2R − r) = 2·v(R) − v(r)): conserva un gradiente lineal de iluminación, así la ventana
    // del borde no queda sesgada hacia el centro de la placa.
    const usable = (X: number, Y: number) => {
      if (X < 0 || Y < 0 || X >= width || Y >= height) return -1;
      const i = Y * width + X;
      return use(i) ? i : -1;
    };
    for (let gy = 0; gy < eh; gy++) {
      let rs = 0;
      let rc = 0;
      for (let gx = 0; gx < ew; gx++) {
        const X = gx + ex0;
        const Y = gy + ey0;
        const dx = X + 0.5 - cx;
        const dy = Y + 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        if (dist <= R) {
          const i = usable(X, Y);
          if (i >= 0) { rs += blur[i]!; rc++; }
        } else if (dist < 2 * R) {
          const f = (2 * R - dist) / dist;
          const g = (R - 0.75) / dist;
          const iIn = usable(Math.floor(cx + dx * f), Math.floor(cy + dy * f));
          const iEdge = usable(Math.floor(cx + dx * g), Math.floor(cy + dy * g));
          if (iIn >= 0 && iEdge >= 0) { rs += 2 * blur[iEdge]! - blur[iIn]!; rc++; }
        }
        const o1 = (gy + 1) * (ew + 1) + (gx + 1);
        sumI[o1] = sumI[o1 - (ew + 1)]! + rs;
        cntI[o1] = cntI[o1 - (ew + 1)]! + rc;
      }
    }
    const minCount = Math.max(9, hw * hw * 0.15);
    const d: number[] = [];
    for (let y = y0; y <= y1; y++) {
      const ya = y - hw - ey0;
      const yb = y + hw - ey0 + 1;
      for (let x = x0; x <= x1; x++) {
        const i = y * width + x;
        if (!mask[i]) continue;
        const xa = x - hw - ex0;
        const xb = x + hw - ex0 + 1;
        const a = yb * (ew + 1) + xb;
        const b = ya * (ew + 1) + xb;
        const c = yb * (ew + 1) + xa;
        const e = ya * (ew + 1) + xa;
        const cnt = cntI[a]! - cntI[b]! - cntI[c]! + cntI[e]!;
        const local = cnt >= minCount ? (sumI[a]! - sumI[b]! - sumI[c]! + sumI[e]!) / cnt : agar;
        bg[i] = local;
        diff[i] = blur[i]! - local;
        if (use(i) && ((x - x0) % 2 === 0) && ((y - y0) % 2 === 0)) d.push(diff[i]!);
      }
    }
    const med = median(d);
    noise = 1.4826 * median(d.map((v) => Math.abs(v - med)));
    thr = Math.max(k * noise, floor);
    fgDark.fill(0);
    fgLight.fill(0);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * width + x;
        if (!mask[i]) continue;
        if (diff[i]! < -thr) fgDark[i] = 1;
        else if (diff[i]! > thr) fgLight[i] = 1;
      }
    }
    if (pass === 0) {
      // Todo lo que sobresale (colonias, halos, reflejos) sale del cálculo del fondo.
      // Se dilata 2 px: el borde difuso de una colonia grande, apenas bajo el umbral, también
      // oscurecería el fondo y haría ver "claro" al agar limpio de al lado.
      excl = new Uint8Array(N);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * width + x;
          if (!(fgDark[i]! | fgLight[i]!)) continue;
          for (let yy = Math.max(y0, y - 2); yy <= Math.min(y1, y + 2); yy++) {
            for (let xx = Math.max(x0, x - 2); xx <= Math.min(x1, x + 2); xx++) excl[yy * width + xx] = 1;
          }
        }
      }
    }
  }

  // 4. Componentes conexas.
  const stack = new Int32Array(bw * bh);
  const label = (fg: Uint8Array, labels: Int32Array): Comp[] => {
    const comps: Comp[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const s = y * width + x;
        if (!fg[s] || labels[s]) continue;
        const id = comps.length + 1;
        const c: Comp = { area: 0, sx: 0, sy: 0, minX: x, maxX: x, minY: y, maxY: y, sumD: 0, peak: 0, raw: 0, sxx: 0, syy: 0, sxy: 0 };
        let top = 0;
        stack[top++] = s;
        labels[s] = id;
        while (top > 0) {
          const p = stack[--top]!;
          const px = p % width;
          const py = (p - px) / width;
          const ad = Math.abs(diff[p]!);
          c.area++; c.sx += px; c.sy += py; c.sumD += ad;
          c.sxx += px * px; c.syy += py * py; c.sxy += px * py;
          if (ad > c.peak) c.peak = ad;
          if (Math.abs(lum[p]! - bg[p]!) > thr) c.raw++;
          if (px < c.minX) c.minX = px; if (px > c.maxX) c.maxX = px;
          if (py < c.minY) c.minY = py; if (py > c.maxY) c.maxY = py;
          for (let yy = Math.max(y0, py - 1); yy <= Math.min(y1, py + 1); yy++) {
            for (let xx = Math.max(x0, px - 1); xx <= Math.min(x1, px + 1); xx++) {
              const q = yy * width + xx;
              if (fg[q] && !labels[q]) { labels[q] = id; stack[top++] = q; }
            }
          }
        }
        comps.push(c);
      }
    }
    return comps;
  };

  // Piso de 8 px: burbujas y artefactos diminutos no cuentan aunque el mínimo en mm sea chico.
  const minArea = Math.max(8, Math.PI * (minD / 2) ** 2);
  const maxArea = Math.PI * (maxD / 2) ** 2;
  const result: DetectResult = {
    colonies: [], discardedSmall: 0, discardedLarge: 0, discardedShape: 0, splitBlobs: 0, outsideArea: 0,
    agarLevel: agar, noise, threshold: thr,
  };
  const darkLabels = new Int32Array(N);
  const lightLabels = new Int32Array(N);
  const darkComps = label(fgDark, darkLabels);
  const lightComps = polarity === 'dark' ? [] : label(fgLight, lightLabels);
  const haloT = Math.max(2 * noise, 5);

  interface Cand { c: Comp; id: number; labels: Int32Array; kind: 'dark' | 'light' }
  const cands: Cand[] = [];
  const collect = (comps: Comp[], labels: Int32Array, kind: 'dark' | 'light') => comps.forEach((c, i) => {
    // Histéresis: la mancha crece sobre el umbral, pero necesita un núcleo 1,5 veces más contrastado.
    // El tamaño se mide sin suavizar: el blur agranda una mota muy oscura de 1–2 px.
    if (c.raw < minArea || c.peak < 1.5 * thr) { result.discardedSmall++; return; }
    cands.push({ c, id: i + 1, labels, kind });
  });
  if (polarity !== 'light') collect(darkComps, darkLabels, 'dark');
  if (polarity !== 'dark') collect(lightComps, lightLabels, 'light');

  // Anillos (p. ej. un halo claro) y formas alargadas o huecas no son colonias.
  const shapeOk = ({ c, id, labels }: Cand) => {
    if (c.area < 12) return true;
    const w = c.maxX - c.minX + 1;
    const h = c.maxY - c.minY + 1;
    const hollow = labels[Math.round(c.sy / c.area) * width + Math.round(c.sx / c.area)] !== id;
    return !(hollow || c.area / (w * h) < 0.3 || Math.max(w, h) / Math.min(w, h) > 3);
  };
  // Área típica de una colonia aislada en esta placa (hacen falta varias para estimarla).
  const singles = cands.filter((k) => k.c.raw <= maxArea && shapeOk(k)).map((k) => k.c.raw);
  const medArea = singles.length >= 5 ? median(singles) : 0;

  /** Divide una mancha entre sus máximos locales de contraste. Devuelve 1 parte si no hay "cuello". */
  const split = ({ c, id, labels }: Cand): { x: number; y: number; raw: number; sumD: number; n: number }[] => {
    const w = c.maxX - c.minX + 1;
    const h = c.maxY - c.minY + 1;
    const reMed = Math.sqrt(medArea / Math.PI);
    const inside = (lx: number, ly: number) => lx >= 0 && ly >= 0 && lx < w && ly < h && labels[(ly + c.minY) * width + (lx + c.minX)] === id;
    // Puntaje = distancia al borde de la mancha × contraste relativo. La distancia tiene un máximo
    // en el centro de cada colonia y baja en el "cuello" entre dos colonias pegadas, aunque el
    // contraste sea plano (colonias negras saturadas); el contraste suma los picos de intensidad
    // cuando las colonias son abombadas.
    const dt = new Float32Array(w * h);
    // Sobre la máscara sin suavizar: el blur rellena el cuello entre dos colonias.
    const sharp = (lx: number, ly: number) => {
      const q = (ly + c.minY) * width + (lx + c.minX);
      return inside(lx, ly) && Math.abs(lum[q]! - bg[q]!) > thr;
    };
    for (let ly = 0; ly < h; ly++) for (let lx = 0; lx < w; lx++) dt[ly * w + lx] = sharp(lx, ly) ? 1e9 : 0;
    const at = (lx: number, ly: number) => (lx < 0 || ly < 0 || lx >= w || ly >= h ? 0 : dt[ly * w + lx]!);
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const k = ly * w + lx;
        if (!dt[k]) continue;
        dt[k] = Math.min(dt[k]!, at(lx - 1, ly) + 1, at(lx, ly - 1) + 1, at(lx - 1, ly - 1) + Math.SQRT2, at(lx + 1, ly - 1) + Math.SQRT2);
      }
    }
    for (let ly = h - 1; ly >= 0; ly--) {
      for (let lx = w - 1; lx >= 0; lx--) {
        const k = ly * w + lx;
        if (!dt[k]) continue;
        dt[k] = Math.min(dt[k]!, at(lx + 1, ly) + 1, at(lx, ly + 1) + 1, at(lx + 1, ly + 1) + Math.SQRT2, at(lx - 1, ly + 1) + Math.SQRT2);
      }
    }
    const score = new Float32Array(w * h);
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        if (!inside(lx, ly)) continue;
        score[ly * w + lx] = dt[ly * w + lx]! * (0.5 + (0.5 * Math.abs(diff[(ly + c.minY) * width + (lx + c.minX)]!)) / c.peak);
      }
    }
    const peaks: { lx: number; ly: number; v: number }[] = [];
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        if (!inside(lx, ly)) continue;
        const v = score[ly * w + lx]!;
        let isMax = true;
        for (let dy = -1; dy <= 1 && isMax; dy++) for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && inside(lx + dx, ly + dy) && score[(ly + dy) * w + lx + dx]! > v) { isMax = false; break; }
        }
        if (isMax) peaks.push({ lx, ly, v });
      }
    }
    peaks.sort((a, b) => b.v - a.v || a.ly - b.ly || a.lx - b.lx);
    const sAt = (fx: number, fy: number) => (inside(Math.round(fx), Math.round(fy)) ? score[Math.round(fy) * w + Math.round(fx)]! : 0);
    const kept: typeof peaks = [];
    for (const pk of peaks) {
      if (kept.length >= 4) break;
      const separate = kept.every((k) => {
        const d = Math.hypot(k.lx - pk.lx, k.ly - pk.ly);
        if (d < reMed * 0.7) return false;
        // Mismo objeto si entre ambos picos el puntaje no baja (no hay cuello).
        let low = Infinity;
        const steps = Math.ceil(d * 2);
        for (let t = 1; t < steps; t++) low = Math.min(low, sAt(k.lx + ((pk.lx - k.lx) * t) / steps, k.ly + ((pk.ly - k.ly) * t) / steps));
        return low < 0.85 * Math.min(k.v, pk.v);
      });
      if (separate) kept.push(pk);
    }
    const parts = kept.map(() => ({ x: 0, y: 0, raw: 0, sumD: 0, n: 0 }));
    if (kept.length < 2) return [{ x: c.sx / c.area, y: c.sy / c.area, raw: c.raw, sumD: c.sumD, n: c.area }];
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        if (!inside(lx, ly)) continue;
        let best = 0;
        let bd = Infinity;
        kept.forEach((k, j) => { const d = (k.lx - lx) ** 2 + (k.ly - ly) ** 2; if (d < bd) { bd = d; best = j; } });
        const q = (ly + c.minY) * width + (lx + c.minX);
        const pt = parts[best]!;
        pt.x += lx + c.minX; pt.y += ly + c.minY; pt.n++; pt.sumD += Math.abs(diff[q]!);
        if (Math.abs(lum[q]! - bg[q]!) > thr) pt.raw++;
      }
    }
    return parts.map((pt) => ({ ...pt, x: pt.x / pt.n, y: pt.y / pt.n }));
  };

  const sectorOk = (x: number, y: number) => !o.area || o.area.keep.includes(sectorOf(x, y, cx, cy, o.area.sectors));
  const emit = (x: number, y: number, raw: number, contrast: number, kind: 'dark' | 'light', isSplit: boolean) => {
    if (!sectorOk(x, y)) { result.outsideArea++; return; }
    const col: DetectedColony = { x, y, area: raw, diameter: 2 * Math.sqrt(raw / Math.PI), polarity: kind, contrast };
    if (isSplit) col.split = true;
    if (o.mode === 'halo') {
      // Anillo de 1,3 a 2,2 radios (al menos 1,5 px de ancho), sin píxeles de otras colonias.
      const re = col.diameter / 2;
      const rin = re * 1.3;
      const rout = Math.max(re * 2.2, rin + 1.5);
      let sum = 0;
      let n = 0;
      for (let yy = Math.max(y0, Math.floor(y - rout)); yy <= Math.min(y1, Math.ceil(y + rout)); yy++) {
        for (let xx = Math.max(x0, Math.floor(x - rout)); xx <= Math.min(x1, Math.ceil(x + rout)); xx++) {
          const q = yy * width + xx;
          if (!mask[q] || darkLabels[q]) continue;
          const r2 = (xx - x) ** 2 + (yy - y) ** 2;
          if (r2 >= rin * rin && r2 <= rout * rout) { sum += blur[q]!; n++; }
        }
      }
      const local = bg[Math.round(y) * width + Math.round(x)]!;
      col.haloContrast = n ? sum / n - local : 0;
      col.halo = n >= 8 && col.haloContrast > haloT;
    }
    result.colonies.push(col);
  };

  /** Relación entre ejes (momentos de segundo orden): ~1 redonda, ~2 dos colonias en fila. */
  const elongation = (c: Comp) => {
    const mx = c.sx / c.area;
    const my = c.sy / c.area;
    const a = c.sxx / c.area - mx * mx;
    const b = c.syy / c.area - my * my;
    const d = c.sxy / c.area - mx * my;
    const tr = (a + b) / 2;
    const disc = Math.sqrt(Math.max(0, ((a - b) / 2) ** 2 + d * d));
    return Math.sqrt((tr + disc) / Math.max(1e-9, tr - disc));
  };
  for (const k of cands) {
    const { c } = k;
    const ratio = medArea > 0 ? c.raw / medArea : 0;
    if ((ratio >= 1.8 && ratio <= 4) || (ratio >= 0.8 && ratio < 1.8 && elongation(c) >= 1.5)) {
      const parts = split(k);
      if (parts.length >= 2) {
        result.splitBlobs++;
        for (const pt of parts) emit(pt.x, pt.y, pt.raw, pt.sumD / pt.n, k.kind, true);
        continue;
      }
    }
    if (c.raw > maxArea) { result.discardedLarge++; continue; }
    if (!shapeOk(k)) { result.discardedShape++; continue; }
    emit(c.sx / c.area, c.sy / c.area, c.raw, c.sumD / c.area, k.kind, false);
  }
  result.colonies.sort((a, b) => a.y - b.y || a.x - b.x);
  return result;
}

/**
 * Sector de un punto (0 = el que empieza arriba, en sentido horario, en coordenadas de imagen
 * con y hacia abajo): la misma numeración que las grillas de cuadrantes y octantes del contador.
 */
export function sectorOf(x: number, y: number, cx: number, cy: number, sectors: number): number {
  let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;
  if (a < 0) a += 2 * Math.PI;
  if (a >= 2 * Math.PI) a -= 2 * Math.PI;
  return Math.min(sectors - 1, Math.floor(a / ((2 * Math.PI) / sectors)));
}

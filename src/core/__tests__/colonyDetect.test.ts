import { describe, expect, it } from 'vitest';
import { detectColonies, sectorOf, type DetectOptions } from '../microbiology/colonyDetect';

type RGB = [number, number, number];

/** Placa sintética: fondo oscuro, agar con sombreado lineal ±shade y ruido determinista ±noise. */
function plate(w: number, h: number, agar: RGB, opts: { shade?: number; noise?: number } = {}) {
  const px = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.48;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      const inside = (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
      const s = ((x - cx) / r) * (opts.shade ?? 0) + rnd() * (opts.noise ?? 0);
      const c: RGB = inside ? agar : [30, 30, 30];
      px[i] = c[0] + s; px[i + 1] = c[1] + s; px[i + 2] = c[2] + s; px[i + 3] = 255;
    }
  }
  const disk = (x0: number, y0: number, rad: number, color: RGB, shade = opts.shade ?? 0) => {
    for (let y = Math.floor(y0 - rad); y <= Math.ceil(y0 + rad); y++) {
      for (let x = Math.floor(x0 - rad); x <= Math.ceil(x0 + rad); x++) {
        if ((x - x0) ** 2 + (y - y0) ** 2 > rad * rad || x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = 4 * (y * w + x);
        const s = ((x - cx) / r) * shade;
        px[i] = color[0] + s; px[i + 1] = color[1] + s; px[i + 2] = color[2] + s;
      }
    }
  };
  return { px, w, h, circle: { cx, cy, r }, disk };
}

/** Grilla de posiciones dentro del 70 % del radio, separadas `step` px. */
function grid(cx: number, cy: number, r: number, step: number) {
  const pts: [number, number][] = [];
  for (let y = cy - r * 0.7; y <= cy + r * 0.7; y += step) {
    for (let x = cx - r * 0.7; x <= cx + r * 0.7; x += step) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= (r * 0.7) ** 2) pts.push([Math.round(x), Math.round(y)]);
    }
  }
  return pts;
}

const base = (circle: DetectOptions['circle']): DetectOptions => ({ circle, mode: 'general', polarity: 'both', sensitivity: 0.5, minDiameterPx: 4, maxDiameterPx: 40 });

describe('Detección automática de colonias', () => {
  it('cuenta colonias oscuras sobre agar claro con sombra despareja y ruido', () => {
    const p = plate(400, 400, [215, 200, 150], { shade: 35, noise: 4 });
    const pts = grid(200, 200, p.circle.r, 34);
    for (const [x, y] of pts) p.disk(x, y, 5, [120, 70, 40]);
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(pts.length);
    // Cada centroide cae sobre su colonia.
    for (const [x, y] of pts) expect(r.colonies.some((c) => Math.hypot(c.x - x, c.y - y) < 1.5)).toBe(true);
  });

  it('cuenta colonias claras sobre agar oscuro', () => {
    const p = plate(300, 300, [70, 40, 60], { noise: 3 });
    const pts = grid(150, 150, p.circle.r, 30);
    for (const [x, y] of pts) p.disk(x, y, 4, [230, 220, 200]);
    const r = detectColonies(p.px, p.w, p.h, { ...base(p.circle), polarity: 'light' });
    expect(r.colonies).toHaveLength(pts.length);
    expect(r.colonies.every((c) => c.polarity === 'light')).toBe(true);
  });

  it('ignora lo que está fuera del círculo: borde de la placa y escritura con marcador', () => {
    const p = plate(300, 300, [215, 200, 150], { noise: 3 });
    p.disk(150, 150, 5, [100, 60, 40]);
    // "Letras" sobre el borde y afuera.
    for (let a = 0; a < 6.2; a += 0.35) p.disk(150 + p.circle.r * 0.99 * Math.cos(a), 150 + p.circle.r * 0.99 * Math.sin(a), 4, [20, 20, 120]);
    p.disk(10, 10, 6, [0, 0, 0]);
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(1);
  });

  it('descarta ruido de 1–2 px, grumos y formas alargadas', () => {
    const p = plate(300, 300, [215, 200, 150], { noise: 2 });
    p.disk(120, 120, 5, [100, 60, 40]); // colonia
    p.disk(180, 120, 1, [60, 40, 20]); // mota
    p.disk(150, 190, 30, [100, 60, 40]); // grumo
    for (let x = 90; x < 150; x++) p.disk(x, 230, 1.5, [100, 60, 40]); // pelo o rayón
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(1);
    expect(r.discardedSmall).toBeGreaterThanOrEqual(1);
    expect(r.discardedLarge).toBe(1);
    expect(r.discardedShape).toBe(1);
  });

  it('modo halo (Baird-Parker): con halo claro → típica; sin halo → atípica', () => {
    const p = plate(400, 400, [150, 120, 60], { noise: 3 });
    const withHalo: [number, number][] = [[120, 120], [280, 120], [200, 200]];
    const noHalo: [number, number][] = [[120, 280], [280, 280]];
    for (const [x, y] of withHalo) { p.disk(x, y, 15, [205, 185, 130]); p.disk(x, y, 6, [25, 25, 25]); }
    for (const [x, y] of noHalo) p.disk(x, y, 6, [25, 25, 25]);
    const r = detectColonies(p.px, p.w, p.h, { ...base(p.circle), mode: 'halo' });
    expect(r.colonies).toHaveLength(5); // el halo no se cuenta como colonia aparte
    const at = (x: number, y: number) => r.colonies.find((c) => Math.hypot(c.x - x, c.y - y) < 2)!;
    for (const [x, y] of withHalo) expect(at(x, y).halo).toBe(true);
    for (const [x, y] of noHalo) expect(at(x, y).halo).toBe(false);
  });

  it('la sensibilidad decide si entra una colonia tenue', () => {
    const p = plate(300, 300, [200, 190, 150], { noise: 3 });
    p.disk(110, 150, 5, [90, 80, 50]); // marcada
    p.disk(190, 150, 5, [191, 181, 141]); // tenue (−9 niveles)
    const low = detectColonies(p.px, p.w, p.h, { ...base(p.circle), sensitivity: 0.1 });
    const high = detectColonies(p.px, p.w, p.h, { ...base(p.circle), sensitivity: 0.9 });
    expect(low.colonies).toHaveLength(1);
    expect(high.colonies).toHaveLength(2);
  });

  it('una placa sin colonias da cero y el resultado es determinista', () => {
    const p = plate(300, 300, [215, 200, 150], { shade: 30, noise: 5 });
    const opts = { ...base(p.circle), sensitivity: 0.8 };
    expect(detectColonies(p.px, p.w, p.h, opts).colonies).toHaveLength(0);
    p.disk(150, 150, 5, [100, 60, 40]);
    expect(detectColonies(p.px, p.w, p.h, opts)).toEqual(detectColonies(p.px, p.w, p.h, opts));
  });

  it('placa cargada (~150 colonias) y una colonia junto al borde, con sombra', () => {
    const p = plate(500, 500, [215, 200, 150], { shade: 30, noise: 4 });
    const pts = grid(250, 250, p.circle.r, 22);
    for (const [x, y] of pts) p.disk(x, y, 4, [140, 100, 60]);
    const edge: [number, number] = [Math.round(250 - p.circle.r * 0.88), 250];
    p.disk(edge[0], edge[1], 4, [140, 100, 60]);
    expect(pts.length).toBeGreaterThan(140);
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(pts.length + 1);
  });

  it('una foto de 1200×900 se analiza en menos de un segundo', () => {
    const p = plate(1200, 900, [215, 200, 150], { shade: 25, noise: 4 });
    for (const [x, y] of grid(600, 450, p.circle.r, 40)) p.disk(x, y, 7, [120, 70, 40]);
    const t0 = performance.now();
    const r = detectColonies(p.px, p.w, p.h, { ...base(p.circle), minDiameterPx: 6, maxDiameterPx: 60 });
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(r.colonies.length).toBeGreaterThan(100);
  });

  it('divide dos colonias pegadas y no parte una colonia grande aislada', () => {
    const p = plate(400, 400, [215, 200, 150], { noise: 3 });
    const singles: [number, number][] = [[120, 110], [200, 100], [280, 110], [110, 200], [290, 200], [200, 300], [140, 290]];
    for (const [x, y] of singles) p.disk(x, y, 6, [110, 70, 40]);
    // Par pegado (centros a 11 px, radio 6): una sola mancha de ~2 colonias.
    p.disk(195, 190, 6, [110, 70, 40]);
    p.disk(206, 190, 6, [110, 70, 40]);
    // Colonia madura grande y redonda (~3 veces el área típica): es una sola.
    p.disk(270, 280, 10, [110, 70, 40]);
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(singles.length + 2 + 1);
    expect(r.splitBlobs).toBe(1);
    const parts = r.colonies.filter((c) => c.split);
    expect(parts).toHaveLength(2);
    expect(Math.abs(parts[0]!.x - parts[1]!.x)).toBeGreaterThan(8);
    expect(r.colonies.find((c) => Math.hypot(c.x - 270, c.y - 280) < 2)?.split).toBeUndefined();
  });

  it('numera los sectores como la grilla (0 arriba a la derecha, sentido horario)', () => {
    expect(sectorOf(110, 90, 100, 100, 4)).toBe(0);
    expect(sectorOf(110, 110, 100, 100, 4)).toBe(1);
    expect(sectorOf(90, 110, 100, 100, 4)).toBe(2);
    expect(sectorOf(90, 90, 100, 100, 4)).toBe(3);
    expect(sectorOf(101, 50, 100, 100, 8)).toBe(0);
    expect(sectorOf(150, 99, 100, 100, 8)).toBe(1);
  });

  it('con una fracción de placa solo informa las colonias de los sectores elegidos', () => {
    const p = plate(400, 400, [215, 200, 150], { noise: 3 });
    const q = [[250, 150], [260, 120], [250, 250], [150, 250], [150, 150], [130, 120]] as const; // 2 en Q1, 1 en Q2, 1 en Q3, 2 en Q4
    for (const [x, y] of q) p.disk(x, y, 5, [110, 70, 40]);
    const one = detectColonies(p.px, p.w, p.h, { ...base(p.circle), area: { sectors: 4, keep: [0] } });
    expect(one.colonies).toHaveLength(2);
    expect(one.outsideArea).toBe(4);
    const opposite = detectColonies(p.px, p.w, p.h, { ...base(p.circle), area: { sectors: 4, keep: [0, 2] } });
    expect(opposite.colonies).toHaveLength(3);
  });

  it('divide un par de colonias chicas aunque su área sea la de una colonia típica (es alargado)', () => {
    const p = plate(400, 400, [215, 200, 150], { noise: 3 });
    const singles: [number, number][] = [[120, 110], [200, 100], [280, 110], [110, 200], [290, 200], [200, 300], [140, 290]];
    for (const [x, y] of singles) p.disk(x, y, 7, [110, 70, 40]);
    p.disk(195, 190, 5, [110, 70, 40]);
    p.disk(204, 190, 5, [110, 70, 40]);
    const r = detectColonies(p.px, p.w, p.h, base(p.circle));
    expect(r.colonies).toHaveLength(singles.length + 2);
    expect(r.colonies.filter((c) => c.split)).toHaveLength(2);
  });
});

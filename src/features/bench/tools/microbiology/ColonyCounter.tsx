/**
 * Contador visual de colonias sobre una foto de la placa (Canvas 2D, sin conexión).
 * - Tocar marca una colonia en la categoría activa; tocar una marca existente la borra.
 * - Arrastrar desplaza; rueda, pellizco o botones hacen zoom.
 * - La foto se reduce a ≤ 1200 px y se guarda en el TP junto con las marcas.
 * - «Detectar colonias automáticamente» marca las colonias del círculo de la placa (Web Worker);
 *   después se corrige a mano igual que siempre. Volver a detectar reemplaza solo las marcas
 *   automáticas: las que agregó el usuario quedan.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button, Card, EmptyState, Field, Notice, NumberInput, Tabs } from '../../../../components/ui';
import { repo } from '../../../../db/repo';
import { useApp } from '../../../../state/AppState';
import type { CalcStep } from '../../../../core/types';
import { detectColonies, type DetectResult } from '../../../../core/microbiology/colonyDetect';
import { useProjectDataset } from '../../shared';
import { dilLabel, Select } from './common';
import {
  AREA_OPTIONS, CATEGORY_COLORS, NUMBER_LIMIT, areaSpec, countsByCategory, defaultDetect, defaultPlateMeta, detectionInput, downscaleImage,
  drawOverlay, exportMarkedPlate, fitView, hitMark, toImage, zoomAt, type CountArea, type DetectSettings, type GridMode, type Mark, type PlateMeta, type View,
} from './colonyCanvas';

type Action =
  | { type: 'add'; mark: Mark }
  | { type: 'remove'; mark: Mark; index: number }
  | { type: 'clear'; removed: { mark: Mark; index: number }[] }
  | { type: 'detect'; before: Mark[] };

interface DetectSummary { total: number; typical: number; atypical: number; small: number; large: number; shape: number; split: number; mode: DetectSettings['mode'] }

/** Un solo worker por pestaña; si el navegador no los admite, se calcula en el hilo principal. */
let worker: Worker | null | undefined;
let jobSeq = 0;
function runDetection(input: ReturnType<typeof detectionInput>): Promise<DetectResult> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL('./colonyDetect.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(detectColonies(input.data, input.width, input.height, input.opts));
  const w = worker;
  const id = ++jobSeq;
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<{ id: number; result?: DetectResult; error?: string }>) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', onMsg);
      if (e.data.result) resolve(e.data.result); else reject(new Error(e.data.error));
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ id, data: input.data, width: input.width, height: input.height, opts: input.opts }, [input.data.buffer]);
  });
}

const MODE_OPTIONS: { value: DetectSettings['mode']; label: string }[] = [
  { value: 'general', label: 'General (PCA, VRBD, Sabouraud)' },
  { value: 'halo', label: 'Diferencial con halo (Baird-Parker)' },
];

const defaults = () => ({ name: 'Placa', xLabel: '', xUnit: '', yLabel: '', yUnit: '', rows: [], meta: defaultPlateMeta() as unknown as Record<string, unknown> });

const GRID_OPTIONS: { value: GridMode; label: string }[] = [
  { value: 'none', label: 'Sin grilla' },
  { value: 'quadrants', label: 'Cuadrantes (4)' },
  { value: 'octants', label: 'Octantes (8)' },
  { value: 'cartesian', label: 'Grilla cartesiana (tipo Wolffhügel)' },
];

export function ColonyCounterTool() {
  const { project, notify, sendToAnnex, setBenchHandoff } = useApp();
  const { data, update } = useProjectDataset('colony-plate', defaults);
  const stored = data.meta as Partial<PlateMeta>;
  const meta: PlateMeta = { ...defaultPlateMeta(), ...stored, detect: { ...defaultDetect(), ...stored.detect } };
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const setMeta = useCallback((patch: Partial<PlateMeta>) => update({ meta: { ...metaRef.current, ...patch } as unknown as Record<string, unknown> }), [update]);

  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [localSrc, setLocalSrc] = useState<string | null>(null);
  const [view, setView] = useState<View>({ scale: 1, tx: 0, ty: 0 });
  const [box, setBox] = useState({ w: 600, h: 600 });
  const [busy, setBusy] = useState(false);
  const history = useRef<Action[]>([]);
  const [, force] = useState(0);
  const [wrapEl, setWrapEl] = useState<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [detecting, setDetecting] = useState(false);
  const [summary, setSummary] = useState<DetectSummary | null>(null);
  /** Tras la primera detección, mover un control vuelve a detectar solo. */
  const [live, setLive] = useState(false);
  const latestJob = useRef(0);
  /** Marca bajo el mouse: muestra su número aunque haya muchas. */
  const [hover, setHover] = useState(-1);

  // Carga la foto guardada en el TP (o la local si no hay TP).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let src = localSrc;
      if (!src && meta.imageAssetId) {
        const a = await repo.getAsset(meta.imageAssetId);
        if (a) src = `data:${a.mime};base64,${a.dataBase64}`;
      }
      if (!src) { if (!cancelled) setImg(null); return; }
      const im = new Image();
      im.onload = () => { if (!cancelled) { setImg(im); setLive(false); setSummary(null); } };
      im.src = src;
    })();
    return () => { cancelled = true; };
  }, [meta.imageAssetId, localSrc]);

  // Tamaño del lienzo según el contenedor.
  useEffect(() => {
    const el = wrapEl;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setBox((b) => (b.w === w ? b : { w, h: Math.round(Math.min(w, window.innerHeight * 0.7)) }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [wrapEl]);

  const minScale = img ? fitView(img.naturalWidth, img.naturalHeight, box.w, box.h).scale : 1;
  const fit = useCallback(() => { if (img) setView(fitView(img.naturalWidth, img.naturalHeight, box.w, box.h)); }, [img, box.w, box.h]);
  useEffect(() => { fit(); }, [fit]);

  // Dibujo.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(box.w * dpr);
    c.height = Math.round(box.h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#e9ebe7';
    ctx.fillRect(0, 0, box.w, box.h);
    ctx.save();
    ctx.translate(view.tx, view.ty);
    ctx.scale(view.scale, view.scale);
    ctx.drawImage(img, 0, 0);
    const countedNow = countsByCategory(meta, img.naturalWidth, img.naturalHeight).reduce((a, b) => a + b, 0);
    // Con muchas colonias, puntos sin número; con zoom alto (≥ 3 veces el ajuste) vuelven los números.
    const numbers = countedNow < NUMBER_LIMIT || view.scale >= 3 * fitView(img.naturalWidth, img.naturalHeight, box.w, box.h).scale;
    drawOverlay(ctx, meta, img.naturalWidth, img.naturalHeight, view.scale, { showArea: true, numbers, hover });
    ctx.restore();
  });

  // ─────────── Marcado ───────────
  const apply = (a: Action) => {
    history.current.push(a);
    force((n) => n + 1);
  };
  const tapAt = (px: number, py: number) => {
    if (!img) return;
    const p = toImage(view, px, py);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) return;
    // Radio de borrado = el del marcador (mín. 8 px en pantalla): no se come colonias vecinas.
    const radius = Math.max((meta.markerSize * Math.min(w, h)) / 2, 8 / view.scale);
    const i = hitMark(meta.marks, p.x, p.y, w, h, radius);
    if (i >= 0) {
      const mark = meta.marks[i]!;
      setMeta({ marks: meta.marks.filter((_, j) => j !== i) });
      apply({ type: 'remove', mark, index: i });
    } else {
      const mark = { x: p.x / w, y: p.y / h, cat: meta.active };
      setMeta({ marks: [...meta.marks, mark] });
      apply({ type: 'add', mark });
    }
  };
  const undo = () => {
    const a = history.current.pop();
    if (!a) return;
    const marks = [...metaRef.current.marks];
    if (a.type === 'add') {
      const i = marks.lastIndexOf(a.mark);
      const j = i >= 0 ? i : marks.findIndex((m) => m.x === a.mark.x && m.y === a.mark.y && m.cat === a.mark.cat);
      if (j >= 0) marks.splice(j, 1);
    } else if (a.type === 'detect') {
      setMeta({ marks: a.before });
      setSummary(null);
      setLive(false);
      force((n) => n + 1);
      return;
    } else if (a.type === 'remove') {
      marks.splice(Math.min(a.index, marks.length), 0, a.mark);
    } else {
      for (const r of [...a.removed].sort((x, y) => x.index - y.index)) marks.splice(Math.min(r.index, marks.length), 0, r.mark);
    }
    setMeta({ marks });
    force((n) => n + 1);
  };
  const clearCategory = () => {
    const removed = meta.marks.map((mark, index) => ({ mark, index })).filter((r) => r.mark.cat === meta.active);
    if (removed.length === 0) return;
    setMeta({ marks: meta.marks.filter((m) => m.cat !== meta.active) });
    apply({ type: 'clear', removed });
  };

  // ─────────── Detección automática ───────────
  const detect = useCallback(async (fromButton: boolean) => {
    if (!img) return;
    const job = ++latestJob.current;
    setDetecting(true);
    try {
      const m = metaRef.current;
      const input = detectionInput(img, m);
      const result = await runDetection(input);
      if (job !== latestJob.current) return; // llegó una detección más nueva
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      const cur = metaRef.current;
      const manual = cur.marks.filter((mk) => !mk.auto);
      const radius = (cur.markerSize * Math.min(W, H)) / 2;
      const target = fromButton ? cur.active : cur.detect.targetCat;
      const autos: Mark[] = result.colonies
        .map((c) => ({ x: (c.x + input.offsetX) / W, y: (c.y + input.offsetY) / H, cat: cur.detect.mode === 'halo' ? (c.halo ? 0 : 1) : target, auto: true as const }))
        // No se duplica una colonia que el usuario ya marcó a mano.
        .filter((a) => hitMark(manual, a.x * W, a.y * H, W, H, radius) < 0);
      const patch: Partial<PlateMeta> = { marks: [...manual, ...autos], detect: { ...cur.detect, targetCat: target } };
      if (fromButton && result.colonies.length > 0) {
        // El marcador toma el tamaño típico de las colonias encontradas.
        const ds = result.colonies.map((c) => c.diameter).sort((a, b) => a - b);
        const med = ds[ds.length >> 1]!;
        patch.markerSize = Math.min(0.08, Math.max(0.01, (med * 1.5) / Math.min(W, H)));
      }
      const last = history.current.at(-1);
      if (fromButton || last?.type !== 'detect') history.current.push({ type: 'detect', before: cur.marks });
      setMeta(patch);
      const typical = result.colonies.filter((c) => c.halo).length;
      setSummary({
        total: autos.length, typical, atypical: result.colonies.length - typical, mode: cur.detect.mode,
        small: result.discardedSmall, large: result.discardedLarge, shape: result.discardedShape, split: result.splitBlobs,
      });
      setLive(true);
      force((n) => n + 1);
    } catch {
      if (job === latestJob.current) notify('No se pudo analizar la imagen.', 'bad');
    } finally {
      if (job === latestJob.current) setDetecting(false);
    }
  }, [img, setMeta, notify]);

  // Detección en vivo: al mover sensibilidad, tamaño, modo o círculo, se repite (con pausa breve).
  const detectKey = JSON.stringify([meta.detect.mode, meta.detect.polarity, meta.detect.sensitivity, meta.detect.minMm, meta.detect.plateMm, meta.circle, meta.area, meta.areaSector]);
  useEffect(() => {
    if (!live) return;
    const t = window.setTimeout(() => void detect(false), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectKey]);
  const setDetect = (patch: Partial<DetectSettings>) => setMeta({ detect: { ...meta.detect, ...patch } });

  // ─────────── Punteros: tap, pan y pellizco ───────────
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; startX: number; startY: number; pinch?: { d: number; mx: number; my: number } }>({ moved: false, startX: 0, startY: 0 });
  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    canvas.current!.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) gesture.current = { moved: false, startX: p.x, startY: p.y };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.moved = true;
      gesture.current.pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2 };
    }
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      // Mouse sin apretar: número de la marca de abajo.
      if (e.pointerType === 'mouse' && img) {
        const lp = local(e);
        const ip = toImage(view, lp.x, lp.y);
        const W = img.naturalWidth;
        const H = img.naturalHeight;
        const i = hitMark(meta.marks, ip.x, ip.y, W, H, Math.max((meta.markerSize * Math.min(W, H)) / 2, 8 / view.scale));
        if (i !== hover) setHover(i);
      }
      return;
    }
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (pointers.current.size >= 2 && g.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const mx = (a!.x + b!.x) / 2;
      const my = (a!.y + b!.y) / 2;
      setView((v) => {
        const z = zoomAt(v, d / g.pinch!.d, mx, my, minScale);
        return { ...z, tx: z.tx + (mx - g.pinch!.mx), ty: z.ty + (my - g.pinch!.my) };
      });
      g.pinch = { d, mx, my };
      return;
    }
    if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) > 6) g.moved = true;
    if (g.moved) setView((v) => ({ ...v, tx: v.tx + (p.x - prev.x), ty: v.ty + (p.y - prev.y) }));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const had = pointers.current.delete(e.pointerId);
    if (!had) return;
    if (pointers.current.size === 0) {
      if (!gesture.current.moved) {
        const p = local(e);
        tapAt(p.x, p.y);
      }
      gesture.current.pinch = undefined;
    }
  };

  // Rueda: zoom centrado en el cursor (listener no pasivo para poder evitar el scroll de la página).
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      setView((v) => zoomAt(v, Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top, minScale));
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [img, minScale]);

  const zoomBy = (f: number) => setView((v) => zoomAt(v, f, box.w / 2, box.h / 2, minScale));
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    const pan = 40;
    const map: Record<string, () => void> = {
      '+': () => zoomBy(1.25), '=': () => zoomBy(1.25), '-': () => zoomBy(0.8), '0': fit,
      ArrowLeft: () => setView((v) => ({ ...v, tx: v.tx + pan })), ArrowRight: () => setView((v) => ({ ...v, tx: v.tx - pan })),
      ArrowUp: () => setView((v) => ({ ...v, ty: v.ty + pan })), ArrowDown: () => setView((v) => ({ ...v, ty: v.ty - pan })),
    };
    const fn = map[e.key];
    if (fn) { e.preventDefault(); fn(); }
  };

  // ─────────── Foto ───────────
  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    if (meta.marks.length > 0 && !window.confirm('Cargar otra foto borra las marcas de la placa actual. ¿Continuar?')) return;
    setBusy(true);
    try {
      const small = await downscaleImage(file, 1200);
      history.current = [];
      if (project) {
        const old = meta.imageAssetId;
        const asset = await repo.putAsset({ projectId: project.id, kind: 'image', name: file.name || 'placa.jpg', mime: small.mime, dataBase64: small.base64 });
        setLocalSrc(null);
        setMeta({ imageAssetId: asset.id, marks: [] });
        if (old) await repo.deleteAsset(old);
      } else {
        setLocalSrc(`data:${small.mime};base64,${small.base64}`);
        setMeta({ marks: [] });
        notify('Sin TP abierto, la foto no se guarda: abrí un TP para conservarla.', 'info');
      }
    } catch {
      notify('No se pudo leer la imagen.', 'bad');
    } finally {
      setBusy(false);
    }
  };

  // ─────────── Integración ───────────
  const W = img?.naturalWidth ?? 1;
  const H = img?.naturalHeight ?? 1;
  const counts = countsByCategory(meta, W, H);
  const total = counts.reduce((a, b) => a + b, 0);
  const area = areaSpec(meta);
  const areaOpt = AREA_OPTIONS.find((a) => a.value === meta.area) ?? AREA_OPTIONS[0]!;
  const caption = `Placa ${meta.plateIndex + 1} · ${dilLabel(meta.k)} · ${String(meta.volumeMl).replace('.', ',')} mL${area ? ` · ${area.label}` : ''}`;
  const transfer = () => {
    setBenchHandoff({
      tool: 'plate-count', k: meta.k, volumeMl: meta.volumeMl, plateIndex: meta.plateIndex, categories: meta.categories, counts,
      ...(area ? { fraction: { factor: area.factor, label: area.label } } : {}),
    });
  };
  const setArea = (value: CountArea) => {
    // La grilla acompaña al área elegida, así se ven los números de sector.
    const grid: GridMode = value === 'octants-opposite' ? 'octants' : value === 'full' ? meta.grid : 'quadrants';
    setMeta({ area: value, areaSector: 0, grid });
  };
  const sendPlate = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const png = exportMarkedPlate(img, meta, caption);
      const steps: CalcStep[] = [
        ...meta.categories.map((label, i) => ({ label, i, n: counts[i]! })).filter((c) => c.n > 0).map((c) => ({
          title: `Colonias ${c.label.toLowerCase()}`, formula: 'Conteo visual sobre la foto de la placa', substitution: `${c.n} colonias marcadas`,
          result: String(c.n), unit: 'colonias', value: c.n,
        })),
        { title: area ? `Total de colonias en el área contada (${area.label.split(',')[0]})` : 'Total de colonias en la placa', formula: 'N = Σ categorías', substitution: `N = ${counts.filter((n) => n > 0).join(' + ') || '0'}`, result: String(total), unit: 'colonias', value: total },
        ...(area ? [{
          title: 'Total estimado en la placa (fracción de placa)', formula: 'N_placa = N_área · factor de área',
          substitution: `N = ${total} × ${area.factor}`, result: String(total * area.factor), unit: 'colonias', value: total * area.factor,
        }] : []),
      ];
      await sendToAnnex('colony-count', `Conteo de colonias: ${caption}`, { k: meta.k, volumeMl: meta.volumeMl, plateIndex: meta.plateIndex, counts, categories: meta.categories, ...(area ? { factorArea: area.factor } : {}) }, steps, png);
    } finally {
      setBusy(false);
    }
  };

  const hidden = 'sr-only';
  const uploadButtons = (
    <div className="flex flex-wrap gap-2">
      <input ref={cameraInput} className={hidden} type="file" accept="image/*" capture="environment" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={fileInput} className={hidden} type="file" accept="image/*" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ''; }} />
      <Button size="lg" variant={img ? 'secondary' : 'primary'} disabled={busy} onClick={() => cameraInput.current?.click()}>Tomar foto</Button>
      <Button size="lg" disabled={busy} onClick={() => fileInput.current?.click()}>{img ? 'Cambiar imagen' : 'Elegir imagen'}</Button>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <div className="flex min-w-0 flex-col gap-3 lg:col-span-8">
        {img ? (
          <>
            <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Vista de la placa">
              <Button aria-label="Acercar" onClick={() => zoomBy(1.25)}>+</Button>
              <Button aria-label="Alejar" onClick={() => zoomBy(0.8)}>−</Button>
              <Button onClick={fit}>Ajustar</Button>
              <span className="mx-1 h-6 w-px bg-rule" aria-hidden />
              <Button onClick={undo} disabled={history.current.length === 0}>Deshacer</Button>
              <Button variant="ghost" onClick={clearCategory} disabled={counts[meta.active] === 0}>Limpiar «{meta.categories[meta.active]}»</Button>
            </div>
            <div ref={setWrapEl} className="overflow-hidden rounded-lg border border-rule bg-paper-2">
              <canvas
                ref={canvas}
                tabIndex={0}
                role="img"
                aria-label={`Foto de la placa con ${total} colonias marcadas. Tocá para marcar o borrar; arrastrá para mover; + y − para el zoom; Ctrl+Z deshace.`}
                className="block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-kmno"
                style={{ width: box.w, height: box.h, cursor: 'crosshair' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerLeave={() => setHover(-1)}
                onKeyDown={onKey}
              />
            </div>
            <p className="text-[13px] text-ink-faint">Usá «Detectar colonias automáticamente» o tocá cada colonia para marcarla; tocá una marca para borrarla. Arrastrá para mover, y usá la rueda, el pellizco o + / − para el zoom.</p>
          </>
        ) : (
          <Card title="Contador visual de colonias">
            <div className="flex flex-col gap-4">
              <EmptyState>Sacá una foto de la placa de Petri o del Petrifilm, o elegí una imagen. Se reduce a 1200 px y queda guardada en el TP con las marcas.</EmptyState>
              {uploadButtons}
            </div>
          </Card>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:col-span-4">
        <Card title="Categorías" subtitle="Elegí la categoría activa antes de marcar.">
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Categoría activa">
            {meta.categories.map((label, i) => (
              <div key={i} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${meta.active === i ? 'border-kmno bg-kmno-soft' : 'border-rule'}`}>
                <button type="button" role="radio" aria-checked={meta.active === i} aria-label={`Marcar como ${label}`}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full" onClick={() => setMeta({ active: i })}>
                  <span className="block h-6 w-6 rounded-full border-[3px] bg-white" style={{ borderColor: CATEGORY_COLORS[i] }} />
                </button>
                <input className="input min-w-0 flex-1" aria-label={`Nombre de la categoría ${i + 1}`} value={label}
                  onChange={(e) => setMeta({ categories: meta.categories.map((c, j) => (j === i ? e.target.value : c)) })} />
                <output className="num w-12 text-right text-[22px] font-medium text-ink" aria-label={`${label}: ${counts[i]} colonias`}>{counts[i]}</output>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-1 border-t border-rule pt-3" aria-live="polite">
            <div className="flex items-baseline justify-between">
              <span className="text-[15px] font-semibold text-ink">{area ? `Total en ${area.label.split(',')[0]}` : 'Total'}</span>
              <span className="num text-[30px] font-medium text-kmno">{total}</span>
            </div>
            {area && (
              <div className="flex items-baseline justify-between text-ink-soft">
                <span className="text-[14px]">Estimado en la placa (×{area.factor})</span>
                <span className="num text-[22px] font-medium text-ink">{total * area.factor}</span>
              </div>
            )}
          </div>
        </Card>

        {img && (
          <Card title="Detección automática" subtitle="Se analiza solo dentro del círculo: el borde de la placa, los reflejos y lo escrito afuera no cuentan.">
            <div className="flex flex-col gap-3">
              <fieldset className="flex flex-col gap-1">
                <legend className="text-[13px] font-medium text-ink-soft">Círculo de la placa (ajustalo al borde interno del agar)</legend>
                {([['cx', 'Centro horizontal', 0, 1], ['cy', 'Centro vertical', 0, 1], ['r', 'Radio', 0.1, 0.75]] as const).map(([key, label, min, max]) => (
                  <label key={key} className="flex items-center gap-3 text-[13px] text-ink-soft">
                    <span className="w-32 shrink-0">{label}</span>
                    <input type="range" className="min-h-8 flex-1 accent-kmno" min={min} max={max} step={0.005} value={meta.circle[key]}
                      onChange={(e) => setMeta({ circle: { ...meta.circle, [key]: Number(e.target.value) } })} />
                  </label>
                ))}
              </fieldset>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                <Field label="Área de conteo">{(id) => <Select id={id} value={meta.area} onChange={setArea} options={AREA_OPTIONS.map((a) => ({ value: a.value, label: a.label }))} />}</Field>
                {meta.area !== 'full' && (
                  <Field label="Sector contado">
                    {(id) => <Select id={id} value={String(Math.min(meta.areaSector, areaOpt.picks.length - 1))} onChange={(v) => setMeta({ areaSector: Number(v) })} options={areaOpt.pickLabels.map((l, i) => ({ value: String(i), label: l }))} />}
                  </Field>
                )}
              </div>
              {area && <p className="text-[13px] text-ink-faint">Para placas densas: se cuenta solo el área resaltada (también lo que marques a mano) y el total de la placa se estima multiplicando por {area.factor}. Elegí un sector representativo.</p>}
              <Field label="Modo de medio">{(id) => <Select id={id} value={meta.detect.mode} onChange={(mode) => setDetect({ mode })} options={MODE_OPTIONS} />}</Field>
              {meta.detect.mode === 'general' ? (
                <div className="flex flex-col gap-1">
                  <span className="text-[13px] font-medium text-ink-soft">Colonias respecto del agar</span>
                  <Tabs size="sm" tabs={[{ id: 'dark', label: 'Más oscuras' }, { id: 'light', label: 'Más claras' }, { id: 'both', label: 'Ambas' }]} value={meta.detect.polarity} onChange={(polarity) => setDetect({ polarity })} />
                </div>
              ) : (
                <p className="text-[13px] text-ink-soft">Colonia oscura con halo claro → «{meta.categories[0]}»; oscura sin halo → «{meta.categories[1]}».</p>
              )}
              <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
                <span className="flex justify-between"><span className="font-medium">Sensibilidad</span><span className="num">{Math.round(meta.detect.sensitivity * 100)} %</span></span>
                <input type="range" className="min-h-8 accent-kmno" min={0} max={1} step={0.01} value={meta.detect.sensitivity}
                  aria-valuetext={`${Math.round(meta.detect.sensitivity * 100)} %`} onChange={(e) => setDetect({ sensitivity: Number(e.target.value) })} />
                <span className="text-ink-faint">Más alta encuentra colonias tenues, pero también más falsos positivos.</span>
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
                <span className="flex justify-between"><span className="font-medium">Tamaño mínimo de colonia</span><span className="num">{meta.detect.minMm.toFixed(1).replace('.', ',')} mm</span></span>
                <input type="range" className="min-h-8 accent-kmno" min={0.2} max={3} step={0.1} value={meta.detect.minMm}
                  aria-valuetext={`${meta.detect.minMm.toFixed(1).replace('.', ',')} milímetros`} onChange={(e) => setDetect({ minMm: Number(e.target.value) })} />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">Diámetro real del círculo (mm)
                <NumberInput ariaLabel="Diámetro real del círculo en mm" value={meta.detect.plateMm} onChange={(v) => setDetect({ plateMm: v && v > 0 ? v : 90 })} />
                <span className="font-normal text-ink-faint">90 mm en una placa de Petri estándar. Sirve para pasar los milímetros a píxeles.</span>
              </label>
              <Button size="lg" variant="primary" disabled={detecting} onClick={() => void detect(true)}>
                {detecting ? 'Analizando…' : 'Detectar colonias automáticamente'}
              </Button>
              {meta.detect.mode === 'general' && <p className="text-[13px] text-ink-faint">Las colonias detectadas van a «{meta.categories[live ? meta.detect.targetCat : meta.active]}».</p>}
              <div aria-live="polite" className="text-[14px] text-ink">
                {summary && (
                  <div className="flex flex-col gap-1 rounded-lg border border-rule bg-paper-2/50 px-3 py-2">
                    <span className="font-semibold">
                      {summary.total} colonias detectadas{summary.mode === 'halo' ? ` (${summary.typical} con halo, ${summary.atypical} sin halo)` : ''}.
                    </span>
                    {(summary.small + summary.large + summary.shape) > 0 && (
                      <span className="text-[13px] text-ink-soft">
                        Descartadas: {[
                          summary.small && `${summary.small} por ${summary.small === 1 ? 'chica o tenue' : 'chicas o tenues'}`,
                          summary.large && (summary.large === 1 ? '1 grumo o mancha grande' : `${summary.large} grumos o manchas grandes`),
                          summary.shape && `${summary.shape} por forma`,
                        ].filter(Boolean).join(', ')}.
                      </span>
                    )}
                    {summary.split > 0 && (
                      <span className="text-[13px] text-ink-soft">{summary.split === 1 ? '1 mancha de colonias pegadas se dividió' : `${summary.split} manchas de colonias pegadas se dividieron`} en sus colonias.</span>
                    )}
                    <span className="text-[13px] text-ink-soft">Ajustá la sensibilidad primero (se vuelve a detectar al instante) y después corregí a mano: tocá una marca falsa para borrarla o una colonia sin marca para agregarla. Las marcas manuales se conservan.</span>
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        {img && (
          <Card title="Ayudas visuales">
            <div className="flex flex-col gap-3">
              <Field label="Grilla">{(id) => <Select id={id} value={meta.grid} onChange={(grid) => setMeta({ grid })} options={GRID_OPTIONS} />}</Field>
              <label className="flex items-center gap-3 text-[13px] text-ink-soft">
                <span className="w-32 shrink-0">Tamaño del marcador</span>
                <input type="range" className="min-h-8 flex-1 accent-kmno" min={0.01} max={0.08} step={0.002} value={meta.markerSize}
                  onChange={(e) => setMeta({ markerSize: Number(e.target.value) })} />
              </label>
              {uploadButtons}
            </div>
          </Card>
        )}

        <Card title="Datos de la placa" subtitle="Para el cálculo de UFC y el epígrafe de la figura.">
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Dilución">{(id) => <Select id={id} value={String(meta.k)} onChange={(k) => setMeta({ k: Number(k) })} options={Array.from({ length: 9 }, (_, k) => ({ value: String(k), label: dilLabel(k) }))} />}</Field>
              <Field label="Placa N°">{(id) => <Select id={id} value={String(meta.plateIndex)} onChange={(p) => setMeta({ plateIndex: Number(p) })} options={[0, 1, 2, 3].map((p) => ({ value: String(p), label: String(p + 1) }))} />}</Field>
            </div>
            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">Volumen sembrado (mL)
              <NumberInput ariaLabel="Volumen sembrado en mL" value={meta.volumeMl} onChange={(v) => setMeta({ volumeMl: v ?? 1 })} />
            </label>
            <Button size="lg" variant="primary" disabled={total === 0} onClick={transfer}>Transferir conteo a Recuento en placa (UFC)</Button>
            <Button size="lg" disabled={!img || busy || !project} onClick={() => void sendPlate()}>{busy ? 'Preparando…' : 'Enviar placa marcada al TP'}</Button>
            {!project && <Notice tone="info">Abrí un TP para guardar la foto y enviarla al informe.</Notice>}
          </div>
        </Card>
      </div>
    </div>
  );
}

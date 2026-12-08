/**
 * Genera los íconos PNG de la PWA (192, 512 y 512 maskable) sin dependencias:
 * rasteriza un matraz aforado estilizado y codifica PNG con zlib.
 * Uso: npx vite-node scripts/build-icons.ts
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

type RGB = [number, number, number];
const BG: RGB = [0x1e, 0x24, 0x33]; // tinta
const GLASS: RGB = [0xf5, 0xf6, 0xf2]; // papel
const LIQUID: RGB = [0x83, 0x18, 0x43]; // permanganato

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size: number, pixel: (x: number, y: number) => RGB): Buffer {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** Matraz aforado en coordenadas normalizadas [0,1]; `scale` achica el dibujo (maskable). */
function flask(u: number, v: number, scale: number): RGB | null {
  // recentrar
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;
  const cx = 0.5;
  // bulbo: círculo
  const bulbCy = 0.64, bulbR = 0.25;
  const d = Math.hypot(x - cx, y - bulbCy);
  const inBulb = d <= bulbR;
  const bulbEdge = inBulb && d >= bulbR - 0.035;
  // cuello
  const neckHalf = 0.055;
  const inNeck = Math.abs(x - cx) <= neckHalf && y >= 0.14 && y <= bulbCy - bulbR + 0.04;
  const neckEdge = inNeck && Math.abs(x - cx) >= neckHalf - 0.03;
  // labio superior
  const inLip = Math.abs(x - cx) <= neckHalf + 0.03 && y >= 0.12 && y <= 0.16;
  // marca de aforo
  const mark = Math.abs(x - cx) <= neckHalf && Math.abs(y - 0.27) <= 0.012;
  if (inLip || bulbEdge || neckEdge || mark) return GLASS;
  if (inBulb) return y > bulbCy - 0.06 ? LIQUID : null;
  return null;
}

function render(size: number, scale: number, rounded: boolean): Buffer {
  const S = 3; // supersampling
  return png(size, (px, py) => {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < S; sy++) {
      for (let sx = 0; sx < S; sx++) {
        const u = (px + (sx + 0.5) / S) / size;
        const v = (py + (sy + 0.5) / S) / size;
        let c: RGB = flask(u, v, scale) ?? BG;
        if (rounded) {
          const rr = 0.2;
          const qx = Math.max(Math.abs(u - 0.5) - (0.5 - rr), 0);
          const qy = Math.max(Math.abs(v - 0.5) - (0.5 - rr), 0);
          if (Math.hypot(qx, qy) > rr) c = GLASS;
        }
        r += c[0]; g += c[1]; b += c[2];
      }
    }
    const n = S * S;
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });
}

const dir = new URL('../public/icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('icon-192.png', dir), render(192, 0.9, true));
writeFileSync(new URL('icon-512.png', dir), render(512, 0.9, true));
writeFileSync(new URL('icon-512-maskable.png', dir), render(512, 0.62, false));
console.log('Íconos generados');

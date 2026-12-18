// Generates the real PNG app icons for the PWA, iOS and the Android wrapper
// (launcher icons and splash screens). Pure JS: no image library.
// Run with: bun scripts/make-icons.js
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('../assets/icons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function pngSize(buf) { return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }

function hex(s) {
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const NAVY = hex('#0b1220');
const NAVY2 = hex('#16233a');
const STEEL = hex('#94a3b8');
const STEEL_D = hex('#64748b');
const STEEL_L = hex('#cbd5e1');
const AMBER = hex('#f59e0b');
const AMBER_D = hex('#d97706');
const LINE = hex('#475569');

function blend(px, i, rgb, a = 1) {
  const r = px[i], g = px[i + 1], b = px[i + 2], oa = px[i + 3] / 255;
  const na = a + oa * (1 - a);
  if (na <= 0) return;
  px[i] = Math.round((rgb[0] * a + r * oa * (1 - a)) / na);
  px[i + 1] = Math.round((rgb[1] * a + g * oa * (1 - a)) / na);
  px[i + 2] = Math.round((rgb[2] * a + b * oa * (1 - a)) / na);
  px[i + 3] = Math.round(na * 255);
}
function insideRoundedRect(x, y, w, h, rad) {
  const cx = Math.min(Math.max(x, rad), w - rad);
  const cy = Math.min(Math.max(y, rad), h - rad);
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad;
}
function insideEllipse(x, y, cx, cy, rx, ry) {
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
}

// Paint the tank mark at normalised artwork coordinates u, v (0..1).
function paintArt(px, i, u, v) {
  if (insideEllipse(u, v, 0.5, 0.84, 0.29, 0.045)) blend(px, i, hex('#050912'), 0.45);
  const bx1 = 0.24, bx2 = 0.76, by1 = 0.34, by2 = 0.84, br = 0.055;
  const inRect = u >= bx1 && u <= bx2 && v >= by1 && v <= by2;
  const inBottom = (u >= bx1 + br && u <= bx2 - br && v >= by2 - br && v <= by2)
    || ((u < bx1 + br || u > bx2 - br) && v <= by2
      && Math.hypot(u - (u < bx1 + br ? bx1 + br : bx2 - br), v - (by2 - br)) <= br);
  if (inRect || inBottom) {
    const g = Math.min(1, Math.max(0, (u - bx1) / (bx2 - bx1)));
    const base = Math.round(STEEL[0] * (1 - 0.35 * g) + STEEL_D[0] * 0.35 * g);
    blend(px, i, [base, base + 14, base + 26], 1);
    if (u > 0.30 && u < 0.345 && v > by1 + 0.02 && v < by2 - 0.05) blend(px, i, STEEL_L, 0.55);
    if ((v > 0.50 && v < 0.52) || (v > 0.66 && v < 0.68)) blend(px, i, LINE, 0.75);
  }
  if (insideEllipse(u, v, 0.5, 0.34, 0.28, 0.095)) {
    blend(px, i, AMBER, 1);
    if (insideEllipse(u, v, 0.5, 0.325, 0.235, 0.065)) blend(px, i, AMBER_D, 0.45);
    if (v > 0.365) blend(px, i, AMBER_D, 0.35);
  }
  if (insideEllipse(u, v, 0.5, 0.34, 0.288, 0.102) && !insideEllipse(u, v, 0.5, 0.34, 0.278, 0.092) && v >= 0.34) {
    blend(px, i, hex('#fbbf24'), 0.9);
  }
  // Ladder on the right side.
  if (u > 0.79 && u < 0.85 && v > 0.44 && v < 0.80) {
    if (Math.abs(u - 0.80) < 0.012 || Math.abs(u - 0.84) < 0.012) blend(px, i, hex('#94a3b8'), 0.9);
    else if (Math.abs(v - (0.44 + Math.round((v - 0.44) / 0.045) * 0.045)) < 0.008) blend(px, i, hex('#94a3b8'), 0.9);
    else blend(px, i, hex('#334155'), 0.7);
  }
}

function downsample(px, W, sizeW, sizeH, SS) {
  const out = Buffer.alloc(sizeW * sizeH * 4);
  for (let y = 0; y < sizeH; y++) {
    for (let x = 0; x < sizeW; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
          const al = px[i + 3] / 255;
          r += px[i] * al; g += px[i + 1] * al; b += px[i + 2] * al; a += al;
        }
      }
      const j = (y * sizeW + x) * 4;
      if (a > 0) {
        out[j] = Math.round(r / a);
        out[j + 1] = Math.round(g / a);
        out[j + 2] = Math.round(b / a);
        out[j + 3] = Math.round((a / (SS * SS)) * 255);
      }
    }
  }
  return out;
}

function makeIcon(size, { maskable = false, apple = false, foreground = false } = {}) {
  const SS = 3;
  const W = size * SS;
  const px = Buffer.alloc(W * W * 4);
  const k = foreground ? 0.82 : maskable ? 0.78 : apple ? 0.90 : 0.92;
  const map = (u) => 0.5 + (u - 0.5) * k;
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const pxX = (x + 0.5) / SS, pxY = (y + 0.5) / SS;
      if (!maskable && !foreground) {
        if (!insideRoundedRect(pxX, pxY, size, size, size * 0.22)) continue;
      }
      const i = (y * W + x) * 4;
      if (!foreground) {
        const t = pxY / size;
        blend(px, i, [
          Math.round(NAVY[0] + (NAVY2[0] - NAVY[0]) * t),
          Math.round(NAVY[1] + (NAVY2[1] - NAVY[1]) * t),
          Math.round(NAVY[2] + (NAVY2[2] - NAVY[2]) * t),
        ], 1);
      }
      paintArt(px, i, map(pxX / size), map(pxY / size));
    }
  }
  return encodePng(size, size, downsample(px, W, size, size, SS));
}

function makeSplash(w, h) {
  const SS = 2;
  const W = w * SS, H = h * SS;
  const px = Buffer.alloc(W * H * 4);
  const S = Math.min(w, h) * 0.78;
  const ox = (w - S) / 2, oy = (h - S) / 2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const pxX = (x + 0.5) / SS, pxY = (y + 0.5) / SS;
      const i = (y * W + x) * 4;
      const t = pxY / h;
      blend(px, i, [
        Math.round(NAVY[0] + (NAVY2[0] - NAVY[0]) * t * 0.35),
        Math.round(NAVY[1] + (NAVY2[1] - NAVY[1]) * t * 0.35),
        Math.round(NAVY[2] + (NAVY2[2] - NAVY[2]) * t * 0.35),
      ], 1);
      const u = (pxX - ox) / S, v = (pxY - oy) / S;
      if (u > 0.18 && u < 0.90 && v > 0.20 && v < 0.92) paintArt(px, i, u, v);
    }
  }
  return encodePng(w, h, downsample(px, W, w, h, SS));
}

const files = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { apple: true }],
];
for (const [name, size, opts] of files) {
  const png = makeIcon(size, opts);
  writeFileSync(new URL(name, OUT), png);
  console.log(`${name}: ${size}x${size}, ${png.length} bytes`);
}

// Android launcher icons and splash screens generated into the Capacitor project.
const RES = new URL('../android/app/src/main/res/', import.meta.url);
if (existsSync(RES)) {
  for (const dir of readdirSync(RES)) {
    const p = new URL(`${dir}/`, RES);
    if (!statSync(p).isDirectory()) continue;
    for (const f of readdirSync(p)) {
      if (!f.endsWith('.png')) continue;
      const file = new URL(f, p);
      const old = readFileSync(file);
      const { w, h } = pngSize(old);
      let png;
      if (/^mipmap/.test(dir) && /ic_launcher/.test(f)) {
        png = makeIcon(w, { foreground: /foreground/.test(f) });
      } else if (/splash/.test(f)) {
        png = makeSplash(w, h);
      } else continue;
      writeFileSync(file, png);
      console.log(`android ${dir}/${f}: ${w}x${h}`);
    }
  }
}

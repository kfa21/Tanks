// Lightweight 3D viewer (canvas 2D, painter's algorithm) - no external libraries.
// Parametric tank + foundation + bund + scaled attachments, with display options.
import { attachmentLayout, roofY, isFloatingRoof } from './attachments.js';

const QUALITY = { low: 40, medium: 72, high: 120 };
let saved = { mode: 'solid', quality: 'medium', civil: true, bund: true, attachments: true, labels: false };

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------- primitives
function box(faces, x0, x1, y0, y1, z0, z1, color, sideColor) {
  const c = sideColor || color;
  faces.push({ pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], color });          // top
  faces.push({ pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color: c });
  faces.push({ pts: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], color: c });
  faces.push({ pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color: c });
  faces.push({ pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], color: c });
}

function disc(faces, cx, y, cz, r, seg, color) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    faces.push({ pts: [[cx, y, cz], [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r]], color });
  }
}

function cylinder(faces, cx, cz, y0, y1, r, seg, color, cap = true) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, 0, cz + Math.sin(a0) * r];
    const p1 = [cx + Math.cos(a1) * r, 0, cz + Math.sin(a1) * r];
    faces.push({ pts: [[p0[0], y0, p0[2]], [p1[0], y0, p1[2]], [p1[0], y1, p1[2]], [p0[0], y1, p0[2]]], color });
  }
  if (cap) {
    disc(faces, cx, y1, cz, r, seg, color);
    disc(faces, cx, y0, cz, r, seg, color);
  }
}

function annulus(faces, rIn, rOut, y, seg, color) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    faces.push({
      pts: [[Math.cos(a0) * rIn, y, Math.sin(a0) * rIn], [Math.cos(a0) * rOut, y, Math.sin(a0) * rOut],
        [Math.cos(a1) * rOut, y, Math.sin(a1) * rOut], [Math.cos(a1) * rIn, y, Math.sin(a1) * rIn]],
      color,
    });
  }
}

function ringWall(faces, rIn, rOut, y0, y1, seg, color, topColor) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const o0 = [Math.cos(a0) * rOut, 0, Math.sin(a0) * rOut], o1 = [Math.cos(a1) * rOut, 0, Math.sin(a1) * rOut];
    const i0 = [Math.cos(a0) * rIn, 0, Math.sin(a0) * rIn], i1 = [Math.cos(a1) * rIn, 0, Math.sin(a1) * rIn];
    faces.push({ pts: [[o0[0], y0, o0[2]], [o1[0], y0, o1[2]], [o1[0], y1, o1[2]], [o0[0], y1, o0[2]]], color });
    faces.push({ pts: [[i0[0], y0, i0[2]], [i1[0], y0, i1[2]], [i1[0], y1, i1[2]], [i0[0], y1, i0[2]]], color: topColor || color });
    faces.push({ pts: [[i0[0], y1, i0[2]], [i1[0], y1, i1[2]], [o1[0], y1, o1[2]], [o0[0], y1, o0[2]]], color: topColor || color });
  }
}

// Radial stub (nozzle / manway) with a flange at the outer end.
function radialStub(faces, angle, elev, rStart, rOut, radius, color, seg = 10) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const t = [-sa, 0, ca];
  const pt = (r, s) => [ca * r + t[0] * s, elev, sa * r + t[2] * s];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const s0 = Math.cos(a0) * radius, h0 = Math.sin(a0) * radius;
    const s1 = Math.cos(a1) * radius, h1 = Math.sin(a1) * radius;
    const p0 = pt(rStart, s0), p1 = pt(rStart, s1), p2 = pt(rOut, s1), p3 = pt(rOut, s0);
    faces.push({ pts: [[p0[0], p0[1] + h0, p0[2]], [p1[0], p1[1] + h1, p1[2]], [p2[0], p2[1] + h1, p2[2]], [p3[0], p3[1] + h0, p3[2]]], color });
  }
  // flange and blind
  const fr = radius * 1.7;
  const c = [ca * rOut, elev, sa * rOut];
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push([c[0] + t[0] * Math.cos(a) * fr, elev + Math.sin(a) * fr, c[2] + t[2] * Math.cos(a) * fr]);
  }
  faces.push({ pts: pts.slice().reverse(), color: shade(color, 1.15) });
  faces.push({ pts, color: shade(color, 0.85) });
  radialStub._last = true;
}

function slab(faces, angle, r, wRad, wTan, y0, y1, color) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const t = [-sa, 0, ca];
  const p = (dr, dt, y) => [ca * r + ca * dr + t[0] * dt, y, sa * r + sa * dr + t[2] * dt];
  faces.push({ pts: [p(-wRad, -wTan, y1), p(wRad, -wTan, y1), p(wRad, wTan, y1), p(-wRad, wTan, y1)], color });
  faces.push({ pts: [p(-wRad, wTan, y0), p(wRad, wTan, y0), p(wRad, wTan, y1), p(-wRad, wTan, y1)], color: shade(color, 0.85) });
  faces.push({ pts: [p(-wRad, -wTan, y0), p(-wRad, wTan, y0), p(-wRad, wTan, y1), p(-wRad, -wTan, y1)], color: shade(color, 0.9) });
}

function ladder(faces, angle, r, y0, y1, width, color) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const t = [-sa, 0, ca];
  const rail = 0.045;
  for (const s of [-width / 2, width / 2]) {
    const x = ca * r + t[0] * s, z = sa * r + t[2] * s;
    box(faces, x - rail, x + rail, y0, y1, z - rail, z + rail, color);
  }
  const n = Math.max(3, Math.floor((y1 - y0) / 0.3));
  for (let i = 1; i < n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    const xw = width / 2;
    faces.push({
      pts: [[ca * r - t[0] * xw, y - 0.02, sa * r - t[2] * xw], [ca * r + t[0] * xw, y - 0.02, sa * r + t[2] * xw],
        [ca * r + t[0] * xw, y + 0.02, sa * r + t[2] * xw], [ca * r - t[0] * xw, y + 0.02, sa * r - t[2] * xw]],
      color: shade(color, 1.1),
    });
  }
}

function stair(faces, angle, rBase, rTop, width, color, height) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const t = [-sa, 0, ca];
  const p = (rr, s, y) => [ca * rr + t[0] * s, y, sa * rr + t[2] * s];
  const steps = Math.max(8, Math.min(44, Math.round(height / 0.24)));
  for (let i = 0; i < steps; i++) {
    const f = i / steps, f2 = (i + 1) / steps;
    const rr = rBase - (rBase - rTop) * f;
    const rr2 = rBase - (rBase - rTop) * f2;
    const y = height * f;
    faces.push({ pts: [p(rr2, -width / 2, y + 0.06), p(rr2, width / 2, y + 0.06), p(rr, width / 2, y + 0.06), p(rr, -width / 2, y + 0.06)], color });
    faces.push({ pts: [p(rr2, -width / 2, y), p(rr2, width / 2, y), p(rr2, width / 2, y + 0.06), p(rr2, -width / 2, y + 0.06)], color: shade(color, 0.8) });
  }
}

// --------------------------------------------------------------------- model
function buildModel(d, st) {
  const { geo, roof, civil, bund, tt } = d;
  const R = geo.D / 2;
  const H = geo.H;
  const baseY = 0;
  const groundY = -civil.topAboveGrade;
  const seg = QUALITY[st.quality] || 72;
  const faces = [];
  const labels = [];
  const floating = isFloatingRoof(d);
  const shape = tt.roofShape;
  const bundHalf = bund.side / 2;
  const G = Math.max(bundHalf * 1.22, R * 2.6);

  // ground
  if (st.civil || st.bund) {
    faces.push({ pts: [[-G, groundY, -G], [G, groundY, -G], [G, groundY, G], [-G, groundY, G]], color: '#c9d4e0', flat: true });
  }

  // foundation ringwall + sand bed
  if (st.civil) {
    const rIn = Math.max(0.2, R - civil.ringW);
    ringWall(faces, rIn, R + Math.min(0.3, civil.ringW * 0.3), groundY - civil.ringH, baseY, Math.min(seg, 96), '#b3bdc9', '#c8d1db');
    disc(faces, 0, baseY - 0.02, 0, rIn, Math.min(seg, 96), '#cbb894');
  }

  // bund / dyke
  if (st.bund) {
    const wh = bund.wallH, th = bund.wallThk, s = bundHalf;
    faces.push({
      pts: [[-s + th, groundY + 0.02, -s + th], [s - th, groundY + 0.02, -s + th], [s - th, groundY + 0.02, s - th], [-s + th, groundY + 0.02, s - th]],
      color: '#b9c7bd', flat: true,
    });
    box(faces, -s, s, groundY, groundY + wh, -s, -s + th, '#a8b5c4', '#9aa8b9');
    box(faces, -s, s, groundY, groundY + wh, s - th, s, '#a8b5c4', '#9aa8b9');
    box(faces, -s, -s + th, groundY, groundY + wh, -s + th, s - th, '#a8b5c4', '#9aa8b9');
    box(faces, s - th, s, groundY, groundY + wh, -s + th, s - th, '#a8b5c4', '#9aa8b9');
    // trapped drainage sump at a corner
    box(faces, s - 4.2, s - 3.2, groundY, groundY + wh + 0.05, -s + 1.2, -s + 2.2, '#9aa9b6');
  }

  // bottom plate
  disc(faces, 0, baseY, 0, R, Math.min(seg, 96), '#7d8ca0');

  // shell per course
  const heights = geo.heights || new Array(geo.nCourses).fill(H / geo.nCourses);
  let y = baseY;
  for (let c = 0; c < heights.length; c++) {
    const y0 = y, y1 = y + heights[c];
    const col = c === 0 ? '#8e9db1' : c % 2 ? '#9aa9bc' : '#94a3b7';
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
      faces.push({
        pts: [[Math.cos(a0) * R, y0, Math.sin(a0) * R], [Math.cos(a1) * R, y0, Math.sin(a1) * R],
          [Math.cos(a1) * R, y1, Math.sin(a1) * R], [Math.cos(a0) * R, y1, Math.sin(a0) * R]],
        color: col,
        shell: true,
      });
    }
    y = y1;
  }

  // roof
  if (shape === 'dome') {
    const RR = geo.D;
    const nR = 12;
    for (let r = 0; r < nR; r++) {
      const f0 = r / nR, f1 = (r + 1) / nR;
      const rr0 = R * Math.cos((f0 * Math.PI) / 2), rr1 = R * Math.cos((f1 * Math.PI) / 2);
      const yy0 = roofY(d, rr0), yy1 = roofY(d, rr1);
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
        faces.push({
          pts: [[Math.cos(a0) * rr0, yy0, Math.sin(a0) * rr0], [Math.cos(a1) * rr0, yy0, Math.sin(a1) * rr0],
            [Math.cos(a1) * rr1, yy1, Math.sin(a1) * rr1], [Math.cos(a0) * rr1, yy1, Math.sin(a0) * rr1]],
          color: '#aebbc9',
        });
      }
    }
  } else if (shape === 'cone' || shape === 'flat') {
    const rise = roof.rise || 0;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
      faces.push({
        pts: [[Math.cos(a0) * R, H, Math.sin(a0) * R], [Math.cos(a1) * R, H, Math.sin(a1) * R], [0, H + rise, 0]],
        color: '#b4c0cd',
      });
    }
  } else {
    // floating roof at the design liquid level
    const deckY = Math.max(0.4, geo.liquidLevel);
    const deckR = R - 0.22;
    const dbl = !!roof.doubleDeck;
    const rimH = dbl ? Math.max(1.0, roof.rimDepth || 1.2) : 0.35;
    const topY = deckY + rimH;
    disc(faces, 0, deckY, 0, deckR, Math.min(seg, 96), '#0f766e');
    cylinder(faces, 0, 0, deckY - 0.5, deckY, deckR, Math.min(seg, 96), '#0e7490', false);
    if (dbl) {
      // deep rim wall and sealed compartments between the two decks
      cylinder(faces, 0, 0, deckY, topY, deckR, Math.min(seg, 96), '#e2e8f0', false);
      disc(faces, 0, topY, 0, deckR, Math.min(seg, 96), '#12859a');
      annulus(faces, deckR - 0.9, deckR, topY + 0.01, Math.min(seg, 96), '#fbbf24');
      const nB = Math.min(48, roof.bulkheads || 24);
      for (let b = 0; b < nB; b++) {
        const a = (b / nB) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        faces.push({
          pts: [[ca * 4, deckY, sa * 4], [ca * deckR, deckY, sa * deckR], [ca * deckR, topY, sa * deckR], [ca * 4, topY, sa * 4]],
          color: b % 2 ? '#0e7490' : '#0b5f75',
        });
      }
    } else {
      disc(faces, 0, deckY + 0.02, 0, deckR, Math.min(seg, 96), '#12859a');
      annulus(faces, deckR - 1.2, deckR, deckY + 0.03, Math.min(seg, 96), '#0f766e');
    }
    // rim seal band
    ringWall(faces, deckR, R - 0.02, deckY, topY, Math.min(seg, 96), '#f59e0b', '#fbbf24');
    if (shape === 'efr' || shape === 'efr-dd') {
      // top wind girder / open rim
      ringWall(faces, R - 0.06, R + 0.04, H - 0.35, H, Math.min(seg, 96), '#9aa9bc', '#c7d0da');
      // intermediate wind girders at their designed elevations
      const gInt = d.girder && d.girder.intermediate;
      if (gInt && gInt.n) {
        for (const r of gInt.rings) {
          const hh = Math.max(0.12, (r.section.type === 'plate' ? r.section.h : 140) / 1000);
          ringWall(faces, R - 0.06, R + 0.04, r.elevation - hh / 2, r.elevation + hh / 2, Math.min(seg, 96), '#b45309', '#f59e0b');
        }
      }
    }
  }

  // ------------------------------------------------ scaled attachments
  if (st.attachments) {
    const layout = attachmentLayout(d);
    const steel = '#46566c';
    for (const it of layout) {
      if (it.side === 'shell') {
        if (it.kind === 'door') {
          const ca = Math.cos(it.angle), sa = Math.sin(it.angle);
          const t = [-sa, 0, ca];
          const w = 0.32;
          const c = (s, y) => [ca * (R + 0.03) + t[0] * s, y, sa * (R + 0.03) + t[2] * s];
          faces.push({ pts: [c(-w, it.elev - 0.45), c(w, it.elev - 0.45), c(w, it.elev + 0.45), c(-w, it.elev + 0.45)], color: shade(steel, 0.85) });
        } else if (it.kind === 'plate') {
          slab(faces, it.angle, R + 0.02, 0.01, 0.18, it.elev - 0.12, it.elev + 0.12, '#dbe3ea');
        } else {
          const radius = Math.max(0.035, it.dia / 2);
          const len = it.kind === 'manway' ? 0.45 : 0.35 + it.dia * 1.4;
          radialStub(faces, it.angle, it.elev, R - 0.02, R + len, radius, steel, 10);
          if (it.kind === 'mixer') {
            const ca = Math.cos(it.angle), sa = Math.sin(it.angle);
            const ex = ca * (R + len + 0.35), ez = sa * (R + len + 0.35);
            box(faces, ex - 0.3, ex + 0.3, it.elev - 0.3, it.elev + 0.3, ez - 0.3, ez + 0.3, '#3f4f63');
            cylinder(faces, ex, ez, it.elev + 0.3, it.elev + 0.75, 0.18, 10, '#59697e');
          }
        }
      } else if (it.side === 'roof' || it.side === 'deck' || it.side === 'rim') {
        const x = Math.cos(it.angle) * it.r, z = Math.sin(it.angle) * it.r;
        const y0 = it.elev;
        if (it.kind === 'foamdam') {
          ringWall(faces, it.r - 0.02, it.r, y0, y0 + 0.3, Math.min(seg, 72), '#9aa9bc', '#c7d0da');
        } else if (it.kind === 'walkway') {
          annulus(faces, it.r - 0.9, it.r + 0.9, y0 + 0.08, 24, '#7d8ea3');
        } else if (it.kind === 'pole') {
          cylinder(faces, x, z, baseY, H + 0.9, 0.09, 10, '#6b7c92');
        } else if (it.kind === 'rolling') {
          ladder(faces, it.angle, Math.max(0.3, it.r - 0.2), baseY, it.elev, 0.45, '#b45309');
        } else if (!it.dia) {
          // internal / non-geometric item: no solid representation
        } else if (it.kind === 'drain') {
          cylinder(faces, x, z, y0 - 0.15, y0 + 0.18, Math.max(0.04, it.dia / 2), 10, '#5b6b80');
        } else if (it.kind === 'door') {
          box(faces, x - 0.32, x + 0.32, y0, y0 + 0.12, z - 0.5, z + 0.5, '#9aa9bc');
        } else {
          const h = it.kind === 'manway' ? 0.35 : it.kind === 'vent' ? 0.55 : it.kind === 'hatch' ? 0.28 : 0.38;
          const r = Math.max(0.03, it.dia / 2);
          cylinder(faces, x, z, y0 - 0.02, y0 + h, r, 10, steel, true);
          if (it.kind === 'manway' || it.kind === 'hatch') {
            cylinder(faces, x, z, y0 + h, y0 + h + 0.05, r * 1.45, 10, shade(steel, 1.2), true);
          }
          if (it.kind === 'vent') cylinder(faces, x, z, y0 + h, y0 + h + 0.12, r * 1.35, 10, shade(steel, 1.15), true);
        }
      } else if (it.side === 'access') {
        if (it.kind === 'stair') stair(faces, it.angle, R + 1.15, R + 0.25, 1.0, '#66768b', H);
        else ladder(faces, it.angle, R + 0.28, baseY, H, 0.45, '#66768b');
      } else if (it.side === 'bottom' && it.kind === 'sump') {
        box(faces, -0.3, 0.3, -0.05, 0.35, -0.3, 0.3, '#6d7f94');
      } else if (it.side === 'pipe') {
        if (it.kind === 'sumpdrain') {
          for (let i = 0; i < 12; i++) {
            const f0 = i / 12, f1 = (i + 1) / 12;
            const r0 = R * f0, r1 = R * f1;
            faces.push({ pts: [[r0, 0.12, -0.08], [r1, 0.12, -0.08], [r1, 0.12, 0.08], [r0, 0.12, 0.08]], color: '#7b8ca1' });
          }
        } else {
          const x = Math.cos(it.angle) * it.r, z = Math.sin(it.angle) * it.r;
          const top = it.kind === 'overflow' ? it.from : it.from;
          cylinder(faces, x, z, groundY, top, Math.max(0.06, (it.kind === 'overflow' ? 0.15 : 0.08)), 10, '#7b8ca1');
        }
      }
      // label anchors for major external items
      if (st.labels && it.side === 'shell' && it.kind !== 'plate') {
        labels.push({ p: [Math.cos(it.angle) * (R + 0.6), it.elev + 0.25, Math.sin(it.angle) * (R + 0.6)], text: it.code });
      }
      if (st.labels && it.side === 'roof' && ['manway', 'vent', 'hatch', 'gauge'].includes(it.kind)) {
        labels.push({ p: [Math.cos(it.angle) * it.r, it.elev + 0.9, Math.sin(it.angle) * it.r], text: it.code });
      }
    }
    // deck ladder label
    if (st.labels && floating) labels.push({ p: [0, geo.liquidLevel + (roof.doubleDeck ? (roof.rimDepth || 1.2) + 1.1 : 1.2), 0], text: roof.doubleDeck ? 'FL R · double deck' : 'FL R' });
  }

  // bounds
  let maxX = -1e9, minX = 1e9, maxY = -1e9, minY = 1e9, maxZ = -1e9, minZ = 1e9;
  for (const f of faces) {
    for (const p of f.pts) {
      maxX = Math.max(maxX, p[0]); minX = Math.min(minX, p[0]);
      maxY = Math.max(maxY, p[1]); minY = Math.min(minY, p[1]);
      maxZ = Math.max(maxZ, p[2]); minZ = Math.min(minZ, p[2]);
    }
  }
  return { faces, labels, bounds: { minX, maxX, minY, maxY, minZ, maxZ }, R, H };
}

// ---------------------------------------------------------------------- view
function project(p, cam, w, h) {
  const dx = p[0] - cam.eye[0], dy = p[1] - cam.eye[1], dz = p[2] - cam.eye[2];
  const vx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const vy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  const vz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (vz < 0.15) return null;
  const s = cam.f / vz;
  return [w / 2 + vx * s, h / 2 - vy * s, vz];
}

function normal(pts) {
  const a = pts[0], b = pts[1], c = pts[2];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

export function mount3D(canvas, design) {
  let opts = { ...saved, mode: saved.mode || 'solid', quality: saved.quality || 'medium' };
  const state = { yaw: -0.85, pitch: 0.46, dist: 0, frameTank: false, dragging: false, lastX: 0, lastY: 0, ...opts };
  let model = null;
  let cam = null;

  const fit = () => {
    const b = model.bounds;
    let span, center;
    if (state.frameTank) {
      span = Math.max(design.geo.D * 1.5, design.geo.H * 1.65, 2);
      center = [0, design.geo.H * 0.40, 0];
    } else {
      span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, (b.maxY - b.minY) * 1.35, 2);
      center = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    }
    state.dist = span * (state.frameTank ? 1.85 : 1.25);
    model.center = center;
    model.span = span;
  };

  const rebuild = () => {
    model = buildModel(design, state);
    fit();
    draw();
  };

  const draw = () => {
    if (!model) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, rect.width), h = Math.max(300, rect.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // sky / studio background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#eef3f9');
    bg.addColorStop(0.62, '#e2e9f1');
    bg.addColorStop(1, '#cfd9e4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const target = model.center;
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const eye = [
      target[0] + state.dist * cp * Math.cos(state.yaw),
      target[1] + state.dist * sp,
      target[2] + state.dist * cp * Math.sin(state.yaw),
    ];
    const F = norm(sub(target, eye));
    let right = cross(F, [0, 1, 0]);
    if (Math.hypot(right[0], right[1], right[2]) < 0.08) right = [-Math.sin(state.yaw), 0, Math.cos(state.yaw)];
    right = norm(right);
    const up = norm(cross(right, F));
    cam = { eye, fwd: F, right, up, f: Math.min(w, h) * 1.5 };

    // contact shadow
    const c0 = project([0, model.bounds.minY + 0.02, 0], cam, w, h);
    const c1 = project([model.R, model.bounds.minY + 0.02, 0], cam, w, h);
    if (c0 && c1) {
      const rx = Math.abs(c1[0] - c0[0]);
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(c0[0], c0[1], Math.max(20, rx * 1.05), Math.max(10, rx * 0.36), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // two-light shading
    const L1 = norm([0.45, 0.85, 0.32]);
    const L2 = norm([-0.55, 0.25, -0.65]);
    const mode = state.mode;
    const alpha = mode === 'xray' ? 0.38 : 1;
    const flats = [];
    const drawn = [];
    for (const face of model.faces) {
      const pts2 = [];
      let zsum = 0, ok = true;
      for (const p of face.pts) {
        const q = project(p, cam, w, h);
        if (!q) { ok = false; break; }
        pts2.push(q); zsum += q[2];
      }
      if (!ok || pts2.length < 3) continue;
      const n = norm(normal(face.pts));
      const d1 = Math.abs(dot(n, L1));
      const d2 = Math.abs(dot(n, L2));
      const f = 0.44 + 0.46 * d1 + 0.16 * d2;
      const item = { pts2, z: zsum / pts2.length, color: shade(face.color, Math.min(1.5, f)), alpha: face.shell ? alpha : Math.min(1, alpha + 0.25), shell: !!face.shell };
      (face.flat ? flats : drawn).push(item);
    }
    drawn.sort((a, b) => b.z - a.z);
    flats.sort((a, b) => b.z - a.z);
    const ordered = flats.concat(drawn);

    for (const f of ordered) {
      ctx.beginPath();
      ctx.moveTo(f.pts2[0][0], f.pts2[0][1]);
      for (let i = 1; i < f.pts2.length; i++) ctx.lineTo(f.pts2[i][0], f.pts2[i][1]);
      ctx.closePath();
      if (mode !== 'wire') {
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = f.color;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (mode === 'wire') {
        ctx.strokeStyle = 'rgba(30,41,59,0.55)';
        ctx.lineWidth = 0.7;
      } else if (mode === 'edges') {
        ctx.strokeStyle = 'rgba(15,23,42,0.28)';
        ctx.lineWidth = 0.7;
      } else {
        ctx.strokeStyle = 'rgba(15,23,42,0.07)';
        ctx.lineWidth = 0.5;
      }
      ctx.stroke();
    }

    // labels
    if (state.labels) {
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const lb of model.labels.slice(0, 18)) {
        const q = project(lb.p, cam, w, h);
        if (!q || q[0] < 8 || q[0] > w - 8 || q[1] < 12 || q[1] > h - 24) continue;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(lb.text, q[0], q[1]);
        ctx.fillStyle = '#26364a';
        ctx.fillText(lb.text, q[0], q[1]);
      }
      ctx.textAlign = 'start';
    }

    // scale bar and hint
    if (cam) {
      const s = cam.f / state.dist;
      const px = Math.max(24, 5 * s);
      const x0 = 16, y0 = h - 22;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x0 + px, y0);
      ctx.moveTo(x0, y0 - 4); ctx.lineTo(x0, y0 + 4);
      ctx.moveTo(x0 + px, y0 - 4); ctx.lineTo(x0 + px, y0 + 4);
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('5 m', x0 + px / 2 - 10, y0 - 8);
    }
    ctx.fillStyle = 'rgba(51,65,85,0.75)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`${design.geo.D.toFixed(1)} m dia x ${design.geo.H.toFixed(1)} m high · drag orbit · wheel zoom`, 16, h - 40);
  };

  // ------------------------------------------------------------- controls
  const host = document.getElementById('v3dOpts');
  let teardown = () => {};
  if (host) {
    host.innerHTML = `
      <div class="v3d-row">
        <span class="v3d-lbl">Display</span>
        ${['solid', 'edges', 'wire', 'xray'].map((m) => `<button class="v3d-btn ${state.mode === m ? 'on' : ''}" data-mode="${m}">${m === 'xray' ? 'X-ray' : m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
        <span class="v3d-sep"></span>
        <span class="v3d-lbl">Quality</span>
        <select id="v3dQuality" class="v3d-sel">
          <option value="low"${state.quality === 'low' ? ' selected' : ''}>Low</option>
          <option value="medium"${state.quality === 'medium' ? ' selected' : ''}>Medium</option>
          <option value="high"${state.quality === 'high' ? ' selected' : ''}>High</option>
        </select>
      </div>
      <div class="v3d-row">
        ${[['civil', 'Foundation'], ['bund', 'Bund wall'], ['attachments', 'Attachments'], ['labels', 'Labels']].map(([k, l]) => `<button class="v3d-btn ${state[k] ? 'on' : ''}" data-toggle="${k}">${l}</button>`).join('')}
        <span class="v3d-sep"></span>
        <span class="v3d-lbl">View</span>
        <button class="v3d-btn" data-view="iso">Iso</button>
        <button class="v3d-btn" data-view="front">Front</button>
        <button class="v3d-btn" data-view="side">Side</button>
        <button class="v3d-btn" data-view="top">Top</button>
        <button class="v3d-btn" data-view="tank">Tank</button>
        <button class="v3d-btn" data-view="reset">Fit</button>
      </div>`;

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.mode) state.mode = b.dataset.mode;
      else if (b.dataset.toggle) state[b.dataset.toggle] = !state[b.dataset.toggle];
      else if (b.dataset.view) {
        const v = b.dataset.view;
        if (v === 'iso') { state.yaw = -0.85; state.pitch = 0.46; }
        if (v === 'front') { state.yaw = 0; state.pitch = 0.30; }
        if (v === 'side') { state.yaw = Math.PI / 2; state.pitch = 0.30; }
        if (v === 'top') { state.yaw = -Math.PI / 2; state.pitch = 1.28; }
        if (v === 'tank') state.frameTank = true;
        if (v === 'reset') { state.yaw = -0.85; state.pitch = 0.46; state.frameTank = false; }
      }
      saved = { ...saved, mode: state.mode, quality: state.quality, civil: state.civil, bund: state.bund, attachments: state.attachments, labels: state.labels };
      host.querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('on', x.dataset.mode === state.mode));
      host.querySelectorAll('[data-toggle]').forEach((x) => x.classList.toggle('on', !!state[x.dataset.toggle]));
      if (b.dataset.toggle) rebuild();
      else if (b.dataset.view === 'tank' || b.dataset.view === 'reset') { fit(); draw(); }
      else draw();
    };
    const onQuality = (e) => {
      state.quality = e.target.value;
      saved.quality = state.quality;
      rebuild();
    };
    host.addEventListener('click', onClick);
    const sel = host.querySelector('#v3dQuality');
    if (sel) sel.addEventListener('change', onQuality);
    teardown = () => {
      host.removeEventListener('click', onClick);
      if (sel) sel.removeEventListener('change', onQuality);
      host.innerHTML = '';
    };
  }

  // ---------------------------------------------------------- interaction
  const onDown = (e) => {
    state.dragging = true;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!state.dragging) return;
    state.yaw -= (e.clientX - state.lastX) * 0.008;
    state.pitch = Math.max(0.04, Math.min(1.32, state.pitch + (e.clientY - state.lastY) * 0.006));
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    draw();
  };
  const onUp = () => { state.dragging = false; };
  const onWheel = (e) => {
    e.preventDefault();
    state.dist = Math.max(model.span * 0.55, Math.min(model.span * 6, state.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    draw();
  };
  const onResize = () => draw();

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', onResize);

  rebuild();

  return {
    redraw: draw,
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      teardown();
    },
  };
}

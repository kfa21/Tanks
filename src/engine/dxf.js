// DXF R12 (AC1009) export of the tank outline drawing, in millimetres.
// One plain-text file, no blocks and no external references. Geometry comes
// from the engine model and the existing attachment placement used by the
// on-screen drawings (src/render/attachments.js).
import { attachmentLayout, roofY } from '../render/attachments.js';

const LAYERS = [
  { name: 'SHELL', color: 7 },
  { name: 'BOTTOM', color: 3 },
  { name: 'ROOF', color: 5 },
  { name: 'WIND_GIRDER', color: 6 },
  { name: 'NOZZLES', color: 1 },
  { name: 'STIFFENERS', color: 4 },
  { name: 'CENTERLINES', color: 8 },
  { name: 'DIMENSIONS', color: 2 },
  { name: 'TEXT', color: 7 },
];

const num = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const r3 = (v) => Math.round(num(v) * 1000) / 1000;
const fnum = (v, d = 3) => {
  const s = num(v).toFixed(d);
  return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
};
const group = (v) => {
  const x = Math.round(num(v));
  const sign = x < 0 ? '-' : '';
  return sign + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};
const fmt1 = (v) => (Math.round(num(v) * 10) / 10).toFixed(1);

// DXF R12 text is ANSI: keep every string ASCII.
const ascii = (s) => String(s == null ? '' : s)
  .replace(/[×✕]/g, 'x')
  .replace(/[³]/g, '3')
  .replace(/[²]/g, '2')
  .replace(/[°]/g, ' deg')
  .replace(/[–—−]/g, '-')
  .replace(/[≥]/g, '>=')
  .replace(/[≤]/g, '<=')
  .replace(/[’‘]/g, "'")
  .replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ')
  .replace(/[^\x20-\x7E]/g, '?')
  .trim();

const degOf = (rad) => {
  const d = (num(rad) * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
};

function layerOf(name) {
  return LAYERS.find((l) => l.name === name) ? name : 'TEXT';
}

function safePart(s, fallback) {
  const out = String(s == null ? '' : s).trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/-+/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '')
    .slice(0, 70);
  return out || fallback;
}

export function dxfFileName(d) {
  const project = safePart(d && d.inp && d.inp.projectName, 'TankForge');
  const tag = safePart(d && d.inp && d.inp.tankTag, 'Tank');
  return `${project}-${tag}-outline.dxf`;
}

function buildEntities(d) {
  const { geo, tt, roof, shell, bottom, girder, inp } = d;
  const R = (num(geo.D) * 1000) / 2;
  const Dmm = num(geo.D) * 1000;
  const Hmm = num(geo.H) * 1000;
  const fixed = roof.type === 'fixed';
  const floating = !fixed || String(roof.type).includes('floating');
  const riseMm = num(roof.rise) * 1000;
  const proj = num(bottom && bottom.calc && bottom.calc.bottom && bottom.calc.bottom.projection, 50);
  const annOuter = bottom && bottom.annular ? R + proj : R;

  // Plan view position: to the right of the elevation. The elevation keeps the
  // shell centreline on X=0 and the bottom on Y=0.
  const gap = Math.max(6000, Math.round(R * 0.35));
  const Xp = R * 3 + gap + 4000;
  const Yp = R + 5000;
  const maxRise = Math.max(riseMm, num(roof.rimDepth) * 1000, 0);
  const yTitle = Hmm + maxRise + 5000;

  const entities = [];
  const add = (e) => entities.push(e);
  const line = (layer, x1, y1, x2, y2) => add({ type: 'LINE', layer: layerOf(layer), x1: r3(x1), y1: r3(y1), x2: r3(x2), y2: r3(y2) });
  const circle = (layer, cx, cy, r) => add({ type: 'CIRCLE', layer: layerOf(layer), cx: r3(cx), cy: r3(cy), r: r3(r) });
  const text = (layer, x, y, h, value, rot = 0) => {
    const s = ascii(value);
    if (!s) return;
    add({ type: 'TEXT', layer: layerOf(layer), x: r3(x), y: r3(y), h: r3(h), value: s, rot: r3(rot) });
  };
  const centeredX = (cx, s, h) => cx - String(ascii(s)).length * h * 0.3;

  /* ------------------------------------------------------------ elevation */
  // Centreline: shell centre on X=0.
  line('CENTERLINES', 0, -1500, 0, Hmm + maxRise + 1500);

  // Shell outline to the top of the shell / top angle.
  line('SHELL', -R, 0, -R, Hmm);
  line('SHELL', R, 0, R, Hmm);
  line('SHELL', -R, Hmm, R, Hmm);

  // Course joints at real heights and one thickness label per course.
  for (const c of shell.courses) {
    const yTop = num(c.elevTop) * 1000;
    if (c.no < shell.courses.length && yTop < Hmm - 1e-6) line('SHELL', -R, yTop, R, yTop);
    const yMid = ((num(c.elevBottom) + num(c.elevTop)) / 2) * 1000;
    text('TEXT', -R + 700, yMid - 120, 300, `C${c.no}: ${num(c.t)} mm`);
  }

  // Bottom plate line at Y=0, with the 50 mm projection outside the shell.
  line('BOTTOM', -annOuter, 0, annOuter, 0);
  text('TEXT', -R, -1350, 260, `Bottom plate ${num(bottom.tBottom)} mm (API 650 5.4.1), ${fnum(proj)} mm projection outside shell`);
  if (bottom.annular) {
    text('TEXT', -R, -1750, 260, `Annular ring ${num(bottom.tAnn)} mm x ${num(bottom.wAnn)} mm wide (API 650 5.5)`);
  }

  // Top angle (fixed roof) or open top (floating roof).
  if (fixed && roof.topAngle) {
    const ta = roof.topAngle;
    const leg = num(ta.leg);
    line('STIFFENERS', R, Hmm, R + leg, Hmm);
    line('STIFFENERS', R + leg, Hmm, R + leg, Hmm - leg);
    line('STIFFENERS', -R, Hmm, -R - leg, Hmm);
    line('STIFFENERS', -R - leg, Hmm, -R - leg, Hmm - leg);
    text('TEXT', -R, Hmm + 500, 280, `Top angle ${num(ta.leg)} x ${num(ta.leg)} x ${num(ta.t)} (API 650 ${ta.clause || '5.1.5.9(e)'})`);
  }

  // Roof line.
  if (fixed) {
    const xs = tt.roofShape === 'dome'
      ? Array.from({ length: 25 }, (_, i) => -R + (2 * R * i) / 24)
      : tt.roofShape === 'cone'
        ? [-R, 0, R]
        : [-R, 0, R];
    for (let i = 0; i < xs.length - 1; i++) {
      const x1 = xs[i]; const x2 = xs[i + 1];
      const y1 = roofY(d, Math.abs(x1) / 1000) * 1000;
      const y2 = roofY(d, Math.abs(x2) / 1000) * 1000;
      line('ROOF', x1, y1, x2, y2);
    }
    const roofLabel = `${roof.shape}, rise ${group(riseMm)} mm, roof plate ${num(roof.deckT)} mm (API 650 5.10.2.2)`;
    text('TEXT', centeredX(0, roofLabel, 280), Hmm + riseMm + 600, 280, roofLabel);
  } else if (floating) {
    const yDeck = num(geo.liquidLevel) * 1000;
    const deckR = (num(roof.deckDia) * 1000) / 2;
    const rim = num(roof.rimDepth) * 1000;
    line('ROOF', -deckR, yDeck, deckR, yDeck);
    if (roof.doubleDeck) {
      line('ROOF', -deckR, yDeck + rim, deckR, yDeck + rim);
      line('ROOF', -deckR, yDeck, -deckR, yDeck + rim);
      line('ROOF', deckR, yDeck, deckR, yDeck + rim);
    } else {
      line('ROOF', -deckR, yDeck + rim, deckR, yDeck + rim);
      line('ROOF', -deckR, yDeck, -deckR, yDeck + rim);
      line('ROOF', deckR, yDeck, deckR, yDeck + rim);
    }
    const deckLabel = `Floating roof: ${roof.shape}, deck dia ${group(num(roof.deckDia) * 1000)} mm, rim ${group(rim)} mm, deck ${num(roof.deckT)} mm @ EL +${group(yDeck)} mm (API 650 App. C)`;
    text('TEXT', centeredX(0, deckLabel, 260), yDeck + rim + 450, 260, deckLabel);
    text('TEXT', -R + 400, Hmm - 700, 250, 'Open top - top wind girder (API 650 5.9.1)');
  }

  // Wind girder and intermediate rings at their real heights.
  if (girder && girder.top) {
    const sec = girder.top.section;
    const h = num(sec.h, Math.max(num(sec.legA), num(sec.legB)));
    const t = num(sec.t);
    const yTop = num(girder.top.elevation, geo.H) * 1000;
    const yBot = yTop - h;
    line('WIND_GIRDER', -(R + t), yBot, R + t, yBot);
    line('WIND_GIRDER', -(R + t), yTop, R + t, yTop);
    line('WIND_GIRDER', -(R + t), yBot, -(R + t), yTop);
    line('WIND_GIRDER', R + t, yBot, R + t, yTop);
    text('TEXT', -R * 0.45, yBot - 380, 250, `Top wind girder: ${sec.name} (API 650 5.9.5.3), top at EL +${group(yTop)} mm`);
  }
  if (girder && girder.intermediate && girder.intermediate.n) {
    for (const ring of girder.intermediate.rings) {
      const sec = ring.section;
      const h = num(sec.h, Math.max(num(sec.legA), num(sec.legB)));
      const t = num(sec.t);
      const yc = num(ring.elevation) * 1000;
      const yTop = yc + h / 2;
      const yBot = yc - h / 2;
      line('WIND_GIRDER', -(R + t), yTop, R + t, yTop);
      line('WIND_GIRDER', -(R + t), yBot, R + t, yBot);
      line('WIND_GIRDER', -(R + t), yBot, -(R + t), yTop);
      line('WIND_GIRDER', R + t, yBot, R + t, yTop);
      text('TEXT', -R * 0.45, yBot - 330, 230, `WG${ring.no} EL +${group(yc)} mm: ${sec.name} (API 650 5.9.6)`);
    }
  }

  // Shell openings (nozzles, manways and the D-door) on the correct side.
  const layout = attachmentLayout(d);
  const shellItems = layout.filter((it) => it.side === 'shell' && ['nozzle', 'manway', 'door'].includes(it.kind));
  const sideCount = { left: 0, right: 0 };
  for (const it of shellItems) {
    const angleDeg = degOf(it.angle);
    const dir = Math.cos(it.angle) >= 0 ? 1 : -1;
    const y = num(it.elev) * 1000;
    const diaMm = num(it.dia) * 1000;
    const stubLen = Math.max(450, Math.round(diaMm));
    const x0 = dir * R;
    const xEnd = dir * (R + stubLen);
    line('NOZZLES', x0, y, xEnd, y);
    if (diaMm > 0) line('NOZZLES', xEnd, y - diaMm / 2, xEnd, y + diaMm / 2);
    const sizeTxt = it.kind === 'nozzle' ? `${num(it.sizeIn)}"` : it.kind === 'manway' ? `${num(it.sizeIn)}" manway` : 'D-door';
    const label = `${it.code} ${sizeTxt} EL +${group(y)} @ ${fmt1(angleDeg)} deg`;
    const lx = dir > 0 ? R + stubLen + 250 : -(R + stubLen + 250) - label.length * 220 * 0.3;
    text('TEXT', lx, y + 80, 220, label);

    // Nozzle height dimension from the bottom (Y=0) to the nozzle centre.
    const sideKey = dir > 0 ? 'right' : 'left';
    const idx = sideCount[sideKey]++;
    const dimX = dir * (R + 1300 + idx * 350);
    line('DIMENSIONS', x0, y, dimX, y);
    line('DIMENSIONS', dimX, 0, dimX, y);
    line('DIMENSIONS', dimX - 90, 90, dimX + 90, -90);
    line('DIMENSIONS', dimX - 90, y + 90, dimX + 90, y - 90);
    text('DIMENSIONS', dimX + 70, Math.max(250, y / 2), 180, `EL ${group(y)}`, 90);
  }

  // Overall shell height dimension.
  const xDimH = -(R + 9000);
  line('DIMENSIONS', -R, 0, xDimH - 200, 0);
  line('DIMENSIONS', -R, Hmm, xDimH - 200, Hmm);
  line('DIMENSIONS', xDimH, 0, xDimH, Hmm);
  line('DIMENSIONS', xDimH - 120, 120, xDimH + 120, -120);
  line('DIMENSIONS', xDimH - 120, Hmm + 120, xDimH + 120, Hmm - 120);
  text('DIMENSIONS', xDimH + 140, Hmm / 2, 260, `H = ${group(Hmm)} mm`, 90);

  // Overall internal diameter dimension below the elevation.
  const yDimD = -3200;
  line('DIMENSIONS', -R, 0, -R, yDimD - 200);
  line('DIMENSIONS', R, 0, R, yDimD - 200);
  line('DIMENSIONS', -R, yDimD, R, yDimD);
  line('DIMENSIONS', -R - 120, yDimD + 120, -R + 120, yDimD - 120);
  line('DIMENSIONS', R - 120, yDimD + 120, R + 120, yDimD - 120);
  const dLabel = `ID = ${group(Dmm)} mm`;
  text('DIMENSIONS', centeredX(0, dLabel, 280), yDimD + 250, 280, dLabel);
  text('TEXT', -R, -4400, 450, 'ELEVATION');

  /* ------------------------------------------------------------------ plan */
  circle('SHELL', Xp, Yp, R);
  circle('BOTTOM', Xp, Yp, annOuter);

  // Wind girder ring in plan (outside the shell).
  if (girder && (girder.top || (girder.intermediate && girder.intermediate.n))) {
    const secs = [];
    if (girder.top) secs.push(girder.top.section);
    if (girder.intermediate && girder.intermediate.n) for (const r of girder.intermediate.rings) secs.push(r.section);
    const tMax = Math.max(...secs.map((s) => num(s.t)), 0);
    circle('WIND_GIRDER', Xp, Yp, R + tMax);
    text('TEXT', Xp - 1700, Yp + R + 1700, 220, `Wind girder ring (t = ${fnum(tMax)} mm)`, 0);
  }

  // Centre lines in plan.
  line('CENTERLINES', Xp - R - 2500, Yp, Xp + R + 2500, Yp);
  line('CENTERLINES', Xp, Yp - R - 2500, Xp, Yp + R + 2500);

  // Nozzle positions at their angles.
  const planStub = 750;
  for (const it of shellItems) {
    const angleDeg = degOf(it.angle);
    const c = Math.cos(it.angle);
    const s = Math.sin(it.angle);
    const x0 = Xp + c * R;
    const y0 = Yp + s * R;
    const x1 = Xp + c * (R + planStub);
    const y1 = Yp + s * (R + planStub);
    line('NOZZLES', x0, y0, x1, y1);
    const dr = Math.max(70, (num(it.dia) * 1000) / 2);
    if (dr > 0) circle('NOZZLES', x0, y0, dr);
    const sizeTxt = it.kind === 'nozzle' ? `${num(it.sizeIn)}"` : it.kind === 'manway' ? `${num(it.sizeIn)}" MW` : 'D-door';
    const label = `${it.code} ${sizeTxt} @ ${fmt1(angleDeg)} deg`;
    const lr = R + planStub + 300;
    const lx = Xp + c * lr - (c < 0 ? label.length * 220 * 0.3 : 0);
    const ly = Yp + s * lr;
    text('TEXT', lx, ly, 220, label);
  }

  // Plan diameter dimension.
  const yPlanDim = Yp - R - 3800;
  line('DIMENSIONS', Xp - R, Yp, Xp - R, yPlanDim - 250);
  line('DIMENSIONS', Xp + R, Yp, Xp + R, yPlanDim - 250);
  line('DIMENSIONS', Xp - R, yPlanDim, Xp + R, yPlanDim);
  line('DIMENSIONS', Xp - R - 120, yPlanDim + 120, Xp - R + 120, yPlanDim - 120);
  line('DIMENSIONS', Xp + R - 120, yPlanDim + 120, Xp + R + 120, yPlanDim - 120);
  const pLabel = `D = ${group(Dmm)} mm`;
  text('DIMENSIONS', centeredX(Xp, pLabel, 300), yPlanDim + 280, 300, pLabel);
  text('TEXT', centeredX(Xp, 'PLAN (0 deg = +X, angles CCW seen from above)', 380), Yp + R + 2700, 380, 'PLAN (0 deg = +X, angles CCW seen from above)');
  text('TEXT', centeredX(Xp, 'PLAN VIEW', 450), Yp + R + 3400, 450, 'PLAN VIEW');

  /* ------------------------------------------------------------ title text */
  const title = [
    { h: 650, s: 'TANK OUTLINE - GENERAL ARRANGEMENT (ELEVATION & PLAN)' },
    { h: 420, s: `Project: ${inp.projectName || ''}` },
    { h: 420, s: `Tank tag: ${inp.tankTag || ''}   Type: ${tt.name || ''}` },
    { h: 380, s: `Capacity: working ${fmt1(geo.working)} m3, gross ${fmt1(geo.capacity)} m3 (required ${num(inp.volume)} m3)` },
    { h: 380, s: `Code basis: ${inp.codeEdition || 'API 650'} - metric, ${shell.methodLabel || ''} shell method` },
    { h: 360, s: `Revision: ${inp.rev || '0'}   Date: ${inp.startDate || ''}   Dwg: ${inp.docNo || ''}` },
    { h: 320, s: 'UNITS: mm. Elevation origin: shell centreline X=0, bottom plate Y=0. Angles: degrees CCW from +X.' },
  ];
  if (shell.release && shell.release.held) title.push({ h: 420, s: 'STATUS: NOT FOR CONSTRUCTION - see design report' });
  let y = yTitle;
  for (const t of title) {
    text('TEXT', -R, y, t.h, t.s);
    y += t.h * 1.7;
  }

  return { entities, bounds: computeBounds(entities), plan: { Xp, Yp, R }, elevation: { R, Hmm } };
}

function computeBounds(entities) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  const put = (x, y) => {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  };
  for (const e of entities) {
    if (e.type === 'LINE') { put(e.x1, e.y1); put(e.x2, e.y2); }
    else if (e.type === 'CIRCLE') { put(e.cx - e.r, e.cy - e.r); put(e.cx + e.r, e.cy + e.r); }
    else if (e.type === 'TEXT') {
      put(e.x, e.y);
      put(e.x + e.value.length * e.h * 0.6, e.y + e.h);
    }
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 0; maxY = 0; }
  return { minX: r3(minX), minY: r3(minY), maxX: r3(maxX), maxY: r3(maxY) };
}

function pair(code, value) {
  return `${code}\r\n${value}\r\n`;
}

function serializeDxf(entities, bounds) {
  let out = '';
  // HEADER
  out += pair(0, 'SECTION') + pair(2, 'HEADER');
  out += pair(9, '$ACADVER') + pair(1, 'AC1009');
  out += pair(9, '$INSBASE') + pair(10, '0') + pair(20, '0') + pair(30, '0');
  out += pair(9, '$EXTMIN') + pair(10, fnum(bounds.minX)) + pair(20, fnum(bounds.minY)) + pair(30, '0');
  out += pair(9, '$EXTMAX') + pair(10, fnum(bounds.maxX)) + pair(20, fnum(bounds.maxY)) + pair(30, '0');
  out += pair(9, '$LIMMIN') + pair(10, fnum(bounds.minX)) + pair(20, fnum(bounds.minY));
  out += pair(9, '$LIMMAX') + pair(10, fnum(bounds.maxX)) + pair(20, fnum(bounds.maxY));
  out += pair(9, '$LUNITS') + pair(70, '2');
  out += pair(9, '$LUPREC') + pair(70, '3');
  out += pair(9, '$AUNITS') + pair(70, '0');
  out += pair(9, '$MEASUREMENT') + pair(70, '1');
  out += pair(0, 'ENDSEC');

  // TABLES: linetypes, layers, text style.
  out += pair(0, 'SECTION') + pair(2, 'TABLES');
  out += pair(0, 'TABLE') + pair(2, 'LTYPE') + pair(70, '1');
  out += pair(0, 'LTYPE') + pair(2, 'CONTINUOUS') + pair(70, '0') + pair(3, 'Solid line') + pair(72, '65') + pair(73, '0') + pair(40, '0');
  out += pair(0, 'ENDTAB');
  out += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, String(LAYERS.length));
  for (const l of LAYERS) {
    out += pair(0, 'LAYER') + pair(2, l.name) + pair(70, '0') + pair(62, String(l.color)) + pair(6, 'CONTINUOUS');
  }
  out += pair(0, 'ENDTAB');
  out += pair(0, 'TABLE') + pair(2, 'STYLE') + pair(70, '1');
  out += pair(0, 'STYLE') + pair(2, 'STANDARD') + pair(70, '0') + pair(40, '0') + pair(41, '1') + pair(50, '0') + pair(71, '0') + pair(42, '2.5') + pair(3, 'txt') + pair(4, '');
  out += pair(0, 'ENDTAB');
  out += pair(0, 'ENDSEC');

  // ENTITIES
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');
  for (const e of entities) {
    if (e.type === 'LINE') {
      out += pair(0, 'LINE') + pair(8, e.layer);
      out += pair(10, fnum(e.x1)) + pair(20, fnum(e.y1)) + pair(30, '0');
      out += pair(11, fnum(e.x2)) + pair(21, fnum(e.y2)) + pair(31, '0');
    } else if (e.type === 'CIRCLE') {
      out += pair(0, 'CIRCLE') + pair(8, e.layer);
      out += pair(10, fnum(e.cx)) + pair(20, fnum(e.cy)) + pair(30, '0');
      out += pair(40, fnum(e.r));
    } else if (e.type === 'TEXT') {
      out += pair(0, 'TEXT') + pair(8, e.layer);
      out += pair(10, fnum(e.x)) + pair(20, fnum(e.y)) + pair(30, '0');
      out += pair(40, fnum(e.h)) + pair(1, e.value);
      if (e.rot) out += pair(50, fnum(e.rot));
      out += pair(7, 'STANDARD');
    }
  }
  out += pair(0, 'ENDSEC');
  out += pair(0, 'EOF');
  return out;
}

export function dxfExport(d) {
  if (!d) throw new Error('No tank design to export');
  const built = buildEntities(d);
  return {
    filename: dxfFileName(d),
    text: serializeDxf(built.entities, built.bounds),
    entityCount: built.entities.length,
    layers: LAYERS.map((l) => l.name),
    plan: built.plan,
    elevation: built.elevation,
  };
}

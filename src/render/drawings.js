// Engineering drawings as self-contained SVG (no external libraries).
import { r2 } from '../engine/core.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(iso) {
  if (!iso) return '-';
  const [y, m, dd] = iso.split('-');
  return `${dd}-${MONTHS[Number(m) - 1] || m}-${y}`;
}

const f0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const f1 = (n) => (Number(n) || 0).toFixed(1);
const f2 = (n) => (Number(n) || 0).toFixed(2);

function titleBlock(d, title, sub) {
  const { inp, geo, boq } = d;
  return `
  <g class="tb">
    <rect x="820" y="620" width="366" height="126" fill="#fff"/>
    <line x1="820" y1="620" x2="1186" y2="620"/>
    <line x1="820" y1="656" x2="1186" y2="656"/>
    <line x1="820" y1="692" x2="1186" y2="692"/>
    <line x1="1050" y1="692" x2="1050" y2="746"/>
    <text x="830" y="640" class="tbproj">${esc(inp.projectName || 'Tank Package')}</text>
    <text x="830" y="676" class="tbtitle">${esc(title)}</text>
    <text x="830" y="712" class="tbsmall">${esc(sub || '')}</text>
    <text x="830" y="736" class="tbsmall">Dwg: ${esc(inp.docNo || '')}-${esc(geo.D)}x${esc(geo.H)}  Rev ${esc(inp.rev || '0')}</text>
    <text x="1060" y="712" class="tbsmall">Date: ${fmtDate(inp.startDate)}</text>
    <text x="1060" y="736" class="tbsmall">Scale: NTS  Units: mm</text>
  </g>`;
}

function sheet(d, title, sub, body, w = 1200, h = 760) {
  return `<svg class="drawing" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(title)}">
  <defs>
    <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b45309"/></marker>
    <pattern id="hatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="7" stroke="#94a3b8" stroke-width="1"/></pattern>
    <pattern id="sandH" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="0.8" fill="#a16207"/></pattern>
  </defs>
  <rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>
  <rect x="14" y="14" width="${w - 28}" height="${h - 28}" fill="none" stroke="#0f172a" stroke-width="1.6"/>
  ${body}
  ${titleBlock(d, title, sub)}
  </svg>`;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dimH(x1, x2, y, label, above = true) {
  const mid = (x1 + x2) / 2;
  return `<g class="dimgrp">
    <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" class="dim" marker-start="url(#ar)" marker-end="url(#ar)"/>
    <line x1="${x1}" y1="${y - 5}" x2="${x1}" y2="${y + 5}" class="dim"/>
    <line x1="${x2}" y1="${y - 5}" x2="${x2}" y2="${y + 5}" class="dim"/>
    <text x="${mid}" y="${y - 7}" class="dtext" text-anchor="middle">${label}</text>
  </g>`;
}

function dimV(y1, y2, x, label) {
  const mid = (y1 + y2) / 2;
  return `<g class="dimgrp">
    <line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" class="dim" marker-start="url(#ar)" marker-end="url(#ar)"/>
    <line x1="${x - 5}" y1="${y1}" x2="${x + 5}" y2="${y1}" class="dim"/>
    <line x1="${x - 5}" y1="${y2}" x2="${x + 5}" y2="${y2}" class="dim"/>
    <text x="${x + 8}" y="${mid}" class="dtext" transform="rotate(-90 ${x + 8} ${mid})" text-anchor="middle">${label}</text>
  </g>`;
}

function tag(x, y, lines, anchor = 'start') {
  const t = lines.map((l, i) => `<text x="${x}" y="${y + i * 13}" class="note" text-anchor="${anchor}">${esc(l)}</text>`).join('');
  return t;
}

/* ------------------------------------------------------------------ elevation */
export function elevationSVG(d) {
  const { geo, tt, roof, civil, shell, inp } = d;
  const D = geo.D;
  const H = geo.H;
  const rise = roof.rise || 0;
  const k = Math.min(760 / (D + 12), 470 / (H + rise + 5));
  const cx = 520;
  const yb = 620 - 60;                         // tank bottom (base) line
  const groundY = yb + 0.18 * k;
  const topY = yb - H * k;
  const halfW = (D / 2) * k;
  const rw = civil.ringW * k;

  let roofPath = '';
  if (roof.type === 'fixed' && tt.roofShape === 'cone') {
    roofPath = `<polygon points="${cx - halfW},${topY} ${cx},${topY - rise * k} ${cx + halfW},${topY}" class="roof"/>`;
  } else if (roof.type === 'fixed' && tt.roofShape === 'dome') {
    const rpx = D * k;             // sphere radius = D
    const dy = rise * k;
    roofPath = `<path d="M ${cx - halfW} ${topY} A ${rpx} ${rpx} 0 0 1 ${cx + halfW} ${topY}" class="roof"/>`;
    roofPath += `<line x1="${cx - halfW}" y1="${topY}" x2="${cx + halfW}" y2="${topY}" class="ln2"/>`;
  } else if (roof.type === 'fixed') {
    roofPath = `<line x1="${cx - halfW}" y1="${topY}" x2="${cx + halfW}" y2="${topY - Math.max(6, rise * k)}" class="roofline"/><line x1="${cx + halfW}" y1="${topY}" x2="${cx + halfW}" y2="${topY - Math.max(6, rise * k)}" class="ln2"/>`;
  }

  // shell courses
  let courseLines = '';
  let yCursor = yb;
  for (const c of shell.courses.slice(0, -1)) {
    yCursor -= c.height * k;
    courseLines += `<line x1="${cx - halfW}" y1="${yCursor}" x2="${cx + halfW}" y2="${yCursor}" class="course"/>`;
  }

  // floating roof
  let deck = '';
  if (roof.type === 'external-floating' || roof.type.startsWith('internal-floating')) {
    const deckY = yb - geo.liquidLevel * k;
    deck = `<line x1="${cx - halfW + 4}" y1="${deckY}" x2="${cx + halfW - 4}" y2="${deckY}" stroke="#0e7490" stroke-width="4"/>
      <text x="${cx + halfW + 10}" y="${deckY + 4}" class="note">Floating roof deck @ ${f1(geo.liquidLevel)} m</text>`;
    if (roof.type === 'external-floating') {
      deck += `<line x1="${cx - halfW}" y1="${topY}" x2="${cx + halfW}" y2="${topY}" class="ln" stroke-dasharray="6 4"/>
        <text x="${cx}" y="${topY - 8}" class="note" text-anchor="middle">Open top - rim + wind girder</text>`;
    }
  }

  // nozzles
  const nozzles = [
    { y: 0.9, side: 1, label: 'Inlet' },
    { y: 0.55, side: 1, label: 'Outlet' },
    { y: 0.18, side: 1, label: 'Drain' },
    { y: 0.7, side: -1, label: 'Foam' },
    { y: 0.35, side: -1, label: 'Instrument' },
  ];
  let noz = '';
  for (const n of nozzles) {
    const ny = yb - n.y * geo.liquidLevel * k;
    const nx = n.side > 0 ? cx + halfW : cx - halfW;
    noz += `<rect x="${n.side > 0 ? nx : nx - 18}" y="${ny - 5}" width="18" height="10" fill="#334155"/>
      <text x="${nx + n.side * 22}" y="${ny + 4}" class="note" text-anchor="${n.side > 0 ? 'start' : 'end'}">${n.label}</text>`;
  }

  // stair
  const stairX = cx - halfW - 46;
  let stair = `<line x1="${stairX}" y1="${yb}" x2="${stairX}" y2="${topY}" class="ln2"/>`;
  for (let i = 0; i < 14; i++) {
    const yy = yb - ((yb - topY) * i) / 13;
    stair += `<line x1="${stairX}" y1="${yy}" x2="${stairX + 12}" y2="${yy}" class="ln2"/>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">GENERAL ARRANGEMENT - ELEVATION</text>
  <text x="40" y="66" class="dwgsub">${esc(tt.name)}  |  ${esc(d.fluid.name)}  |  ${f0(geo.capacity)} m3 gross / ${f0(geo.working)} m3 working</text>

  <rect x="${cx - rw / 2}" y="${groundY}" width="${rw}" height="${(civil.ringH) * k * 1000 / 1000}" fill="url(#hatch)" stroke="#334155"/>
  <rect x="${cx - halfW}" y="${yb}" width="${halfW * 2}" height="${H * k}" class="shellfill"/>
  <line x1="${cx - halfW}" y1="${yb}" x2="${cx + halfW}" y2="${yb}" class="ln"/>
  <line x1="${cx - halfW}" y1="${topY}" x2="${cx - halfW}" y2="${yb}" class="ln"/>
  <line x1="${cx + halfW}" y1="${topY}" x2="${cx + halfW}" y2="${yb}" class="ln"/>
  ${courseLines}
  ${roofPath}
  ${deck}
  ${noz}
  ${stair}

  <line x1="${cx - halfW - 90}" y1="${groundY}" x2="${cx + halfW + 150}" y2="${groundY}" class="ground"/>
  <text x="${cx + halfW + 154}" y="${groundY + 4}" class="note">FGL</text>

  ${dimH(cx - halfW, cx + halfW, groundY + 100, 'D = ' + f2(D) + ' m')}
  ${dimV(topY, yb, cx + halfW + 58, 'H = ' + f2(H) + ' m')}
  ${roof.rise ? dimV(topY - roof.rise * k, topY, cx - halfW - 62, 'rise ' + f1(roof.rise) + ' m') : ''}
  ${dimV(yb, groundY + civil.ringH * k, cx - halfW - 20, '')}
  ${tag(820, 200, [
    'DESIGN DATA',
    `Type: ${tt.short}`,
    `D x H: ${f2(D)} x ${f2(H)} m`,
    `Courses: ${geo.nCourses} x ${inp.plateWidth} mm`,
    `Shell t: ${shell.courses.map((c) => c.t).join(' / ')} mm`,
    `Roof: ${roof.shape}`,
    `Bottom: ${d.bottom.tBottom} mm + annular ${d.bottom.tAnn} mm`,
    `Anchors: ${d.anchor.required ? d.anchor.n + ' x ' + d.anchor.dia : 'none'}`,
  ])}
  ${tag(820, 400, [
    'LEVELS',
    `HHLL: ${f2(geo.liquidLevel)} m`,
    `Freeboard: ${f2(geo.freeboard)} m`,
    `Working: ${f0(geo.working)} m3`,
    `Gross: ${f0(geo.capacity)} m3`,
    `Design head: ${f1(d.loads.designPressure)} kPa`,
  ])}
  ${tag(820, 520, ['FOUNDATION', `Ringwall ${f2(civil.ringW)} m wide`, `${f2(civil.ringH)} m deep`, `${f2(civil.pressure)} kPa bearing`, `Utilisation ${Math.round(civil.util * 100)}%`])}
  <text x="40" y="700" class="note">Elevation general arrangement. For construction, refer to the shell plate layout, foundation and roof drawings. Dimensions in metres unless noted.</text>`;

  return sheet(d, 'GENERAL ARRANGEMENT - ELEVATION', `${tt.short} ${f2(geo.D)} m x ${f2(geo.H)} m`, body);
}

/* ----------------------------------------------------------------------- plan */
export function planSVG(d) {
  const { geo, roof, shell } = d;
  const D = geo.D;
  const k = Math.min(560, 940) / D;
  const cx = 430;
  const cy = 390;
  const R = (D / 2) * k;

  let rafters = '';
  if (roof.type === 'fixed') {
    const n = Math.max(8, Math.min(48, roof.rafters || Math.ceil(Math.PI * D / 1.5)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      rafters += `<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(a) * R}" y2="${cy + Math.sin(a) * R}" class="ln2"/>`;
    }
    for (let r = 0.25; r < 1; r += 0.25) {
      rafters += `<circle cx="${cx}" cy="${cy}" r="${R * r}" fill="none" stroke="#cbd5e1" stroke-width="1"/>`;
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rafters += `<line x1="${cx + Math.cos(a) * R * 0.55}" y1="${cy + Math.sin(a) * R * 0.55}" x2="${cx + Math.cos(a) * R * 0.92}" y2="${cy + Math.sin(a) * R * 0.92}" class="ln2"/>`;
    }
    rafters += `<circle cx="${cx}" cy="${cy}" r="${R * 0.55}" fill="none" stroke="#94a3b8" stroke-width="1.2"/>`;
    rafters += `<circle cx="${cx}" cy="${cy}" r="${R * 0.93}" fill="none" stroke="#0e7490" stroke-width="2" stroke-dasharray="5 4"/>`;
  }

  const nozzles = [
    { a: -90, label: 'Inlet 12"' }, { a: -45, label: 'Manhole' }, { a: 0, label: 'Outlet 12"' },
    { a: 40, label: 'Drain' }, { a: 90, label: 'Stair' }, { a: 140, label: 'Foam' },
    { a: 180, label: 'Instrument' }, { a: 220, label: 'Spare' },
  ];
  let noz = '';
  for (const n of nozzles) {
    const rad = (n.a * Math.PI) / 180;
    const x1 = cx + Math.cos(rad) * R;
    const y1 = cy + Math.sin(rad) * R;
    const x2 = cx + Math.cos(rad) * (R + 26);
    const y2 = cy + Math.sin(rad) * (R + 26);
    noz += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ln"/>
      <rect x="${x2 - 4}" y="${y2 - 4}" width="8" height="8" fill="#334155"/>
      <text x="${cx + Math.cos(rad) * (R + 42)}" y="${cy + Math.sin(rad) * (R + 42) + 4}" class="note" text-anchor="middle">${n.label}</text>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">PLAN - TANK AND ROOF ARRANGEMENT</text>
  <text x="40" y="66" class="dwgsub">${esc(d.tt.name)}  |  D = ${f2(D)} m  |  ${esc(roof.shape)}</text>
  <circle cx="${cx}" cy="${cy}" r="${R}" class="shellfill" stroke="#0f172a" stroke-width="2"/>
  <circle cx="${cx}" cy="${cy}" r="${R - 6}" fill="none" stroke="#475569" stroke-width="1"/>
  ${rafters}
  ${noz}
  <circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="#334155"/>
  <text x="${cx}" y="${cy + 26}" class="note" text-anchor="middle">Sump</text>
  <line x1="${cx - R - 20}" y1="${cy}" x2="${cx + R + 20}" y2="${cy}" stroke="#b45309" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>
  <line x1="${cx}" y1="${cy - R - 20}" x2="${cx}" y2="${cy + R + 20}" stroke="#b45309" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>
  ${dimH(cx - R, cx + R, cy + R + 96, 'D = ' + f2(D) + ' m')}
  ${tag(880, 180, ['PLAN DATA', `Shell dia: ${f2(geo.D)} m`, `Circumference: ${f1(geo.circumference)} m`,
    `Roof: ${roof.shape}`, `Roof plates: ${f0(roof.plateArea)} m2`, `Deck t: ${roof.deckT} mm`,
    `Nozzle count: ${d.appurts.find((a) => a.code === 'APP-03')?.qty || 0}`])}
  ${tag(880, 340, ['ORIENTATION', '0 deg = north / stair side', 'Nozzle angles from GA drawing',
    'Minimum spacing between nozzles: 3 x shell t', 'Check nozzle reinforcement per API 650 5.7'])}
  <text x="40" y="700" class="note">Plan view. Nozzle orientations are indicative; confirm against piping and instrumentation drawings before fabrication.</text>`;

  return sheet(d, 'PLAN - TANK & ROOF', `${roof.shape}`, body);
}

/* -------------------------------------------------------------- shell layout */
export function shellLayoutSVG(d) {
  const { geo, shell } = d;
  const devLen = Math.PI * geo.D;
  const H = geo.H;
  const k = Math.min(880 / devLen, 500 / H);
  const w = devLen * k;
  const h = H * k;
  const x0 = 70;
  const y0 = 600 - h;

  let g = '';
  // courses
  let y = y0;
  const tops = [];
  for (let i = shell.courses.length - 1; i >= 0; i--) {
    const c = shell.courses[i];
    const ch = c.height * k;
    g += `<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" class="ln"/>`;
    g += `<text x="${x0 - 8}" y="${y + ch / 2 + 4}" class="note" text-anchor="end">C${c.no} - ${c.t} mm</text>`;
    // vertical seams with stagger
    const segW = w / c.nPlates;
    const off = (i % 3) * (segW / 3);
    for (let p = 0; p < c.nPlates; p++) {
      const sx = x0 + off + p * segW;
      const xx = sx > x0 + w ? sx - w : sx;
      g += `<line x1="${xx}" y1="${y}" x2="${xx}" y2="${y + ch}" stroke="#0ea5e9" stroke-width="1.4"/>`;
      if (ch > 26) g += `<text x="${xx + 4}" y="${y + 14}" class="platetxt">${c.no}-${p + 1}</text>`;
    }
    y += ch;
  }
  g += `<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" class="ln"/>`;

  // labels + dim
  const body = `
  <text x="40" y="46" class="dwgtitle">SHELL PLATE LAYOUT - DEVELOPED ELEVATION</text>
  <text x="40" y="66" class="dwgsub">Developed length pi x D = ${f1(devLen)} m  |  ${geo.nCourses} courses  |  plate ${d.inp.plateLength} x ${d.inp.plateWidth} mm</text>
  <g>${g}</g>
  ${dimH(x0, x0 + w, y0 + h + 60, 'Developed circumference = ' + f1(devLen) + ' m')}
  ${dimV(y0, y0 + h, x0 + w + 60, 'Shell height ' + f2(H) + ' m')}
  <text x="${x0 + w + 76}" y="${y0 + 14}" class="note">Seams</text>
  <text x="${x0 + w + 76}" y="${y0 + 28}" class="note">- vertical (RT)</text>
  <text x="${x0 + 10}" y="${y0 - 12}" class="note">Course 1 is the bottom course; vertical joints staggered 1/3 plate length between adjacent courses.</text>
  ${tag(880, 470, ['PLATE SCHEDULE', `Plates per course: ${shell.courses.map((c) => c.nPlates).join(' / ')}`,
    `Plate width: ${d.inp.plateWidth} mm`, `Plate length: ${d.inp.plateLength} mm`,
    `Developed plate: ${f0(shell.courses[0].plateDevLength)} mm`, `Total shell plates: ${shell.courses.reduce((a, c) => a + c.nPlates, 0)}`])}
  <text x="40" y="700" class="note">Unrolled shell development. Weld symbols and NDT percentages are given in the weld plan (D-08).</text>`;

  return sheet(d, 'SHELL PLATE LAYOUT', `${geo.nCourses} courses, ${shell.courses.map((c) => c.t).join('/')} mm`, body);
}

/* ------------------------------------------------------------- bottom layout */
export function bottomLayoutSVG(d) {
  const { geo, bottom } = d;
  const D = geo.D;
  const k = Math.min(560, 940) / D;
  const cx = 420;
  const cy = 390;
  const R = (D / 2) * k;
  const rIn = (D / 2 - bottom.wAnn / 1000) * k;

  let grid = '';
  // plate rows across the circle
  const plateW = 1.8 * k;
  const plateL = 6 * k;
  for (let y = cy - R; y <= cy + R; y += plateW) {
    const dy = Math.abs(y - cy);
    const half = Math.sqrt(Math.max(R * R - dy * dy, 0));
    grid += `<line x1="${cx - half}" y1="${y}" x2="${cx + half}" y2="${y}" stroke="#94a3b8" stroke-width="1"/>`;
  }
  for (let x = cx - R; x <= cx + R; x += plateL) {
    const dx = Math.abs(x - cx);
    const half = Math.sqrt(Math.max(R * R - dx * dx, 0));
    grid += `<line x1="${x}" y1="${cy - half}" x2="${x}" y2="${cy + half}" stroke="#94a3b8" stroke-width="1"/>`;
  }
  // annular radial joints
  let ann = '';
  for (let i = 0; i < bottom.annularSegments; i++) {
    const a = (i / bottom.annularSegments) * Math.PI * 2;
    ann += `<line x1="${cx + Math.cos(a) * rIn}" y1="${cy + Math.sin(a) * rIn}" x2="${cx + Math.cos(a) * (R + 6)}" y2="${cy + Math.sin(a) * (R + 6)}" stroke="#b45309" stroke-width="1.4"/>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">BOTTOM PLATE LAYOUT &amp; ANNULAR ARRANGEMENT</text>
  <text x="40" y="66" class="dwgsub">Centre plates ${bottom.tBottom} mm  |  annular ${bottom.wAnn} mm x ${bottom.tAnn} mm  |  slope ${bottom.slopePct}% to sump</text>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="#eef2f7" stroke="#0f172a" stroke-width="2"/>
  <circle cx="${cx}" cy="${cy}" r="${rIn}" fill="none" stroke="#b45309" stroke-width="1.6"/>
  <clipPath id="botclip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>
  <g clip-path="url(#botclip)">${grid}</g>
  ${ann}
  <circle cx="${cx}" cy="${cy}" r="9" fill="#fff" stroke="#0f172a" stroke-width="1.6"/>
  <text x="${cx}" y="${cy + 26}" class="note" text-anchor="middle">Sump</text>
  ${dimH(cx - R, cx + R, cy + R + 70, 'D = ' + f2(D) + ' m')}
  ${tag(880, 150, ['BOTTOM DATA', `Bottom plates: ${bottom.tBottom} mm`, `Annular width: ${bottom.wAnn} mm`,
    `Annular t: ${bottom.tAnn} mm`, `Annular segments: ${bottom.annularSegments}`, `Slope: ${bottom.slopePct}%`,
    `Projection outside shell: 50 mm`])}
  ${tag(880, 330, ['LAYING SEQUENCE', '1. Centre plates from centre outwards', '2. Lap weld short-arc, vacuum test',
    '3. Annular ring + sketch plates', '4. Butt weld annular, PT at corners', '5. Mark shell radius & course lines'])}
  <text x="40" y="700" class="note">Bottom plates lap in one direction only; all lap welds vacuum-box tested before shell erection.</text>`;

  return sheet(d, 'BOTTOM & ANNULAR PLATE LAYOUT', `${bottom.tBottom} mm bottom, ${bottom.wAnn} mm annular`, body);
}

/* ---------------------------------------------------------------- roof layout */
export function roofLayoutSVG(d) {
  const { geo, roof } = d;
  const D = geo.D;
  const k = Math.min(560, 900) / D;
  const cx = 420;
  const cy = 390;
  const R = (D / 2) * k;
  const floating = roof.type === 'external-floating' || roof.type.startsWith('internal-floating');

  let g = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#f1f5f9" stroke="#0f172a" stroke-width="2"/>`;
  if (floating) {
    g += `<circle cx="${cx}" cy="${cy}" r="${R - 8}" fill="none" stroke="#0e7490" stroke-width="2" stroke-dasharray="6 4"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="${R * 0.62}" fill="none" stroke="#94a3b8" stroke-width="1.4"/>`;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g += `<line x1="${cx + Math.cos(a) * R * 0.62}" y1="${cy + Math.sin(a) * R * 0.62}" x2="${cx + Math.cos(a) * (R - 8)}" y2="${cy + Math.sin(a) * (R - 8)}" stroke="#94a3b8" stroke-width="1"/>`;
    }
    g += `<text x="${cx}" y="${cy + 4}" class="note" text-anchor="middle">Deck</text>`;
  } else {
    const n = Math.max(8, roof.rafters || 16);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g += `<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(a) * R}" y2="${cy + Math.sin(a) * R}" stroke="#94a3b8" stroke-width="1"/>`;
    }
    const rings = roof.slope ? Math.max(2, Math.ceil((D / 2) / 2)) : 3;
    for (let i = 1; i <= rings; i++) {
      g += `<circle cx="${cx}" cy="${cy}" r="${(R * i) / rings}" fill="none" stroke="#cbd5e1" stroke-width="1"/>`;
    }
    g += `<circle cx="${cx}" cy="${cy}" r="6" fill="none" stroke="#334155"/>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">ROOF PLATE LAYOUT${floating ? ' / FLOATING ROOF ARRANGEMENT' : ''}</text>
  <text x="40" y="66" class="dwgsub">${esc(roof.shape)}  |  plates ${roof.deckT} mm  |  area ${f0(roof.plateArea)} m2  |  slope ${roof.slope || 0} deg</text>
  ${g}
  ${dimH(cx - R, cx + R, cy + R + 70, 'D = ' + f2(D) + ' m')}
  ${tag(880, 170, ['ROOF DATA', `Type: ${roof.shape}`, `Plate t: ${roof.deckT} mm`, `Rise: ${f2(roof.rise)} m`,
    `Slope: ${f1(roof.slope)} deg`, `Structure: ${f0(roof.structureWeight)} kg`,
    `Columns: ${roof.columns || 0}`, `Rafters: ${roof.rafters || 0}`])}
  ${tag(880, 380, floating ? ['FLOATING ROOF', `Rim space: ${roof.rimSpace * 1000} mm`, `Seals: primary + secondary`,
    `Drains: ${roof.drains} x ${roof.drainSize}`, `Vents: ${roof.vents}`, `Legs: ${roof.legs || 'adjustable'}`]
    : ['ROOF PLATES', `Rings: ${d.layouts.roofSchedule.rings || '-'}`, `Plate length: ${d.layouts.roofSchedule.plateL} mm`,
      'Weld radial first, then rings', 'Leave shell closure last', 'Ponding test before handover'])}
  <text x="40" y="700" class="note">Roof plate layout. Plate numbers and weld details are given in the plate schedule and weld plan.</text>`;

  return sheet(d, floating ? 'ROOF / FLOATING ROOF LAYOUT' : 'ROOF PLATE LAYOUT', roof.shape, body);
}

/* ------------------------------------------------------------------ foundation */
export function foundationSVG(d) {
  const { geo, civil, bottom, shell, anchor, inp } = d;
  const D = geo.D;
  const half = D / 2;
  const ringW = civil.ringW;
  const ringH = civil.ringH;
  const k = Math.min(760 / (D + 10), 260 / (ringH + 2));
  const cx = 520;
  const yb = 470;                          // bottom plate level
  const Rw = ringW * k;
  const Rh = ringH * k;
  const Rhalf = half * k;

  const body = `
  <text x="40" y="46" class="dwgtitle">FOUNDATION - RINGWALL SECTION</text>
  <text x="40" y="66" class="dwgsub">Ringwall ${f2(ringW)} m wide x ${f2(ringH)} m deep  |  M30 concrete  |  bearing ${f1(civil.pressure)} kPa (allow ${f1(civil.bearing)})</text>

  <rect x="${cx - Rhalf - Rw}" y="${yb + 8}" width="${Rw * 2 + Rhalf * 2}" height="${Rh}" fill="#e7e5e4" stroke="#334155"/>
  <rect x="${cx - Rhalf - Rw}" y="${yb + 8}" width="${Rw * 2 + Rhalf * 2}" height="${Rh}" fill="url(#hatch)" opacity="0.35"/>
  <rect x="${cx - Rhalf - Rw - 22}" y="${yb + Rh + 8}" width="${(Rw * 2 + Rhalf * 2) + 44}" height="26" fill="#cbd5e1" stroke="#475569"/>
  <text x="${cx}" y="${yb + Rh + 26}" class="note" text-anchor="middle">PCC M10 - 100 mm</text>

  <rect x="${cx - Rhalf}" y="${yb}" width="${Rhalf * 2}" height="8" fill="#0f172a"/>
  <rect x="${cx - Rhalf}" y="${yb - 6}" width="${Rhalf * 2}" height="6" fill="#94a3b8"/>
  <text x="${cx + Rhalf * 0.35}" y="${yb + 24}" class="note">Bituminous sand 75 mm + sand 100 mm</text>

  <rect x="${cx - Rhalf}" y="${yb - 12}" width="12" height="12" fill="#334155"/>
  <rect x="${cx + Rhalf - 12}" y="${yb - 12}" width="12" height="12" fill="#334155"/>
  <line x1="${cx - Rhalf - 4}" y1="${yb - 30}" x2="${cx - Rhalf - 4}" y2="${yb}" stroke="#0f172a" stroke-width="3"/>
  <line x1="${cx + Rhalf + 4}" y1="${yb - 30}" x2="${cx + Rhalf + 4}" y2="${yb}" stroke="#0f172a" stroke-width="3"/>

  <!-- rebar -->
  ${[0.2, 0.5, 0.8].map((f) => `<line x1="${cx - Rhalf - Rw + 6}" y1="${yb + 8 + Rh * f}" x2="${cx - Rhalf + 2}" y2="${yb + 8 + Rh * f}" stroke="#b91c1c" stroke-width="1.6"/>`).join('')}
  ${[0.2, 0.5, 0.8].map((f) => `<line x1="${cx + Rhalf - 2}" y1="${yb + 8 + Rh * f}" x2="${cx + Rhalf + Rw - 6}" y2="${yb + 8 + Rh * f}" stroke="#b91c1c" stroke-width="1.6"/>`).join('')}

  <!-- anchor bolt -->
  <line x1="${cx - Rhalf - Rw / 2}" y1="${yb - 46}" x2="${cx - Rhalf - Rw / 2}" y2="${yb + Rh * 0.75}" stroke="#0f172a" stroke-width="3"/>
  <rect x="${cx - Rhalf - Rw / 2 - 7}" y="${yb - 50}" width="14" height="6" fill="#334155"/>
  <text x="${cx - Rhalf - Rw / 2 + 12}" y="${yb - 40}" class="note">${d.anchor.required ? anchor.n + ' x ' + anchor.dia : 'no anchor'}</text>

  <line x1="${cx - Rhalf - 220}" y1="${yb + Rh + 34}" x2="${cx + Rhalf + 220}" y2="${yb + Rh + 34}" stroke="#64748b" stroke-dasharray="10 4 2 4"/>
  <text x="${cx + Rhalf + 226}" y="${yb + Rh + 38}" class="note">FGL</text>

  ${dimH(cx - Rhalf - Rw, cx - Rhalf, yb + Rh + 62, 'w = ' + f2(ringW) + ' m')}
  ${dimV(yb, yb + Rh, cx + Rhalf + Rw + 34, 'd = ' + f2(ringH) + ' m')}
  ${dimH(cx - Rhalf, cx + Rhalf, yb - 70, 'D = ' + f2(D) + ' m')}

  ${tag(820, 120, ['FOUNDATION DATA', `Excavation: ${f0(civil.excavation)} m3`, `PCC M10: ${f1(civil.pccVolume)} m3`,
    `RCC M30 ringwall: ${f1(civil.ringVolume)} m3`, `Rebar Fe500: ${f0(civil.rebarKg)} kg`, `Formwork: ${f0(civil.formArea)} m2`,
    `Sand: ${f1(civil.sandVolume)} m3`, `Bitumen sand: ${f1(civil.bitumenVolume)} m3`])}
  ${tag(820, 310, ['BEARING CHECK', `Ring pressure: ${f1(civil.ringPressure)} kPa`, `Soil pressure: ${f1(civil.soilPressure)} kPa`,
    `Allowable: ${f1(civil.bearing)} kPa`, `Utilisation: ${Math.round(civil.util * 100)}%`,
    `Settlement points: ${civil.settlementPoints}`])}
  <text x="40" y="700" class="note">Ringwall per API 650 Appendix B: top of ringwall 150 mm above finished grade, 50 mm projection of annular plate outside the shell.</text>`;

  return sheet(d, 'FOUNDATION - RINGWALL SECTION', `${f2(ringW)} m wide, ${f2(ringH)} m deep`, body);
}

/* ------------------------------------------------------------------------ bund */
export function bundSVG(d) {
  const { bund, geo } = d;
  const side = bund.side;
  const k = Math.min(700, 420) / side;
  const cx = 470;
  const cy = 380;
  const s = side * k;
  const R = (geo.D / 2) * k;
  const wt = Math.max(6, bund.wallThk * k * 4);

  const body = `
  <text x="40" y="46" class="dwgtitle">DYKE / BUND WALL ARRANGEMENT</text>
  <text x="40" y="66" class="dwgsub">Capacity ${f0(bund.capacity)} m3 (110% of tank)  |  wall ${f2(bund.wallH)} m high  |  ${f0(bund.dikeLength)} m perimeter</text>
  <rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" fill="#f8fafc" stroke="#0f172a" stroke-width="${wt}"/>
  <rect x="${cx - s / 2 + wt}" y="${cy - s / 2 + wt}" width="${s - wt * 2}" height="${s - wt * 2}" fill="none" stroke="#0ea5e9" stroke-width="1.2" stroke-dasharray="6 4"/>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="#e2e8f0" stroke="#0f172a" stroke-width="2"/>
  <circle cx="${cx}" cy="${cy}" r="${R - 6}" fill="none" stroke="#475569"/>
  <text x="${cx}" y="${cy + 4}" class="note" text-anchor="middle">Tank ${f2(geo.D)} m</text>
  <rect x="${cx + s / 2 - 46}" y="${cy + s / 2 - 46}" width="28" height="28" fill="#fff" stroke="#0f172a"/>
  <text x="${cx + s / 2 - 32}" y="${cy + s / 2 + 34}" class="note" text-anchor="middle">Sump</text>
  <line x1="${cx - 24}" y1="${cy - s / 2}" x2="${cx + 24}" y2="${cy - s / 2}" stroke="#b45309" stroke-width="5"/>
  <text x="${cx + 30}" y="${cy - s / 2 + 4}" class="note">Access ramp</text>
  ${dimH(cx - s / 2, cx + s / 2, cy + s / 2 + 78, 'internal side = ' + f1(side) + ' m')}
  ${tag(860, 150, ['BUND DATA', `Wall height: ${f2(bund.wallH)} m`, `Wall thickness: ${bund.wallThk * 1000} mm`,
    `Wall volume: ${f1(bund.wallVolume)} m3`, `Lining area: ${f0(bund.liningArea)} m2`, `Fall: ${bund.slopePct}% to sump`,
    `Clearance to shell: ${f1(bund.clearance)} m`])}
  ${tag(860, 330, ['REQUIREMENTS', 'Capacity >= 110% largest tank', 'Wall <= 1.8 m (NFPA 30)',
    'Impervious lining, trapped drain', 'Normally-closed drainage valve', 'Two escape routes from bund'])}
  <text x="40" y="700" class="note">Bund arrangement. Confirm local statutory separation distances and fire water containment requirements.</text>`;

  return sheet(d, 'DYKE / BUND WALL ARRANGEMENT', `${f2(bund.wallH)} m high, ${f0(bund.capacity)} m3`, body);
}

/* ------------------------------------------------------------------------ foam */
export function foamSVG(d) {
  const { geo, fire, roof } = d;
  const k = Math.min(520, 860) / geo.D;
  const cx = 400;
  const cy = 380;
  const R = (geo.D / 2) * k;
  const n = Math.max(4, Math.min(12, fire.pourers));
  let pourers = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * (R + 12);
    const y = cy + Math.sin(a) * (R + 12);
    pourers += `<circle cx="${x}" cy="${y}" r="7" fill="#dc2626"/>
      <line x1="${x}" y1="${y}" x2="${cx + Math.cos(a) * (R - 10)}" y2="${cy + Math.sin(a) * (R - 10)}" stroke="#dc2626" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  }
  let monitors = '';
  for (let i = 0; i < Math.min(6, fire.monitors); i++) {
    const a = (i / Math.min(6, fire.monitors)) * Math.PI * 2 + 0.6;
    const x = cx + Math.cos(a) * (R + 50);
    const y = cy + Math.sin(a) * (R + 50);
    monitors += `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#0f172a"/>
      <text x="${x + 10}" y="${y + 4}" class="note">M</text>`;
  }
  const hyd = Math.min(8, fire.hydrants);
  let hydrants = '';
  for (let i = 0; i < hyd; i++) {
    const a = (i / hyd) * Math.PI * 2 + 0.2;
    const x = cx + Math.cos(a) * (R + 86);
    const y = cy + Math.sin(a) * (R + 86);
    hydrants += `<circle cx="${x}" cy="${y}" r="5" fill="#0284c7"/><text x="${x + 8}" y="${y + 4}" class="note">H</text>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">FIRE &amp; FOAM SYSTEM - SCHEMATIC PLAN</text>
  <text x="40" y="66" class="dwgsub">Solution ${f0(fire.foamSolution)} L/min  |  ${fire.monitors} monitors  |  ${f0(fire.waterStorage)} m3 storage</text>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="#fef2f2" stroke="#0f172a" stroke-width="2"/>
  <circle cx="${cx}" cy="${cy}" r="${R - 10}" fill="none" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5 4"/>
  <text x="${cx}" y="${cy - 4}" class="note" text-anchor="middle">${roof.type === 'external-floating' ? 'Rim seal foam dam' : 'Foam application point'}</text>
  <circle cx="${cx}" cy="${cy}" r="${R + 86}" fill="none" stroke="#0284c7" stroke-width="2" stroke-dasharray="10 5"/>
  <text x="${cx}" y="${cy + R + 108}" class="note" text-anchor="middle">Fire water ring main</text>
  ${pourers}${monitors}${hydrants}
  <rect x="${cx - R - 130}" y="${cy - R - 96}" width="86" height="52" fill="#fff" stroke="#0f172a"/>
  <text x="${cx - R - 87}" y="${cy - R - 72}" class="note" text-anchor="middle">Foam tank</text>
  <text x="${cx - R - 87}" y="${cy - R - 56}" class="note" text-anchor="middle">${f0(fire.foamStock)} L</text>
  <line x1="${cx - R - 44}" y1="${cy - R - 44}" x2="${cx - R + 10}" y2="${cy - R + 10}" stroke="#dc2626" stroke-width="2"/>
  ${tag(880, 140, ['FOAM DESIGN', `${fire.foamPct}% AFFF / AR`, `Solution: ${f0(fire.foamSolution)} L/min`,
    `Concentrate: ${f1(fire.foamConcentrate)} L/min`, `Stock: ${f0(fire.foamStock)} L`, `Duration: ${fire.foamDuration} min`])}
  ${tag(880, 300, ['WATER DESIGN', `Cooling: ${f0(fire.coolingWater)} L/min`, `Total demand: ${f0(fire.waterDemand)} L/min`,
    `Storage: ${f0(fire.waterStorage)} m3`, `Hydrants: ${fire.hydrants}`, `Ring main: ${f0(fire.pipeLength)} m`,
    `Deluge nozzles: ${fire.delugeNozzles}`])}
  ${tag(880, 470, ['BASIS', fire.foamBasis.slice(0, 52), fire.foamBasis.slice(52, 104), 'NFPA 11 / NFPA 30'])}
  <text x="40" y="700" class="note">Schematic only. Piping isometrics, hydraulic calculations and pump curves to be developed by the fire protection engineer.</text>`;

  return sheet(d, 'FIRE & FOAM SYSTEM', `${fire.foamPct}% AFFF, ${f0(fire.foamSolution)} L/min`, body);
}

/* -------------------------------------------------------------------------- CP */
export function cpSVG(d) {
  const { geo, cp, leak } = d;
  const D = geo.D;
  const k = Math.min(720 / (D + 14), 300 / (geo.H + 3));
  const cx = 440;
  const yb = 500;
  const half = (D / 2) * k;
  const H = geo.H * k;

  let anodes = '';
  for (let i = 0; i < Math.min(10, cp.internalAnodes); i++) {
    const x = cx - half + 40 + (i * (half * 2 - 80)) / Math.max(1, Math.min(10, cp.internalAnodes) - 1);
    anodes += `<line x1="${x}" y1="${yb - 10}" x2="${x}" y2="${yb - 40}" stroke="#7c3aed" stroke-width="3"/>
      <circle cx="${x}" cy="${yb - 44}" r="4" fill="#7c3aed"/>`;
  }
  let wells = '';
  for (let i = 0; i < leak.wells; i++) {
    const x = cx - half - 60 - i * 42;
    wells += `<line x1="${x}" y1="${yb + 10}" x2="${x}" y2="${yb + 90}" stroke="#0e7490" stroke-width="3"/>
      <text x="${x}" y="${yb + 104}" class="note" text-anchor="middle">W${i + 1}</text>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">CATHODIC PROTECTION &amp; LEAK DETECTION - SCHEMATIC</text>
  <text x="40" y="66" class="dwgsub">${cp.internalAnodes} internal + ${cp.externalAnodes} external anodes  |  rectifier ${cp.rectifierA} A / ${cp.rectifierV} V  |  ${leak.sensors} leak sensors</text>

  <rect x="${cx - half}" y="${yb - H}" width="${half * 2}" height="${H}" fill="#f1f5f9" stroke="#0f172a" stroke-width="2"/>
  <line x1="${cx - half}" y1="${yb}" x2="${cx + half}" y2="${yb}" stroke="#0f172a" stroke-width="4"/>
  <line x1="${cx - half - 40}" y1="${yb + 10}" x2="${cx + half + 40}" y2="${yb + 10}" stroke="#64748b" stroke-dasharray="8 4"/>
  ${anodes}
  ${wells}
  <rect x="${cx + half + 40}" y="${yb - H * 0.75}" width="96" height="60" fill="#fff" stroke="#0f172a" stroke-width="2"/>
  <text x="${cx + half + 88}" y="${yb - H * 0.75 + 22}" class="note" text-anchor="middle">Rectifier</text>
  <text x="${cx + half + 88}" y="${yb - H * 0.75 + 38}" class="note" text-anchor="middle">${cp.rectifierA} A / ${cp.rectifierV} V</text>
  <line x1="${cx + half + 40}" y1="${yb - H * 0.55}" x2="${cx + half + 6}" y2="${yb - H * 0.4}" stroke="#7c3aed" stroke-width="2"/>
  <circle cx="${cx - half - 20}" cy="${yb + 10}" r="5" fill="#0f172a"/>
  <text x="${cx - half - 20}" y="${yb + 34}" class="note" text-anchor="middle">Test point</text>

  ${tag(820, 150, ['CP DESIGN', `Internal current: ${f2(cp.iInt)} A`, `External current: ${f2(cp.iExt)} A`,
    `Anodes: ${cp.internalAnodes} int / ${cp.externalAnodes} ext`, `Anode life: ${cp.anodeLife} yr`,
    `Groundbed R: ${cp.groundbedR} ohm`, `Criterion: -850 mV CSE`])}
  ${tag(820, 320, ['LEAK DETECTION', `Mode: ${leak.mode}`, `Sensors: ${leak.sensors}`, `Wells: ${leak.wells} x ${leak.wellDepth} m`,
    `ATG: ${leak.atg}`, `High-high switch: ${leak.overfillSwitch}`, `Sensitivity: ${leak.sensitivity.slice(0, 40)}`])}
  <text x="40" y="700" class="note">Schematic. Anode placement, cable routing and rectifier location to be confirmed on site by the CP specialist.</text>`;

  return sheet(d, 'CATHODIC PROTECTION & LEAK DETECTION', `${cp.internalAnodes + cp.externalAnodes} anodes`, body);
}

/* ------------------------------------------------------------------- weld map */
export function weldMapSVG(d) {
  const { geo, weld } = d;
  const devLen = Math.PI * geo.D;
  const H = geo.H;
  const k = Math.min(860 / devLen, 470 / H);
  const w = devLen * k;
  const h = H * k;
  const x0 = 80;
  const y0 = 560 - h;

  let g = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.6"/>`;
  const nC = d.shell.courses.length;
  for (let i = 0; i < nC; i++) {
    const yy = y0 + (h * (i + 1)) / nC;
    if (i < nC - 1) g += `<line x1="${x0}" y1="${yy}" x2="${x0 + w}" y2="${yy}" stroke="#dc2626" stroke-width="2"/>`;
  }
  const plates = d.shell.courses[0].nPlates;
  for (let i = 0; i <= plates; i++) {
    const xx = x0 + (w * i) / plates;
    g += `<line x1="${xx}" y1="${y0}" x2="${xx}" y2="${y0 + h}" stroke="#0ea5e9" stroke-width="2"/>`;
  }
  // corner weld & annular
  g += `<line x1="${x0}" y1="${y0 + h}" x2="${x0 + w}" y2="${y0 + h}" stroke="#16a34a" stroke-width="3"/>`;

  const body = `
  <text x="40" y="46" class="dwgtitle">WELD JOINT MAP - SHELL DEVELOPMENT</text>
  <text x="40" y="66" class="dwgsub">Total ${f0(weld.totalLength)} m of weld  |  consumables ${f0(weld.consumablesKg)} kg  |  ${f0(weld.totalMH)} man-hours</text>
  ${g}
  <rect x="820" y="120" width="14" height="3" fill="#0ea5e9"/><text x="842" y="126" class="note">Vertical butt - ${weld.rtPct}% RT</text>
  <rect x="820" y="140" width="14" height="3" fill="#dc2626"/><text x="842" y="146" class="note">Horizontal butt - 5% RT</text>
  <rect x="820" y="160" width="14" height="3" fill="#16a34a"/><text x="842" y="166" class="note">Shell-to-bottom fillet - 100% PT</text>
  ${tag(820, 200, ['JOINT TOTALS', `Vertical: ${f0(weld.vertLength)} m`, `Horizontal: ${f0(weld.horizLength)} m`,
    `Bottom: ${f0(weld.bottomLength)} m`, `Roof: ${f0(weld.roofLength)} m`, `RT: ${f1(weld.rtLength)} m (${weld.rtFilms} films)`,
    `UT: ${f1(weld.utLength)} m`, `PT/MT: ${f1(weld.ptLength)} m`, `Vacuum: ${f1(weld.vacuumLength)} m`])}
  ${tag(820, 400, ['PROCESSES', 'SMAW E7018 - root', 'FCAW E71T-1 - fill/cap', 'SAW - long seams',
    `Preheat: ${weld.preheat ? '100 C required' : 'not required'}`, `Welders: ${weld.welders}`])}
  ${dimH(x0, x0 + w, y0 + h + 52, 'Developed circumference ' + f1(devLen) + ' m')}
  ${dimV(y0, y0 + h, x0 + w + 54, f2(H) + ' m')}
  <text x="40" y="700" class="note">Joint numbering is indicative; each seam is stamped with the welder ID and recorded in the weld register.</text>`;

  return sheet(d, 'WELD JOINT MAP', `${f0(weld.totalLength)} m total weld`, body);
}

/* ---------------------------------------------------------------------- gantt */
export function ganttSVG(d) {
  const { schedule } = d;
  const rows = schedule.tasks;
  const labelW = 250;
  const left = 62;
  const chartW = 1200 - labelW - left - 60;
  const rowH = 22;
  const top = 96;
  const h = top + rows.length * rowH + 60;
  const total = schedule.projectDur;
  const x = (day) => left + labelW + (day / total) * chartW;

  let grid = '';
  const step = total > 300 ? 30 : total > 120 ? 14 : 7;
  for (let day = 0; day <= total; day += step) {
    grid += `<line x1="${x(day)}" y1="${top - 12}" x2="${x(day)}" y2="${top + rows.length * rowH}" stroke="#e2e8f0"/>
      <text x="${x(day)}" y="${top - 18}" class="note" text-anchor="middle">${day}d</text>`;
  }
  let bars = '';
  rows.forEach((t, i) => {
    const y = top + i * rowH;
    const bx = x(t.ES);
    const bw = Math.max(2, x(t.EF) - bx);
    bars += `<text x="${left + labelW - 8}" y="${y + 14}" class="ganttlabel" text-anchor="end">${esc(t.id + ' ' + t.name.slice(0, 46))}</text>
      <rect x="${bx}" y="${y + 4}" width="${bw}" height="${rowH - 9}" fill="${t.critical ? '#dc2626' : t.milestone ? '#7c3aed' : '#0e7490'}" rx="2"/>
      <text x="${bx + bw + 5}" y="${y + 14}" class="note">${t.dur}d</text>`;
    if (t.milestone) bars += `<polygon points="${bx + bw},${y + 3} ${bx + bw + 8},${y + (rowH - 9) / 2 + 4} ${bx + bw},${y + rowH - 6}" fill="#7c3aed"/>`;
  });

  let months = `<text x="${left}" y="${top - 34}" class="note">Project duration: ${schedule.projectDur} working days (${schedule.projectWeeks} weeks), ${fmtDate(schedule.start)} to ${fmtDate(schedule.end)}</text>`;
  months += `<text x="${left + 430}" y="${top - 34}" class="note">Critical path (red): ${schedule.critical.length} activities</text>`;

  const body = `
  <text x="40" y="46" class="dwgtitle">CONSTRUCTION SCHEDULE - GANTT &amp; CRITICAL PATH</text>
  <text x="40" y="66" class="dwgsub">${esc(d.tt.short)} ${f2(d.geo.D)} x ${f2(d.geo.H)} m  |  ${f0(d.quantities.totalSteel)} t steel  |  peak manpower ${schedule.peakManpower}</text>
  ${months}${grid}${bars}
  <g class="tb"><rect x="60" y="${h - 52}" width="1080" height="26" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="70" y="${h - 34}" class="note">Bar = scheduled duration. Red = zero float (critical). Purple = milestone. Sundays excluded; weather and monsoon allowance not included.</text></g>`;
  return sheet(d, 'CONSTRUCTION SCHEDULE', `${schedule.projectDur} working days`, body, 1200, h + 40);
}

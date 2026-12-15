// Engineering drawings as self-contained SVG (no external libraries).
import { r2 } from '../engine/core.js';
import { attachmentLayout, roofY } from './attachments.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(iso) {
  if (!iso) return '-';
  const [y, m, dd] = iso.split('-');
  return `${dd}-${MONTHS[Number(m) - 1] || m}-${y}`;
}

const f0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const f1 = (n) => (Number(n) || 0).toFixed(1);
const f2 = (n) => (Number(n) || 0).toFixed(2);

function titleBlock(d, title, sub, h) {
  const { inp } = d;
  const y0 = h - 146;
  const y1 = y0 + 36;
  const y2 = y0 + 72;
  return `
  <g class="tb">
    <rect x="820" y="${y0}" width="366" height="126" fill="#fff"/>
    <line x1="820" y1="${y0}" x2="1186" y2="${y0}"/>
    <line x1="820" y1="${y1}" x2="1186" y2="${y1}"/>
    <line x1="820" y1="${y2}" x2="1186" y2="${y2}"/>
    <line x1="1050" y1="${y2}" x2="1050" y2="${y0 + 126}"/>
    <text x="830" y="${y0 + 21}" class="tbproj">${esc(inp.projectName || 'Tank Package')}</text>
    <text x="830" y="${y1 + 20}" class="tbtitle">${esc(title)}</text>
    <text x="830" y="${y2 + 20}" class="tbsmall">${esc(sub || '')}</text>
    <text x="830" y="${y2 + 44}" class="tbsmall">Dwg: ${esc(inp.docNo || '')}  Rev ${esc(inp.rev || '0')}</text>
    <text x="1060" y="${y2 + 20}" class="tbsmall">Date: ${fmtDate(inp.startDate)}</text>
    <text x="1060" y="${y2 + 44}" class="tbsmall">NTS | mm</text>
    ${d.shell && d.shell.release && d.shell.release.held
      ? `<text x="1180" y="${y1 + 20}" text-anchor="end" font-size="12" font-weight="700" fill="#b91c1c">NOT FOR CONSTRUCTION</text>`
      : ''}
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
  ${titleBlock(d, title, sub, h)}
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
  const k = Math.min(660 / (D + 6), 450 / (H + rise + 6));
  const cx = 460;
  const yb = 575;                              // tank bottom (base) line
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
    if (roof.doubleDeck) {
      const rimPx = Math.max(10, (roof.rimDepth || 1.2) * k);
      const topDeckY = deckY - rimPx;
      deck = `<line x1="${cx - halfW + 4}" y1="${deckY}" x2="${cx + halfW - 4}" y2="${deckY}" stroke="#0e7490" stroke-width="3"/>
        <line x1="${cx - halfW + 4}" y1="${topDeckY}" x2="${cx + halfW - 4}" y2="${topDeckY}" stroke="#0e7490" stroke-width="5"/>
        <line x1="${cx - halfW + 4}" y1="${topDeckY}" x2="${cx - halfW + 4}" y2="${deckY}" stroke="#0e7490" stroke-width="2"/>
        <line x1="${cx + halfW - 4}" y1="${topDeckY}" x2="${cx + halfW - 4}" y2="${deckY}" stroke="#0e7490" stroke-width="2"/>
        <text x="${cx - halfW + 12}" y="${topDeckY - 8}" class="note halo">Double-deck floating roof @ ${f1(geo.liquidLevel)} m (rim ${f1(roof.rimDepth)} m, ${roof.compartments} compartments)</text>`;
    } else {
      deck = `<line x1="${cx - halfW + 4}" y1="${deckY}" x2="${cx + halfW - 4}" y2="${deckY}" stroke="#0e7490" stroke-width="4"/>
        <text x="${cx - halfW + 12}" y="${deckY + 14}" class="note halo">Floating roof deck @ ${f1(geo.liquidLevel)} m</text>`;
    }
    if (roof.type === 'external-floating') {
      deck += `<line x1="${cx - halfW}" y1="${topY}" x2="${cx + halfW}" y2="${topY}" class="ln" stroke-dasharray="6 4"/>
        <text x="${cx}" y="${topY - 8}" class="note" text-anchor="middle">Open top - rim + top wind girder</text>`;
    }
  }

  // Intermediate wind girders, at their real elevations on the shell.
  let girderMarks = '';
  const gd = d.girder;
  if (gd && gd.openTop && gd.intermediate && gd.intermediate.n) {
    for (const r of gd.intermediate.rings) {
      const gy = yb - r.elevation * k;
      girderMarks += `<line x1="${cx - halfW - 6}" y1="${gy}" x2="${cx + halfW + 6}" y2="${gy}" stroke="#b45309" stroke-width="3"/>`
        + `<text x="${cx + halfW + 10}" y="${gy + 4}" class="note">WG${r.no} EL +${f2(r.elevation)} (${esc(r.section.name)})</text>`;
    }
  }

  // attachments placed from the register, scaled to the drawing
  const layout = attachmentLayout(d);
  const shellItems = layout.filter((it) => it.side === 'shell');
  const roofItems = layout.filter((it) => ['roof', 'deck', 'rim'].includes(it.side) && !['rolling', 'walkway'].includes(it.kind));
  const access = layout.filter((it) => it.side === 'access' || it.kind === 'rolling');
  const pipes = layout.filter((it) => it.side === 'pipe');

  let noz = '';
  for (const it of shellItems) {
    const ny = yb - it.elev * k;
    const nx = cx + Math.cos(it.angle) * halfW;
    const dir = Math.cos(it.angle) >= 0 ? 1 : -1;
    const hh = Math.max(3, it.dia * k);
    const ww = Math.max(7, Math.min(30, it.dia * k * 2.6));
    const far = Math.cos(it.angle) < -0.05;
    const fill = far ? '#9aa8ba' : '#334155';
    const x0 = dir > 0 ? nx : nx - ww;
    noz += `<rect x="${x0}" y="${ny - hh / 2}" width="${ww}" height="${hh}" fill="${fill}"${far ? ' stroke="#64748b" stroke-dasharray="3 2"' : ''}/>`;
    noz += `<rect x="${dir > 0 ? nx + ww - 2 : nx - ww}" y="${ny - hh * 0.8}" width="3" height="${hh * 1.6}" fill="${far ? '#94a3b8' : '#0f172a'}"/>`;
    if (it.kind === 'manway') noz += `<circle cx="${nx}" cy="${ny}" r="${Math.max(4, hh * 0.8)}" fill="none" stroke="${far ? '#94a3b8' : '#0f172a'}" stroke-width="1.2"${far ? ' stroke-dasharray="3 2"' : ''}/>`;
    if (it.kind === 'door') noz += `<rect x="${nx - 3}" y="${ny - hh * 1.2}" width="6" height="${hh * 2.4}" fill="none" stroke="#0f172a"/>`;
    if (!far) {
      const txt = `${it.code}${it.sizeIn ? ' ' + it.sizeIn + '"' : ''}`;
      noz += `<text x="${nx + dir * 9}" y="${ny - hh * 0.9}" class="note halo" text-anchor="${dir > 0 ? 'start' : 'end'}">${txt}</text>`;
    }
  }

  let roofAtt = '';
  for (const it of roofItems) {
    const rx = cx + Math.cos(it.angle) * it.r * k;
    const ry = it.side === 'deck' ? yb - it.elev * k : it.side === 'rim' ? topY : yb - roofY(d, it.r) * k;
    if (it.kind === 'walkway') continue;
    const hh = Math.max(6, (it.kind === 'vent' || it.kind === 'manway' ? 0.9 : 0.45) * k);
    roofAtt += `<rect x="${rx - 3}" y="${ry - hh}" width="6" height="${hh}" fill="#334155"/>`;
    if (it.kind === 'manway' || it.kind === 'vent' || it.kind === 'hatch') {
      roofAtt += `<text x="${rx + 5}" y="${ry - hh - 2}" class="note halo">${it.code}</text>`;
    }
  }

  let pipeSvg = '';
  const drainCount = pipes.filter((it) => it.kind === 'downpipe').length;
  if (drainCount) {
    const px = cx + halfW + 34;
    const top = yb - (roof.type.includes('floating') ? geo.liquidLevel : geo.H) * k;
    pipeSvg += `<line x1="${px}" y1="${top}" x2="${px}" y2="${groundY}" stroke="#64748b" stroke-width="2.5"/>
      <line x1="${px}" y1="${groundY}" x2="${px + 16}" y2="${groundY}" stroke="#64748b" stroke-width="2.5"/>
      <text x="${px + 3}" y="${top - 4}" class="note halo">${drainCount} x drain pipes</text>`;
  }
  if (pipes.some((it) => it.kind === 'overflow')) {
    const px = cx + halfW + 62;
    const top = yb - Math.max(0.5, geo.liquidLevel * 0.9) * k;
    pipeSvg += `<line x1="${px}" y1="${top}" x2="${px}" y2="${groundY}" stroke="#64748b" stroke-width="3"/>
      <line x1="${px}" y1="${groundY}" x2="${px + 16}" y2="${groundY}" stroke="#64748b" stroke-width="3"/>
      <text x="${px + 3}" y="${top - 4}" class="note halo">APP-48 overflow</text>`;
  }
  if (pipes.some((it) => it.kind === 'sumpdrain')) {
    pipeSvg += `<line x1="${cx}" y1="${yb - 0.12 * k}" x2="${cx - halfW}" y2="${yb - 0.12 * k}" class="ln2" stroke-width="2" stroke="#64748b"/>`;
  }

  // access: stairway, caged shell ladder and rolling roof ladder
  const stairIt = access.find((it) => it.kind === 'stair');
  const ladderIt = access.find((it) => it.kind === 'ladder');
  const rollIt = access.find((it) => it.kind === 'rolling');
  let stair = '';
  if (stairIt) {
    const stairX = cx - halfW - 96;
    stair += `<line x1="${stairX}" y1="${yb}" x2="${stairX}" y2="${topY}" class="ln2"/>`;
    stair += `<line x1="${cx - halfW - 16}" y1="${topY - 10}" x2="${cx - halfW}" y2="${topY}" class="ln2"/>`;
    for (let i = 0; i < 18; i++) {
      const yy = yb - ((yb - topY) * i) / 17;
      stair += `<line x1="${stairX}" y1="${yy}" x2="${stairX + 14}" y2="${yy}" class="ln2"/>`;
    }
    stair += `<text x="${stairX - 6}" y="${topY - 8}" class="note halo" text-anchor="end">APP-41 stair</text>`;
  }
  if (ladderIt) {
    const lx = cx + halfW + 18;
    stair += `<line x1="${lx}" y1="${yb}" x2="${lx}" y2="${topY}" class="ln2"/>
      <line x1="${lx + 12}" y1="${yb}" x2="${lx + 12}" y2="${topY}" class="ln2"/>`;
    for (let i = 0; i < 20; i++) {
      const yy = yb - ((yb - topY) * i) / 19;
      stair += `<line x1="${lx}" y1="${yy}" x2="${lx + 12}" y2="${yy}" class="ln2"/>`;
    }
    stair += `<text x="${lx + 16}" y="${topY - 8}" class="note halo">APP-42 ladder</text>`;
  }
  if (rollIt) {
    const deckY = yb - geo.liquidLevel * k;
    const rx0 = cx - halfW - 14;
    const rx1 = cx - halfW + 6;
    stair += `<line x1="${rx0}" y1="${yb}" x2="${rx1}" y2="${deckY}" stroke="#b45309" stroke-width="2"/>`;
    stair += `<line x1="${rx0 + 12}" y1="${yb}" x2="${rx1 + 12}" y2="${deckY}" stroke="#b45309" stroke-width="2"/>`;
    for (let i = 1; i < 14; i++) {
      const f = i / 14;
      const xx = rx0 + (rx1 - rx0) * f, yy = yb - (yb - deckY) * f;
      stair += `<line x1="${xx - 5}" y1="${yy}" x2="${xx + 7}" y2="${yy}" stroke="#b45309" stroke-width="1.2"/>`;
    }
    stair += `<text x="${rx0 - 4}" y="${deckY + 4}" class="note halo" text-anchor="end">APP-37 rolling ladder</text>`;
  }
  const riseNote = rise ? `<line x1="${cx}" y1="${topY - rise * k}" x2="${cx + 44}" y2="${topY - rise * k - 20}" class="ln2"/>
    <text x="${cx + 48}" y="${topY - rise * k - 22}" class="note halo">roof rise ${f1(rise)} m</text>` : '';

  const body = `
  <text x="40" y="46" class="dwgtitle">GENERAL ARRANGEMENT - ELEVATION</text>
  <text x="40" y="66" class="dwgsub">${esc(tt.name)}  |  ${esc(d.fluid.name)}  |  ${f0(geo.capacity)} m3 gross / ${f0(geo.working)} m3 working</text>

  <rect x="${cx - halfW}" y="${groundY}" width="${halfW * 2}" height="${civil.ringH * k}" fill="url(#hatch)" stroke="#334155"/>
  <rect x="${cx - halfW}" y="${groundY}" width="${rw}" height="${civil.ringH * k}" fill="#cbd5e1" stroke="#334155"/>
  <rect x="${cx + halfW - rw}" y="${groundY}" width="${rw}" height="${civil.ringH * k}" fill="#cbd5e1" stroke="#334155"/>
  <rect x="${cx - halfW}" y="${topY}" width="${halfW * 2}" height="${H * k}" class="shellfill"/>
  <line x1="${cx - halfW}" y1="${yb}" x2="${cx + halfW}" y2="${yb}" class="ln"/>
  <line x1="${cx - halfW}" y1="${topY}" x2="${cx - halfW}" y2="${yb}" class="ln"/>
  <line x1="${cx + halfW}" y1="${topY}" x2="${cx + halfW}" y2="${yb}" class="ln"/>
  ${courseLines}
  ${roofPath}
  ${deck}
  ${girderMarks}
  ${noz}
  ${roofAtt}
  ${pipeSvg}
  ${stair}

  <line x1="${cx - halfW - 116}" y1="${groundY}" x2="${cx + halfW + 64}" y2="${groundY}" class="ground"/>
  <text x="${cx + halfW + 10}" y="${groundY + 14}" class="note">FGL</text>
  ${riseNote}

  ${dimH(cx - halfW, cx + halfW, groundY + 96, 'D = ' + f2(D) + ' m')}
  ${dimV(topY, yb, cx - halfW - 46, 'H = ' + f2(H) + ' m')}
  ${tag(820, 200, [
    'DESIGN DATA',
    `Type: ${tt.short}`,
    `D x H: ${f2(D)} x ${f2(H)} m`,
    `Courses: ${geo.nCourses} x ${inp.plateWidth} mm`,
    `Shell t: ${shell.courses.map((c) => c.t).join(' / ')} mm`,
    `Roof: ${roof.shape}`,
    d.bottom.annular ? `Bottom: ${d.bottom.tBottom} mm + annular ${d.bottom.tAnn} mm` : `Bottom: ${d.bottom.tBottom} mm, sketch plates (no annular ring)`,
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
  const k = 440 / D;                 // fixed 220 px plan radius, NTS
  const cx = 430;
  const cy = 400;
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

  const nozList = d.appurts.filter((a) => a.group === 'Nozzles & connections');
  const layout = attachmentLayout(d);
  const shellItems = layout.filter((it) => it.side === 'shell');
  const roofItems = layout.filter((it) => ['roof', 'deck', 'rim'].includes(it.side) && !['rolling', 'walkway'].includes(it.kind));
  const access = layout.filter((it) => it.side === 'access' || it.kind === 'rolling');

  let noz = '';
  shellItems.forEach((it, idx) => {
    const px = cx + Math.cos(it.angle) * R;
    const py = cy + Math.sin(it.angle) * R;
    const x2 = cx + Math.cos(it.angle) * (R + 26);
    const y2 = cy + Math.sin(it.angle) * (R + 26);
    const rad = Math.max(2, (it.dia / 2) * k);
    const fl = Math.max(4, rad * 1.6);
    noz += `<line x1="${px}" y1="${py}" x2="${x2}" y2="${y2}" class="ln"/>
      <circle cx="${px}" cy="${py}" r="${rad}" fill="#334155"/>
      <circle cx="${x2}" cy="${y2}" r="${fl}" fill="#475569" stroke="#0f172a" stroke-width="0.8"/>`;
    if (it.kind === 'manway' || it.kind === 'door') {
      noz += `<circle cx="${px}" cy="${py}" r="${rad * 1.35}" fill="none" stroke="#0f172a" stroke-width="1.2"/>`;
    }
    const lr = R + 44 + (idx % 3) * 15;
    const lx = cx + Math.cos(it.angle) * lr;
    const ly = cy + Math.sin(it.angle) * lr + 4;
    noz += `<text x="${lx}" y="${ly}" class="note" text-anchor="middle">${it.code}${it.sizeIn ? ' ' + it.sizeIn + '"' : ''}</text>`;
  });

  for (const it of roofItems) {
    const px = cx + Math.cos(it.angle) * it.r * k;
    const py = cy + Math.sin(it.angle) * it.r * k;
    if (it.kind === 'foamdam') {
      noz += `<circle cx="${cx}" cy="${cy}" r="${it.r * k}" fill="none" stroke="#b45309" stroke-width="2" stroke-dasharray="4 3"/>`;
      continue;
    }
    if (it.kind === 'walkway') continue;
    const rr = Math.max(2, (it.dia / 2) * k);
    noz += `<circle cx="${px}" cy="${py}" r="${rr}" fill="#475569" stroke="#0f172a" stroke-width="0.6"/>`;
    if (it.kind === 'manway' || it.kind === 'vent' || it.kind === 'hatch') {
      noz += `<text x="${px + 6}" y="${py - 6}" class="note halo">${it.code}</text>`;
    }
  }

  for (const it of access) {
    if (it.kind === 'stair') {
      const sx = cx + Math.cos(it.angle) * (R + 34), sy = cy + Math.sin(it.angle) * (R + 34);
      noz += `<rect x="${sx - 10}" y="${sy - 8}" width="20" height="16" fill="none" stroke="#334155"/>
        <text x="${sx}" y="${sy + 24}" class="note halo" text-anchor="middle">APP-41 stair</text>`;
    }
    if (it.kind === 'ladder') {
      const lx = cx + Math.cos(it.angle) * (R + 16), ly = cy + Math.sin(it.angle) * (R + 16);
      noz += `<line x1="${cx + Math.cos(it.angle) * (R + 6)}" y1="${cy + Math.sin(it.angle) * (R + 6)}" x2="${lx}" y2="${ly}" stroke="#334155" stroke-width="2"/>
        <text x="${lx + 6}" y="${ly + 4}" class="note halo">APP-42</text>`;
    }
    if (it.kind === 'rolling') {
      const lx = cx + Math.cos(it.angle) * (it.r * k), ly = cy + Math.sin(it.angle) * (it.r * k);
      noz += `<rect x="${lx - 6}" y="${ly - 6}" width="12" height="12" fill="#b45309"/>
        <text x="${lx + 9}" y="${ly + 4}" class="note halo">APP-37</text>`;
    }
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
  ${dimH(cx - R, cx + R, cy + R + 72, 'D = ' + f2(D) + ' m')}
  ${tag(880, 180, ['PLAN DATA', `Shell dia: ${f2(geo.D)} m`, `Circumference: ${f1(geo.circumference)} m`,
    `Roof: ${roof.shape}`, `Roof plates: ${f0(roof.plateArea)} m2`, `Deck t: ${roof.deckT} mm`,
    `Nozzle count: ${nozList.reduce((x, a) => x + a.qty, 0)}`])}
  ${tag(880, 340, ['ORIENTATION', '0 deg = north / stair side', 'Nozzle angles from GA drawing',
    'Minimum spacing between nozzles: 3 x shell t',
    d.openings && d.openings.rows.length
      ? `Reinforcement: API 650 5.7.2 area check, ${d.openings.checked} openings, ${d.openings.pads} pad(s); see nozzle schedule`
      : 'Reinforcement not calculated in this issue'])}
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
    `Developed plate: ${f0(shell.courses[0].plateDevLength * 1000)} mm`, `Total shell plates: ${shell.courses.reduce((a, c) => a + c.nPlates, 0)}`])}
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
  for (let i = 0; bottom.annular && i < bottom.annularSegments; i++) {
    const a = (i / bottom.annularSegments) * Math.PI * 2;
    ann += `<line x1="${cx + Math.cos(a) * rIn}" y1="${cy + Math.sin(a) * rIn}" x2="${cx + Math.cos(a) * (R + 6)}" y2="${cy + Math.sin(a) * (R + 6)}" stroke="#b45309" stroke-width="1.4"/>`;
  }

  const body = `
  <text x="40" y="46" class="dwgtitle">BOTTOM PLATE LAYOUT${bottom.annular ? ' &amp; ANNULAR ARRANGEMENT' : ' (SKETCH PLATES, NO ANNULAR RING)'}</text>
  <text x="40" y="66" class="dwgsub">Centre plates ${bottom.tBottom} mm  |  ${bottom.annular ? `annular ${bottom.wAnn} mm x ${bottom.tAnn} mm` : `${bottom.sketchPlates} sketch plates at shell junction`}  |  slope ${bottom.slopePct}% to sump</text>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="#eef2f7" stroke="#0f172a" stroke-width="2"/>
  ${bottom.annular ? `<circle cx="${cx}" cy="${cy}" r="${rIn}" fill="none" stroke="#b45309" stroke-width="1.6"/>` : ''}
  <clipPath id="botclip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>
  <g clip-path="url(#botclip)">${grid}</g>
  ${ann}
  <circle cx="${cx}" cy="${cy}" r="9" fill="#fff" stroke="#0f172a" stroke-width="1.6"/>
  <text x="${cx}" y="${cy + 26}" class="note" text-anchor="middle">Sump</text>
  ${dimH(cx - R, cx + R, cy + R + 70, 'D = ' + f2(D) + ' m')}
  ${tag(880, 150, ['BOTTOM DATA', `Bottom plates: ${bottom.tBottom} mm`, bottom.annular ? `Annular width: ${bottom.wAnn} mm` : 'No annular ring - sketch plates',
    bottom.annular ? `Annular t: ${bottom.tAnn} mm` : `Sketch plates: ${bottom.sketchPlates}`, bottom.annular ? `Annular segments: ${bottom.annularSegments}` : 'Shell junction: lap + sketch plate', `Slope: ${bottom.slopePct}%`,
    bottom.annular ? 'Projection outside shell: 50 mm' : 'Sketch plates dressed flush under shell'])}
  ${tag(880, 330, ['LAYING SEQUENCE', '1. Centre plates from centre outwards', '2. Lap weld short-arc, vacuum test',
    bottom.annular ? '3. Annular ring + sketch plates' : `3. Sketch plates at shell line (${bottom.sketchPlates})`,
    bottom.annular ? '4. Butt weld annular, PT at corners' : '4. Butt weld sketch plates, PT at corners', '5. Mark shell radius & course lines'])}
  <text x="40" y="700" class="note">Bottom plates lap in one direction only; all lap welds vacuum-box tested before shell erection.</text>`;

  return sheet(d, bottom.annular ? 'BOTTOM & ANNULAR PLATE LAYOUT' : 'BOTTOM PLATE LAYOUT (SKETCH PLATES)',
    bottom.annular ? `${bottom.tBottom} mm bottom, ${bottom.wAnn} mm annular` : `${bottom.tBottom} mm bottom, no annular ring`, body);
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
  <text x="40" y="66" class="dwgsub">${esc(roof.shape)}  |  plates ${roof.deckT}${roof.doubleDeck ? ` + ${roof.lowerDeckT}` : ''} mm  |  area ${f0(roof.plateArea)} m2  |  slope ${roof.slope || 0} deg</text>
  ${g}
  ${dimH(cx - R, cx + R, cy + R + 70, 'D = ' + f2(D) + ' m')}
  ${tag(880, 170, ['ROOF DATA', `Type: ${roof.shape}`, `Plate t: ${roof.deckT} mm`, `Rise: ${f2(roof.rise)} m`,
    `Slope: ${f1(roof.slope)} deg`, `Structure: ${f0(roof.structureWeight)} kg`,
    `Columns: ${roof.columns || 0}`, `Rafters: ${roof.rafters || 0}`])}
  ${tag(880, 380, floating ? ['FLOATING ROOF', `Rim space: ${roof.rimSpace * 1000} mm`, `Seals: primary + secondary`,
    ...(roof.doubleDeck ? [`Decks: 2 (${roof.deckT} + ${roof.lowerDeckT} mm)`, `Rim depth: ${f0(roof.rimDepth * 1000)} mm`, `Compartments: ${roof.compartments}`] : []),
    `Drains: ${roof.drains} x ${roof.drainSize}`, `Vents: ${roof.vents}`, `Legs: ${roof.legs || 'adjustable'}`]
    : ['ROOF PLATES', `Rings: ${d.layouts.roofSchedule.rings || '-'}`, `Plate length: ${d.layouts.roofSchedule.plateL} mm`,
      'Weld radial first, then rings', 'Leave shell closure last', 'Ponding test before handover'])}
  <text x="40" y="700" class="note">Roof plate layout. Plate numbers and weld details are given in the plate schedule and weld plan.</text>`;

  return sheet(d, floating ? 'ROOF / FLOATING ROOF LAYOUT' : 'ROOF PLATE LAYOUT', roof.shape, body);
}

/* ------------------------------------------------------------------ foundation */
export function foundationSVG(d) {
  const { geo, civil, anchor } = d;
  const D = geo.D;
  const ringW = civil.ringW;
  const ringH = civil.ringH;
  const cx = 470;
  const yb = 240;
  const k1 = Math.min(620 / (D + 3), 70 / (ringH + 0.4));
  const Rhalf = (D / 2) * k1;
  const Rw1 = ringW * k1;
  const Rh1 = ringH * k1;
  const gnd1 = yb + 0.15 * k1;
  const lay1 = 0.175 * k1;
  // Detail A scale. The tank interior is to the left of the shell.
  const k2 = Math.min(210, 220 / ringH);
  const dx = 300;
  const dy = 400;
  const dW = ringW * k2;
  const dH = ringH * k2;
  const wallR = dx + dW;
  const wallB = dy + dH;
  const fgl = dy + 0.15 * k2;
  const sandT = 0.1 * k2;
  const bitT = 0.075 * k2;
  const plateT = Math.max(4, 0.024 * k2);
  const pccT = 0.1 * k2;
  const pccOut = 0.1 * k2;
  // The shell sits on the plate at the shell line. With an annular ring the
  // plate is the selected ring width: (wAnn - 50) mm inside the shell and
  // 50 mm outside it (API 650 5.5.2). Without a ring, sketch plates are used
  // at the shell junction and they lap the bottom plates.
  const inLeft = 80;
  const outRight = 790;
  const annular = !!d.bottom.annular;
  const wAnn = annular ? d.bottom.wAnn : 0;
  const shellX = dx + Math.min(0.75 * k2, Math.max(0.35 * dW, 0.18 * k2));
  const shellT = Math.max(6, 0.03 * k2);
  const shellTop = dy - plateT - 58;
  const plateOut = shellX + 0.05 * k2;
  const plateIn = annular ? shellX - Math.max(0.1 * k2, (wAnn / 1000 - 0.05) * k2) : inLeft;
  const sketchOut = annular ? plateOut : shellX + 0.1 * k2;
  const sketchIn = annular ? plateIn : shellX - 0.15 * k2;
  const boltX = shellX + 0.15 * k2;

  const body = `
  <text x="40" y="46" class="dwgtitle">FOUNDATION - RINGWALL SECTION</text>
  <text x="40" y="66" class="dwgsub">Ringwall ${f2(ringW)} m wide x ${f2(ringH)} m deep  |  M30 concrete  |  bearing ${f1(civil.pressure)} kPa (allow ${f1(civil.bearing)})</text>

  <text x="40" y="106" class="note">OVERALL SECTION</text>
  <line x1="${cx - Rhalf - Rw1 - 34}" y1="${gnd1}" x2="${cx + Rhalf + Rw1 + 34}" y2="${gnd1}" stroke="#64748b" stroke-dasharray="10 4 2 4"/>
  <rect x="${cx - Rhalf - Rw1}" y="${yb}" width="${Rw1}" height="${Rh1}" fill="#e7e5e4" stroke="#334155"/>
  <rect x="${cx + Rhalf}" y="${yb}" width="${Rw1}" height="${Rh1}" fill="#e7e5e4" stroke="#334155"/>
  <rect x="${cx - Rhalf}" y="${yb}" width="${Rhalf * 2}" height="${lay1}" fill="#e8dcc0" stroke="#475569" stroke-width="0.8"/>
  <line x1="${cx - Rhalf}" y1="${yb - 3}" x2="${cx + Rhalf}" y2="${yb - 3}" stroke="#0f172a" stroke-width="2.4"/>
  <line x1="${cx - Rhalf - Rw1}" y1="${yb - 4}" x2="${cx - Rhalf + 0.05 * k1}" y2="${yb - 4}" stroke="${annular ? '#b45309' : '#475569'}" stroke-width="2.6"/>
  <line x1="${cx + Rhalf - 0.05 * k1}" y1="${yb - 4}" x2="${cx + Rhalf + Rw1}" y2="${yb - 4}" stroke="${annular ? '#b45309' : '#475569'}" stroke-width="2.6"/>
  <line x1="${cx - Rhalf}" y1="${yb - 30}" x2="${cx - Rhalf}" y2="${yb}" stroke="#0f172a" stroke-width="2"/>
  <line x1="${cx + Rhalf}" y1="${yb - 30}" x2="${cx + Rhalf}" y2="${yb}" stroke="#0f172a" stroke-width="2"/>
  <text x="${cx}" y="${yb + lay1 + 15}" class="note" text-anchor="middle">sand 100 mm + bituminous sand 75 mm on compacted subgrade</text>
  <text x="${cx - Rhalf - Rw1 - 6}" y="${yb + Rh1 + 16}" class="note" text-anchor="end">RINGWALL</text>
  <text x="${cx + Rhalf + Rw1 + 6}" y="${gnd1 + 4}" class="note">FGL</text>
  ${dimH(cx - Rhalf - Rw1, cx + Rhalf + Rw1, yb - 62, 'D = ' + f2(D) + ' m')}

  <text x="40" y="322" class="note">DETAIL A - RINGWALL / SHELL JUNCTION (ENLARGED)</text>
  <line x1="${wallR}" y1="${fgl}" x2="${outRight + 12}" y2="${fgl}" stroke="#64748b" stroke-dasharray="12 4 2 4"/>
  <text x="${outRight + 12}" y="${fgl - 6}" class="note" text-anchor="end">FGL</text>

  <rect x="${inLeft}" y="${dy + bitT + sandT}" width="${dx - inLeft}" height="${wallB - dy - bitT - sandT}" fill="url(#hatch)" opacity="0.35"/>
  <rect x="${wallR}" y="${fgl}" width="${outRight - wallR}" height="${wallB - fgl}" fill="url(#hatch)" opacity="0.35"/>
  <rect x="${dx}" y="${dy}" width="${dW}" height="${dH}" fill="#e7e5e4" stroke="#334155" stroke-width="1.4"/>
  <rect x="${dx}" y="${dy}" width="${dW}" height="${dH}" fill="url(#hatch)" opacity="0.45"/>
  <rect x="${dx - pccOut}" y="${wallB}" width="${dW + 2 * pccOut}" height="${pccT}" fill="#cbd5e1" stroke="#475569"/>

  <rect x="${inLeft}" y="${dy}" width="${dx - inLeft}" height="${bitT}" fill="#44403c" opacity="0.75"/>
  <rect x="${inLeft}" y="${dy + bitT}" width="${dx - inLeft}" height="${sandT}" fill="#e8dcc0" stroke="#a16207" stroke-width="0.5"/>

  <rect x="${inLeft}" y="${dy - plateT}" width="${sketchIn - inLeft}" height="${plateT}" fill="#cbd5e1" stroke="#475569" stroke-width="0.8"/>
  ${annular
    ? `<rect x="${plateIn}" y="${dy - plateT}" width="${plateOut - plateIn}" height="${plateT}" fill="#b45309" stroke="#7c2d12" stroke-width="0.8"/>`
    : `<rect x="${sketchIn}" y="${dy - plateT}" width="${sketchOut - sketchIn}" height="${plateT}" fill="#94a3b8" stroke="#334155" stroke-width="0.8"/>`}
  <rect x="${shellX}" y="${shellTop}" width="${shellT}" height="${dy - plateT - shellTop}" fill="#94a3b8" stroke="#0f172a"/>

  <line x1="${boltX}" y1="${dy - plateT - 44}" x2="${boltX}" y2="${wallB - 22}" stroke="#0f172a" stroke-width="3"/>
  <line x1="${boltX}" y1="${wallB - 22}" x2="${boltX - 12}" y2="${wallB - 22}" stroke="#0f172a" stroke-width="3"/>
  <rect x="${boltX - 9}" y="${dy - plateT - 50}" width="18" height="6" fill="#334155"/>
  <rect x="${boltX - 5}" y="${dy - plateT - 44}" width="10" height="8" fill="#334155"/>

  ${[0.18, 0.44, 0.7, 0.92].map((f) => `<line x1="${dx + 4}" y1="${dy + dH * f}" x2="${wallR - 4}" y2="${dy + dH * f}" stroke="#b91c1c" stroke-width="1.3"/>`).join('')}
  ${[0.18, 0.55, 0.86].map((f) => `<line x1="${dx + dW * f}" y1="${dy + 5}" x2="${dx + dW * f}" y2="${wallB - 5}" stroke="#b91c1c" stroke-width="1.1"/>`).join('')}

  ${annular
    ? `<line x1="${shellX - 16}" y1="${dy - plateT - 40}" x2="${shellX - 16}" y2="${dy - plateT - 3}" stroke="#7c2d12" stroke-width="0.8"/>
  <text x="${shellX - 20}" y="${dy - plateT - 44}" class="note" text-anchor="end">ANNULAR PLATE ${f0(wAnn)} mm</text>`
    : `<line x1="${sketchIn + 14}" y1="${dy - plateT - 40}" x2="${sketchIn + 14}" y2="${dy - plateT - 3}" stroke="#334155" stroke-width="0.8"/>
  <text x="${sketchIn + 10}" y="${dy - plateT - 44}" class="note" text-anchor="end">SKETCH PLATES ${f0(d.bottom.sketchPlates)}</text>`}
  <line x1="${inLeft + 96}" y1="${dy - plateT - 6}" x2="${inLeft + 96}" y2="${dy - plateT}" stroke="#64748b" stroke-width="0.8"/>
  <text x="${inLeft + 6}" y="${dy - plateT - 10}" class="note">BOTTOM PLATE ${f0(d.bottom.tBottom)} mm</text>
  <text x="${shellX + shellT + 2}" y="${shellTop - 4}" class="note">SHELL</text>
  <line x1="${boltX + 4}" y1="${dy - plateT - 28}" x2="${boltX + 24}" y2="${dy - plateT - 34}" stroke="#64748b" stroke-width="0.8"/>
  <text x="${boltX + 28}" y="${dy - plateT - 32}" class="note">ANCHOR BOLT</text>

  ${dimH(dx, wallR, wallB + pccT + 34, 'w = ' + f2(ringW) + ' m')}
  ${dimV(dy, wallB, plateIn - 24, 'd = ' + f2(ringH) + ' m')}

  <rect x="40" y="650" width="14" height="10" fill="#e7e5e4" stroke="#334155"/>
  <text x="62" y="659" class="note">RCC M30 ringwall ${f2(ringW)} x ${f2(ringH)} m</text>
  <rect x="40" y="666" width="14" height="10" fill="#cbd5e1" stroke="#475569"/>
  <text x="62" y="675" class="note">PCC M10 levelling course 100 mm</text>
  <rect x="40" y="682" width="14" height="10" fill="#e8dcc0" stroke="#a16207"/>
  <text x="62" y="691" class="note">Sand 100 mm, inside the ring</text>
  <rect x="40" y="698" width="14" height="10" fill="#44403c" opacity="0.75"/>
  <text x="62" y="707" class="note">Bituminous sand 75 mm, inside the ring</text>

  ${annular
    ? `<rect x="430" y="650" width="14" height="10" fill="#b45309" stroke="#7c2d12"/>
  <text x="452" y="659" class="note">Annular plate ${f0(wAnn)} mm (${f0(wAnn - 50)} in / 50 out)</text>`
    : `<rect x="430" y="650" width="14" height="10" fill="#94a3b8" stroke="#334155"/>
  <text x="452" y="659" class="note">Sketch plates at shell, no annular ring</text>`}
  <rect x="430" y="666" width="14" height="10" fill="#cbd5e1" stroke="#475569"/>
  <text x="452" y="675" class="note">Tank bottom plate ${f0(d.bottom.tBottom)} mm</text>
  <line x1="430" y1="690" x2="444" y2="690" stroke="#0f172a" stroke-width="3"/>
  <text x="452" y="694" class="note">Anchor bolt with template</text>
  <rect x="430" y="698" width="14" height="10" fill="url(#hatch)" stroke="#475569"/>
  <text x="452" y="707" class="note">Compacted fill / backfill</text>

  <text x="40" y="726" class="note">API 650 App. B: ringwall top 150 mm above FGL. ${annular
    ? `The annular plate is ${f0(wAnn)} mm wide: ${f0(wAnn - 50)} mm inside the shell and 50 mm outside it.`
    : `No annular ring: ${f0(d.bottom.sketchPlates)} sketch plates at the shell junction, lapped to the bottom plates and dressed flush.`}</text>
  <text x="40" y="740" class="note">Anchors are cast in the ringwall outside the shell with a template. Sand and bituminous sand sit under the bottom plate inside the ring.</text>`;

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
  const k = 400 / geo.D;             // fixed 200 px tank radius, NTS
  const cx = 400;
  const cy = 410;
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
    const x = cx + Math.cos(a) * (R + 70);
    const y = cy + Math.sin(a) * (R + 70);
    hydrants += `<circle cx="${x}" cy="${y}" r="5" fill="#0284c7"/><text x="${x + 8}" y="${y + 4}" class="note">H</text>`;
  }

  const foamParts = fire.needsFoam
    ? `<circle cx="${cx}" cy="${cy}" r="${R - 10}" fill="none" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5 4"/>
  <text x="${cx}" y="${cy - 4}" class="note" text-anchor="middle">${roof.type === 'external-floating' ? 'Rim seal foam dam' : 'Foam application point'}</text>
  <rect x="${cx - R - 150}" y="${cy - R - 100}" width="86" height="52" fill="#fff" stroke="#0f172a"/>
  <text x="${cx - R - 107}" y="${cy - R - 76}" class="note" text-anchor="middle">Foam tank</text>
  <text x="${cx - R - 107}" y="${cy - R - 60}" class="note" text-anchor="middle">${f0(fire.foamStock)} L</text>
  <line x1="${cx - R - 64}" y1="${cy - R - 48}" x2="${cx - R + 6}" y2="${cy - R + 6}" stroke="#dc2626" stroke-width="2"/>
  ${tag(880, 140, ['FOAM DESIGN', `${fire.foamPct}% AFFF / AR`, `Solution: ${f0(fire.foamSolution)} L/min`,
    `Concentrate: ${f1(fire.foamConcentrate)} L/min`, `Stock: ${f0(fire.foamStock)} L`, `Duration: ${fire.foamDuration} min`])}`
    : `<text x="${cx}" y="${cy - 4}" class="note" text-anchor="middle">No foam — non-flammable product</text>
  ${tag(880, 140, ['FOAM DESIGN', 'Not required', 'Non-flammable product', 'No pourer, monitor', 'or foam stock'])}`;

  const body = `
  <text x="40" y="46" class="dwgtitle">FIRE &amp; FOAM SYSTEM - SCHEMATIC PLAN</text>
  <text x="40" y="66" class="dwgsub">${fire.needsFoam ? `Solution ${f0(fire.foamSolution)} L/min  |  ${fire.monitors} monitors  |  ${f0(fire.waterStorage)} m3 storage` : 'No foam system — fire water ring main and hydrants only'}</text>
  <circle cx="${cx}" cy="${cy}" r="${R}" fill="#fef2f2" stroke="#0f172a" stroke-width="2"/>
  <circle cx="${cx}" cy="${cy}" r="${R + 70}" fill="none" stroke="#0284c7" stroke-width="2" stroke-dasharray="10 5"/>
  <text x="${cx}" y="${cy - R - 82}" class="note" text-anchor="middle">Fire water ring main</text>
  ${pourers}${monitors}${hydrants}
  ${foamParts}
  ${tag(880, 300, ['WATER DESIGN', `Cooling: ${f0(fire.coolingWater)} L/min`, `Total demand: ${f0(fire.waterDemand)} L/min`,
    `Storage: ${f0(fire.waterStorage)} m3`, `Hydrants: ${fire.hydrants}`, `Ring main: ${f0(fire.pipeLength)} m`,
    `Deluge nozzles: ${fire.delugeNozzles}`])}
  ${tag(880, 470, ['BASIS', fire.foamBasis.slice(0, 52), fire.foamBasis.slice(52, 104), 'NFPA 11 / NFPA 30'])}
  <text x="40" y="700" class="note">Schematic only. Piping isometrics, hydraulic calculations and pump curves to be developed by the fire protection engineer.</text>`;

  return sheet(d, 'FIRE & FOAM SYSTEM', fire.needsFoam ? `${fire.foamPct}% AFFF, ${f0(fire.foamSolution)} L/min` : 'No foam, ring main and hydrants', body);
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
  <text x="40" y="66" class="dwgsub">${cp.internalAnodes} internal + ${cp.externalAnodes} external anodes  |  rectifier ${cp.rectifierA} A / ${cp.rectifierV} V  |  ${leak.sensors} leak sensors  |  CP ${cp.scheme} / leak ${leak.scheme}</text>

  <rect x="${cx - half}" y="${yb - H}" width="${half * 2}" height="${H}" fill="#f1f5f9" stroke="#0f172a" stroke-width="2"/>
  <line x1="${cx - half}" y1="${yb}" x2="${cx + half}" y2="${yb}" stroke="#0f172a" stroke-width="4"/>
  <line x1="${cx - half - 40}" y1="${yb + 10}" x2="${cx + half + 40}" y2="${yb + 10}" stroke="#64748b" stroke-dasharray="8 4"/>
  <text x="${cx - half + 10}" y="${yb - H + 16}" class="note">Tank (steel shell)</text>
  <text x="${cx}" y="${yb - 58}" class="note" text-anchor="middle">Internal anodes (MMO / Ti)</text>
  ${anodes}
  ${wells}
  <rect x="${cx + half + 40}" y="${yb - H * 0.75}" width="96" height="60" fill="#fff" stroke="#0f172a" stroke-width="2"/>
  <text x="${cx + half + 88}" y="${yb - H * 0.75 + 22}" class="note" text-anchor="middle">Rectifier</text>
  <text x="${cx + half + 88}" y="${yb - H * 0.75 + 38}" class="note" text-anchor="middle">${cp.rectifierA} A / ${cp.rectifierV} V</text>
  <line x1="${cx + half + 40}" y1="${yb - H * 0.75 + 30}" x2="${cx + half}" y2="${yb - H * 0.75 + 30}" stroke="#7c3aed" stroke-width="2"/>
  <line x1="${cx + half - 8}" y1="${yb - H * 0.75 + 30}" x2="${cx + half - 8}" y2="${yb - 44}" stroke="#7c3aed" stroke-width="2" stroke-dasharray="5 3"/>
  <line x1="${cx + half - 8}" y1="${yb - 44}" x2="${cx + half - 40}" y2="${yb - 44}" stroke="#7c3aed" stroke-width="2"/>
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
  const y0 = 100 + Math.max(0, (480 - h) / 2);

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
  const top = 126;
  const barsBottom = top + rows.length * rowH;
  const h = barsBottom + 196;
  const total = schedule.projectDur;
  const x = (day) => left + labelW + (day / total) * chartW;

  let grid = '';
  const step = total > 300 ? 30 : total > 120 ? 14 : 7;
  for (let day = 0; day <= total; day += step) {
    grid += `<line x1="${x(day)}" y1="${top - 10}" x2="${x(day)}" y2="${barsBottom}" stroke="#e2e8f0"/>
      <text x="${x(day)}" y="${top - 16}" class="note" text-anchor="middle">${day}d</text>`;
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

  const info = `<text x="${left}" y="${top - 30}" class="note">Project duration: ${schedule.projectDur} working days (${schedule.projectWeeks} weeks), ${fmtDate(schedule.start)} to ${fmtDate(schedule.end)}</text>`
    + `<text x="${left + 430}" y="${top - 30}" class="note">Critical path (red): ${schedule.critical.length} activities</text>`;

  const body = `
  <text x="40" y="46" class="dwgtitle">CONSTRUCTION SCHEDULE - GANTT &amp; CRITICAL PATH</text>
  <text x="40" y="66" class="dwgsub">${esc(d.tt.short)} ${f2(d.geo.D)} x ${f2(d.geo.H)} m  |  ${f0(d.quantities.totalSteel)} t steel  |  peak manpower ${schedule.peakManpower}</text>
  ${info}${grid}${bars}
  <text x="${left}" y="${barsBottom + 34}" class="note">Bar = scheduled duration. Red = zero float (critical). Purple = milestone. Sundays excluded; weather and monsoon allowance not included.</text>`;
  return sheet(d, 'CONSTRUCTION SCHEDULE', `${schedule.projectDur} working days`, body, 1200, h);
}

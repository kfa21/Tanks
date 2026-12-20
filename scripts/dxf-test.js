// DXF export tests: R12 structure, layers, geometry from the engine model and
// the two pilot tanks (30,000 m3 crude EFR and 5,000 m3 diesel fixed cone).
import { readFileSync } from 'node:fs';
import { computeDesign, defaultInput, normalizeInput } from '../src/engine/index.js';
import { dxfExport, dxfFileName } from '../src/engine/dxf.js';
import { attachmentLayout } from '../src/render/attachments.js';

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(`DXF check failed: ${msg}`);
  passed += 1;
}
const near = (a, b, tol = 0.01) => Math.abs(Number(a) - Number(b)) <= tol;
const B = (v) => Math.round(Number(v) || 0);
const grp = (v) => {
  const x = Math.round(Number(v) || 0);
  return (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};
const f1 = (v) => (Math.round(Number(v) * 10) / 10).toFixed(1);
const degOf = (rad) => { const d = (rad * 180) / Math.PI; return ((d % 360) + 360) % 360; };

function parseDxf(text) {
  const lines = text.split('\r\n');
  check(lines[lines.length - 1] === '', 'DXF ends with CRLF');
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    pairs.push({ code, value: lines[i + 1] });
  }
  check(!lines.slice(0, -1).some((l) => l.includes('\n')), 'only CRLF line endings');
  check(!/[^\x00-\x7F]/.test(text), 'DXF is ASCII only');
  const entities = [];
  let inEntities = false;
  const layers = new Set();
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.code === 2 && p.value === 'ENTITIES' && pairs[i - 1] && pairs[i - 1].value === 'SECTION') inEntities = true;
    if (p.code === 0 && p.value === 'ENDSEC') inEntities = false;
    if (p.code === 0 && p.value === 'LAYER') {
      for (let j = i + 1; j < pairs.length && pairs[j].code !== 0; j++) if (pairs[j].code === 2) layers.add(pairs[j].value);
    }
    if (inEntities && p.code === 0) {
      const e = { type: p.value, raw: [] };
      let j = i + 1;
      for (; j < pairs.length && pairs[j].code !== 0; j++) e.raw.push(pairs[j]);
      const get = (code, n = 0) => { const hits = e.raw.filter((x) => x.code === code); return hits[n] ? hits[n].value : ''; };
      if (e.type === 'LINE') Object.assign(e, { layer: get(8), x1: Number(get(10)), y1: Number(get(20)), x2: Number(get(11)), y2: Number(get(21)) });
      else if (e.type === 'CIRCLE') Object.assign(e, { layer: get(8), cx: Number(get(10)), cy: Number(get(20)), r: Number(get(40)) });
      else if (e.type === 'TEXT') Object.assign(e, { layer: get(8), x: Number(get(10)), y: Number(get(20)), h: Number(get(40)), value: get(1), rot: Number(get(50) || 0) });
      else Object.assign(e, { layer: get(8) });
      entities.push(e);
    }
  }
  return { pairs, entities, layers };
}

function hasLine(entities, layer, x1, y1, x2, y2, tol = 0.5) {
  return entities.some((e) => e.type === 'LINE' && e.layer === layer
    && ((near(e.x1, x1, tol) && near(e.y1, y1, tol) && near(e.x2, x2, tol) && near(e.y2, y2, tol))
      || (near(e.x1, x2, tol) && near(e.y1, y2, tol) && near(e.x2, x1, tol) && near(e.y2, y1, tol))));
}
function hasVLine(entities, layer, x, y1, y2, tol = 0.5) {
  return entities.some((e) => e.type === 'LINE' && e.layer === layer && near(e.x1, x, tol) && near(e.x2, x, tol)
    && ((near(e.y1, y1, tol) && near(e.y2, y2, tol)) || (near(e.y1, y2, tol) && near(e.y2, y1, tol))));
}
function hasHLine(entities, layer, y, x1, x2, tol = 0.5) {
  return entities.some((e) => e.type === 'LINE' && e.layer === layer && near(e.y1, y, tol) && near(e.y2, y, tol)
    && ((near(e.x1, x1, tol) && near(e.x2, x2, tol)) || (near(e.x1, x2, tol) && near(e.x2, x1, tol))));
}
function hasText(entities, value, layer) {
  return entities.some((e) => e.type === 'TEXT' && (!layer || e.layer === layer) && e.value.includes(value));
}
function hasCircle(entities, layer, cx, cy, r, tol = 0.5) {
  return entities.some((e) => e.type === 'CIRCLE' && (!layer || e.layer === layer) && near(e.cx, cx, tol) && near(e.cy, cy, tol) && near(e.r, r, tol));
}

function verifyTank(d, label) {
  const out = dxfExport(d);
  const expected = `${d.inp.projectName}-${d.inp.tankTag}-outline.dxf`;
  check(out.filename === expected && out.filename.includes(d.inp.tankTag), `${label} filename ${out.filename}`);
  check(dxfFileName(d) === expected, `${label} dxfFileName`);
  const text = out.text;
  check(text.includes('AC1009'), `${label} AC1009 header`);
  const { pairs, entities, layers } = parseDxf(text);
  // No blocks, no external references, only simple R12 entities.
  const types = new Set(entities.map((e) => e.type));
  for (const t of types) check(['LINE', 'CIRCLE', 'TEXT'].includes(t), `${label} entity type ${t}`);
  check(!/\b(INSERT|XREF|BLOCK)\b/.test(pairs.filter((p) => p.code === 0).map((p) => p.value).join(' ')), `${label} no blocks or xref`);
  check(!pairs.some((p) => p.code === 0 && p.value === 'LWPOLYLINE'), `${label} no LWPOLYLINE in R12`);
  const requiredLayers = ['SHELL', 'BOTTOM', 'ROOF', 'WIND_GIRDER', 'NOZZLES', 'STIFFENERS', 'CENTERLINES', 'DIMENSIONS', 'TEXT'];
  for (const l of requiredLayers) check(layers.has(l), `${label} layer ${l} defined`);
  for (const e of entities) check(requiredLayers.includes(e.layer), `${label} entity layer ${e.layer} defined`);
  check(entities.length > 150, `${label} entity count ${entities.length}`);
  check(!/undefined|NaN|Infinity/.test(text), `${label} no undefined/NaN text`);

  const R = d.geo.D * 1000 / 2;
  const Dmm = d.geo.D * 1000;
  const H = d.geo.H * 1000;
  const proj = d.bottom.calc.bottom.projection;
  const annOuter = d.bottom.annular ? R + proj : R;
  const Xp = out.plan.Xp; const Yp = out.plan.Yp;
  check(near(out.elevation.R, R) && near(out.elevation.Hmm, H), `${label} exported elevation extents`);
  check(near(out.plan.R, R), `${label} exported plan radius`);

  /* elevation */
  check(hasVLine(entities, 'SHELL', -R, 0, H), `${label} shell left outline at x=-R to H`);
  check(hasVLine(entities, 'SHELL', R, 0, H), `${label} shell right outline at x=+R to H`);
  check(hasHLine(entities, 'SHELL', H, -R, R), `${label} shell top line at H`);
  check(hasVLine(entities, 'CENTERLINES', 0, -1500, H + Math.max(d.roof.rise || 0, d.roof.rimDepth || 0) * 1000 + 1500), `${label} elevation centreline X=0`);
  let courseJoints = 0;
  d.shell.courses.forEach((c, idx) => {
    if (idx < d.shell.courses.length - 1) {
      const y = c.elevTop * 1000;
      check(hasHLine(entities, 'SHELL', y, -R, R), `${label} course ${c.no} joint at ${y}`);
      courseJoints += 1;
    }
    check(hasText(entities, `C${c.no}: ${c.t} mm`, 'TEXT'), `${label} course ${c.no} thickness label ${c.t} mm`);
  });
  check(courseJoints === d.shell.courses.length - 1, `${label} course joint count`);
  check(hasHLine(entities, 'BOTTOM', 0, -annOuter, annOuter), `${label} bottom plate line at Y=0`);
  check(hasText(entities, `Bottom plate ${d.bottom.tBottom} mm`, 'TEXT'), `${label} bottom thickness label`);
  if (d.bottom.annular) check(hasText(entities, `Annular ring ${d.bottom.tAnn} mm x ${d.bottom.wAnn} mm`, 'TEXT'), `${label} annular ring label`);

  if (d.roof.type === 'fixed') {
    // Roof, top angle and cone/dome line.
    const rise = d.roof.rise * 1000;
    if (d.tt.roofShape === 'cone') {
      check(hasLine(entities, 'ROOF', -R, H, 0, H + rise), `${label} cone roof left slope`);
      check(hasLine(entities, 'ROOF', 0, H + rise, R, H), `${label} cone roof right slope`);
    } else {
      check(entities.filter((e) => e.type === 'LINE' && e.layer === 'ROOF').length >= 2, `${label} roof line segments`);
    }
    check(hasText(entities, `rise ${grp(rise)} mm`, 'TEXT'), `${label} roof rise label`);
    check(hasText(entities, `roof plate ${d.roof.deckT} mm`, 'TEXT'), `${label} roof thickness label`);
    const ta = d.roof.topAngle;
    check(hasHLine(entities, 'STIFFENERS', H, R, R + ta.leg), `${label} top angle right horizontal leg`);
    check(hasVLine(entities, 'STIFFENERS', R + ta.leg, H - ta.leg, H), `${label} top angle right vertical leg`);
    check(hasHLine(entities, 'STIFFENERS', H, -R - ta.leg, -R), `${label} top angle left horizontal leg`);
    check(hasText(entities, `Top angle ${ta.leg} x ${ta.leg} x ${ta.t}`, 'TEXT'), `${label} top angle label`);
    check(hasText(entities, ta.clause, 'TEXT'), `${label} top angle clause`);
    check(!entities.some((e) => e.layer === 'WIND_GIRDER'), `${label} fixed roof has no wind girder`);
  } else {
    // Floating deck rim at the liquid level.
    const yDeck = d.geo.liquidLevel * 1000;
    const deckR = d.roof.deckDia * 1000 / 2;
    const rim = d.roof.rimDepth * 1000;
    check(hasHLine(entities, 'ROOF', yDeck, -deckR, deckR), `${label} floating deck line at liquid level`);
    check(hasVLine(entities, 'ROOF', -deckR, yDeck, yDeck + rim), `${label} floating deck rim left`);
    check(hasVLine(entities, 'ROOF', deckR, yDeck, yDeck + rim), `${label} floating deck rim right`);
    check(hasText(entities, `deck dia ${grp(d.roof.deckDia * 1000)} mm`, 'TEXT'), `${label} deck diameter label`);
    check(hasText(entities, `rim ${grp(rim)} mm`, 'TEXT'), `${label} rim label`);
    check(hasText(entities, `EL +${grp(yDeck)} mm`, 'TEXT'), `${label} deck level label`);
    check(!entities.some((e) => e.layer === 'STIFFENERS'), `${label} floating roof has no top angle in model`);

    // Wind girder and intermediate rings.
    const gt = d.girder.top;
    const sec = gt.section;
    const h = sec.h || Math.max(sec.legA, sec.legB);
    const t = sec.t;
    const yTop = gt.elevation * 1000;
    check(hasHLine(entities, 'WIND_GIRDER', yTop, -(R + t), R + t), `${label} top girder upper line`);
    check(hasHLine(entities, 'WIND_GIRDER', yTop - h, -(R + t), R + t), `${label} top girder lower line`);
    check(hasText(entities, `Top wind girder: ${sec.name.replace(/×/g, 'x')}`, 'TEXT'), `${label} top girder label`);
    check(hasText(entities, '5.9.5.3', 'TEXT'), `${label} top girder clause`);
    check(hasCircle(entities, 'WIND_GIRDER', Xp, Yp, R + t), `${label} plan wind girder ring`);
    for (const ring of d.girder.intermediate.rings) {
      const s = ring.section;
      const rh = s.h || Math.max(s.legA, s.legB);
      const rt = s.t;
      const yc = ring.elevation * 1000;
      check(hasHLine(entities, 'WIND_GIRDER', yc + rh / 2, -(R + rt), R + rt), `${label} intermediate ring ${ring.no} upper`);
      check(hasHLine(entities, 'WIND_GIRDER', yc - rh / 2, -(R + rt), R + rt), `${label} intermediate ring ${ring.no} lower`);
      check(hasText(entities, `WG${ring.no} EL +${grp(yc)} mm: ${s.name.replace(/×/g, 'x')}`, 'TEXT'), `${label} intermediate ring label`);
      check(hasText(entities, '5.9.6', 'TEXT'), `${label} intermediate ring clause`);
    }
  }

  /* nozzles: elevation stubs and labels, plan positions */
  const shellItems = attachmentLayout(d).filter((it) => it.side === 'shell' && ['nozzle', 'manway', 'door'].includes(it.kind));
  const shellNozzles = shellItems.filter((it) => it.kind === 'nozzle');
  check(shellNozzles.length >= 8, `${label} shell nozzle count ${shellNozzles.length}`);
  let dimLines = 0;
  shellItems.forEach((it) => {
    const ang = degOf(it.angle);
    const dir = Math.cos(it.angle) >= 0 ? 1 : -1;
    const y = it.elev * 1000;
    const dia = it.dia * 1000;
    const stub = Math.max(450, Math.round(dia));
    check(hasLine(entities, 'NOZZLES', dir * R, y, dir * (R + stub), y), `${label} elevation stub ${it.code} at y=${y} side ${dir}`);
    const sizeTxt = it.kind === 'nozzle' ? `${it.sizeIn}"` : it.kind === 'manway' ? `${it.sizeIn}" manway` : 'D-door';
    check(hasText(entities, `${it.code} ${sizeTxt} EL +${grp(y)} @ ${f1(ang)} deg`, 'TEXT'),
      `${label} nozzle label ${it.code} ${sizeTxt} EL +${grp(y)} @ ${f1(ang)} deg`);
    // Elevation height dimension on the correct side.
    const okDim = entities.some((e) => e.type === 'LINE' && e.layer === 'DIMENSIONS' && near(e.x1, e.x2, 0.5)
      && e.x1 * dir >= R && near(Math.min(e.y1, e.y2), 0, 0.5) && near(Math.max(e.y1, e.y2), y, 0.5));
    check(okDim, `${label} nozzle height dimension ${it.code}`);
    if (okDim) dimLines += 1;
    check(hasText(entities, `EL ${grp(y)}`, 'DIMENSIONS'), `${label} nozzle height dimension text ${it.code}`);
    // Plan position at the same angle.
    const c = Math.cos(it.angle); const s = Math.sin(it.angle);
    check(hasLine(entities, 'NOZZLES', Xp + c * R, Yp + s * R, Xp + c * (R + 750), Yp + s * (R + 750)),
      `${label} plan nozzle ${it.code} at angle ${f1(ang)}`);
    check(hasText(entities, `${it.code} ${it.kind === 'nozzle' ? `${it.sizeIn}"` : it.kind === 'manway' ? `${it.sizeIn}" MW` : 'D-door'} @ ${f1(ang)} deg`, 'TEXT'),
      `${label} plan nozzle label ${it.code}`);
    const px = Xp + c * R; const py = Yp + s * R;
    check(entities.some((e) => e.type === 'LINE' && e.layer === 'NOZZLES'
      && near(e.x1, px, 1) && near(e.y1, py, 1)), `${label} plan nozzle start ${it.code}`);
  });
  check(dimLines === shellItems.length, `${label} nozzle dimension line count ${dimLines}/${shellItems.length}`);

  /* overall dimensions */
  check(hasVLine(entities, 'DIMENSIONS', -(R + 9000), 0, H), `${label} shell height dimension line`);
  check(hasText(entities, `H = ${grp(H)} mm`, 'DIMENSIONS'), `${label} shell height text`);
  check(hasHLine(entities, 'DIMENSIONS', -3200, -R, R), `${label} elevation diameter dimension line`);
  check(hasText(entities, `ID = ${grp(Dmm)} mm`, 'DIMENSIONS'), `${label} elevation diameter text`);
  const planDim = entities.find((e) => e.type === 'LINE' && e.layer === 'DIMENSIONS' && near(e.y1, e.y2, 0.5) && e.y1 < Yp - R
    && near(Math.min(e.x1, e.x2), Xp - R, 0.5) && near(Math.max(e.x1, e.x2), Xp + R, 0.5));
  check(!!planDim, `${label} plan diameter dimension line`);
  check(hasText(entities, `D = ${grp(Dmm)} mm`, 'DIMENSIONS'), `${label} plan diameter text`);

  /* plan */
  check(hasCircle(entities, 'SHELL', Xp, Yp, R), `${label} plan shell circle`);
  check(hasCircle(entities, 'BOTTOM', Xp, Yp, annOuter), `${label} plan bottom outline circle`);
  check(hasHLine(entities, 'CENTERLINES', Yp, Xp - R - 2500, Xp + R + 2500), `${label} plan horizontal centreline`);
  check(hasVLine(entities, 'CENTERLINES', Xp, Yp - R - 2500, Yp + R + 2500), `${label} plan vertical centreline`);

  /* title text */
  check(hasText(entities, `Project: ${d.inp.projectName}`, 'TEXT'), `${label} title project`);
  check(hasText(entities, `Tank tag: ${d.inp.tankTag}`, 'TEXT'), `${label} title tank tag`);
  check(hasText(entities, `working ${f1(d.geo.working)} m3, gross ${f1(d.geo.capacity)} m3`, 'TEXT'), `${label} title capacity`);
  check(hasText(entities, `Code basis: ${d.inp.codeEdition}`, 'TEXT'), `${label} title code basis`);
  check(hasText(entities, 'metric', 'TEXT'), `${label} title metric`);
  check(hasText(entities, `Revision: ${d.inp.rev}`, 'TEXT'), `${label} title revision`);
  check(hasText(entities, `Date: ${d.inp.startDate}`, 'TEXT'), `${label} title date`);
  check(hasText(entities, 'UNITS: mm', 'TEXT'), `${label} title units`);
  check(hasText(entities, 'shell centreline X=0', 'TEXT'), `${label} title origin note`);
  return out;
}

// Pinned to the one-foot method: the pilot price below is the hand-checked
// one-foot basis. The automatic shell method has its own checks in selftest.
const crude = computeDesign(normalizeInput({
  ...defaultInput(), fluidId: 'crude', tankType: 'efr', volume: 30000,
  shellMethod: 'one-foot',
  projectName: 'Crude Oil Tank Farm', tankTag: 'TK-101',
}));
const diesel = computeDesign(defaultInput());
check(crude.mat.id === 'A36' && crude.boq.total === 138725392, 'crude pilot');
check(diesel.boq.total === 46722768, 'diesel pilot');

const c = verifyTank(crude, 'crude');
const dOut = verifyTank(diesel, 'diesel');
check(c.filename.includes('TK-101') && c.filename.endsWith('.dxf'), 'crude file name has tank tag');
check(dOut.filename.includes('TK-001') && dOut.filename.endsWith('.dxf'), 'diesel file name has tank tag');
check(c.text.length > 15000 && dOut.text.length > 15000, 'DXF file size');
// Same file name check for tags with unsafe characters.
const odd = dxfExport({ ...diesel, inp: { ...diesel.inp, projectName: 'A/B:C', tankTag: 'TK*1?' } });
check(!/[\\/:*?"<>|]/.test(odd.filename) && odd.filename.endsWith('-outline.dxf'), `safe file name ${odd.filename}`);

// The page carries the button and the app wires it to the exporter.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
check(html.includes('id="btnDxf"'), 'index.html has the DXF button');
check(appJs.includes("getElementById('btnDxf')") && appJs.includes('dxfExport'), 'app.js wires the DXF button');
check(appJs.includes("download(out.filename, out.text, 'application/dxf')"), 'app.js downloads the DXF');

console.log(`DXF export checks passed: ${passed}`);
console.log('ALL DXF CHECKS PASSED');

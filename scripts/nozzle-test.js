// Nozzle schedule tests: both pilot tanks, every shell opening and roof/deck
// fitting, the API 650 5.7.2 / 5.7.3 check per shell opening, blank dashes and
// the page, print sheet and Excel tab wiring.
import { readFileSync } from 'node:fs';
import { computeDesign, defaultInput, normalizeInput } from '../src/engine/index.js';
import { buildNozzleSchedule } from '../src/engine/nozzleSchedule.js';
import { nozzleScheduleHTML } from '../src/ui/print.js';
import { renderView } from '../src/ui/views.js';
import { attachmentLayout } from '../src/render/attachments.js';

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(`Nozzle schedule check failed: ${msg}`);
  passed += 1;
}
const near = (a, b, tol = 0.01) => Math.abs(Number(a) - Number(b)) <= tol;
const DASH = '—';

// Pinned to the one-foot method: the pilot price below is the hand-checked
// one-foot basis. The automatic shell method has its own checks in selftest.
const crude = computeDesign(normalizeInput({
  ...defaultInput(), fluidId: 'crude', tankType: 'efr', volume: 30000,
  shellMethod: 'one-foot',
  projectName: 'Crude Oil Tank Farm', tankTag: 'TK-101',
}));
const diesel = computeDesign(defaultInput());
check(crude.boq.total === 138725392, 'crude pilot');
check(diesel.boq.total === 46722768, 'diesel pilot');

function verifyTank(d, label, expected) {
  const s = buildNozzleSchedule(d);
  const layout = attachmentLayout(d);
  const shellLayout = layout.filter((it) => it.side === 'shell' && ['nozzle', 'manway', 'door', 'mixer'].includes(it.kind));
  const roofLayout = layout.filter((it) => ['roof', 'deck', 'rim'].includes(it.side)
    && ['manway', 'door', 'hatch', 'vent', 'rimvent', 'instrument', 'gauge', 'drain', 'pole'].includes(it.kind));
  check(s.rows.length === shellLayout.length + roofLayout.length, `${label} one row per modelled opening`);
  check(s.summary.total === expected.total, `${label} total ${s.summary.total} vs ${expected.total}`);
  check(s.summary.shell === expected.shell, `${label} shell count ${s.summary.shell}`);
  check(s.summary.roofDeck === expected.roofDeck, `${label} roof/deck count ${s.summary.roofDeck}`);
  check(s.rows.filter((r) => r.location === 'Shell').length === s.summary.shell, `${label} shell rows`);
  check(s.rows.filter((r) => r.location !== 'Shell').length === s.summary.roofDeck, `${label} roof/deck rows`);
  // Marks are N1..Nn, once each.
  check(s.rows.every((r, i) => r.mark === `N${i + 1}`), `${label} marks sequential`);
  check(new Set(s.rows.map((r) => `${r.location}:${r.code}`)).size === s.rows.length, `${label} codes unique per location`);

  // Every shell opening row in the engine appears at least once.
  for (const op of d.openings.rows) {
    const hits = s.rows.filter((r) => r.location === 'Shell' && r.baseCode === op.code);
    check(hits.length >= 1, `${label} opening ${op.code} present`);
    check(hits.length === Math.max(1, shellLayout.filter((it) => it.baseCode === op.code).length), `${label} opening ${op.code} copies`);
  }
  // Every roof/deck fitting in the layout appears once.
  for (const it of roofLayout) {
    check(s.rows.some((r) => r.code === it.code && r.location !== 'Shell'), `${label} roof/deck ${it.code} present`);
  }
  // Shell openings are not duplicated on the roof layer, and no non-fitting roof items appear.
  for (const bad of ['APP-39', 'APP-41', 'APP-42', 'APP-56', 'APP-44', 'APP-60']) {
    check(!s.rows.some((r) => r.code === bad), `${label} excluded item ${bad} not on nozzle schedule`);
  }

  // Required columns exist on every row and use a dash for missing values.
  for (const r of s.rows) {
    check(typeof r.service === 'string' && r.service.length > 0, `${label} ${r.mark} service`);
    check(r.sizeNps === DASH || /\d+"$/.test(r.sizeNps), `${label} ${r.mark} size NPS ${r.sizeNps}`);
    check(r.sizeMm === DASH || r.sizeMm === '600 x 900' || r.sizeMm.endsWith(' NB') || /^\d+(\.\d+)?$/.test(r.sizeMm), `${label} ${r.mark} size mm ${r.sizeMm}`);
    check(r.projection === DASH, `${label} ${r.mark} projection dash`);
    check(r.flangeStandard === DASH || r.flangeStandard === 'API 650 Fig. 5-7', `${label} ${r.mark} flange standard`);
    check(r.pad.length > 0, `${label} ${r.mark} pad cell`);
    check(r.relief.length > 0, `${label} ${r.mark} relief cell`);
    check(r.clock === DASH || /^\d{2}:\d{2}$/.test(r.clock), `${label} ${r.mark} clock ${r.clock}`);
    check(Number.isFinite(r.heightMm) && r.heightMm > 0, `${label} ${r.mark} height ${r.heightMm}`);
    if (r.location === 'Shell') {
      check(r.wall !== DASH, `${label} ${r.mark} shell wall present`);
      check(r.notes !== undefined, `${label} ${r.mark} notes`);
    } else {
      check(r.wall === DASH, `${label} ${r.mark} roof/deck wall dash`);
      check(r.flangeStandard === DASH || r.flangeStandard === 'API 650 Fig. 5-7', `${label} ${r.mark} roof flange standard`);
    }
  }

  // Flange parsing for known register specs and dashes where absent.
  const inlet = s.rows.find((r) => r.code === 'APP-07');
  check(inlet.flangeRating === 'Class 150', `${label} inlet rating`);
  check(inlet.flangeFacing === 'Raised face (RF)', `${label} inlet facing`);
  check(inlet.flangeStandard === DASH, `${label} inlet flange standard dash`);
  const manway = s.rows.find((r) => r.code === 'APP-01-1');
  check(manway.flangeRating === 'Class 150' && manway.flangeStandard === 'API 650 Fig. 5-7' && manway.flangeFacing === DASH, `${label} shell manway flange data`);
  const vent = s.rows.find((r) => r.code === 'APP-10');
  check(vent.flangeRating === DASH && vent.flangeFacing === DASH, `${label} vent nozzle flange dashes`);
  const hatch = s.rows.find((r) => r.code === 'APP-05');
  check(hatch.sizeNps === '8"' && hatch.sizeMm === '203.2', `${label} dip hatch size`);

  // Nozzle marks and orientation against the layout (degrees CCW from +X, clock 12 at +Y).
  for (const it of [...shellLayout, ...roofLayout]) {
    const row = s.rows.find((r) => r.code === it.code && (it.side === 'shell' ? r.location === 'Shell' : r.location !== 'Shell'));
    check(!!row, `${label} row for ${it.code}`);
    const deg = ((it.angle * 180 / Math.PI) % 360 + 360) % 360;
    check(near(row.angleDeg, deg), `${label} ${it.code} angle ${row.angleDeg} vs ${deg}`);
    const from12 = ((90 - deg) % 360 + 360) % 360;
    const mins = Math.round((from12 / 360) * 720) % 720;
    let h = Math.floor(mins / 60); const m = mins % 60; if (h === 0) h = 12;
    check(row.clock === `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, `${label} ${it.code} clock ${row.clock}`);
    if (it.side === 'shell') {
      const op = d.openings.rows.find((x) => x.code === it.baseCode);
      check(near(row.heightMm, Math.round(op.elev * 1000)), `${label} ${it.code} height from opening row`);
    } else {
      check(near(row.heightMm, Math.round(it.elev * 1000)), `${label} ${it.code} height from layout`);
    }
  }
  check(manway.heightMm === Math.round(d.openings.rows[0].elev * 1000), `${label} manway uses 5.7.3 adjusted elevation`);

  // Register size conflicts are shown with the register size and a remark.
  if (d === diesel) {
    const pv = s.rows.find((r) => r.code === 'APP-22');
    check(pv.sizeNps === '6"' && pv.remarks.includes('layout symbol 8"'), `${label} APP-22 register size + conflict note`);
    const ev = s.rows.find((r) => r.code === 'APP-23');
    check(ev.sizeNps === '24"' && ev.remarks.includes('layout symbol 12"'), `${label} APP-23 register size + conflict note`);
    const dr = s.rows.find((r) => r.code === 'APP-45-1');
    check(dr.sizeNps === '4"' && dr.remarks.includes('layout symbol 6"'), `${label} APP-45 register size + conflict note`);
    const rman = s.rows.find((r) => r.code === 'APP-02');
    check(rman.location === 'Roof' && rman.sizeNps === '24"' && rman.sizeMm === '600 NB', `${label} roof manway`);
    const rdoor = s.rows.find((r) => r.code === 'APP-04');
    check(rdoor.sizeNps === DASH && rdoor.sizeMm === '600 x 900', `${label} roof D-door`);
  }

  // Reinforcement check per shell opening, same numbers as the engine.
  check(s.checks.length === s.rows.length, `${label} check row per mark`);
  check(s.checks.length === s.rows.length, `${label} checks align`);
  for (const c of s.checks) {
    const row = s.rows.find((r) => r.mark === c.mark);
    check(!!row, `${label} check mark ${c.mark}`);
    if (row.location !== 'Shell') {
      check(c.checked === false && c.ok === null && c.result === DASH, `${label} ${c.code} roof/deck not checked`);
      check(c.note.includes('engine has no roof/deck opening reinforcement inputs'), `${label} ${c.code} row note names missing inputs`);
      check(c.AReq === null && c.AAvail === null, `${label} ${c.code} roof areas dash`);
      continue;
    }
    const op = d.openings.rows.find((x) => x.code === row.baseCode);
    check(c.checked === true, `${label} ${c.code} shell checked`);
    check(near(c.AReq, op.exempt ? 0 : op.AReq), `${label} ${c.code} A required ${c.AReq}`);
    check(near(c.AAvail, op.AGiven + op.A3), `${label} ${c.code} A available ${c.AAvail}`);
    check(near(c.A1, op.A1) && near(c.A2, op.A2) && near(c.A3, op.A3), `${label} ${c.code} area breakdown`);
    check(c.areaOK === op.pass, `${label} ${c.code} area result`);
    check(c.seamOK === op.seam.ok, `${label} ${c.code} 5.7.3 seam result`);
    check(c.neckOK === op.neckOK && c.weldOK === op.weldOK, `${label} ${c.code} neck / weld result`);
    check(c.ok === (op.pass && op.seam.ok), `${label} ${c.code} overall result`);
    check(c.result === (c.ok ? (op.exempt ? 'PASS (exempt)' : 'PASS') : 'FAIL'), `${label} ${c.code} result text`);
    check(c.clause === '5.7.2.1 / 5.7.3', `${label} ${c.code} clause`);
    check(c.note.includes(op.note), `${label} ${c.code} pad reason`);
    check(typeof c.seam.reqHoriz === 'number' && typeof c.seam.reqVert === 'number', `${label} ${c.code} 5.7.3 values`);
    if (op.exempt) {
      check(c.A3 === 0 && row.pad.startsWith('None required'), `${label} ${c.code} exempt no pad`);
    } else if (op.wPad > 0) {
      check(row.pad.includes(`${op.wPad} mm wide`) && row.pad.includes(`${op.padT} mm thick`) && row.pad.includes(`material ${DASH}`), `${label} ${c.code} pad text`);
      check(c.AAvail >= c.AReq, `${label} ${c.code} area available >= required`);
      check(row.padRequired === true, `${label} ${c.code} pad flag`);
    } else {
      check(row.pad.includes('None required') && row.padRequired === false, `${label} ${c.code} no pad text`);
    }
  }
  check(s.summary.checked === s.summary.shell, `${label} checked count equals shell opening marks`);
  check(s.summary.checked === d.openings.rows.length + 2, `${label} checked count includes 3 manway marks`);
  const exemptMarks = s.checks.filter((c) => c.checked && c.exempt).length;
  check(s.summary.exempt === exemptMarks && s.summary.exempt === d.openings.exempt, `${label} exempt count`);
  check(s.summary.pass === s.summary.shell, `${label} all shell reinforcement PASS`);
  check(s.summary.fail === 0, `${label} no reinforcement FAIL`);
  check(s.summary.notChecked === s.summary.roofDeck, `${label} not checked count`);
  // Pads required count compared with unique pad rows (manway copies each count).
  const padRows = s.rows.filter((r) => r.location === 'Shell' && r.padRequired).length;
  check(s.summary.pads === padRows, `${label} pad count ${s.summary.pads} vs ${padRows}`);

  // NPS 2 exempt rows are called out.
  const small = s.rows.filter((r) => r.location === 'Shell' && (r.baseCode === 'APP-14' || r.baseCode === 'APP-20'));
  check(small.length === 2 && small.every((r) => r.pad.includes('5.7.2.1') && r.relief === DASH), `${label} NPS 2 exempt rows`);

  // Thermal relief on the drain and foam lines; vacuum breaker absent on both pilots.
  const drain = s.rows.find((r) => r.code === 'APP-09');
  const foam = s.rows.find((r) => r.code === 'APP-11');
  check(drain.relief === 'Thermal relief (APP-29)' && foam.relief === 'Thermal relief (APP-29)', `${label} thermal relief on drain and foam`);
  check(s.rows.filter((r) => r.relief !== DASH).length === 2, `${label} only two relief rows linked`);
  check(!s.rows.some((r) => /vacuum breaker/i.test(r.relief)), `${label} no vacuum breaker on pilot`);

  // Register qty larger than modelled positions gets a remark (APP-15 spare qty 2).
  if (d === crude) {
    const spare = s.rows.find((r) => r.code === 'APP-15');
    check(spare.qty === 2 && spare.remarks.includes('Register qty 2'), `${label} spare qty note`);
  }

  // Basis names each gap explicitly.
  const basis = s.basis.join(' ');
  for (const phrase of ['5.7.2', '5.7.3', 'Projection from the shell outside surface', 'Flange standard', 'pad material', 'roof-opening required thickness']) {
    check(basis.includes(phrase), `${label} basis mentions ${phrase}`);
  }

  // Print sheet.
  const html = nozzleScheduleHTML(d);
  check(html.includes('<!doctype html>') && html.includes('</html>'), `${label} print html complete`);
  check(html.includes('Nozzle schedule') && html.includes('Opening reinforcement check'), `${label} print sections`);
  check(html.includes('5.7.2') && html.includes('5.7.3'), `${label} print clauses`);
  check(!/undefined|NaN/.test(html), `${label} print no undefined/NaN`);
  check(html.includes('class="land"'), `${label} print landscape sheet`);
  for (const r of s.rows) {
    check(html.includes(r.mark) && html.includes(r.code), `${label} print has ${r.mark} ${r.code}`);
  }
  check(html.includes(d.inp.projectName) && html.includes(d.inp.tankTag), `${label} print title`);
  return s;
}

const cs = verifyTank(crude, 'crude', { total: 28, shell: 14, roofDeck: 14 });
const ds = verifyTank(diesel, 'diesel', { total: 29, shell: 14, roofDeck: 15 });

// The app page renders the full schedule for both pilots with no missing values.
for (const [label, d, s] of [['crude', crude, cs], ['diesel', diesel, ds]]) {
  const page = renderView('nozzles', d, null);
  check(page.includes('Nozzle schedule') && page.includes('Nozzle &amp; fitting schedule'), `${label} page title`);
  check(page.includes('Opening reinforcement check — API 650 5.7.2 and 5.7.3'), `${label} page check section`);
  check(page.includes('data-action="print-nozzle"'), `${label} page print button`);
  check(!/undefined|NaN/.test(page), `${label} page no undefined/NaN`);
  check(page.includes(d.inp.codeEdition), `${label} page code edition`);
  for (const r of s.rows) {
    check(page.includes(`>${r.mark}<`) && page.includes(r.code), `${label} page has ${r.mark} ${r.code}`);
  }
  for (const c of s.checks) {
    check(page.includes(c.mark) && page.includes(c.clause), `${label} page check ${c.mark}`);
  }
  check(page.includes('PASS'), `${label} page result badge`);
}

// Page tab, wiring and print action are present.
const views = readFileSync(new URL('../src/ui/views.js', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
const printJs = readFileSync(new URL('../src/ui/print.js', import.meta.url), 'utf8');
check(views.includes("nozzles: 'Nozzle schedule'") && views.includes("nozzles', 'boi'"), 'views tab registered');
check(views.includes('function nozzleScheduleTab') && views.includes("case 'nozzles'"), 'views tab renderer');
check(views.includes('data-action="print-nozzle"'), 'page print button');
check(appJs.includes('nozzleScheduleHTML') && appJs.includes("a === 'print-nozzle'"), 'app print action');
check(printJs.includes('export function nozzleScheduleHTML'), 'print sheet export');

console.log(`Nozzle schedule checks passed: ${passed}`);
console.log(`  crude: ${cs.summary.total} marks (${cs.summary.shell} shell, ${cs.summary.roofDeck} roof/deck), ${cs.summary.pass} reinforcement PASS, ${cs.summary.exempt} exempt, pads ${cs.summary.pads}, not checked ${cs.summary.notChecked}`);
console.log(`  diesel: ${ds.summary.total} marks (${ds.summary.shell} shell, ${ds.summary.roofDeck} roof/deck), ${ds.summary.pass} reinforcement PASS, ${ds.summary.exempt} exempt, pads ${ds.summary.pads}, not checked ${ds.summary.notChecked}`);
console.log('ALL NOZZLE SCHEDULE CHECKS PASSED');

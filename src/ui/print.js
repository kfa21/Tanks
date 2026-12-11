// Print-ready report and drawing set generator (opens the browser print dialog).
import * as DW from '../render/drawings.js';
import { fmtMoney } from './views.js';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const n1 = (v) => (Number(v) || 0).toFixed(1);
const n2 = (v) => (Number(v) || 0).toFixed(2);

const CSS = `
@page { size: A4; margin: 14mm 12mm; }
@media screen { body { padding: 22px 26px; max-width: 940px; margin: 0 auto; } }
@page land { size: A4 landscape; margin: 9mm; }
@page land3 { size: A3 landscape; margin: 9mm; }
.land { page: land; }
.land3 { page: land3; }
@media print {
  .land .draw svg { max-height: 160mm; }
  .land3 .draw svg { max-height: 255mm; }
}
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10px; color: #111827; line-height: 1.45; margin: 0; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 14px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #0f172a; }
h3 { font-size: 11.5px; margin: 12px 0 4px; }
p { margin: 4px 0; }
ul, ol { margin: 4px 0 4px 16px; padding: 0; }
li { margin: 2px 0; }
table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-size: 8.6px; }
th, td { border: 0.6px solid #94a3b8; padding: 2.6px 4px; text-align: left; vertical-align: top; }
th { background: #e2e8f0; font-weight: 600; }
td.num, td.n { text-align: right; }
.cover { border: 2px solid #0f172a; padding: 18px; margin-bottom: 12px; }
.cover .sub { font-size: 12px; color: #334155; }
.meta { display: flex; gap: 18px; flex-wrap: wrap; font-size: 9px; margin-top: 10px; color: #334155; }
.kpis { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
.kpi { border: 0.6px solid #94a3b8; padding: 6px 8px; min-width: 110px; }
.kpi b { display: block; font-size: 13px; }
.pb { page-break-before: always; }
.draw { width: 100%; page-break-inside: avoid; margin-bottom: 8px; }
.draw svg { width: 100%; height: auto; }
.avoid { page-break-inside: avoid; }
.tot td { font-weight: 700; }
.note { font-size: 8px; color: #475569; }
.sign { display: flex; gap: 30px; margin-top: 40px; }
.sign div { flex: 1; border-top: 0.8px solid #0f172a; padding-top: 4px; font-size: 9px; }
`;

// Rim seals, written once for the report and the proposal. The seal names,
// materials, lengths and tolerances come from the seal object that the Roof tab
// shows; the rate and the amount come from the priced BOQ lines H-01 and H-02.
function sealBlock(d) {
  const s = d.seals;
  if (!s || !s.required) return '';
  const boq = d.boq;
  const h1 = boq.items.find((i) => i.code === 'H-01');
  const h2 = boq.items.find((i) => i.code === 'H-02');
  const total = (h1 ? h1.amount : 0) + (h2 ? h2.amount : 0);
  const rows = [
    ['Primary', esc(s.primaryName), esc(s.primaryMaterial), `${n1(s.primary)} m`, h1 ? fmtMoney(h1.rate, boq) : '—', h1 ? fmtMoney(h1.amount, boq) : '—'],
    ['Secondary', h2 ? esc(s.secondaryName) : 'None selected', h2 ? esc(s.secondaryMaterial) : '—', h2 ? `${n1(s.secondary)} m` : '—', h2 ? fmtMoney(h2.rate, boq) : '—', h2 ? fmtMoney(h2.amount, boq) : '—'],
    ['<b>Total</b>', '', '', `${n1(s.primary + s.secondary)} m`, '', `<b>${fmtMoney(total, boq)}</b>`],
  ];
  const note = `Rim gap ${s.gap * 1000} mm; gap tolerance +100/-0 mm, no gaps above 3 mm over 300 mm. ${s.overridden ? 'Manual seal choice, not the recommendation.' : 'Matches the recommended seal for this roof and product.'}`;
  return `<div class="avoid"><h3>Rim seals</h3>${ptbl(['Stage', 'Seal', 'Material', 'Length', 'Rate', 'Amount'], rows)}<p class="note">${esc(note)}</p></div>`;
}

function ptbl(head, rows) {
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function reportHTML(d) {
  const { geo, shell, boq, civil, schedule, weld, fire, cp, leak } = d;
  const cover = `
  <div class="cover">
    <h1>${esc(d.inp.projectName || 'Tank Package')}</h1>
    <div class="sub">Storage tank design, estimation & construction package</div>
    <h2 style="border:none;margin:10px 0 2px">${esc(d.tt.name)} — ${n2(geo.D)} m dia × ${n2(geo.H)} m high</h2>
    <div class="sub">${esc(d.fluid.name)} · ${n0(geo.capacity)} m³ gross · ${n0(geo.working)} m³ working</div>
    <div class="meta">
      <span>Client: ${esc(d.inp.client || '-')}</span>
      <span>Location: ${esc(d.inp.location || '-')}</span>
      <span>Tank: ${esc(d.inp.tankTag)}</span>
      <span>Doc: ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)}</span>
      <span>Date: ${esc(d.inp.startDate)}</span>
    </div>
    <div class="kpis">
      <div class="kpi">Total steel<b>${n1(d.quantities.totalSteel)} t</b></div>
      <div class="kpi">Package cost<b>${fmtMoney(boq.total, boq)}</b></div>
      <div class="kpi">Cost / m³<b>${fmtMoney(boq.costPerM3, boq)}</b></div>
      <div class="kpi">Rate / tonne<b>${fmtMoney(boq.rates.overall, boq)}</b></div>
      <div class="kpi">Mechanical / tonne<b>${fmtMoney(boq.rates.mechanical, boq)}</b></div>
      <div class="kpi">Programme<b>${schedule.projectDur} days</b></div>
    </div>
  </div>`;

  const designBasis = d.docs.basis.map((s) => `
    <h2>${esc(s.h)}</h2>
    ${(s.p || []).map((p) => `<p>${esc(p)}</p>`).join('')}
    ${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    ${s.table ? ptbl(s.table.head, s.table.rows.map((r) => r.map((c) => esc(c)))) : ''}`).join('');

  const checks = `<h2>Compliance & screening checks</h2>${ptbl(['Check', 'Required', 'Provided', 'Status', 'Note'],
    d.checks.map((c) => [esc(c.item), esc(c.required), esc(c.provided), c.ok ? 'PASS' : 'CHECK', `<span class="note">${esc(c.note)}</span>`]))}`;

  const shellTable = `<h2>Shell course schedule</h2>${ptbl(
    ['Course', 'Elev.', 'Height', 'H', 't design', 't test', 't req.', 't min', 't provided', 'Governed by', 'Plates', 'Weight kg'],
    shell.courses.map((c) => [c.no, n2(c.elevBottom), n2(c.height), n2(c.Hx), n2(c.tDesign), n2(c.tTest), n2(c.tReq), n2(c.tMin), `<b>${c.t}</b>`, esc(c.governedBy), c.nPlates, n0(c.weight)]),
  )}<p class="note">API 650 §5.6.3.2 one-foot method. D and H in metres, stress in MPa, thickness in mm, corrosion allowance added.</p>`;

  const roofBottom = `<h2>Roof & bottom</h2>${ptbl(['Parameter', 'Roof', 'Bottom / annular'], [
    ['Type', esc(d.roof.shape), d.bottom.annular ? 'Flat / cone up to sump + annular ring' : 'Flat / cone up to sump, sketch plates (no annular ring)'],
    ['Thickness', `${d.roof.deckT} mm${d.roof.roofManual ? ' (manual)' : ''}`, d.bottom.annular ? `${d.bottom.tBottom} mm / ${d.bottom.tAnn} mm${d.bottom.tAnnManual ? ' (manual)' : ''}` : `${d.bottom.tBottom} mm${d.bottom.tBottomManual ? ' (manual)' : ''}`],
    ['Area', `${n0(d.roof.plateArea)} m²`, d.bottom.annular ? `${n0(d.bottom.innerArea)} m² + ${n0(d.bottom.annArea)} m²` : `${n0(d.bottom.innerArea)} m²`],
    ['Weight', `${n0(d.roof.weight)} kg`, `${n0(d.bottom.weight)} kg`],
    ['Details', esc(d.roof.description), d.bottom.annular ? `Annular ${d.bottom.wAnn} mm wide, slope ${n2(d.bottom.slopePct)}%` : `${d.bottom.sketchPlates} sketch plates, slope ${n2(d.bottom.slopePct)}%`],
  ])}${sealBlock(d)}`;

  const civilNote = (boq.clientScope || []).some((s) => s.id === 'civil') ? '<p class="note">By the client. The civil quantities below describe the design and are not in this price.</p>' : '';
  const civilTxt = `<h2>Civil, foundation & bund</h2>${civilNote}${ptbl(['Item', 'Quantity'], [
    ['Ringwall', `${n2(civil.ringW)} m × ${n2(civil.ringH)} m, ${n1(civil.ringVolume)} m³ M30`],
    ['Reinforcement', `${n0(civil.rebarKg)} kg`],
    ['Excavation / backfill', `${n0(civil.excavation)} / ${n0(civil.backfill)} m³`],
    ['Bearing pressure', `${n1(civil.pressure)} kPa of ${n1(civil.bearing)} kPa allowed`],
    ['Bund capacity', `${n0(d.bund.capacity)} m³, wall ${n2(d.bund.wallH)} m`],
    ['Bund lining', `${n0(d.bund.liningArea)} m²`],
  ])}`;

  const clientSystemIds = (boq.clientScope || []).map((s) => s.id);
  const systemsNote = clientSystemIds.includes('cp')
    ? '<p class="note">CP is by the client and is not in this price. The CP design below is shown for coordination.</p>'
    : '';
  const systemsTxt = `<h2>Fire, CP & leak detection</h2>${systemsNote}${ptbl(['System', 'Design'], [
    ['Foam', fire.needsFoam ? `${n0(fire.foamSolution)} L/min of ${fire.foamPct}% solution, ${n0(fire.foamStock)} L stock` : 'Not required for this product'],
    ['Fire water', `${n0(fire.waterDemand)} L/min, ${n0(fire.waterStorage)} m³ storage`],
    ['CP', `${cp.internalAnodes + cp.externalAnodes} anodes, rectifier ${cp.rectifierA} A / ${cp.rectifierV} V, ${cp.schemeName.toLowerCase()}, ${cp.testPoints} test points`],
    ['Leak detection', `${leak.mode}, ${leak.schemeName.toLowerCase()}, ${leak.sensors} sensors, ${leak.sumps} sump${leak.sumps > 1 ? 's' : ''}, ${leak.wells} wells`],
  ])}`;

  const weldTxt = `<h2>Weld plan & NDT</h2>${ptbl(['Parameter', 'Value'], [
    ['Total weld length', `${n0(weld.totalLength)} m`],
    ['Consumables', `${n0(weld.consumablesKg)} kg`],
    ['Welding man-hours', `${n0(weld.weldingMH)}`],
    ['RT / UT / PT', `${n1(weld.rtLength)} m / ${n1(weld.utLength)} m / ${n1(weld.ptLength)} m`],
    ['Vacuum box', `${n1(weld.vacuumLength)} m`],
    ['WPS', weld.wps.map((w) => w.no).join(', ')],
  ])}`;

  const boqRows = boq.items.map((i) => [esc(i.code), esc(i.desc), esc(i.unit), n2(i.qty), fmtMoney(i.rate, boq), fmtMoney(i.amount, boq)]);
  const clientRows = boq.clientScope || [];
  const clientTxt = clientRows.length
    ? ptbl(['Client-supplied service — excluded', 'Lines', 'Amount'], clientRows.map((s) => [esc(s.label), s.lines, fmtMoney(s.amount, boq)]))
      + `<p class="note">${fmtMoney(boq.excludedTotal, boq)} of work above is supplied by the client and is not in the total.</p>`
    : '';
  const boqTxt = `<h2 class="pb">Bill of Quantities</h2>${ptbl(['Code', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], boqRows)}
  ${clientTxt}
  ${ptbl(['Summary', 'Amount'], [
    ['Subtotal', fmtMoney(boq.subtotal, boq)],
    ['Engineering & documentation', fmtMoney(boq.engineering, boq)],
    ['Mobilisation', fmtMoney(boq.mobilisation, boq)],
    ['Contingency 5%', fmtMoney(boq.contingency, boq)],
    [`Tax ${Math.round(boq.taxPct * 100)}%`, fmtMoney(boq.tax, boq)],
    ['Overall rate per tonne (all-in)', fmtMoney(boq.rates.overall, boq)],
    ['Mechanical rate per tonne (excl. civil, electrical, instruments)', fmtMoney(boq.rates.mechanical, boq)],
    ['<b>Total</b>', `<b>${fmtMoney(boq.total, boq)}</b>`],
  ])}`;

  // The inspection scope is the same list that the ITP tab and the BOQ show,
  // with the priced amounts taken from the BOQ lines for the same codes.
  const insp = d.inspection;
  const inspLine = (code) => boq.items.find((i) => i.code === code);
  const inspTxt = insp ? `${ptbl(['Code', 'Inspection / test item', 'Unit', 'Qty', 'Rate', 'Amount'],
    insp.items.map((i) => {
      const line = inspLine(i.code);
      return line
        ? [esc(i.code), esc(line.desc), esc(line.unit), n0(line.qty), fmtMoney(line.rate, boq), fmtMoney(line.amount, boq)]
        : [esc(i.code), esc(i.desc), esc(i.unit), n0(i.qty), '—', 'client scope'];
    }))}
    <p class="note">Test water ${n0(insp.water.volume)} m³ supplied by the ${insp.water.by === 'client' ? 'client at the site boundary' : 'contractor'}; fill ${n1(insp.water.fillHours)} h, hold ${insp.water.holdHours} h, drain ${n1(insp.water.drainHours)} h (${insp.water.durationDays} working days). ${insp.dimensional.points} dimensional points, capacity table at ${insp.calibration.steps} steps of 100 mm, settlement at ${insp.settlement.points} points in ${insp.settlement.rounds} rounds.</p>` : '';
  const itpTxt = `<h2 class="pb">Inspection & Test Plan</h2>${ptbl(['No.', 'Activity', 'Reference', 'Acceptance', 'Pt'],
    d.docs.itp.map((r) => [esc(r.no), esc(r.act), esc(r.ref), esc(r.acc), r.pt]))}
  ${inspTxt}
  <h2>QC / testing plan</h2>${ptbl(['No.', 'Test', 'Standard', 'Stage', 'Acceptance'], d.docs.qc.map((r) => [esc(r.no), esc(r.test), esc(r.std), esc(r.stage), esc(r.acc)]))}`;

  const methodTxt = `<h2 class="pb">Construction methodology</h2>${d.docs.methodology.map((s) => `<h3>${esc(s.no)} ${esc(s.title)}</h3>${s.paras.map((p) => `<p>${esc(p)}</p>`).join('')}<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`).join('')}`;

  const schedTxt = `<div class="pb land"><h2>Project schedule</h2><p>${schedule.projectDur} working days, ${esc(schedule.start)} to ${esc(schedule.end)}. Peak manpower ${schedule.peakManpower}.</p>
  <div class="draw">${DW.ganttSVG(d)}</div>
  ${ptbl(['ID', 'Activity', 'Days', 'Start', 'Finish', 'Critical'], schedule.tasks.map((t) => [t.id, esc(t.name), t.dur, esc(t.start), esc(t.finish), t.critical ? 'Yes' : '-']))}</div>`;

  const drawings = [
    ['Elevation', DW.elevationSVG(d)],
    ['Plan', DW.planSVG(d)],
    ['Foundation', DW.foundationSVG(d)],
    ['Bund', DW.bundSVG(d)],
    ['Fire & foam', DW.foamSVG(d)],
    ['CP & leak detection', DW.cpSVG(d)],
    ['Shell plate layout', DW.shellLayoutSVG(d)],
    ['Bottom & annular layout', DW.bottomLayoutSVG(d)],
    ['Roof layout', DW.roofLayoutSVG(d)],
    ['Weld joint map', DW.weldMapSVG(d)],
  ].map(([t, s]) => `<div class="pb land"><h2>${esc(t)}</h2><div class="draw">${s}</div></div>`).join('');

  const deliverables = `<h2 class="pb">Deliverable register</h2>${ptbl(['Doc.', 'Title'], d.deliverables.map((x) => [esc(x.no), esc(x.title)]))}
  <h2>Sign-off</h2><div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
  <p class="note">Generated by TankForge. Parametric design for tender / preliminary engineering. Verify against the governing code edition, project specification and geotechnical report before construction.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.inp.docNo)} - ${esc(d.inp.tankTag)} - Design Report</title><style>${CSS}</style></head><body>
  ${cover}${designBasis}${checks}${shellTable}${roofBottom}${civilTxt}${systemsTxt}${weldTxt}${boqTxt}${itpTxt}${methodTxt}${schedTxt}${drawings}${deliverables}
  </body></html>`;
}

export function proposalHTML(d) {
  const p = d.proposal;
  if (!p) return reportHTML(d);
  const M = (v) => fmtMoney(v, d.boq);
  const mx = (v) => (v === '●' ? '<b>●</b>' : v === '○' ? '○' : '—');
  const opt = (id) => p.options.find((o) => o.id === id) || p.options[0];
  const turnkey = opt('C');

  const cover = `
  <div class="cover">
    <h1>Commercial &amp; Technical Proposal</h1>
    <div class="sub">${esc(d.inp.projectName || 'Tank Package')}${d.inp.client ? ' · ' + esc(d.inp.client) : ''}</div>
    <h2 style="border:none;margin:10px 0 2px">${esc(p.tank.type)} — ${n2(p.tank.D)} m dia × ${n2(p.tank.H)} m high</h2>
    <div class="sub">${esc(p.tank.fluid)} · ${n0(p.tank.capacity)} m³ gross · ${n0(p.tank.working)} m³ working</div>
    <div class="meta">
      <span>Ref: ${esc(p.reference)}</span><span>Date: ${esc(p.date)}</span>
      <span>Site: ${esc(p.city)}, ${esc(p.country)}</span><span>Currency: ${esc(p.currency)}</span>
      <span>Validity: ${p.validityDays} days</span>
    </div>
    <div class="kpis">
      <div class="kpi">Turnkey (ex-VAT)<b>${M(turnkey.amount)}</b></div>
      <div class="kpi">Tank package<b>${M(opt('B').amount)}</b></div>
      <div class="kpi">Supply only<b>${M(opt('A').amount)}</b></div>
      <div class="kpi">Total steel<b>${n1(p.tank.tonnes)} t</b></div>
      <div class="kpi">Rate / tonne<b>${M(p.rates.overall)}</b></div>
      <div class="kpi">Mechanical / tonne<b>${M(p.rates.mechanical)}</b></div>
      <div class="kpi">Programme<b>${d.schedule.projectWeeks} weeks</b></div>
    </div>
  </div>`;

  const options = `<h2>1. Commercial options</h2>${ptbl(['Option', 'Scope', 'Basis', `Price (${esc(p.currency)})`],
    p.options.map((o) => [`<b>${o.id}</b>`, esc(o.name), esc(o.note), `<b>${M(o.amount)}</b>`]))}
    <p class="note">Budgetary, ex-VAT. VAT at ${Math.round((d.boq.taxPct || 0.1) * 100)}% is added on the invoice. ${esc(turnkey.name)} — the scope is set out in section 2.</p>
    <h3>Rate per tonne</h3>${ptbl(['Metric', 'Per tonne of steel'], [
      [(d.boq.clientScope || []).length ? 'Overall, all-in — this package, client scope excluded' : 'Overall, all-in (civil, systems, engineering, contingency and tax included)', M(p.rates.overall)],
      ['Mechanical only (civil, electrical and instrumentation excluded)', M(p.rates.mechanical)],
      ['Mechanical, direct cost only', M(p.rates.mechanicalDirect)],
      ['Total fabricated steel', `${n1(p.rates.tonnes)} t`],
    ])}
    <h3>Price build-up</h3>${ptbl(['Cost element', 'A · Supply only', 'B · Supply + erect', 'C · Turnkey'],
      [...p.buildUp.rows.map((r) => [esc(r.label), r.A ? M(r.A) : '—', r.B ? M(r.B) : '—', r.C ? M(r.C) : '—']),
        ['Subtotal', M(p.buildUp.subtotal.A), M(p.buildUp.subtotal.B), M(p.buildUp.subtotal.C)],
        [`Commercial uplift ${p.buildUp.uplift.pct}%`, M(p.buildUp.uplift.A), M(p.buildUp.uplift.B), '—'],
        ['<b>Quoted price (ex-VAT)</b>', `<b>${M(p.buildUp.totals.A)}</b>`, `<b>${M(p.buildUp.totals.B)}</b>`, `<b>${M(p.buildUp.totals.C)}</b>`]])}
    <p class="note">The splits behind this build-up are estimating assumptions (see the cost basis table). Adjust them to firm shop and subcontract quotes before issue.</p>`;

  const technical = `<h2>2. Technical scope</h2>${ptbl(['Discipline', 'Scope of work', 'Deliverables'],
    p.technicalScope.map((s) => [esc(s.area), esc(s.scope), esc(s.deliverable)]))}${sealBlock(d)}`;

  const commercial = `<h2>3. Commercial scope &amp; terms</h2>${ptbl(['Item', 'Basis'], p.commercialScope.map((s) => [esc(s.item), esc(s.detail)]))}`;

  const matrix = `<h2>4. Scope matrix</h2>${ptbl(['Activity', 'A · Supply only', 'B · Supply + erect', 'C · Turnkey'],
    p.matrix.map((r) => [esc(r.activity), mx(r.A), mx(r.B), mx(r.C)]))}
    <p class="note">${esc(p.matrixLegend)}</p>`;

  const inclExc = `<h2>5. Inclusions and exclusions</h2>${ptbl(['Included', 'Excluded'],
    Array.from({ length: Math.max(p.inclusions.length, p.exclusions.length) }, (_, i) => [esc(p.inclusions[i] || ''), esc(p.exclusions[i] || '')]))}`;

  const method = `<h2>6. Construction method</h2>
    <p><b>Shell erection:</b> ${esc(p.construction.recommendation.name)} — ${esc(p.construction.recommendation.when)}</p>
    <ul>${p.construction.recommendation.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p><b>Roof:</b> ${esc(p.construction.roof.name)} — ${esc(p.construction.roof.when)}</p>
    <ul>${p.construction.roofWhy.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${ptbl(['Method', 'Applicability', 'Cost', 'Programme', 'Risk'],
      p.construction.catalog.map((m) => [esc(m.name), esc(m.bestFor || m.when), esc(m.cost), esc(m.schedule), esc(m.risk)]))}
    <h3>Lifting plan</h3>${ptbl(['Parameter', 'Value'], [
      ['Heaviest lift', `${n1(p.construction.lifts.heaviest)} t`],
      ['Roof package', `${n1(p.construction.lifts.roofPackage)} t`],
      ['Recommended crane', esc(p.construction.lifts.crane)],
      ['Working radius', `${n1(p.construction.lifts.radius)} m`],
      ['Crane mobilisation (budget)', M(p.construction.lifts.cost)],
    ])}`;

  const pay = p.paymentPlan;
  const paymentSection = pay ? `<h2 class="pb">7. Payment schedule — material fully funded</h2>
    <p class="note">Material ${M(pay.materialValue)} · ${pay.materialShare}% of the price · material payments ${pay.materialFundedPct}%</p>
    ${ptbl(['No', 'Milestone', '%', `Amount (${esc(p.currency)})`, 'Trigger'], pay.milestones.map((m) => [m.no, esc(m.milestone), `${m.pct}%`, M(m.amount), esc(m.trigger)]))}
    ${ptbl(['', 'Total', '%', 'Amount'], [['', '<b>Total</b>', `<b>${pay.totalPct}%</b>`, `<b>${M(pay.totalAmount)}</b>`],
      ['', pay.retentionPct > 0 ? 'Retention held, released on the defect liability certificate' : 'Retention held', pay.retentionPct > 0 ? `−${pay.retentionPct}%` : '0%', pay.retentionAmount > 0 ? `−${M(pay.retentionAmount)}` : '—'],
      ['', '<b>Net payable in the milestones</b>', '', `<b>${M(pay.netContract)}</b>`]])}
    <ul>${pay.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const lg = p.logistics;
  const transport = lg ? `<h2 class="pb">9. Transport plan — ${esc(lg.fab.name)} to ${esc(lg.site.name)}</h2>
    ${ptbl(['Parameter', 'Value'], [
      ['Prefabrication city', esc(lg.fab.name)],
      ['Load-out port', esc(lg.fab.port)],
      ['Construction city', esc(lg.site.name)],
      ['Discharge port', esc(lg.site.port)],
      ['Mode', lg.mode === 'none' ? 'None — same city' : lg.mode === 'sea' ? 'Sea freight (break-bulk)' : lg.mode === 'air' ? 'Air freight' : 'Road / trailer'],
      ['Direct / chargeable distance', `${lg.straightKm} km / ${lg.mainKm} km`],
      ['Transit time', `${lg.transitDays} days including clearance`],
      ['Cargo mass', `${lg.tonnes} t`],
      ['Customs duty', `${lg.dutyRate}% of CIF`],
      ['Insurance', `${lg.insurancePct}% of CIF`],
    ])}
    ${ptbl(['Cost line', 'Basis', `Amount (${esc(p.currency)})`], [...lg.rows.map((r) => [esc(r.label), esc(r.basis), r.amount ? M(r.amount) : '—']),
      ['<b>Total</b>', `${lg.tonnes} t shipped`, `<b>${M(lg.total)}</b>`]])}
    <ul>${lg.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const au = p.automation;
  const automation = au ? `<h2 class="pb">12. Automation &amp; robotics plan</h2>
    <p class="note">${au.adopted.length} of ${au.measures.length} measures selected. ${au.mhSavedPct}% of site man-hours and ${au.daysSaved} programme days removed.</p>
    ${ptbl(['Measure', 'Man-hours saved', 'Days', 'Cost', 'Net saving', 'In plan'], au.measures.map((m) => [
      esc(m.name), `${m.mhPct}% (${n0(m.savedMH)} h)`, `${m.days}`, m.cost ? M(m.cost) : '—', M(m.net), m.selected ? 'Yes' : m.applies ? 'No' : 'Not applicable',
    ]))}
    ${ptbl(['Result', 'Value'], [
      ['Site man-hours', `${n0(au.baselineMH)} → ${n0(au.manhoursAfter)}`],
      ['Peak manpower', `${au.peakManpower} → ${au.peakAfter}`],
      ['Programme', `${d.schedule.projectDur} → ${au.programmeAfter} days`],
      ['Automation spend', M(au.cost)],
      ['Labour and delay saved', M(au.savings)],
      ['Net benefit', M(au.net)],
    ])}
    <ul>${au.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const sourcing = `<h2 class="pb">8. Fabrication location study — ${esc(p.sourcing.site ? p.sourcing.site.name : p.city)} site</h2>${ptbl(
    ['Option', 'Transport', `Landed cost (${esc(p.currency)})`, 'Δ vs local', 'Lead time', 'Comment'],
    p.sourcing.options.map((s) => [esc(s.name), esc(s.mode), M(s.amount), s.delta === 0 ? 'baseline' : `${s.delta > 0 ? '+' : '−'}${M(Math.abs(s.delta))}`, `${s.leadTotal} w`, esc(s.note)]),
  )}<p><b>Recommendation:</b> ${esc(p.sourcing.recommendation.text)}</p>
  <p class="note">Selected route in the Transport plan (section 9): <b>${esc(lg ? lg.fab.name : '')}</b> to ${esc(lg ? lg.site.name : '')} — <b>${M(lg ? lg.total : 0)}</b>. The route rows in section 9 add up to the same transport total for that city pair.</p>
  <p class="note">Each option is a prefabrication city for the site city set in the Transport tab. Freight, duty, insurance, documentation and transit days come from the same route model as the Transport tab, so a city pair shows the same figures in both pages. VAT excluded.</p>
  <h3>Cost basis used</h3>${ptbl(['Assumption', 'Value'], [
    ['Supply &amp; fabrication share of installed steelwork', `${p.priceBasis.supplyShare}%`],
    ['Appurtenances &amp; seals in supply-only', `${p.priceBasis.appurtShare}%`],
    ['Engineering fee in supply-only', `${p.priceBasis.engShare}%`],
    ['Mobilisation in supply + erection', `${p.priceBasis.mobShare}%`],
    ['Commercial uplift on options A and B', `${p.priceBasis.uplift}%`],
    ['Import re-assembly allowance', `${p.priceBasis.importAssembly}% of local fabrication`],
    ['Customs duty — non-GCC origin', `${p.priceBasis.duty}%`],
    ['Minimum saving to recommend an import', `${p.priceBasis.threshold}%`],
    ['Volume discount cap', `${p.priceBasis.scaleCap}% (${p.priceBasis.scale}% applied at this tonnage)`],
    ['Fabrication index KSA / UAE / India', `${p.priceBasis.fab.ksa}% / ${p.priceBasis.fab.uae}% / ${p.priceBasis.fab.ind}% of the local index`],
    ['Transport model', `road ${M(p.priceBasis.transportModel.roadPerTKm)}/t·km (min ${M(p.priceBasis.transportModel.roadMinPerT)}/t), sea ${M(p.priceBasis.transportModel.seaPerTKm)}/t·km (min ${M(p.priceBasis.transportModel.seaMinPerT)}/t) plus ${M(p.priceBasis.transportModel.portPerT)}/t port, air ${M(p.priceBasis.transportModel.airPerTKm)}/t·km`],
  ])}
  <h3>On-site rolling machine</h3>${ptbl(['Parameter', 'Value'], [
    ['Required', p.sourcing.rolling.needed ? 'Yes' : 'No — shop rolling'],
    ['Machine', esc(p.sourcing.rolling.spec)],
    ['Footprint / mass', esc(p.sourcing.rolling.footprint)],
    ['Crew', esc(p.sourcing.rolling.crew)],
    ['Output', esc(p.sourcing.rolling.output)],
    ['Mobilisation (budget)', M(p.sourcing.rolling.mobilisation)],
    ['Monthly rental (budget)', M(p.sourcing.rolling.monthly)],
  ])}<p class="note">${esc(p.sourcing.rolling.reason)} ${esc(p.sourcing.rolling.note)}</p>`;

  const attachments = `<h2 class="pb">10. Attachment register</h2>${ptbl(
    ['Group', 'Code', 'Item', 'Specification', 'Qty', 'Unit', 'Rate', 'Amount'],
    p.attachments.map((a) => [esc(a.group), esc(a.code), esc(a.desc), esc(a.spec), a.qty, esc(a.unit), M(a.rate), M(a.amount)]),
  )}<p class="note">Attachment total ${M(p.attachmentTotal)}. Rim seals, foam pourers, cathodic protection, the ATG and the independent overfill switch are priced separately.</p>`;

  const boi = p.boughtOut ? `<h2 class="pb">11. Brought-out items</h2>${ptbl(
    ['Category', 'Code', 'Item', 'Qty', 'Unit', 'Rate', 'Amount'],
    p.boughtOut.items.map((a) => [esc(a.category), esc(a.code), esc(a.desc), n2(a.qty), esc(a.unit), M(a.rate), M(a.amount)]),
  )}<p class="note">Brought-out total ${M(p.boughtOut.total)} — ${Math.round(p.boughtOut.shareOfDirect * 100)}% of the direct cost. Plates, structural steel, nozzles, ladders, stairways, drains and insulation clips are shop fabricated and excluded from this list.</p>` : '';

  const assumptions = `<h2 class="pb">13. Assumptions &amp; clarifications</h2><ul>${p.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    <h2>14. Sign-off</h2><div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
    <p class="note">Budgetary proposal generated from the parametric design. Firm quotation requires vendor plate prices, freight and duty confirmation, a geotechnical report and the client specification.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.reference)} - Proposal</title><style>${CSS}</style></head><body>
  ${cover}${options}${technical}${commercial}${matrix}${inclExc}${method}${paymentSection}${sourcing}${transport}${attachments}${boi}${automation}${assumptions}
  </body></html>`;
}

export function drawingsHTML(d) {
  const items = [
    ['General arrangement - elevation', DW.elevationSVG(d)],
    ['Plan', DW.planSVG(d)],
    ['Shell plate layout', DW.shellLayoutSVG(d)],
    ['Bottom & annular plate layout', DW.bottomLayoutSVG(d)],
    ['Roof layout', DW.roofLayoutSVG(d)],
    ['Foundation - ringwall section', DW.foundationSVG(d)],
    ['Dyke / bund arrangement', DW.bundSVG(d)],
    ['Fire & foam schematic', DW.foamSVG(d)],
    ['Cathodic protection & leak detection', DW.cpSVG(d)],
    ['Weld joint map', DW.weldMapSVG(d)],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.inp.docNo)} drawing set</title><style>${CSS}</style></head><body>
  <div class="land3"><h1>${esc(d.inp.projectName || 'Tank Package')}</h1>
  <p class="note">${esc(d.tt.name)} · ${n2(d.geo.D)} m × ${n2(d.geo.H)} m · Dwg ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)}</p></div>
  ${items.map(([t, s]) => `<div class="pb land3"><h2>${esc(t)}</h2><div class="draw">${s}</div></div>`).join('')}
  </body></html>`;
}

export function boqHTML(d) {
  const { boq } = d;
  const clientRows = boq.clientScope || [];
  const clientTxt = clientRows.length
    ? ptbl(['Client-supplied service — excluded', 'Lines', 'Amount'], clientRows.map((s) => [esc(s.label), s.lines, fmtMoney(s.amount, boq)]))
      + `<p class="note">${fmtMoney(boq.excludedTotal, boq)} of work is supplied by the client and is not in the total. Untick a service in the app to bring it back into the price.</p>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>BOQ ${esc(d.inp.docNo)}</title><style>${CSS}</style></head><body>
  <h1>Bill of Quantities</h1>
  <p>${esc(d.inp.projectName)} · ${esc(d.tt.name)} · ${n2(d.geo.D)} × ${n2(d.geo.H)} m · ${esc(d.fluid.name)}</p>
  ${ptbl(['Code', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], boq.items.map((i) => [esc(i.code), esc(i.desc), esc(i.unit), n2(i.qty), fmtMoney(i.rate, boq), fmtMoney(i.amount, boq)]))}
  ${clientTxt}
  ${ptbl(['Summary', 'Amount'], [['Subtotal', fmtMoney(boq.subtotal, boq)], ['Engineering', fmtMoney(boq.engineering, boq)], ['Mobilisation', fmtMoney(boq.mobilisation, boq)], ['Contingency', fmtMoney(boq.contingency, boq)], ['Tax', fmtMoney(boq.tax, boq)], ['<b>Total</b>', `<b>${fmtMoney(boq.total, boq)}</b>`], ['Overall rate per tonne', fmtMoney(boq.rates.overall, boq)], ['Mechanical rate per tonne', fmtMoney(boq.rates.mechanical, boq)]])}
  </body></html>`;
}

// Tank farm summary: one page per view of the whole battery, with a line per
// tank and a priced detail block for each tank.
export function farmHTML(designs) {
  const list = (designs || []).filter(Boolean);
  if (!list.length) return '<!doctype html><html><body><p>No tanks.</p></body></html>';
  const first = list[0];
  const boq = first.boq;
  const M = (v) => fmtMoney(v, boq);
  const sum = list.reduce((a, d) => ({
    gross: a.gross + d.geo.capacity, working: a.working + d.geo.working,
    steel: a.steel + d.quantities.totalSteel, cost: a.cost + d.boq.total,
    excl: a.excl + (d.boq.excludedTotal || 0), days: Math.max(a.days, d.schedule.projectDur),
  }), { gross: 0, working: 0, steel: 0, cost: 0, excl: 0, days: 0 });

  const cover = `<div class="cover">
    <h1>${esc(first.inp.projectName || 'Tank Farm')}</h1>
    <div class="sub">Tank farm summary — design, quantities and price</div>
    <div class="meta">
      <span>Client: ${esc(first.inp.client || '-')}</span>
      <span>Location: ${esc(first.inp.location || '-')}</span>
      <span>Tanks: ${list.length}</span>
      <span>Currency: ${esc(boq.currency)}</span>
      <span>Date: ${esc(first.inp.startDate)}</span>
    </div>
    <div class="kpis">
      <div class="kpi">Total tanks<b>${list.length}</b></div>
      <div class="kpi">Gross capacity<b>${n0(sum.gross)} m³</b></div>
      <div class="kpi">Working capacity<b>${n0(sum.working)} m³</b></div>
      <div class="kpi">Total steel<b>${n1(sum.steel)} t</b></div>
      <div class="kpi">Package total<b>${M(sum.cost)}</b></div>
      <div class="kpi">Cost / m³<b>${M(sum.cost / Math.max(sum.working, 1))}</b></div>
      <div class="kpi">Longest programme<b>${sum.days} days</b></div>
    </div>
  </div>`;

  const rows = list.map((d) => [
    esc(d.inp.tankTag), esc(d.fluid.name), esc(d.tt.short),
    `${n2(d.geo.D)} × ${n2(d.geo.H)}`, n0(d.geo.capacity), n0(d.geo.working),
    n1(d.quantities.totalSteel), M(d.boq.total), M(d.boq.costPerM3),
    `${Math.round((d.boq.total / Math.max(sum.cost, 1)) * 100)}%`,
  ]);
  rows.push(['<b>Total</b>', '', '', '', `<b>${n0(sum.gross)}</b>`, `<b>${n0(sum.working)}</b>`, `<b>${n1(sum.steel)}</b>`, `<b>${M(sum.cost)}</b>`, M(sum.cost / Math.max(sum.working, 1)), '100%']);
  const summary = `<h2>1. Farm summary</h2>${ptbl(
    ['Tank', 'Product', 'Configuration', 'D × H (m)', 'Gross m³', 'Working m³', 'Steel t', 'Package', 'Cost / m³', 'Share'],
    rows,
  )}<p class="note">Prices are the package totals of each tank, all in ${esc(boq.currency)}. ${sum.excl > 0 ? `${M(sum.excl)} of client-supplied scope is excluded from these totals.` : 'No client-supplied scope is excluded.'} VAT is included at the tank tax rate.</p>`;

  const detail = list.map((d, i) => {
    const b = d.boq;
    return `<div class="avoid"><h3>${esc(d.inp.tankTag)} — ${esc(d.tt.name)}, ${esc(d.fluid.name)}</h3>
    ${ptbl(['Design item', 'Value'], [
      ['Nominal size', `${n2(d.geo.D)} m dia × ${n2(d.geo.H)} m high, ${d.geo.nCourses} courses`],
      ['Plate width / length', `${d.inp.plateWidth} mm / ${d.inp.plateLength} mm`],
      ['Material', esc(d.mat.name)],
      ['Corrosion allowance', `${n2(d.inp.ca)} mm`],
      ['Roof', esc(d.roof.shape)],
      ['Rim seals', d.seals.required ? `${esc(d.seals.primaryName)} + ${esc(d.seals.secondaryName)}` : 'Not applicable (fixed roof)'],
      ['Gross / working capacity', `${n0(d.geo.capacity)} / ${n0(d.geo.working)} m³`],
      ['Total steel', `${n1(d.quantities.totalSteel)} t`],
      ['Inspection & test scope', d.inspection ? `${M(d.inspection.total)} (water ${n0(d.inspection.water.volume)} m³, ${d.inspection.water.by})` : '—'],
      ['Programme', `${d.schedule.projectDur} days, ${d.schedule.projectWeeks} weeks`],
    ])}
    ${ptbl(['Price build-up', 'Amount'], [
      ['Direct cost (BOQ subtotal)', M(b.subtotal)],
      ['Engineering & documentation', M(b.engineering)],
      ['Mobilisation', M(b.mobilisation)],
      ['Contingency', M(b.contingency)],
      [`Tax ${Math.round(b.taxPct * 100)}%`, M(b.tax)],
      [`<b>Package total — tank ${i + 1}</b>`, `<b>${M(b.total)}</b>`],
      ['Rate per tonne (all-in)', M(b.rates.overall)],
      ['Rate per tonne (mechanical)', M(b.rates.mechanical)],
      ['Cost per m³ working', M(b.costPerM3)],
    ])}</div>`;
  }).join('');

  const totals = `<h2 class="pb">3. Farm totals</h2>${ptbl(['Item', 'Amount'], [
    ['Direct cost, all tanks', M(list.reduce((a, d) => a + d.boq.subtotal, 0))],
    ['Engineering & documentation', M(list.reduce((a, d) => a + d.boq.engineering, 0))],
    ['Mobilisation', M(list.reduce((a, d) => a + d.boq.mobilisation, 0))],
    ['Contingency', M(list.reduce((a, d) => a + d.boq.contingency, 0))],
    ['Tax', M(list.reduce((a, d) => a + d.boq.tax, 0))],
    ['<b>Package total, all tanks</b>', `<b>${M(sum.cost)}</b>`],
    ['Client-supplied scope excluded', M(sum.excl)],
    ['Overall rate per tonne', M(sum.cost / Math.max(sum.steel, 1))],
    ['Cost per m³ working', M(sum.cost / Math.max(sum.working, 1))],
  ])}
  <div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
  <p class="note">Generated by TankForge. Each tank is designed on its own inputs. Verify against the governing code edition, the project specification and the geotechnical report before construction.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>Tank farm summary</title><style>${CSS}</style></head><body>
  ${cover}${summary}<h2>2. Tank details</h2>${detail}${totals}
  </body></html>`;
}

export function openPrint(html) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('Please allow pop-ups to print the report.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch (e) { /* user cancelled */ } }, 500);
}

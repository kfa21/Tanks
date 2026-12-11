// HTML renderers for each workspace tab.
import * as DW from '../render/drawings.js';
import { PLATE_THICKNESS } from '../data/standards.js';
import { CITIES, cityLabel } from '../data/cities.js';
import { transportModes } from '../engine/commercial.js';

export const TABS = [
  { id: 'farm', label: 'Tank farm' },
  { id: 'design', label: 'Design' },
  { id: 'ai', label: 'AI reader' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'payment', label: 'Payment plan' },
  { id: 'logistics', label: 'Transport plan' },
  { id: 'automation', label: 'Automation' },
  { id: 'shell', label: 'Shell design' },
  { id: 'roof', label: 'Roof & bottom' },
  { id: 'attachments', label: 'Attachments' },
  { id: 'boi', label: 'Brought-out items' },
  { id: 'layouts', label: 'Plate layouts' },
  { id: 'drawings', label: 'Drawings' },
  { id: 'model3d', label: '3D model' },
  { id: 'civil', label: 'Civil & bund' },
  { id: 'systems', label: 'Fire / CP / leak' },
  { id: 'weld', label: 'Weld plan' },
  { id: 'itp', label: 'ITP & QC' },
  { id: 'method', label: 'Methodology' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'boq', label: 'BOQ' },
  { id: 'optimize', label: 'Optimised BOQ' },
  { id: 'docs', label: 'Documents' },
];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const n1 = (v) => (Number(v) || 0).toFixed(1);
const n2 = (v) => (Number(v) || 0).toFixed(2);

const SYM = { INR: '₹', USD: '$', AED: 'AED ', SAR: 'SAR ', EUR: '€', BHD: 'BD ' };

export function fmtMoney(v, boq) {
  const cur = boq.currency || 'BHD';
  const x = (Number(v) || 0) * (boq.fx || 1);
  if (cur === 'INR') {
    if (Math.abs(x) >= 1e7) return '₹' + (x / 1e7).toFixed(2) + ' Cr';
    if (Math.abs(x) >= 1e5) return '₹' + (x / 1e5).toFixed(2) + ' L';
    return '₹' + Math.round(x).toLocaleString('en-IN');
  }
  const sym = SYM[cur] || cur + ' ';
  const a = Math.abs(x);
  const dec = a > 0 && a < 100 ? 3 : a < 10000 ? 2 : 0;
  return sym + x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

// A custom pass label is reused for the fail state, so wording can never silently degrade to 'CHECK'.
const badge = (ok, label, failLabel) => {
  const text = ok ? label || 'PASS' : failLabel || label || 'CHECK';
  return `<span class="badge ${ok ? 'ok' : 'warn'}">${text}</span>`;
};

function tbl(head, rows, cls = '') {
  return `<div class="tbl-wrap"><table class="${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const kpi = (label, value, note = '') => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${value}</div>${note ? `<div class="kpi-note">${note}</div>` : ''}</div>`;

const card = (title, body, sub = '') => `<section class="card"><div class="card-head"><h3>${esc(title)}</h3>${sub ? `<span class="card-sub">${esc(sub)}</span>` : ''}</div><div class="card-body">${body}</div></section>`;

const ul = (items) => `<ul class="notes">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

const viewHead = (title, sub, actions = '') => `<div class="view-head"><div><h2>${esc(title)}</h2><p>${sub}</p></div>${actions ? `<div class="view-actions">${actions}</div>` : ''}</div>`;

const dl = (pairs) => `<dl class="dl">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const pct = (v) => `${Math.round((Number(v) || 0) * 100)}%`;

const editNum = (label, name, manualName, inp, autoVal, disabled = false) => `<label class="field"><span>${label}</span>
  <div class="inline">
    <input type="number" data-field="${name}" value="${inp[manualName] && Number(inp[name]) > 0 ? inp[name] : autoVal}" step="1" min="4" max="80" ${inp[manualName] ? '' : 'disabled'} ${disabled ? 'disabled' : ''}>
    <label class="mini"><input type="checkbox" data-check="${manualName}" ${inp[manualName] ? 'checked' : ''} ${disabled ? 'disabled' : ''}> override</label>
  </div></label>`;

/* ------------------------------------------------------------------- design */
function designTab(d) {
  const { geo, shell, boq, schedule, civil, quantities, tt, fluid, inp } = d;
  return `
  ${viewHead('Design summary', `${esc(tt.name)} · ${esc(fluid.name)} · ${n0(inp.volume)} m³ requested`, `<button class="btn" data-action="print">Print design report</button>`)}
  <div class="kpis">
    ${kpi('Gross capacity', `${n0(geo.capacity)} m³`, `${n2(geo.D)} × ${n2(geo.H)} m`)}
    ${kpi('Working capacity', `${n0(geo.working)} m³`, `HHLL ${n2(geo.liquidLevel)} m · freeboard ${n2(geo.freeboard)} m`)}
    ${kpi('Total steel', `${n1(quantities.totalSteel)} t`, `${n1(quantities.steelPerM3)} kg/m³`)}
    ${kpi('Package cost', fmtMoney(boq.total, boq), `${fmtMoney(boq.costPerM3, boq)}/m³`)}
    ${kpi('Rate / tonne (all-in)', fmtMoney(boq.rates.overall, boq), boq.excludedTotal > 0 ? 'this package • client scope excluded' : 'turnkey • civil & systems included')}
    ${kpi('Mechanical rate / tonne', fmtMoney(boq.rates.mechanical, boq), 'civil, electrical & instruments excluded')}
    ${kpi('Programme', `${schedule.projectDur} days`, `${schedule.projectWeeks} weeks · ${schedule.critical.length} critical`)}
    ${kpi('Foundation bearing', `${n1(civil.pressure)} kPa`, `utilisation ${Math.round(civil.util * 100)}%`)}
  </div>

  <div class="grid2">
    ${card('Principal dimensions', dl([
      ['Inside diameter', `${n2(geo.D)} m`],
      ['Shell height', `${n2(geo.H)} m`],
      ['Courses', `${geo.nCourses} × ${inp.plateWidth} mm plate width`],
      ['Shell thickness', `${shell.courses.map((c) => c.t).join(' / ')} mm (bottom → top)`],
      ['Max shell thickness', `${shell.maxT} mm`],
      ['Bottom / annular', d.bottom.annular ? `${d.bottom.tBottom} mm / ${d.bottom.tAnn} mm × ${d.bottom.wAnn} mm` : `${d.bottom.tBottom} mm + sketch plates (no annular ring)`],
      ['Roof', esc(d.roof.shape)],
      ['Roof selection vs product', d.roofSel ? `${esc(d.roofSel.recommendedName)}${d.roofSel.ok ? '' : ' — review'}` : '—'],
      ['Height / diameter', `${n2(geo.ratioActual)}`],
      ['Material', esc(d.mat.name)],
      ['Corrosion allowance', `${n2(inp.ca)} mm`],
    ]), 'as designed')}
    ${card('Design basis', dl([
      ['Product', `${esc(fluid.name)} (G = ${n2(inp.G)})`],
      ['Storage temperature', `${fluid.tempC} °C`],
      ['Flash point', fluid.flashC === null ? 'n/a' : `${fluid.flashC} °C`],
      ['Vapour pressure', `${fluid.vpKPa} kPa`],
      ['Design head at base', `${n1(d.loads.designPressure)} kPa`],
      ['Wind speed', `${d.inp.windSpeed} km/h`],
      ['Seismic', `Ss ${d.loads.seismic.Ss} · S1 ${d.loads.seismic.S1} · site ${d.loads.seismic.siteClass}`],
      ['Internal lining', esc(fluid.lining)],
      ['Anchors', d.anchor.required ? `${d.anchor.n} × ${d.anchor.dia}` : 'Not required by screening'],
      ['Codes', 'API 650 · ASME IX · NFPA 11/30 · API 2350'],
    ]), 'API 650 basis')}
  </div>

  ${d.materialAdvice ? card('Plate material recommendation', `
    <p><strong>${esc(d.materialAdvice.recommendedName)}</strong> ${badge(d.materialAdvice.ok, 'selected grade matches the recommendation', 'manual override — review')}</p>
    <p class="muted">${esc(d.materialAdvice.why)}</p>
    ${tbl(['Grade', 'Sd (MPa)', 'Max shell t', 'Shell steel', 'Shell + lining', 'Δ vs selected', 'Status'],
    d.materialAdvice.rows.map((r) => [esc(r.name), r.Sd, `${r.maxT} mm`, `${n2(r.tonnes)} t`, fmtMoney(r.cost, d.boq),
      r.delta === 0 ? '<span class="muted">selected</span>' : `${r.delta > 0 ? '+' : '−'}${fmtMoney(Math.abs(r.delta), d.boq)}`,
      r.status === 'Recommended' ? badge(true, 'Recommended') : r.status === 'Acceptable' ? '<span class="muted">Acceptable</span>' : badge(false, 'Not suitable')]),
    'compact num')}
    <button class="link" data-action="apply-material">Use the recommendation (${esc(d.materialAdvice.recommendedName.replace('ASTM ', ''))})</button>
    <p class="muted small">${d.materialAdvice.notes.map((n) => esc(n)).join(' ')}</p>`,
    `${d.materialAdvice.shellSavingT > 0 ? `${d.materialAdvice.shellSavingT} t shell saving offered` : 'grade follows the product'} · select a grade in the sidebar to override`) : ''}
  ${d.recommendations ? card('Corrections held in the backend', `
    ${tbl(['System', 'Correction', 'Now', 'Status'],
    d.recommendations.rows.map((r) => [esc(r.system), `<strong>${esc(r.correction)}</strong><div class="muted small">${esc(r.why)}</div>`, esc(r.now), badge(r.status === 'applied', 'applied', 'review')]),
    'compact')}
    <p class="muted small">${d.recommendations.notes.map((n) => esc(n)).join(' ')}</p>`,
    `${d.recommendations.applied} applied · ${d.recommendations.review} to review`) : ''}
  ${card('Compliance & screening checks', tbl(
    ['Check', 'Required / criteria', 'Provided', 'Status', 'Note'],
    d.checks.map((c) => [esc(c.item), esc(c.required), esc(c.provided), badge(c.ok), `<span class="muted">${esc(c.note)}</span>`]),
  ), `${d.checks.filter((c) => c.ok).length}/${d.checks.length} checks passed`)}

  <div class="grid2 drawings-mini">
    <div><h4 class="fig-title">General arrangement</h4>${DW.elevationSVG(d)}</div>
    <div><h4 class="fig-title">Plan</h4>${DW.planSVG(d)}</div>
  </div>
  <p class="footnote">Screening-level calculations for tender and preliminary design. Confirm all values against the governing code edition and the project specification before construction.</p>`;
}

/* ----------------------------------------------------------------- proposal */
function proposalTab(d) {
  const p = d.proposal;
  if (!p) return viewHead('Proposal', 'Proposal data is not available for this design');
  const M = (v) => fmtMoney(v, d.boq);
  const M0 = (v) => {
    const cur = d.boq.currency || 'BHD';
    const sym = SYM[cur] || cur + ' ';
    return sym + Math.round((Number(v) || 0) * (d.boq.fx || 1)).toLocaleString('en-US');
  };
  const USD = (v) => '$' + Math.round((Number(v) || 0) * (d.boq.fx || 1) * p.usdRate).toLocaleString('en-US');
  const opt = (id) => p.options.find((o) => o.id === id) || p.options[0];
  const turnkey = opt('C');
  const src = p.sourcing;
  const c = p.construction;
  const mx = (v) => (v === '●' ? '<span class="mx y">●</span>' : v === '○' ? '<span class="mx s">○</span>' : '<span class="mx n">—</span>');
  const basis = p.priceBasis;
  const bu = p.buildUp;
  const propIn = (label, name, shown, opts = {}) => {
    const scale = opts.scale === undefined ? 1 : opts.scale;
    const ds = scale !== 1 ? ` data-scale="${scale}"` : '';
    const val = Number.isFinite(Number(shown)) ? Math.round(Number(shown) * 1000) / 1000 : '';
    return `<label class="field"><span>${label}</span><input type="number" data-field="${name}"${ds} value="${val}" step="${opts.step || 'any'}"${opts.min !== undefined ? ` min="${opts.min}"` : ''}${opts.max !== undefined ? ` max="${opts.max}"` : ''}></label>`;
  };
  const money = (v) => (Math.abs(Number(v) || 0) < 0.5 ? '<span class="muted">—</span>' : M(v));

  // All editable rates live in one panel on the right of the page, so the
  // document flow on the left keeps its full width for the tables.
  const ratePanel = card('Rate & cost assumptions', `
    <div class="assump-grid assump-col">
      <h4 class="panel-sub">Price build-up A / B / C</h4>
      ${propIn('Supply share of steelwork <em>%</em>', 'propSupplyShare', basis.supplyShare, { scale: 0.01, step: 1, min: 20, max: 95 })}
      ${propIn('Appurtenances in supply-only <em>%</em>', 'propAppurtShare', basis.appurtShare, { scale: 0.01, step: 5, min: 0, max: 100 })}
      ${propIn('Engineering in supply-only <em>%</em>', 'propEngShare', basis.engShare, { scale: 0.01, step: 5, min: 0, max: 100 })}
      ${propIn('Mobilisation in supply + erect <em>%</em>', 'propMobShare', basis.mobShare, { scale: 0.01, step: 5, min: 0, max: 100 })}
      ${propIn('Commercial uplift A / B <em>%</em>', 'propUplift', basis.uplift, { scale: 0.01, step: 0.5, min: 0, max: 50 })}
      <h4 class="panel-sub">Fabrication location study</h4>
      ${propIn('Customs duty (non-GCC) <em>%</em>', 'propDuty', basis.duty, { scale: 0.01, step: 0.5, min: 0, max: 50 })}
      ${propIn('Import re-assembly <em>% of local fab</em>', 'propAssembly', basis.importAssembly, { scale: 0.01, step: 0.5, min: 0, max: 50 })}
      ${propIn('Minimum import saving <em>%</em>', 'propThreshold', basis.threshold, { scale: 0.01, step: 0.5, min: 0, max: 50 })}
      ${propIn('Volume discount cap <em>%</em>', 'propScaleCap', basis.scaleCap, { scale: 0.01, step: 0.5, min: 0, max: 50 })}
      ${propIn('Fabrication index — KSA <em>% of local</em>', 'propFabKsa', basis.fab.ksa, { scale: 0.01, step: 1, min: 30, max: 150 })}
      ${propIn('Fabrication index — UAE <em>% of local</em>', 'propFabUae', basis.fab.uae, { scale: 0.01, step: 1, min: 30, max: 150 })}
      ${propIn('Fabrication index — India <em>% of local</em>', 'propFabInd', basis.fab.ind, { scale: 0.01, step: 1, min: 30, max: 150 })}
    </div>
    <p class="muted small">These factors drive the price build-up, the sourcing build-up and the location study on this page, and they print with the proposal.</p>`, 'editable · recalculates this page');

  const optionRows = p.options.map((o) => [
    `<strong>${o.id}</strong>`, esc(o.name), `<span class="muted">${esc(o.note)}</span>`,
    `<strong>${M(o.amount)}</strong>`, `<span class="muted">${USD(o.amount)}</span>`,
  ]);

  const scopeRows = p.technicalScope.map((s) => [esc(s.area), s.scope, `<span class="muted">${esc(s.deliverable)}</span>`]);
  const commercialRows = p.commercialScope.map((s) => [esc(s.item), esc(s.detail)]);
  const paymentRows = p.payment.map((m) => [esc(m.milestone), `<strong>${m.pct}%</strong>`, esc(m.trigger)]);
  const matrixRows = p.matrix.map((r) => [esc(r.activity), mx(r.A), mx(r.B), mx(r.C)]);

  const methodRows = c.catalog.map((m) => [
    esc(m.name), `<span class="muted">${esc(m.bestFor || m.when)}</span>`, esc(m.cost), esc(m.schedule), `<span class="muted">${esc(m.risk)}</span>`,
    m.id === c.recommendation.methodId ? badge(true, 'Selected') : m.id === c.roofId ? badge(true, 'Roof') : '',
  ]);

  const srcRows = src.options.map((s) => [
    `<strong>${esc(s.name)}</strong> ${s.id === src.recommendedId ? badge(true, 'Recommended') : s.id === src.bestId ? '<span class="muted">lowest cost</span>' : ''}<div class="muted small">${esc(s.note)}</div>`,
    esc(s.mode), M(s.amount),
    s.delta === 0 ? '<span class="muted">baseline</span>' : `${s.delta > 0 ? '+' : '−'}${M0(Math.abs(s.delta))}`,
    `${s.leadTotal} wk`,
  ]);

  const buRows = bu.rows.map((r) => [esc(r.label), `<span class="muted small">${esc(r.note)}</span>`, money(r.A), money(r.B), money(r.C)]);
  buRows.push(['<strong>Subtotal</strong>', '', `<strong>${M(bu.subtotal.A)}</strong>`, `<strong>${M(bu.subtotal.B)}</strong>`, `<strong>${M(bu.subtotal.C)}</strong>`]);
  buRows.push([`Commercial uplift ${bu.uplift.pct}%`, '<span class="muted small">options A and B only</span>', money(bu.uplift.A), money(bu.uplift.B), '<span class="muted">—</span>']);
  buRows.push(['<strong>Quoted price (ex-VAT)</strong>', '', `<strong>${M(bu.totals.A)}</strong>`, `<strong>${M(bu.totals.B)}</strong>`, `<strong>${M(bu.totals.C)}</strong>`]);

  const srcCell = (s, key, opts = {}) => {
    if (key === 'fabFactor') return `${Math.round(s.fabFactor * 100)}%`;
    const v = s[key];
    if (opts.dashZero && !v) return '<span class="muted">—</span>';
    return M(v);
  };
  const srcBuildRows = [
    ['Fabrication index applied', ...src.options.map((s) => `<span class="muted">${srcCell(s, 'fabFactor')}</span>`)],
    ['Fabricated supply', ...src.options.map((s) => srcCell(s, 'fab'))],
    ['Equipment, seals & site share', ...src.options.map((s) => srcCell(s, 'common'))],
    ['Freight, port & permits', ...src.options.map((s) => srcCell(s, 'freightCost', { dashZero: true }))],
    ['Clearance, insurance & documents', ...src.options.map((s) => srcCell(s, 'handlingCost', { dashZero: true }))],
    ['Customs duty', ...src.options.map((s) => srcCell(s, 'dutyCost', { dashZero: true }))],
    ['<strong>Transport total</strong>', ...src.options.map((s) => `<strong>${M(s.transportTotal)}</strong>`)],
    ['Site re-assembly', ...src.options.map((s) => srcCell(s, 'assemblyCost', { dashZero: true }))],
    ['Workshop / mobilisation', ...src.options.map((s) => srcCell(s, 'extraCost', { dashZero: true }))],
    ['<strong>Landed cost</strong>', ...src.options.map((s) => `<strong>${M(s.amount)}</strong>`)],
    ['Δ vs local', ...src.options.map((s) => (s.delta ? `${s.delta > 0 ? '+' : '−'}${M0(Math.abs(s.delta))}` : '<span class="muted">baseline</span>'))],
  ];

  const attachRows = [];
  let lastGroup = '';
  for (const a of p.attachments) {
    if (a.group !== lastGroup) {
      attachRows.push(`<tr><td colspan="5" class="grp">${esc(a.group)}</td></tr>`);
      lastGroup = a.group;
    }
    attachRows.push(`<tr><td class="nw">${esc(a.code)}</td><td><strong>${esc(a.desc)}</strong><div class="muted small">${esc(a.spec)}</div></td><td class="nw">${a.qty} ${esc(a.unit)}</td><td class="nw">${M(a.rate)}</td><td class="nw">${M(a.amount)}</td></tr>`);
  }
  const attachBody = `<div class="tbl-wrap"><table class="compact"><thead><tr><th>Code</th><th>Item / specification</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${attachRows.join('')}</tbody></table></div>`;

  return `
  ${viewHead('Commercial & technical proposal', `${esc(p.tank.type)} · ${n2(p.tank.D)} m dia × ${n2(p.tank.H)} m · ${esc(p.city)}, ${esc(p.country)} · ${esc(p.reference)}`,
    `<button class="btn" data-action="print-proposal">Print proposal</button>`)}

  <div class="kpis">
    ${kpi('Turnkey (ex-VAT)', M(turnkey.amount), `${USD(turnkey.amount)} · ${esc(p.currency)}`)}
    ${kpi('Tank package', M(opt('B').amount), 'supply + erection')}
    ${kpi('Supply only', M(opt('A').amount), 'ex-works Bahrain')}
    ${kpi('Cost / m³', M(turnkey.amount / Math.max(p.tank.working, 1)), `${n0(p.tank.working)} m³ working`)}
    ${kpi('Rate / tonne (all-in)', M(d.boq.rates.overall), 'turnkey • incl. civil & systems')}
    ${kpi('Mechanical rate / tonne', M(d.boq.rates.mechanical), 'excl. civil, electrical & instruments')}
    ${kpi('Delivery', `${d.schedule.projectWeeks} weeks`, 'fabrication + erection')}
    ${kpi('Validity', `${p.validityDays} days`, `BHD base · 1 BHD = ${p.usdRate} USD`)}
  </div>

  <div class="prop-layout">
  <div class="prop-main">
  ${card('Commercial options', tbl(
    ['', 'Scope', 'Basis', `Price (${esc(p.currency)})`, 'USD equivalent'],
    optionRows, 'num',
  ) +     `<p class="muted small">Prices are budgetary, ex-VAT. VAT at ${Math.round((d.boq.taxPct || 0.1) * 100)}% is added on the commercial invoice. ${esc(turnkey.note)}</p>`)}

  ${card('Price build-up — options A / B / C', `
    ${tbl(['Cost element', 'Basis', `A · Supply only (${esc(p.currency)})`, `B · Supply + erect (${esc(p.currency)})`, `C · Turnkey (${esc(p.currency)})`], buRows, 'compact num')}
    <p class="muted small">The splits are set in the rate panel on the right. Change a factor and these amounts, the sourcing study and the printed proposal recalculate at once. These are estimating assumptions, not measured costs; replace them with your own shop loading and subcontract quotes before issuing.</p>`,
    'amounts ex-VAT')}

  ${card('Payment milestones', tbl(['Milestone', 'Share', 'Trigger'], paymentRows, 'num'), 'standard terms, negotiable against a bank guarantee')}

  ${card('Technical scope', tbl(['Discipline', 'Scope of work', 'Deliverables'], scopeRows), `${p.tank.tonnes} t of steel · ${p.tank.courses} shell courses`)}

  ${card('Commercial scope & terms', tbl(['Item', 'Basis'], commercialRows), `quoted in ${esc(p.currency)} for ${esc(p.city)}, ${esc(p.country)}`)}

  ${card('Scope matrix', tbl(['Activity', 'A · Supply only', 'B · Supply + erect', 'C · Turnkey'], matrixRows) +
    `<p class="muted small">${esc(p.matrixLegend)}</p>`, 'who does what')}

  <div class="grid2">
    ${card('Inclusions', ul(p.inclusions))}
    ${card('Exclusions', ul(p.exclusions))}
  </div>

  ${card('Recommended construction method', `
    <div class="grid2">
      <div>
        <h4 class="fig-title">${esc(c.recommendation.name)}</h4>
        ${ul(c.recommendation.why)}
        <p class="muted small">${esc(c.recommendation.when)}</p>
      </div>
      <div>
        <h4 class="fig-title">Roof erection — ${esc(c.roof.name)}</h4>
        ${ul(c.roofWhy)}
        <p class="muted small">${esc(c.roof.when)}</p>
      </div>
    </div>`, 'selected from the tank type, diameter and height')}

  ${card('Methods considered', tbl(['Method', 'Applicability', 'Cost impact', 'Programme', 'Principal risk', ''], methodRows, 'compact'))}

  ${card('Lifting plan', `<div class="grid2">${dl([
    ['Heaviest lift', `${n1(c.lifts.heaviest)} t`],
    ['Roof package', `${n1(c.lifts.roofPackage)} t`],
    ['Half bottom course', `${n1(c.lifts.halfRing)} t`],
    ['Heaviest single plate', `${n0(c.lifts.plate)} kg`],
    ['Required capacity (1.7×)', `${n1(c.lifts.required)} t`],
    ['Recommended crane', esc(c.lifts.crane)],
    ['Working radius', `${n1(c.lifts.radius)} m`],
    ['Crane mobilisation (budget)', M(c.lifts.cost)],
  ])}${ul([
    'Crane capacity includes 1.35 rigging factor and 1.25 radius / boom derating.',
    'A lift plan and risk assessment are issued for approval before mobilisation.',
    'Tandem lifts are required only where the roof package exceeds the single-crane chart capacity.',
  ])}</div>`, 'heaviest lift governs the crane class')}

  ${card(`Fabrication location study — ${src.site ? src.site.name : p.city} site`, tbl(
    ['Option', 'Transport', `Landed cost (${esc(p.currency)})`, 'Δ vs local', 'Lead'],
    srcRows, 'compact num',
  ) + `<div class="savings">${esc(src.recommendation.text)}</div>
    <p class="muted small">Each option is a prefabrication city for the site city set in the Transport tab. Freight, duty, insurance, documentation and transit days come from the same route model as the Transport tab, so a city pair shows the same figures in both pages. VAT is excluded throughout.</p>
    <p class="muted small">Selected route in the Transport tab: <strong>${esc((CITIES.find((c) => c.id === src.selectedFabCity) && cityLabel(CITIES.find((c) => c.id === src.selectedFabCity))) || src.selectedFabCity)}</strong> → ${esc(src.site ? src.site.name : p.city)} — <strong>${M(src.selectedRoute)}</strong>.</p>`, 'one route model · site city from the Transport tab')}

  ${card('Sourcing cost build-up & assumptions', `
    ${tbl(['Cost element', ...src.options.map((s) => esc(s.short))], srcBuildRows, 'compact num')}
    <p class="muted small">Freight and handling are computed from the route distance and mode on ${n1(p.tank.tonnes)} t, with the same rates as the Transport tab. Duty is charged on the material value plus freight and insurance; an import is only recommended when it beats local by more than ${basis.threshold}%. Import fabricators are discounted ${basis.scale}% for package size (cap ${basis.scaleCap}%) and floored at ${basis.fabFloor}% of the local index.</p>`,
    'used by the location study above · freight from the route model')}

  ${card('On-site rolling machine', `<div class="grid2">${dl([
    ['Required for this tank', src.rolling.needed ? badge(true, 'Yes') : '<span class="muted">No — shop rolling</span>'],
    ['Machine', esc(src.rolling.spec)],
    ['Footprint / mass', esc(src.rolling.footprint)],
    ['Crew', esc(src.rolling.crew)],
    ['Output', esc(src.rolling.output)],
    ['Mobilisation (budget)', M(src.rolling.mobilisation)],
    ['Monthly rental (budget)', M(src.rolling.monthly)],
  ])}<div><p>${esc(src.rolling.reason)}</p><p class="muted small">${esc(src.rolling.note)}</p></div></div>`, 'site workshop capability')}

  ${card('Attachment register', attachBody +
    `<p class="muted small">Attachment total ${M(p.attachmentTotal)}. Rim seals, foam system, cathodic protection, ATG and the overfill switch are priced in their own BOQ sections, not repeated here.</p>`,
    `${p.attachments.length} line items in ${p.attachmentGroups.length} groups`)}

  ${card('Assumptions & clarifications', ul(p.assumptions))}
  </div>
  <aside class="prop-side">
    ${ratePanel}
  </aside>
  </div>

  <p class="footnote">Budgetary proposal generated from the parametric design. Firm quotation requires vendor plate prices, freight and duty confirmation, a geotechnical report and the client's specification. All prices in ${esc(p.currency)} unless stated.</p>`;
}

/* ------------------------------------------------------------ payment plan */
function paymentTab(d) {
  const p = d.proposal;
  const plan = p && p.paymentPlan;
  if (!plan) return viewHead('Payment plan', 'Payment data is not available for this design');
  const M = (v) => fmtMoney(v, d.boq);

  const rows = plan.milestones.map((m) => [
    `<span class="muted">${m.no}</span>`,
    `<strong>${esc(m.milestone)}</strong><div class="muted small">${esc(m.trigger)}</div>`,
    `<strong>${m.pct}%</strong>`,
    M(m.amount),
    `<span class="muted small">${esc(m.kind)}</span>`,
  ]);
  rows.push(['', '<strong>Total</strong>', `<strong>${plan.totalPct}%</strong>`, `<strong>${M(plan.totalAmount)}</strong>`, '']);
  rows.push([
    '',
    plan.retentionPct > 0 ? `Retention held — released on the defect liability certificate` : `<span class="muted">Retention held (0% — nothing withheld)</span>`,
    plan.retentionPct > 0 ? `−${plan.retentionPct}%` : '<span class="muted">0%</span>',
    plan.retentionPct > 0 ? `−${M(plan.retentionAmount)}` : '<span class="muted">—</span>',
    '<span class="muted small">last line of the schedule</span>',
  ]);
  rows.push(['', '<strong>Net payable in the milestones</strong>', '', `<strong>${M(plan.netContract)}</strong>`, '']);

  return `
  ${viewHead('Milestone payment plan', `Material ${M(plan.materialValue)} · ${plan.materialShare}% of the price · material payments ${plan.materialFundedPct}%`, `<button class="btn" data-action="print-proposal">Print proposal</button>`)}
  <div class="kpis">
    ${kpi('Contract value (ex-VAT)', M(plan.contract), 'option C · turnkey')}
    ${kpi('Material value', M(plan.materialValue), `${plan.materialShare}% of the price`)}
    ${kpi('Paid before dispatch', `${plan.dispatchPct}%`, `${M((plan.contract * plan.dispatchPct) / 100)} in milestones 1–5`)}
    ${kpi('Recovered by milestone 3', `${plan.earlyRecoveryPct}%`, `${plan.earlyPct}% of the price against the material cost`)}
    ${kpi('Retention held', `${plan.retentionPct}%`, plan.retentionAmount > 0 ? M(plan.retentionAmount) : 'nothing withheld')}
    ${kpi('Net payable', M(plan.netContract), 'after the retention hold')}
  </div>

  ${card('Payment schedule — material fully funded', tbl(
    ['No', 'Milestone', '%', `Amount (${esc(p.currency)})`, 'Type'],
    rows, 'compact num',
  ), `material ${M(plan.materialValue)} · ${plan.materialShare}% of price · material payments ${plan.materialFundedPct}%`)}

  ${card('Retention held (%) — added as the last line of the schedule', `
    <label class="field compact-field"><span>Retention <em>%</em></span>
      <input type="number" data-field="payRetention" value="${plan.retentionPct}" step="0.5" min="0" max="20">
    </label>
    <p class="muted small">Default 0% — no retention is withheld, and the seven milestones total ${plan.totalPct}% of the price. Edit the value to hold a percentage from each certificate.</p>`,
    'edit to see the hold and the net payable')}

  ${card('Notes on the schedule', ul(plan.notes))}

  <p class="footnote">The percentages are a starting position for negotiation. They follow the cash profile of the works: plate order, drawing approval, material at the shop, monthly fabrication, pre-dispatch, hydro test and the final dossier.</p>`;
}

/* ----------------------------------------------------------- transport plan */
const CITY_GROUPS = [...new Set(CITIES.map((c) => c.region))]
  .map((region) => ({ region, cities: CITIES.filter((c) => c.region === region) }));

function citySelect(label, name, value) {
  return `<label class="field"><span>${label}</span>
    <input type="search" class="city-filter" data-filter-city="${name}" placeholder="Search city or country" autocomplete="off" aria-label="Search ${esc(label)}">
    <select data-field="${name}">
    ${CITY_GROUPS.map((g) => `<optgroup label="${esc(g.region)}">${g.cities
      .map((c) => `<option value="${c.id}" ${String(value) === c.id ? 'selected' : ''}>${esc(cityLabel(c))}</option>`)
      .join('')}</optgroup>`).join('')}
  </select></label>`;
}

function logisticsTab(d) {
  const p = d.proposal;
  const lg = p && p.logistics;
  if (!lg) return viewHead('Transport plan', 'Transport data is not available for this design');
  const M = (v) => fmtMoney(v, d.boq);

  const rows = lg.rows.map((r) => [esc(r.label), `<span class="muted small">${esc(r.basis)}</span>`, r.amount ? M(r.amount) : '<span class="muted">—</span>']);
  rows.push(['<strong>Total transport cost</strong>', `<span class="muted small">${lg.tonnes} t of fabricated steel</span>`, `<strong>${M(lg.total)}</strong>`]);

  return `
  ${viewHead('Transport plan', `${esc(lg.fab.name)} → ${esc(lg.site.name)} · ${lg.sameCity ? 'same city' : `${lg.straightKm.toLocaleString('en-US')} km direct`}`, `<button class="btn" data-action="print-proposal">Print proposal</button>`)}

  ${card('Route selection', `
    <div class="assump-grid">
      ${citySelect('Prefabrication city', 'fabCity', lg.fab.id)}
      ${citySelect('Construction city', 'siteCity', lg.site.id)}
      <label class="field"><span>Transport mode</span><select data-field="transportMode">
        ${transportModes().map((m) => `<option value="${m.id}" ${lg.requestedMode === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
      </select></label>
    </div>
    <p class="muted small">Select where the tank is prefabricated and where it is erected. The plan rebuilds the freight, customs, duty, insurance and documentation cost for the route.</p>
    ${lg.sameCity ? '<p class="muted small"><strong>The two cities are the same, so the transport cost is zero.</strong> Choose a different prefabrication city to cost a cross-border move.</p>' : ''}`,
    'two cities · cross-border cost when the countries differ')}

  <div class="kpis">
    ${kpi('Route', lg.sameCity ? 'Same city' : `${lg.straightKm.toLocaleString('en-US')} km`, lg.mode === 'none' ? 'no freight' : `${lg.mainKm.toLocaleString('en-US')} km by ${lg.mode}`)}
    ${kpi('Transit', `${lg.transitDays} days`, `${lg.transitWeeks} weeks including clearance`)}
    ${kpi('Transport cost', M(lg.total), `${lg.crossBorder ? 'cross-border' : 'domestic'} · ex-VAT`)}
    ${kpi('Cost / tonne', M(lg.costPerTonne), `${lg.tonnes} t shipped`)}
    ${kpi('Customs duty', `${lg.dutyRate}%`, lg.gccFree ? 'GCC origin — duty free' : lg.crossBorder ? 'of CIF value' : 'same country')}
    ${kpi('Insurance', `${lg.insurancePct}%`, lg.crossBorder ? 'of CIF value' : 'not applicable')}
  </div>

  ${card('Transport cost build-up', tbl(['Cost line', 'Basis', `Amount (${esc(p.currency)})`], rows, 'compact num'), `${lg.modeName}`)}

  <div class="grid2">
    ${card('Route', dl([
      ['Prefabrication', esc(lg.fab.name)],
      ['Load-out port', esc(lg.fab.port)],
      ['Construction', esc(lg.site.name)],
      ['Discharge port', esc(lg.site.port)],
      ['Mode', lg.mode === 'none' ? 'None' : lg.mode === 'sea' ? 'Sea freight (break-bulk)' : lg.mode === 'air' ? 'Air freight' : 'Road / trailer'],
      ['Direct distance', `${lg.straightKm.toLocaleString('en-US')} km`],
      ['Chargeable distance', `${lg.mainKm.toLocaleString('en-US')} km`],
      ['Clearance', lg.crossBorder ? `${lg.transitDays > 3 ? lg.transitDays - 1 : lg.transitDays} days incl. customs` : 'none'],
    ]), 'city pair')}
    ${card('What changes with the route', ul(lg.notes))}
  </div>

  <p class="footnote">Freight rates are budget estimates per tonne. Get firm quotes for the actual plate package before issue. This transport estimate is not inside the quoted price unless the offer is DDP.</p>`;
}

/* --------------------------------------------------------------- automation */
function automationTab(d) {
  const p = d.proposal;
  const a = p && p.automation;
  if (!a) return viewHead('Automation & robotics', 'Automation data is not available for this design');
  const M = (v) => fmtMoney(v, d.boq);

  const rows = a.measures.map((m) => [
    `<strong>${esc(m.name)}</strong> ${m.applies ? badge(true, esc(m.trade)) : badge(false, 'Not applicable', 'Not applicable')}<div class="muted small">${esc(m.what)}</div><div class="muted small">${esc(m.why)}</div>${m.recommended ? ' ' + badge(true, 'Recommended') : ''}`,
    `${m.mhPct}%`,
    `${m.days} d`,
    M(m.cost),
    m.net >= 0 ? `<strong>${M(m.net)}</strong>` : M(m.net),
    m.applies
      ? `<input type="checkbox" data-auto="${m.id}" ${m.selected ? 'checked' : ''} aria-label="Use ${esc(m.name)}">`
      : '<span class="muted">—</span>',
  ]);

  const on = a.adopted.length;
  return `
  ${viewHead('Automation & robotics', `Speed up the site works and reduce manpower · ${on} of ${a.measures.length} measures selected`, `<button class="btn ghost" data-action="auto-recommended">Use recommended set</button>`)}

  <div class="kpis">
    ${kpi('Site man-hours', `${n0(a.baselineMH)} → ${n0(a.manhoursAfter)}`, `${a.mhSavedPct}% removed`)}
    ${kpi('Peak manpower', `${a.peakManpower} → ${a.peakAfter}`, 'site workers at peak')}
    ${kpi('Programme', `${d.schedule.projectDur} → ${a.programmeAfter} days`, `${a.weeksSaved} weeks saved`)}
    ${kpi('Automation spend', M(a.cost), 'rental / project cost')}
    ${kpi('Labour & delay saved', M(a.savings), `${M(a.delay)} from the shorter programme`)}
    ${kpi('Net benefit', M(a.net), a.paybackPct ? `${a.paybackPct}% payback in this contract` : 'no payback')}
  </div>

  ${card('Measures considered', tbl(
    ['Measure', 'Man-hours', 'Days', 'Cost', 'Net saving', 'Use'],
    rows, 'compact num',
  ), 'tick a measure to add it to the plan')}

  ${card('Value basis', dl([
    ['Site man-hour', `${a.rates.labourPerMH} INR`],
    ['Programme day', `${a.rates.delayPctPerDay}% of contract value`],
    ['Selected measures', `${on}`],
    ['Man-hours removed', `${n0(a.savedMH)} of ${n0(a.baselineMH)}`],
    ['Programme days removed', `${a.daysSaved} days`],
    ['Spend', M(a.cost)],
    ['Savings', M(a.savings)],
    ['Net', M(a.net)],
  ]) + ul(a.notes), 'how the numbers are made')}

  <p class="footnote">Automation reduces site labour, not only cost. Fewer men at height and in confined spaces lowers the risk profile and helps where camp capacity or visas limit the site crew.</p>`;
}

/* -------------------------------------------------------------------- shell */
function shellTab(d) {
  const { shell, geo, mat, inp } = d;
  return `
  ${viewHead('Shell course design', `API 650 §5.6.3.2 one-foot method · ${esc(mat.name)} · Sd ${mat.Sd} MPa · St ${mat.St} MPa`)}
  <div class="kpis">
    ${kpi('Courses', geo.nCourses, geo.courseOverride ? 'manual schedule' : `${inp.plateWidth} mm plate width`)}
    ${kpi('Max plate thickness', `${shell.maxT} mm`, `CA ${inp.ca} mm included`)}
    ${kpi('Shell steel', `${n1(shell.shellWeight / 1000)} t`, `${n0(shell.shellArea)} m² developed`)}
    ${kpi('Shell plates', shell.courses.reduce((a, c) => a + c.nPlates, 0), `${inp.plateLength} mm plate length`)}
  </div>
  ${card('Manual course schedule', `
    <label class="field check"><input type="checkbox" data-check="courseOverride" ${inp.courseOverride ? 'checked' : ''}> Override the number of courses, each course width and each course thickness</label>
    <div class="two">
      <label class="field"><span>Number of courses</span><input type="number" data-course-count="1" min="1" max="40" step="1" value="${geo.nCourses}" ${inp.courseOverride ? '' : 'disabled'}></label>
      <label class="field"><span>Shell height (sum of widths)</span><input type="text" value="${n2(geo.H)} m" disabled></label>
    </div>
    <div class="tbl-wrap"><table class="course-edit"><thead><tr><th>Course</th><th>Width (mm)</th><th>Thickness (mm)</th><th>Required (mm)</th><th>Status</th></tr></thead><tbody>
      ${shell.courses.map((c, i) => `<tr>
        <td>C${c.no}</td>
        <td><input type="number" data-course-width="${i}" value="${Math.round(c.height * 1000)}" min="300" max="4000" step="50" ${inp.courseOverride ? '' : 'disabled'}></td>
        <td><select data-course-thk="${i}" ${inp.courseOverride ? '' : 'disabled'}>${PLATE_THICKNESS.map((t) => `<option value="${t}" ${t === c.t ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
        <td>${n2(c.tReq)}<br><span class="muted small">Table 5.6a min ${n2(c.tMin)}</span></td>
        <td>${c.manual ? badge(c.manualOK, 'manual OK', 'below required') : '<span class="muted">auto</span>'}</td>
      </tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Widths set the shell height (currently ${n2(geo.H)} m); the volume check flags any shortfall against the required ${n0(inp.volume)} m³. Each thickness is still checked against the one-foot method and the Table 5.6a minimum.</p>
    ${inp.courseOverride ? '<button class="link" data-action="reset-courses">Clear the manual schedule</button>' : ''}
  `, inp.courseOverride ? `${geo.nCourses} courses, manual` : 'automatic from volume and plate width')}
  ${card('Course schedule', tbl(
    ['Course', 'Bottom elev. (m)', 'Height (m)', 'H (m)', 't design (mm)', 't test (mm)', 't req. (mm)', 't min (mm)', 't provided (mm)', 'Governed by', 'Plates', 'Weight (kg)'],
    shell.courses.map((c) => [c.no, n2(c.elevBottom), n2(c.height), n2(c.Hx), n2(c.tDesign), n2(c.tTest), n2(c.tReq), n2(c.tMin),
      `<strong>${c.t}</strong>`, esc(c.governedBy), c.nPlates, n0(c.weight)]),
    'num',
  ), `${n0(shell.shellWeight)} kg including laps`)}
  <div class="grid2">
    ${card('Design equations', `<div class="formula">t<sub>d</sub> = 4.9 · D · (H − 0.3) · G / S<sub>d</sub> + CA</div>
      <div class="formula">t<sub>t</sub> = 4.9 · D · (H − 0.3) / S<sub>t</sub> + CA</div>
      ${ul([
        'D and H in metres, t in mm, stresses in MPa (API 650 SI form).',
        'H is measured from 0.3 m above the bottom of the course under consideration to the design liquid level.',
        'Plate thickness is the next standard mill thickness above the greater of the stress requirement and API 650 Table 5.6a minimum.',
        'The hydrostatic test condition is checked with G = 1.0; the tank is tested to the design liquid level.',
      ])}`)}
    ${card('Minimum thickness (Table 5.6a)', tbl(
      ['Diameter range', 'Nominal minimum', 'This tank'],
      [['D < 15 m', '5 mm', geo.D < 15 ? badge(true, 'applies') : '—'],
        ['15 ≤ D < 36 m', '6 mm', geo.D >= 15 && geo.D < 36 ? badge(true, 'applies') : '—'],
        ['36 ≤ D < 60 m', '8 mm', geo.D >= 36 && geo.D < 60 ? badge(true, 'applies') : '—'],
        ['60 ≤ D ≤ 90 m', '10 mm', geo.D >= 60 ? badge(true, 'applies') : '—']],
    ) + `<p class="muted small">Minimum values exclude corrosion allowance; CA is added for product-wetted service.</p>`)}
  </div>
  ${card('Thickness profile', `<div class="bars">${shell.courses.map((c) => `<div class="bar-row"><span class="bar-label">C${c.no}</span><div class="bar-track"><div class="bar-fill" style="width:${(c.t / shell.maxT) * 100}%"></div></div><span class="bar-val">${c.t} mm</span></div>`).reverse().join('')}</div>`, 'bottom course at the bottom')}
  <p class="footnote">A variable design point method (API 650 §5.6.3.3) may reduce plate thickness for tall tanks; the one-foot method is conservative and used here.</p>`;
}

/* --------------------------------------------------------------- roof/bottom */
function roofTab(d) {
  const { roof, bottom, seals, tt, inp } = d;
  // The priced seal lines, so the rate and the cost on this page match the BOQ
  // even after a per-line rate override.
  const sealH1 = d.boq.items.find((i) => i.code === 'H-01');
  const sealH2 = d.boq.items.find((i) => i.code === 'H-02');
  return `
  ${viewHead('Roof, bottom & annular plates', `${esc(roof.shape)} · ${esc(tt.short)}`)}
  <div class="kpis">
    ${kpi('Roof plates', `${n1(roof.plateWeight / 1000)} t`, roof.doubleDeck ? `${roof.deckT} + ${roof.lowerDeckT} mm decks` : `${roof.deckT} mm thick`)}
    ${kpi('Roof structure', `${n1(roof.structureWeight / 1000)} t`, `${roof.columns || 0} columns · ${roof.rafters || 0} rafters`)}
    ${kpi('Bottom + annular', `${n1(bottom.weight / 1000)} t`, bottom.annular ? `${bottom.tBottom} / ${bottom.tAnn} mm` : `${bottom.tBottom} mm, no annular ring`)}
    ${kpi('Roof area', `${n0(roof.plateArea)} m²`, `${n0(roof.deckArea)} m² deck`)}
  </div>
  <div class="grid2">
    ${card('Roof data', dl([
      ['Roof type', esc(roof.shape)],
      ['Plate thickness', roof.doubleDeck ? `${roof.deckT} mm top / ${roof.lowerDeckT} mm bottom deck` : `${roof.deckT} mm`],
      ...(roof.doubleDeck ? [
        ['Rim depth', `${n2(roof.rimDepth)} m`],
        ['Bulkheads', roof.bulkheads],
        ['Sealed compartments', roof.compartments],
      ] : []),
      ['Rise', `${n2(roof.rise)} m`],
      ['Slope', `${n1(roof.slope)}° (1:${roof.slopeRatio || 50})`],
      ['Deck diameter', `${n2(roof.deckDia)} m`],
      ['Rim space', roof.rimSpace ? `${roof.rimSpace * 1000} mm` : '—'],
      ['Drains', `${roof.drains} × ${roof.drainSize}`],
      ['Vents', roof.vents],
      ['Total roof weight', `${n0(roof.weight)} kg (${n1(roof.kgPerM2)} kg/m²)`],
      ['Roof structure', esc(roof.description)],
    ]))}
    ${card('Bottom & annular', dl([
      ['Bottom thickness', `${bottom.tBottom} mm${bottom.tBottomManual ? ' (manual)' : ''}`],
      ['Annular ring', bottom.annular ? 'Yes' : 'No — sketch plates at the shell junction'],
      ['Annular thickness', bottom.annular ? `${bottom.tAnn} mm${bottom.tAnnManual ? ' (manual)' : ''}` : '—'],
      ['Annular width', bottom.annular ? `${bottom.wAnn} mm` : '—'],
      ['Inner bottom area', `${n0(bottom.innerArea)} m²`],
      ['Annular area', `${n0(bottom.annArea)} m²`],
      ['Slope to sump', `${n2(bottom.slopePct)}% (1:${Math.round(1 / bottom.slope)})`],
      ['Centre rise', `${n2(bottom.centerRise)} m`],
      ['Annular segments', bottom.annular ? bottom.annularSegments : 'n/a'],
      ['Bottom weight', `${n0(bottom.weight)} kg`],
      ['Sketch plates', bottom.annular ? `${d.layouts.bottomSchedule.sketchPlates} off, 50 mm projection` : `${bottom.sketchPlates} off at the shell junction`],
    ]))}
  </div>
  ${card('Annular ring', `
    <label class="field check"><input type="checkbox" data-check="annularPlate" ${bottom.annular ? 'checked' : ''}> Provide an annular plate ring (uncheck to use sketch plates only)</label>
    <p style="margin:8px 0 4px"><strong>${esc(bottom.annularRec.title)}</strong> ${badge(bottom.annularRec.recommended === bottom.annular, 'selection matches recommendation', 'selection differs from recommendation')}</p>
    ${ul(bottom.annularRec.reasons)}
    <p class="muted small">Suggested ring ${bottom.annularRec.wAnn} mm wide × ${bottom.annularRec.tAnn} mm. ${esc(bottom.annularRec.basis)}</p>
    <button class="link" data-action="apply-annular">Use the recommendation (${bottom.annularRec.recommended ? 'annular ring' : 'sketch plates only'})</button>
  `, bottom.annular ? `ring ${bottom.wAnn} × ${bottom.tAnn} mm` : 'sketch plates only')}
  ${card('Plate thickness overrides', `
    <div class="two">
      ${editNum('Bottom plate <em>mm</em>', 'tBottom', 'tBottomManual', inp, bottom.tBottomAuto)}
      ${editNum('Annular plate <em>mm</em>', 'tAnn', 'tAnnManual', inp, bottom.tAnnAuto, !bottom.annular)}
    </div>
    <div class="two">
      ${editNum('Roof plate <em>mm</em>', 'tRoof', 'tRoofManual', inp, roof.tRoofAuto || roof.deckT, roof.type !== 'fixed')}
    </div>
    <p class="muted small">Manual values are used as entered from standard mill plate and are still checked against the minimum (bottom 6 mm + CA, fixed-roof plate 4.8 mm + CA, annular per Table 5.4). Floating-roof deck plate is set by API 650 App. C and the vendor, so the roof override applies to fixed roofs only.</p>
  `, 'still checked against minimums')}
  ${d.roofSel ? card('Roof selection vs product', `
    <p><strong>${esc(d.roofSel.recommendedName)}</strong> &nbsp;${badge(d.roofSel.ok, 'Selected roof is suitable', 'Review selection')}</p>
    <p class="muted">${esc(d.roofSel.why)}</p>
    ${tbl(['Roof type', 'Status', 'Basis'], d.roofSel.rows.map((r) => [
      esc(r.name),
      r.status === 'Recommended' ? badge(true, 'Recommended') : r.status === 'Acceptable' ? '<span class="muted">Acceptable</span>' : badge(false, 'Not suitable'),
      `<span class="muted small">${esc(r.reason)}</span>`,
    ]), 'compact')}
    ${ul(d.roofSel.notes)}`, d.roofSel.basis) : ''}
  ${seals.required ? card('Rim seals', `
    <p><strong>${esc(seals.primaryName)}</strong> + <strong>${esc(seals.secondaryName)}</strong> ${badge(!seals.overridden, 'matches the recommendation', 'manual override — review')}</p>
    <p class="muted">${esc(seals.recommendation.text)}</p>
    ${dl([
      ['Primary seal', `${n1(seals.primary)} m — ${esc(seals.primaryMaterial)}`],
      ['Secondary seal', seals.secondary > 0 ? `${n1(seals.secondary)} m — ${esc(seals.secondaryMaterial)}` : 'None selected'],
      ['Rim gap', `${seals.gap * 1000} mm`],
      ['Primary rate', sealH1 ? `${fmtMoney(sealH1.rate, d.boq)}/m` : '—'],
      ['Secondary rate', sealH2 ? `${fmtMoney(sealH2.rate, d.boq)}/m` : '—'],
      ['Seal package', fmtMoney((sealH1 ? sealH1.amount : 0) + (sealH2 ? sealH2.amount : 0), d.boq)],
    ])}
    <div class="two">
      <label class="field"><span>Primary seal</span><select data-field="sealPrimary">
        <option value="auto" ${inp.sealPrimary === 'auto' ? 'selected' : ''}>Automatic — ${esc(seals.recommendation.primaryName)}</option>
        ${seals.options.primary.map((o) => `<option value="${o.id}" ${inp.sealPrimary === o.id ? 'selected' : ''}>${esc(o.name)}${o.fits ? '' : ' (not for this roof)'}</option>`).join('')}
      </select></label>
      <label class="field"><span>Secondary seal</span><select data-field="sealSecondary">
        <option value="auto" ${inp.sealSecondary === 'auto' ? 'selected' : ''}>Automatic — ${esc(seals.recommendation.secondaryName)}</option>
        ${seals.options.secondary.map((o) => `<option value="${o.id}" ${inp.sealSecondary === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
      </select></label>
    </div>
    ${tbl(['Primary seal type', 'Material', 'Rate / m', 'Cost', 'Status'],
    seals.options.primary.map((o) => [esc(o.name), `<span class="muted small">${esc(o.material)}</span>`, fmtMoney(o.rate, d.boq), fmtMoney(o.cost, d.boq),
      o.status === 'Recommended' ? badge(true, 'Recommended') : o.status === 'Selected' ? '<span class="muted">Selected</span>' : o.status === 'Acceptable' ? '<span class="muted">Acceptable</span>' : badge(false, 'Not suitable')]),
    'compact num')}
    ${tbl(['Secondary seal type', 'Material', 'Rate / m', 'Cost', 'Status'],
    seals.options.secondary.map((o) => [esc(o.name), `<span class="muted small">${esc(o.material)}</span>`, o.rate ? fmtMoney(o.rate, d.boq) : '—', o.cost ? fmtMoney(o.cost, d.boq) : '—',
      o.status === 'Recommended' ? badge(true, 'Recommended') : o.status === 'Selected' ? '<span class="muted">Selected</span>' : o.status === 'Acceptable' ? '<span class="muted">Acceptable</span>' : badge(false, 'Not suitable')]),
    'compact num')}
    <button class="link" data-action="apply-seals">Use the recommendation (${esc(seals.recommendation.primaryName)} + ${esc(seals.recommendation.secondaryName)})</button>
    ${ul(seals.notes)}`, 'API 650 App. C') : card('Rim seals', '<p class="muted">Fixed roof tank — no rim seal required. The roof is vented through the roof drains and vents listed above.</p>')}
  ${card('Roof and bottom notes', ul([
    'Fixed-roof plates are minimum 4.8 mm plus corrosion allowance; floating-roof deck plates are a 4.8 mm nominal minimum (API 650 C.3.3.2), with any deck corrosion allowance by purchaser agreement (C.3.1.2). Thickness is governed by structural span rather than pressure.',
    'Annular plates are butt welded with sketch plates at the corners; the annular ring projects 50 mm outside the shell.',
    'Bottom plates lap in one direction and are vacuum box tested before the shell is erected.',
    'Roof drains are sized for the local rainfall intensity; confirm with the civil drainage design.',
    'Floating roofs require roof drains with swing joints, vacuum vents, guide poles and an earthing shunt system.',
  ]))}
  <div class="grid2 drawings-mini">
    <div><h4 class="fig-title">Roof layout</h4>${DW.roofLayoutSVG(d)}</div>
    <div><h4 class="fig-title">Bottom & annular layout</h4>${DW.bottomLayoutSVG(d)}</div>
  </div>`;
}

/* ------------------------------------------------------------------ layouts */
function layoutsTab(d) {
  const { layouts, geo, inp } = d;
  return `
  ${viewHead('Plate layout plans', 'Shell, bottom, annular and roof plate schedules with developed dimensions')}
  <div class="kpis">
    ${kpi('Shell plates', layouts.summary.shellPlates, `${geo.nCourses} courses`)}
    ${kpi('Bottom plates', layouts.summary.bottomPlates, `${layouts.bottomSchedule.centreCount} centre + ${layouts.bottomSchedule.annular.segments} annular`)}
    ${kpi('Roof plates', layouts.summary.roofPlates, layouts.roofSchedule.mode === 'deck' ? 'deck strips' : 'radial rings')}
    ${kpi('Heaviest plate', `${n0(layouts.summary.heaviestPlate)} kg`, 'single lift weight')}
  </div>
  ${card('Shell plate schedule', tbl(
    ['Course', 'Thickness (mm)', 'Height (mm)', 'Plates', 'Developed length per plate (mm)', 'Plate width (mm)', 'Plate weight (kg)', 'Course weight (kg)', 'Stagger'],
    layouts.shellCourses.map((c) => [c.no, c.t, n0(c.height * 1000), c.nPlates, n0(c.plateDev), n0(c.height * 1000 * 1.02), n0(c.plates[0]?.weight), n0(c.plates.reduce((a, p) => a + p.weight, 0)), `1/3 offset (${c.stagger}/3)`]),
    'num',
  ), `${n0(layouts.shellCourses.reduce((a, c) => a + c.plates.reduce((x, p) => x + p.weight, 0), 0))} kg`)}
  <div class="grid2">
    ${card('Bottom schedule', tbl(
      ['Item', 'Size', 'Qty', 'Thickness', 'Weight (kg)'],
      [['Centre plates', '6000 × 1800 mm', layouts.bottomSchedule.centreCount, `${d.bottom.tBottom} mm`, n0(layouts.bottomSchedule.centreWeight)],
        d.bottom.annular
          ? ['Annular segments', `${n0(layouts.bottomSchedule.annular.arcLength)} × ${layouts.bottomSchedule.annular.width} mm`, layouts.bottomSchedule.annular.segments, `${d.bottom.tAnn} mm`, n0(layouts.bottomSchedule.annular.weight)]
          : ['Annular ring', 'Not provided — sketch plates only', '—', '—', '—'],
        ['Sketch plates', d.bottom.annular ? 'Custom at corners' : 'At the shell junction', layouts.bottomSchedule.sketchPlates, d.bottom.annular ? `${d.bottom.tAnn} mm` : `${d.bottom.tBottom} mm`, 'included']],
      'num',
    ) + `<p class="muted small">${esc(layouts.bottomSchedule.note)}</p>`)}
    ${card('Roof schedule', layouts.roofSchedule.mode === 'deck'
      ? dl([['Layout', 'Deck strips'], ['Deck diameter', `${n1(layouts.roofSchedule.pontoonT ? d.roof.deckDia : geo.D)} m`], ['Strips', layouts.roofSchedule.nPlates], ['Plate size', `${layouts.roofSchedule.plateL} × ${layouts.roofSchedule.plateW} mm`], ['Thickness', `${layouts.roofSchedule.t} mm`], ['Pontoon plate', `${layouts.roofSchedule.pontoonT || '—'} mm`], ['Rim space', `${layouts.roofSchedule.rimSpace} mm`]]) + `<p class="muted small">${esc(layouts.roofSchedule.note)}</p>`
      : tbl(['Ring', 'Radius in (m)', 'Radius out (m)', 'Plates', 'Plate width (m)', 'Thickness'], layouts.roofSchedule.rows.map((r) => [r.ring, n2(r.radiusIn), n2(r.radiusOut), r.plates, n2(r.width), `${r.t} mm`]), 'num')
        + `<p class="muted small">${esc(layouts.roofSchedule.note)}</p>`)}
  </div>
  <h4 class="fig-title">Shell plate layout (developed)</h4>${DW.shellLayoutSVG(d)}
  <div class="grid2 drawings-mini">
    <div><h4 class="fig-title">Bottom & annular</h4>${DW.bottomLayoutSVG(d)}</div>
    <div><h4 class="fig-title">Roof</h4>${DW.roofLayoutSVG(d)}</div>
  </div>
  <p class="footnote">Plate lengths assume ${inp.plateLength} mm mill plate and ${inp.plateWidth} mm course height. Vertical joints are staggered by one third of plate length between adjacent courses.</p>`;
}

/* ----------------------------------------------------------------- drawings */
function drawingsTab(d) {
  return `
  ${viewHead('Drawing set', 'General arrangement, foundation, bund and system schematics — printable as A3 sheets',
    `<button class="btn" data-action="print-drawings">Print drawing set</button>`)}
  <div class="drawing-block"><h4 class="fig-title">1 · Elevation</h4>${DW.elevationSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">2 · Plan</h4>${DW.planSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">3 · Foundation ringwall</h4>${DW.foundationSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">4 · Dyke / bund arrangement</h4>${DW.bundSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">5 · Fire & foam schematic</h4>${DW.foamSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">6 · Cathodic protection & leak detection</h4>${DW.cpSVG(d)}</div>
  <div class="drawing-block"><h4 class="fig-title">7 · Weld joint map</h4>${DW.weldMapSVG(d)}</div>
  <p class="footnote">Drawings are generated from the design data and update with every change. Verify nozzle orientations, stair location and fire system routing against site conditions.</p>`;
}

/* --------------------------------------------------------------------- 3D */
function model3dTab(d) {
  return `
  ${viewHead('3D design model', 'Parametric model generated from the design — drag to orbit, wheel to zoom')}
  <div class="card"><div class="card-body">
    <div id="v3dOpts" class="v3d-opts"></div>
    <canvas id="canvas3d" class="canvas3d" width="1000" height="560"></canvas>
    <div class="legend-row">
      <span><i class="sw" style="background:#94a3b8"></i>Shell</span>
      <span><i class="sw" style="background:#b4c0cd"></i>Roof</span>
      <span><i class="sw" style="background:#0e7490"></i>Floating deck</span>
      <span><i class="sw" style="background:#f59e0b"></i>Rim</span>
      <span><i class="sw" style="background:#46566c"></i>Attachments / access</span>
      <span><i class="sw" style="background:#b3bdc9"></i>Ringwall foundation</span>
      <span><i class="sw" style="background:#c2cad4"></i>Bund wall</span>
      <span><i class="sw" style="background:#c9d4e0"></i>Ground / bund floor</span>
    </div>
  </div></div>
  <div class="grid2">
    ${card('Model data', dl([
      ['Geometry', `${n2(d.geo.D)} m dia × ${n2(d.geo.H)} m`],
      ['Courses', d.geo.nCourses],
      ['Roof', esc(d.roof.shape)],
      ['Floating roof', d.roof.type.includes('floating') ? `deck at ${n1(d.geo.liquidLevel)} m` : 'n/a'],
      ...(d.roof.doubleDeck ? [['Deck construction', `Double deck ${d.roof.deckT} + ${d.roof.lowerDeckT} mm, ${n2(d.roof.rimDepth)} m rim, ${d.roof.compartments} sealed compartments`]] : []),
      ['Nozzles', `${d.appurts.filter((a) => a.group === 'Nozzles & connections').reduce((x, a) => x + a.qty, 0)} shell + roof`],
      ['Attachments', `${d.appurts.length} register lines modelled to scale`],
      ['Foundation', `${n2(d.civil.ringW)} m ringwall x ${n2(d.civil.ringH)} m deep`],
      ['Bund', `${n1(d.bund.side)} m square x ${n2(d.bund.wallH)} m wall`],
      ['Stair', 'Stairway, caged ladder and rolling ladder'],
    ]))}
    ${card('How the model is built', ul([
      'The shell is extruded from the course schedule, one annular band per course at its as-designed thickness.',
      'Nozzles, manways, D-doors, vents, roof hatches, sump, drain pipes, ladders and stairways are placed from the attachment register with their real sizes and elevations.',
      'The ringwall foundation and the bund wall/floor are modelled from the civil design, so the tank sits at its correct height above grade.',
      'Display options: solid, edge-highlighted, wireframe or X-ray; three quality levels; foundation, bund, attachments and labels can be toggled.',
      'Deck level for floating roofs is shown at the design liquid level; the rim band is highlighted.',
      'The model is illustrative — use the drawing set for construction dimensions and nozzle orientations.',
    ]))}
  </div>`;
}

/* --------------------------------------------------------------------- civil */
function civilTab(d) {
  const { civil, bund, anchor, geo } = d;
  return `
  ${viewHead('Civil works & bund', 'Ringwall foundation, bearing check and dyke containment')}
  <div class="kpis">
    ${kpi('Concrete', `${n1(civil.concreteM3)} m³`, `${n1(civil.ringVolume)} m³ RCC + ${n1(civil.pccVolume)} m³ PCC`)}
    ${kpi('Reinforcement', `${n0(civil.rebarKg)} kg`, 'Fe500 TMT')}
    ${kpi('Excavation', `${n0(civil.excavation)} m³`, `${n0(civil.backfill)} m³ backfill`)}
    ${kpi('Bund capacity', `${n0(bund.capacity)} m³`, `wall ${n2(bund.wallH)} m high`)}
  </div>
  <div class="grid2">
    ${card('Foundation quantities', tbl(
      ['Item', 'Quantity', 'Basis'],
      [['Excavation', `${n1(civil.excavation)} m³`, 'incl. working space'],
        ['PCC M10', `${n1(civil.pccVolume)} m³`, '100 mm levelling'],
        ['RCC M30 ringwall', `${n1(civil.ringVolume)} m³`, `${n2(civil.ringW)} m × ${n2(civil.ringH)} m`],
        ['Reinforcement', `${n0(civil.rebarKg)} kg`, '105 kg/m³'],
        ['Formwork', `${n0(civil.formArea)} m²`, 'both faces'],
        ['Sand cushion', `${n1(civil.sandVolume)} m³`, '100 mm'],
        ['Bituminous sand', `${n1(civil.bitumenVolume)} m³`, '75 mm'],
        ['Backfill', `${n1(civil.backfill)} m³`, 'compacted'],
        ['Anchor bolts', `${anchor.n} × ${anchor.dia}`, `${n0(anchor.weight)} kg`]],
      'num',
    ))}
    ${card('Bearing & settlement', dl([
      ['Assumed soil', esc(civil.soil)],
      ['Allowable bearing', `${n1(civil.bearing)} kPa`],
      ['Ringwall pressure', `${n1(civil.ringPressure)} kPa`],
      ['Bottom / soil pressure', `${n1(civil.soilPressure)} kPa`],
      ['Utilisation', `${Math.round(civil.util * 100)}%`],
      ['Settlement points', civil.settlementPoints],
      ['Piles indicated', civil.piles ? `${civil.piles} (bearing marginal)` : 'No'],
      ['Total tank load', `${n0(civil.tankLoad)} kN`],
    ],) + ul(civil.details))}
  </div>
  ${card('Anchoring', anchor.required
    ? tbl(['Item', 'Value'], [['Anchors required', 'Yes — uplift from wind / seismic'], ['Number × diameter', `${anchor.n} × ${anchor.dia}`], ['Capacity per bolt', `${anchor.capacity} kN`], ['Uplift per bolt', `${n1(anchor.perBolt)} kN`], ['Bolt circle', `${n2(anchor.boltCircle)} m`], ['Length', `${anchor.length} m`], ['Type', esc(anchor.type)], ['Weight', `${n0(anchor.weight)} kg`]], 'num')
    : '<p class="muted">No anchorage required by the wind and seismic screening: dead weight moment exceeds the overturning moment. Confirm with the detailed Appendix E analysis for high-seismic sites.</p>')}
  ${card('Bund / dyke design', tbl(
    ['Item', 'Value'],
    [['Required capacity', `${n0(bund.capacity)} m³ (110% of tank)`],
      ['Wall height', `${n2(bund.wallH)} m`],
      ['Wall thickness', `${bund.wallThk * 1000} mm RCC`],
      ['Internal plan', `${n1(bund.side)} m square (${n0(bund.innerArea)} m²)`],
      ['Wall length', `${n0(bund.dikeLength)} m`],
      ['Wall concrete', `${n1(bund.wallVolume)} m³`],
      ['Lining area', `${n0(bund.liningArea)} m²`],
      ['Sump volume', `${n1(bund.sumpVolume)} m³`],
      ['Clearance to shell', `${n1(bund.clearance)} m`]],
    'num',
  ) + ul(bund.notes))}
  <div class="drawing-block">${DW.foundationSVG(d)}</div>
  <div class="drawing-block">${DW.bundSVG(d)}</div>
  <p class="footnote">Geotechnical investigation, settlement analysis for soft ground and liquefaction assessment are prerequisites for construction.</p>`;
}

/* ------------------------------------------------------------------- systems */
// Price impact of the simplified and the full CP / leak scope.
function scopeCostCard(d) {
  const sc = d.scopeCost;
  if (!sc) return '';
  const M = (v) => fmtMoney(v, d.boq);
  const row = (name, s) => [
    name,
    `${s.stations} × ${M(sc.rates.cpTestPoint)}`,
    `${s.sensors} × ${M(sc.rates.leakSensor)}`,
    `${s.wells} × ${M(sc.rates.monitoringWell)}`,
    `<strong>${M(s.total)}</strong>`,
  ];
  const sign = sc.delta > 0 ? '+' : sc.delta < 0 ? '−' : '';
  const pctSign = sc.deltaPct > 0 ? '+' : sc.deltaPct < 0 ? '−' : '';
  const rows = [
    row('Simplified', sc.simplified),
    row('Full', sc.full),
    ['Difference in systems cost', '', '', '',
      `<strong>${sign}${M(Math.abs(sc.delta))} (${pctSign}${Math.abs(sc.deltaPct)}%)</strong>`],
    ['Difference in package price <span class="muted small">(direct cost + contingency + VAT)</span>', '', '', '',
      `<strong>${sc.packageDelta > 0 ? '+' : sc.packageDelta < 0 ? '−' : ''}${M(Math.abs(sc.packageDelta))}</strong>`],
  ];
  const current = d.cp.scheme === 'full' && d.leak.scheme === 'full'
    ? 'full CP and full leak'
    : d.cp.scheme === 'simplified' && d.leak.scheme === 'simplified'
      ? 'simplified CP and simplified leak'
      : `${d.cp.schemeName.toLowerCase()} and ${d.leak.schemeName.toLowerCase()}`;
  return card('Cost of the two scopes', tbl(
    ['Scope', 'CP test stations', 'Leak sensors', 'Wells', 'Systems cost'],
    rows, 'compact num',
  ) + `<p class="muted small">Prices are the BOQ rates for the lines that change with the scope. The anodes, rectifier, ATG and high-high switch are the same in both scopes. The extra sump and the groundbed junction box are drawn and listed in the design but have no separate BOQ line. The package price in the BOQ already includes the selected scope: <strong>${esc(current)}</strong>.</p>`,
    `+${M(sc.delta)} direct · +${M(sc.packageDelta)} on the package price`);
}

function systemsTab(d) {
  const { fire, cp, leak, seals } = d;
  return `
  ${viewHead('Fire, cathodic protection & leak detection', 'NFPA 11 foam · API RP 651 CP · API 2350 overfill — choose the simplified or the full CP and leak scheme')}
  <div class="kpis">
    ${kpi('Foam solution', fire.needsFoam ? `${n0(fire.foamSolution)} L/min` : 'Not required', fire.needsFoam ? `${fire.foamPct}% AFFF · ${fire.foamDuration} min` : 'product does not need foam')}
    ${kpi('Fire water', fire.needsFoam ? `${n0(fire.waterDemand)} L/min` : `${fire.hydrants} hydrants`, fire.needsFoam ? `${n0(fire.waterStorage)} m³ storage` : 'ring main from the site main')}
    ${kpi('CP current', `${n2(cp.iInt + cp.iExt)} A`, `${cp.internalAnodes + cp.externalAnodes} anodes · ${cp.schemeName.toLowerCase()}`)}
    ${kpi('Leak detection', leak.flammable ? leak.mode : 'Not required', leak.flammable ? `${leak.sensors} sensors · ${leak.wells} wells · ${leak.schemeName.toLowerCase()}` : 'non-flammable product')}
  </div>
  ${card('Fire & foam system', tbl(
    ['Parameter', 'Value', 'Basis'],
    [['Protected area', `${n0(fire.area)} m²`, 'liquid surface'],
      ['Foam solution rate', `${n0(fire.foamSolution)} L/min`, esc(fire.foamBasis)],
      ['Foam concentrate', `${n1(fire.foamConcentrate)} L/min at ${fire.foamPct}%`, 'proportioning'],
      ['Concentrate stock', `${n0(fire.foamStock)} L`, `${fire.foamDuration} min operation`],
      ['Foam pourers', fire.pourers, 'fixed roof / rim seal'],
      ['Monitors', fire.monitors, '1200 L/min each'],
      ['Cooling water', `${n0(fire.coolingWater)} L/min`, 'exposed shell'],
      ['Total water demand', `${n0(fire.waterDemand)} L/min`, 'foam + cooling'],
      ['Fire water storage', `${n0(fire.waterStorage)} m³`, '60 min'],
      ['Hydrants', fire.hydrants, 'ring main'],
      ['Ring main', `${n0(fire.pipeLength)} m`, '8" CS'],
      ['Deluge nozzles', fire.delugeNozzles, 'shell cooling']],
    'num',
  ) + ul(fire.notes))}
  ${card('Cathodic protection', `
    <label class="field"><span>CP scheme</span>
      <select data-field="cpScheme">
        <option value="simplified" ${cp.scheme === 'simplified' ? 'selected' : ''}>Simplified — one panel, up to four test boxes at grade</option>
        <option value="full" ${cp.scheme === 'full' ? 'selected' : ''}>Full — a test station every 15 m, groundbed shunt, full survey record</option>
      </select>
    </label>` + tbl(
    ['Parameter', 'Value'],
    [['Scope', cp.schemeName],
      ['Internal wetted area', `${n0(cp.productArea)} m²`],
      ['External buried area', `${n0(cp.externalArea)} m²`],
      ['Current density', `${cp.internalCD} mA/m² internal · ${cp.externalCD} mA/m² external`],
      ['Current demand', `${n2(cp.iInt)} A internal · ${n2(cp.iExt)} A external`],
      ['Anodes', `${cp.internalAnodes} internal + ${cp.externalAnodes} external`],
      ['Rectifier', `${cp.rectifierA} A / ${cp.rectifierV} V`],
      ['Design life', `${cp.anodeLife} years`],
      ['Test points', cp.testPoints],
      ['Reference electrodes', cp.referenceElectrodes]],
    'num',
  ) + ul(cp.notes), cp.schemeName)}
  ${card('Leak detection & overfill protection', `
    <label class="field"><span>Leak scheme scope</span>
      <select data-field="leakScheme">
        <option value="simplified" ${leak.scheme === 'simplified' ? 'selected' : ''}>Simplified — one sump, two wells, short monthly round</option>
        <option value="full" ${leak.scheme === 'full' ? 'selected' : ''}>Full — two sumps, four wells at 90°, sensors every 10 m</option>
      </select>
    </label>` + tbl(
    ['Parameter', 'Value'],
    [['Scheme', esc(leak.mode)],
      ['Scope', leak.schemeName],
      ['Interstitial area', `${n0(leak.interstitialArea)} m²`],
      ['Sensors', leak.sensors],
      ['Collection sumps', leak.sumps],
      ['Monitoring wells', `${leak.wells} × ${leak.wellDepth} m`],
      ['ATG', leak.atg],
      ['Independent high-high', leak.overfillSwitch],
      ['Sensitivity', esc(leak.sensitivity)]],
    'num',
  ) + ul(leak.notes), leak.schemeName)}
  ${scopeCostCard(d)}
  ${card('Maintenance & access', `
    <p class="muted small">${esc(cp.access)}</p>
    <p class="muted small">${esc(leak.access)}</p>
    ${tbl(['System', 'Check', 'Interval', 'Access point'],
      [...cp.maintenance, ...leak.maintenance].map((m) => [esc(m.system), esc(m.item), esc(m.interval), esc(m.access)]),
      'compact num')}
    <p class="muted small">The scheme uses one CP panel, ${cp.testPoints} test boxes, ${leak.sumps} collection sump${leak.sumps > 1 ? 's' : ''} and ${leak.wells} monitoring wells. No routine item needs tank entry or diving.</p>`,
    `${cp.scheme === 'full' || leak.scheme === 'full' ? 'full scope selected' : 'simplified scope · one short round, all from grade'}`)}
  ${seals.required ? card('Rim seals', tbl(['Parameter', 'Value'], [
    ['Primary', `${esc(seals.primaryName)} · ${n1(seals.primary)} m`],
    ['Secondary', seals.secondary > 0 ? `${esc(seals.secondaryName)} · ${n1(seals.secondary)} m` : 'None'],
    ['Gap', `${seals.gap * 1000} mm`],
    ['Material', esc(seals.material)],
    ['Cost', fmtMoney(d.boq.items.filter((i) => i.code === 'H-01' || i.code === 'H-02').reduce((a, i) => a + i.amount, 0), d.boq)],
  ], 'num') + ul(seals.notes), seals.overridden ? 'manual seal choice' : 'recommended seal') : ''}
  <div class="grid2 drawings-mini">
    <div><h4 class="fig-title">Foam system</h4>${DW.foamSVG(d)}</div>
    <div><h4 class="fig-title">CP & leak detection</h4>${DW.cpSVG(d)}</div>
  </div>`;
}

/* ---------------------------------------------------------------------- weld */
function weldTab(d) {
  const { weld } = d;
  return `
  ${viewHead('Weld plan & NDT', `${n0(weld.totalLength)} m of weld · ${n0(weld.consumablesKg)} kg consumables · ${n0(weld.totalMH)} man-hours`)}
  <div class="kpis">
    ${kpi('Total weld length', `${n0(weld.totalLength)} m`, `${n0(weld.vertLength)} m vertical`)}
    ${kpi('Consumables', `${n0(weld.consumablesKg)} kg`, 'incl. 15% spatter')}
    ${kpi('Welding man-hours', `${n0(weld.weldingMH)}`, `${weld.welders} welders`)}
    ${kpi('RT scope', `${n1(weld.rtLength)} m`, `${weld.rtFilms} films · ${weld.rtPct}% vertical`)}
  </div>
  ${card('Joint register', tbl(
    ['Joint', 'Description', 'Type', 'Length (m)', 'Thickness (mm)', 'Process', 'Passes', 'NDT', 'Consumables (kg)'],
    weld.joints.map((j) => [esc(j.id), esc(j.desc), j.type, n1(j.length), j.t, esc(j.process), j.passes, esc(j.ndt), n1(j.consumables)]),
    'num',
  ), `${weld.joints.length} joint groups`)}
  <div class="grid2">
    ${card('Welding procedures (WPS/PQR)', tbl(
      ['WPS', 'Process', 'Position', 'Thickness', 'Joint', 'Qualification'],
      weld.wps.map((w) => [esc(w.no), esc(w.process), esc(w.position), esc(w.thickness), esc(w.joint), esc(w.qual)]),
    ) + `<p class="muted small">${weld.preheat ? `Preheat ${weld.preheatTemp} °C and interpass control required for thickness above 38 mm.` : 'No preheat required at the design thickness; maintain ambient above 5 °C and dry surfaces.'}</p>`)}
    ${card('NDT scope', tbl(
      ['Method', 'Extent', 'Acceptance'],
      [['Visual', '100% of all welds', 'API 650 §8.1 / AWS D1.1'],
        ['Radiography — vertical', `${weld.rtPct}% of length (${n1(weld.vertLength * weld.rtPct / 100)} m)`, 'ASME VIII UW-51'],
        ['Radiography — horizontal', `5% of length (${n1(weld.horizLength * 0.05)} m)`, 'ASME VIII UW-51'],
        ['Ultrasonic — T-joints', `${n1(weld.utLength)} m`, 'ASME VIII UW-53'],
        ['PT / MT', `${n1(weld.ptLength)} m`, 'ASME V Art. 6/7'],
        ['Vacuum box — bottom', `${n1(weld.vacuumLength)} m`, 'API 650 §7.2.4']],
      'num',
    ))}
  </div>
  ${card('Welding sequence', `<ol class="steps">${weld.sequence.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`)}
  <div class="drawing-block">${DW.weldMapSVG(d)}</div>
  <p class="footnote">NDT percentages are project defaults and can be increased for sour service, thick plate or client specification. All repairs are re-tested by the original method.</p>`;
}

/* ----------------------------------------------------------------------- itp */
function itpTab(d) {
  const ptBadge = (p) => `<span class="badge ${p === 'H' ? 'hold' : p === 'W' ? 'witness' : 'rev'}">${p}</span>`;
  // The inspection quantities come from the inspection module; the rate and the
  // amount come from the priced BOQ line for the same code. A rate override in
  // the BOQ therefore moves this card with the BOQ.
  const inspCodes = new Set((d.inspection ? d.inspection.items : []).map((i) => i.code));
  const inspLines = d.boq.items.filter((i) => inspCodes.has(i.code));
  const inspByCode = new Map(inspLines.map((i) => [i.code, i]));
  const inspTotal = inspLines.reduce((a, i) => a + i.amount, 0);
  const inspRows = (d.inspection ? d.inspection.items : []).map((it) => {
    const line = inspByCode.get(it.code);
    return line
      ? [line.code, esc(line.desc), line.unit, n0(line.qty), fmtMoney(line.rate, d.boq), fmtMoney(line.amount, d.boq)]
      : [it.code, esc(it.desc), it.unit, n0(it.qty), '—', '<span class="muted">client scope</span>'];
  });
  if (inspRows.length) inspRows.push(['', '<b>Total in this package</b>', '', '', '', `<b>${fmtMoney(inspTotal, d.boq)}</b>`]);
  return `
  ${viewHead('Inspection & Test Plan and QC plan', 'Hold (H) / witness (W) / surveillance (S) / review (R) points')}
  ${card('Inspection & Test Plan', tbl(
    ['No.', 'Activity', 'Reference', 'Inspection', 'Frequency', 'Acceptance criteria', 'Pt', 'Record'],
    d.docs.itp.map((r) => [esc(r.no), esc(r.act), esc(r.ref), esc(r.insp), esc(r.freq), esc(r.acc), ptBadge(r.pt), esc(r.rec)]),
    'compact',
  ), `${d.docs.itp.length} activities · ${d.docs.itp.filter((r) => r.pt === 'H').length} hold points`)}
  ${card('QC / testing plan', tbl(
    ['No.', 'Test / inspection', 'Standard', 'Stage', 'Acceptance criteria', 'Frequency'],
    d.docs.qc.map((r) => [esc(r.no), esc(r.test), esc(r.std), esc(r.stage), esc(r.acc), esc(r.freq)]),
    'compact',
  ))}
  ${d.inspection ? card('Inspection & test scope', `
    ${tbl(['Code', 'Item', 'Unit', 'Qty', 'Rate', 'Amount'], inspRows, 'compact num')}
    <p class="muted small">Rate and amount are the priced BOQ lines. Edit a rate in the BOQ and this card follows it.</p>
    <div class="grid2">
      <div>${dl([
        ['Test water', `${n0(d.inspection.water.volume)} m³ · ${esc(d.inspection.water.basis)}`],
        ['Fill / hold / drain', `${d.inspection.water.fillHours} h / ${d.inspection.water.holdHours} h / ${d.inspection.water.drainHours} h (${d.inspection.water.durationDays} working days)`],
        ['Dimensional checks', `${d.inspection.dimensional.points} points`],
        ['Capacity table', `${d.inspection.calibration.steps} steps of 100 mm`],
        ['Settlement survey', `${d.inspection.settlement.points} points × ${d.inspection.settlement.rounds} rounds`],
      ])}</div>
      <div>${dl([
        ['Plumb tolerance', d.inspection.dimensional.plumbTolerance],
        ['Radius tolerance', `±${d.inspection.dimensional.radiusTolerance} mm`],
        ['Bottom level', `±${d.inspection.dimensional.bottomTolerance} mm over 10 m`],
        ['Differential settlement', `${d.inspection.settlement.differentialLimit} mm`],
        ['Total settlement', `${d.inspection.settlement.totalLimit} mm`],
      ])}</div>
    </div>
    <label class="field check"><input type="checkbox" data-scope="testwater" ${d.inp.clientScope.testwater ? 'checked' : ''}> Test water supplied by the client (removes K-01 from the price)</label>
    ${ul(d.inspection.notes)}`, `${fmtMoney(inspTotal, d.boq)} · priced on the BOQ${d.inp.clientScope.testwater ? ' · client supplies the water' : ''}`) : ''}
  <p class="footnote">Hold points cannot be released without the client / third-party inspector signature. Records form part of the as-built dossier.</p>`;
}

/* ------------------------------------------------------------------ method */
function methodTab(d) {
  const rec = d.erection || d.docs.erection;
  const tt = d.tt;
  const overrides = rec.options.filter((o) => o.id === 'conventional' || o.id === 'jacking');
  const auto = rec.options.find((o) => o.id === rec.recommended) || rec.options[0];
  const vq = encodeURIComponent(`${tt.name} storage tank construction`);
  const vq2 = encodeURIComponent(rec.jacking ? 'storage tank jacking erection method API 650' : 'API 650 storage tank plate by plate shell erection');
  return `
  ${viewHead('Construction methodology / method statement', `Erection by ${esc(rec.name)}`)}
  ${card('Erection method — recommendation', `
    <p><strong>${esc(rec.name)}</strong> ${badge(!rec.overridden, 'recommended', 'manual override')}</p>
    <p class="muted">${esc(rec.when)}</p>
    ${ul(rec.why)}
    ${tbl(['Method', 'Best for', 'Cost', 'Programme', 'Risk'], rec.options
      .map((o) => [esc(o.name) + (o.id === rec.recommended ? ' ' + badge(true, 'Recommended') : ''), esc(o.bestFor), esc(o.cost), esc(o.schedule), `<span class="muted small">${esc(o.risk)}</span>`]), 'compact')}
    <div class="two">
      <label class="field"><span>Erection method</span><select data-field="erectionMethod">
        <option value="auto" ${d.inp.erectionMethod === 'auto' ? 'selected' : ''}>Automatic — ${esc(auto.name)}</option>
        ${overrides.map((o) => `<option value="${o.id}" ${d.inp.erectionMethod === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
      </select></label>
      <label class="field"><span>Cost / programme impact</span><input type="text" value="${esc(rec.cost)} · ${esc(rec.schedule)}" disabled></label>
    </div>
    <p class="muted small">${esc(rec.basis)}</p>
  `, 'auto-selected from D, H and H/D')}
  ${card('Construction video', `
    <p class="muted">Video walk-throughs for the selected tank configuration and erection method. The buttons open a YouTube search in your browser: the app does not bundle or host video files, so playback needs an internet connection and the links are external.</p>
    <div class="view-actions">
      <a class="btn" href="https://www.youtube.com/results?search_query=${vq}" target="_blank" rel="noopener noreferrer">${esc(tt.short)} construction videos</a>
      <a class="btn" href="https://www.youtube.com/results?search_query=${vq2}" target="_blank" rel="noopener noreferrer">${esc(rec.name)} videos</a>
    </div>
    <p class="muted small">To show one specific approved clip inside the app instead, supply its URL and it can be embedded in this card.</p>
  `, 'external YouTube search — no video hosted in the app')}
  <div class="method">
    ${d.docs.methodology.map((s) => `<section class="ms">
      <h3><span>${esc(s.no)}</span>${esc(s.title)}</h3>
      ${s.paras.map((p) => `<p>${esc(p)}</p>`).join('')}
      <ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
    </section>`).join('')}
  </div>
  <p class="footnote">The method statement must be read with the ITP, the approved drawings, the lifting plan and the project HSE plan. Site-specific risk assessment to be issued before mobilisation.</p>`;
}

/* ----------------------------------------------------------------- schedule */
function scheduleTab(d) {
  const { schedule } = d;
  return `
  ${viewHead('Project schedule', `${schedule.projectDur} working days · ${schedule.start} to ${schedule.end}`)}
  <div class="kpis">
    ${kpi('Duration', `${schedule.projectDur} days`, `${schedule.months} months`)}
    ${kpi('Man-hours', `${n0(schedule.manhours)}`, 'fabrication, welding, civil')}
    ${kpi('Peak manpower', schedule.peakManpower, 'at peak erection')}
    ${kpi('Critical activities', schedule.critical.length, `of ${schedule.tasks.length}`)}
  </div>
  ${card('Gantt & critical path', DW.ganttSVG(d), 'Sundays excluded')}
  ${card('Activity schedule', tbl(
    ['ID', 'Activity', 'Trade', 'Days', 'Start', 'Finish', 'Float', 'Status'],
    schedule.tasks.map((t) => [esc(t.id), esc(t.name), esc(t.trade), t.dur, esc(t.start), esc(t.finish), t.float, t.critical ? badge(true, 'Critical') : '<span class="muted">Float</span>']),
    'compact',
  ))}
  <p class="footnote">Durations derive from quantities (tonnes, weld metres, concrete volumes) at standard productivities. Weather, monsoon and approval delays are excluded.</p>`;
}

/* ---------------------------------------------------------------------- boq */
function boqTab(d) {
  const { boq } = d;
  const rows = [];
  let lastGroup = '';
  for (const i of boq.items) {
    if (i.group !== lastGroup) {
      rows.push([`<td colspan="6" class="grp">${esc(i.group)}</td>`]);
      lastGroup = i.group;
    }
    rows.push([
      esc(i.code), esc(i.desc), esc(i.unit), n2(i.qty),
      `<input class="inp rate" data-rate="${esc(i.code)}" value="${boq.fx < 0.2 ? Math.round(i.rate * boq.fx * 1000) / 1000 : Math.round(i.rate * boq.fx)}" inputmode="decimal" step="any">`,
      fmtMoney(i.amount, boq),
    ]);
  }
  const body = `<div class="tbl-wrap"><table class="boq"><thead><tr><th>Code</th><th>Description</th><th>Unit</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows.map((r) => (r.length === 1 ? `<tr>${r[0]}</tr>` : `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)).join('')}</tbody></table></div>`;

  return `
  ${viewHead('Bill of Quantities', `Parametric estimate · ${boq.items.length} line items · rates editable`,
    `<button class="btn ghost" data-action="csv">Download CSV</button><button class="btn" data-action="print-boq">Print BOQ</button>`)}
  <div class="kpis">
    ${kpi('Subtotal', fmtMoney(boq.subtotal, boq), 'direct cost')}
    ${kpi('Engineering + mobilisation', fmtMoney(boq.engineering + boq.mobilisation, boq), 'lump sums')}
    ${kpi('Contingency', fmtMoney(boq.contingency, boq), '5%')}
    ${kpi('Total incl. tax', fmtMoney(boq.total, boq), `tax ${Math.round(boq.taxPct * 100)}%`)}
    ${kpi('Cost per m³', fmtMoney(boq.costPerM3, boq), 'working capacity')}
    ${kpi('Overall rate / tonne', fmtMoney(boq.rates.overall, boq), boq.excludedTotal > 0 ? 'this package • client scope excluded' : 'all-in, incl. civil & systems')}
    ${kpi('Mechanical rate / tonne', fmtMoney(boq.rates.mechanical, boq), 'excl. civil, electrical & instrumentation')}
  </div>
  <div class="chips">${Object.entries(boq.groups).sort((a, b) => b[1] - a[1]).map(([g, v]) => `<span class="chip"><b>${esc(g)}</b>${fmtMoney(v, boq)}</span>`).join('')}</div>
  ${(boq.clientScope || []).length ? card('Client-supplied scope — excluded from this price', `
    ${tbl(['Service', 'Lines', 'Amount excluded'], boq.clientScope.map((s) => [esc(s.label), s.lines, fmtMoney(s.amount, boq)]), 'compact num')}
    <p class="muted small">${fmtMoney(boq.excludedTotal, boq)} of work is listed above and is not in the total. Untick a service in the sidebar to bring it back into the price. The proposal names the same services under exclusions.</p>`,
    'client supplies these services') : ''}
  ${card('BOQ line items', body, 'rates in selected currency — edit and press Enter')}
  ${card('Discipline split & rate per tonne', `
    <div class="grid2">
      ${tbl(['Discipline', 'Lines', 'Direct amount', 'Share'], boq.discipline.map((r) => [esc(r.label), r.lines, fmtMoney(r.amount, boq), pct(r.share)]), 'compact num')}
      ${dl([
        ['Total steel', `${n1(boq.rates.tonnes)} t`],
        ['Overall rate / tonne (all-in)', fmtMoney(boq.rates.overall, boq)],
        ['Overall direct rate / tonne', fmtMoney(boq.rates.overallDirect, boq)],
        ['Mechanical rate / tonne (all-in)', fmtMoney(boq.rates.mechanical, boq)],
        ['Mechanical direct rate / tonne', fmtMoney(boq.rates.mechanicalDirect, boq)],
        ['Civil rate / tonne', fmtMoney(boq.rates.civil, boq)],
        ['Instrumentation rate / tonne', fmtMoney(boq.rates.instrument, boq)],
      ])}
    </div>
    <p class="muted small">${esc(boq.rates.basis)}</p>`, 'per tonne of fabricated steel')}
  ${card('Commercial summary', tbl(
    ['Description', 'Amount'],
    [['Direct cost (subtotal)', fmtMoney(boq.subtotal, boq)],
      ['Engineering, design & documentation', fmtMoney(boq.engineering, boq)],
      ['Mobilisation & site establishment', fmtMoney(boq.mobilisation, boq)],
      ['Contingency (5%)', fmtMoney(boq.contingency, boq)],
      [`Tax (${Math.round(boq.taxPct * 100)}%)`, fmtMoney(boq.tax, boq)],
      [`<strong>Total package cost</strong>`, `<strong>${fmtMoney(boq.total, boq)}</strong>`]],
    'num',
  ))}
  <p class="footnote">Parametric rates (2026 basis) include supply, fabrication and erection. Replace with vendor quotations before contract award; escalation and freight are not included.</p>`;
}

/* --------------------------------------------------------------- attachments */
function attachmentsTab(d) {
  const { appurts, venting: v, boq } = d;
  const M = (x) => fmtMoney(x, boq);
  const amount = (a) => a.qty * a.rate;
  const groups = [...new Set(appurts.map((a) => a.group))];
  const total = appurts.reduce((x, a) => x + amount(a), 0);
  const nozzleItems = appurts.filter((a) => a.group === 'Nozzles & connections');
  const floating = d.roof.type.includes('floating');
  const groupRows = groups.map((g) => {
    const rows = appurts.filter((a) => a.group === g);
    return [esc(g), rows.length, rows.reduce((x, a) => x + a.qty, 0), M(rows.reduce((x, a) => x + amount(a), 0))];
  });
  const registerRows = appurts.map((a) => [
    `<span class="nw">${esc(a.code)}</span>`, `<strong>${esc(a.desc)}</strong>`,
    `<span class="muted small">${esc(a.spec)}</span>`, `${a.qty} ${esc(a.unit)}`, M(a.rate), M(amount(a)),
  ]);
  return `
  ${viewHead('Attachments & appurtenances', 'D-doors, manways, nozzles, relief and pressure protection, level gauges, ladders, sumps, drains, heating and internals',
    `<button class="btn" data-action="print-proposal">Print proposal</button>`)}
  <div class="kpis">
    ${kpi('Attachment lines', appurts.length, `${groups.length} groups`)}
    ${kpi('Nozzles & connections', nozzleItems.reduce((x, a) => x + a.qty, 0), 'process, utility and instrument')}
    ${kpi('Attachment value', M(total), 'supply & install, ex-VAT')}
    ${kpi('Normal venting', `${n0(v.qOut)} Nm³/h`, d.roof.type.startsWith('external') ? 'open rim space' : floating ? 'rim vents + vacuum breakers' : `${esc(v.pvrv)} PVRV`)}
    ${kpi('Emergency venting', `${n0(v.fireFlow)} Nm³/h`, floating ? 'fire case, fixed-roof basis' : `${esc(v.emergency)} emergency vent`)}
    ${kpi('Wetted area', `${n1(v.wettedArea)} m²`, 'API 2000 fire exposure, 9.1 m cap')}
  </div>
  ${card('Register summary', tbl(['Group', 'Lines', 'Qty', 'Value'], groupRows, 'num'), 'each line in its own unit (each, m, m²)')}
  ${card('Attachment register', tbl(
    ['Code', 'Item', 'Specification', 'Qty', 'Rate', 'Amount'], registerRows, 'compact num',
  ), `${appurts.length} lines · attachment total ${M(total)}`)}
  ${card('Nozzle schedule', tbl(
    ['Code', 'Service', 'Size / detail', 'Qty'],
    nozzleItems.map((a) => [esc(a.code), esc(a.desc), esc(a.spec), `${a.qty} ${esc(a.unit)}`]), 'compact num',
  ), 'confirm orientation and spacing on the GA drawing')}
  ${card('Vent & relief sizing (API 2000 screening)', `
    <div class="grid2">
      ${dl([
        ['Tank volume', `${n0(v.V)} m³`],
        ['Thermal inbreathing', `${n0(v.thermalIn)} Nm³/h`],
        ['Thermal outbreathing', `${n0(v.thermalOut)} Nm³/h`],
        ['Fill / draw rate assumed', `${n0(v.fillRate)} m³/h`],
        ['Total inbreathing', `${n0(v.qIn)} Nm³/h`],
        ['Total outbreathing', `${n0(v.qOut)} Nm³/h`],
        ['PVRV selected', `${esc(v.pvrv)} · ${n0(v.pvrvCapacity)} Nm³/h`],
        ['Insulation factor Rᵢ', v.Ri],
      ])}
      ${dl([
        ['Wetted area (fire)', `${n1(v.wettedArea)} m²`],
        ['Emergency flow required', `${n0(v.fireFlow)} Nm³/h`],
        ['Emergency vent selected', `${esc(v.emergency)} · ${n0(v.emergencyCapacity)} Nm³/h`],
        ['Latitude factors C / Y', `${v.C} / ${v.Y}`],
        ['Screening result', badge(v.ok)],
        ['Venting arrangement', esc(v.required)],
      ])}
    </div>
    ${ul(v.notes)}`, 'confirm with API 2000 and the certified vent capacity before ordering')}
  ${card('Basis of the register', ul([
    'Shell and roof manways, the shell cleanout D-door and the roof D-door follow API 650 §5.7 with reinforcing pads and gasketed, hinged covers.',
    'Every process and utility nozzle is 150# RF with a reinforcing pad, blind, gasket and stud set; sizes follow the tank diameter and service.',
    'Relief devices are screened per API 2000: thermal breathing, pump-in/out displacement and fire exposure to 9.1 m wetted height.',
    'Level gauges, switches and transmitters are independent of the ATG and the high-high overfill switch priced under leak detection (API 2350).',
    'Roof ladders, shell ladders, stairways, walkways and internal roof access are included for safe operation and maintenance.',
    'Drain piping is priced per metre from roof or sump to the bund; heating coils, nozzles, traps and tracing are included only when the product must be kept hot. Insulation is a separate item and adds no heater.',
  ]))}
  <p class="footnote">Verify every size, flange rating, material and orientation against the P&ID, the project specification and the vent vendor's certified capacity before fabrication.</p>`;
}

/* ------------------------------------------------------- brought-out items */
function boiTab(d) {
  const { boughtOut: b, boq } = d;
  const M = (x) => fmtMoney(x, boq);
  const rows = [];
  let last = '';
  for (const i of b.items) {
    if (i.category !== last) {
      rows.push(`<tr><td colspan="6" class="grp">${esc(i.category)}</td></tr>`);
      last = i.category;
    }
    rows.push(`<tr><td class="nw">${esc(i.code)}</td><td><strong>${esc(i.desc)}</strong></td><td><span class="muted small">${esc(i.spec || '')}</span></td><td class="nw">${n2(i.qty)} ${esc(i.unit)}</td><td class="nw">${M(i.rate)}</td><td class="nw">${M(i.amount)}</td></tr>`);
  }
  const register = `<div class="tbl-wrap"><table class="compact num"><thead><tr><th>Code</th><th>Item</th><th>Specification</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const groupRows = b.groups.map((g) => [esc(g.category), g.count, `${n1(g.qty)}`, M(g.amount), pct(g.amount / Math.max(b.total, 1))]);
  return `
  ${viewHead('Brought-out items (BOI)', `Vendor-supplied equipment and proprietary assemblies · ${b.items.length} lines in ${b.groups.length} categories`,
    `<button class="btn" data-action="print-proposal">Print proposal</button>`)}
  <div class="kpis">
    ${kpi('Brought-out lines', b.items.length, 'vendor supplied')}
    ${kpi('Brought-out value', M(b.total), `${pct(b.shareOfDirect)} of direct cost`)}
    ${kpi('Value per tonne', M(b.perTonne), `on ${n1(b.tonnes)} t of steel`)}
    ${kpi('Shop-fabricated items', b.fabricated.length, 'not in this list')}
  </div>
  ${card('Summary by category', tbl(['Category', 'Lines', 'Qty', 'Value', 'Share'], groupRows, 'num'), 'ex-VAT, at BOQ budget rates')}
  ${card('Brought-out item register', register, `${b.items.length} lines · ${M(b.total)}`)}
  ${card('Fabricated in our shop (excluded)', tbl(
    ['Code', 'Item', 'Qty', 'Value'],
    b.fabricated.map((f) => [esc(f.code), esc(f.desc), `${n2(f.qty)} ${esc(f.unit)}`, M(f.amount)]),
    'compact num',
  ), 'plates, structure, nozzles, ladders, drains and insulation clips')}
  ${card('Basis of the list', ul(b.notes))}
  <p class="footnote">Brought-out items are the vendor packages to be procured against offers. Confirm the scope split with the client specification: some projects place gauges, CP and fire equipment in separate instrumentation, electrical or fire contracts.</p>`;
}

/* ----------------------------------------------------------------- optimize */
function optimizeTab(d, opt) {
  if (!opt) return `${viewHead('Optimised BOQ', 'Computing…')}`;
  const best = opt.best;
  const cur = opt.current;
  const rows = opt.all.map((r) => [
    n2(r.ratio), r.plateWidth, n2(r.D), n2(r.H), r.nCourses, n1(r.steel), n1(r.weld), fmtMoney(r.cost, d.boq), fmtMoney(r.costPerM3, d.boq),
    badge(r.valid, 'Feasible', 'Infeasible'),
    r.valid ? `<button class="btn tiny" data-apply-ratio="${r.ratio}" data-apply-pw="${r.plateWidth}">Apply</button>` : '—',
  ]);
  return `
  ${viewHead('Optimised BOQ & value engineering', 'Cost-optimised geometry and plate selection across the search space', `<button class="btn" data-action="print-opt">Print comparison</button>`)}
  <div class="grid2">
    ${card('Current design', dl([
      ['Diameter × height', `${n2(cur.D)} × ${n2(cur.H)} m`],
      ['H/D ratio', n2(cur.ratio)],
      ['Plate width', `${cur.plateWidth} mm`],
      ['Courses', cur.nCourses],
      ['Steel', `${n1(cur.steel)} t`],
      ['Weld length', `${n0(cur.weld)} m`],
      ['Package cost', fmtMoney(cur.cost, d.boq)],
      ['Cost per m³', fmtMoney(cur.costPerM3, d.boq)],
    ]), 'as entered')}
    ${card('Recommended optimum', dl([
      ['Diameter × height', `${n2(best.D)} × ${n2(best.H)} m`],
      ['H/D ratio', n2(best.ratio)],
      ['Plate width', `${best.plateWidth} mm`],
      ['Courses', best.nCourses],
      ['Steel', `${n1(best.steel)} t`],
      ['Weld length', `${n0(best.weld)} m`],
      ['Package cost', fmtMoney(best.cost, d.boq)],
      ['Cost per m³', fmtMoney(best.costPerM3, d.boq)],
    ]) + `<div class="savings">Saving ${fmtMoney(opt.savings, d.boq)} (${opt.savingsPct}%) versus the current design</div>`, 'minimum total cost')}
  </div>
  ${card('Search results', tbl(
    ['H/D', 'Plate width (mm)', 'D (m)', 'H (m)', 'Courses', 'Steel (t)', 'Weld (m)', 'Total cost', 'Cost/m³', 'Status', ''],
    rows, 'compact num',
  ), `${opt.all.length} of ${opt.all.length} configurations shown`)}
  ${card('What is optimised', ul([
    'Height/diameter ratio from 0.28 to 0.80 and course plate width from 1800 to 3000 mm (11 × 5 = 55 configurations).',
    'Every candidate is fully re-designed: shell thickness by API 650 one-foot method, bottom/annular, roof structure, foundation, bund, fire, CP, leak detection, weld quantities and full BOQ.',
    'Objective: minimum total installed cost (steel, civil, coatings, NDT, testing, systems), not steel weight alone.',
    'Candidates below the requested working capacity, above 30 m shell height or requiring plate over 60 mm are marked infeasible.',
    'Trade-off: wider plate reduces courses and weld length but increases plate bending cost; the optimizer prices both through the same rate library.',
  ]))}
  <p class="footnote">Apply a configuration to load it into the design. Re-run after changing rates, material, site conditions or the required volume.</p>`;
}

/* --------------------------------------------------------------------- docs */
function docsTab(d) {
  const renderSection = (s) => `
    <section class="doc-sec">
      <h3>${esc(s.h)}</h3>
      ${(s.p || []).map((p) => `<p>${esc(p)}</p>`).join('')}
      ${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      ${s.table ? tbl(s.table.head, s.table.rows, 'compact') : ''}
    </section>`;
  return `
  ${viewHead('Design basis & document register', 'Generated design basis document, deliverables and print-ready report',
    `<button class="btn" data-action="print">Print full report</button>`)}
  <div class="doc">
    <div class="doc-title">
      <div>
        <h1>${esc(d.inp.projectName || 'Tank Package')}</h1>
        <p>Design basis & calculation report — ${esc(d.tt.name)} · ${n2(d.geo.D)} m × ${n2(d.geo.H)} m · ${esc(d.fluid.name)}</p>
      </div>
      <div class="doc-meta">
        <div>Doc: ${esc(d.inp.docNo)} · Rev ${esc(d.inp.rev)}</div>
        <div>Tank: ${esc(d.inp.tankTag)}</div>
        <div>Date: ${esc(d.inp.startDate)}</div>
      </div>
    </div>
    ${d.docs.basis.map(renderSection).join('')}
    <section class="doc-sec">
      <h3>8. Quantities summary</h3>
      ${tbl(['Item', 'Quantity'], [['Shell steel', `${n1(d.quantities.shellT)} t`], ['Bottom + annular', `${n1(d.quantities.bottomT)} t`], ['Roof steel', `${n1(d.quantities.roofT)} t`], ['Structure & stairs', `${n1(d.quantities.structureT)} t`], ['Total steel', `${n1(d.quantities.totalSteel)} t`], ['Concrete', `${n1(d.civil.concreteM3)} m³`], ['Package cost', fmtMoney(d.boq.total, d.boq)]], 'num')}
    </section>
    <section class="doc-sec">
      <h3>9. Deliverable register</h3>
      ${tbl(['Doc. No.', 'Document', 'Status'], d.deliverables.map((x) => [esc(x.no), esc(x.title), esc(x.status)]), 'compact')}
    </section>
    <section class="doc-sec"><h3>10. Sign-off</h3>
      <div class="signoff"><div>Prepared by<br><span></span></div><div>Checked by<br><span></span></div><div>Approved by<br><span></span></div><div>Client / TPI<br><span></span></div></div>
    </section>
  </div>
  <p class="footnote">This report is generated from the design model. Use “Print full report” for a paginated PDF with all sections, drawings and the BOQ.</p>`;
}

function aiTab() {
  return `
  ${viewHead('AI document reader', 'Read a PDF datasheet or specification and apply the values it contains. The model runs in this page — no external AI service is called.')}
  <div id="aiRoot"><p class="ai-empty">Loading the local model…</p></div>`;
}

export function renderView(tab, d, opt) {
  switch (tab) {
    case 'design': return designTab(d);
    case 'ai': return aiTab();
    case 'proposal': return proposalTab(d);
    case 'payment': return paymentTab(d);
    case 'logistics': return logisticsTab(d);
    case 'automation': return automationTab(d);
    case 'shell': return shellTab(d);
    case 'roof': return roofTab(d);
    case 'attachments': return attachmentsTab(d);
    case 'boi': return boiTab(d);
    case 'layouts': return layoutsTab(d);
    case 'drawings': return drawingsTab(d);
    case 'model3d': return model3dTab(d);
    case 'civil': return civilTab(d);
    case 'systems': return systemsTab(d);
    case 'weld': return weldTab(d);
    case 'itp': return itpTab(d);
    case 'method': return methodTab(d);
    case 'schedule': return scheduleTab(d);
    case 'boq': return boqTab(d);
    case 'optimize': return optimizeTab(d, opt);
    case 'docs': return docsTab(d);
    default: return designTab(d);
  }
}

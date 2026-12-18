// Excel export: a working workbook for the buyer.
// One tank: seven tabs (Summary, BOQ, MTO, Checks, Schedule, Rate library,
// Nozzle schedule). A farm with several tanks: one workbook, one sheet per tank,
// with the same six sections stacked on each tank sheet, plus a Nozzle schedule
// tab that covers every tank in the workbook.
// Amounts are live formulas where the value is a sum, product or difference.
// Hard values carry the clause or the reason in the note column.
import * as XLSX from '../vendor/xlsx.mjs';
import { CURRENCIES } from '../data/standards.js';
import { buildNozzleSchedule } from './nozzleSchedule.js';

const ORDER = ['summary', 'boq', 'mto', 'checks', 'schedule', 'rates'];
const SECTIONS = {
  summary: 'Summary', boq: 'BOQ', mto: 'MTO', checks: 'Checks', schedule: 'Schedule', rates: 'Rate library',
};
const COLS = {
  summary: [{ wch: 32 }, { wch: 50 }, { wch: 70 }],
  boq: [{ wch: 8 }, { wch: 22 }, { wch: 60 }, { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 48 }],
  mto: [{ wch: 30 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 11 }, { wch: 16 }, { wch: 44 }, { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 11 }],
  checks: [{ wch: 6 }, { wch: 24 }, { wch: 42 }, { wch: 52 }, { wch: 40 }, { wch: 10 }, { wch: 70 }],
  schedule: [{ wch: 7 }, { wch: 44 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 9 }, { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 9 }],
  rates: [{ wch: 8 }, { wch: 22 }, { wch: 56 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 40 }],
};
const FARM_COLS = [{ wch: 30 }, { wch: 44 }, { wch: 56 }, { wch: 44 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 48 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
const NOZZLE_COLS = [
  { wch: 7 }, { wch: 12 }, { wch: 32 }, { wch: 10 }, { wch: 6 }, { wch: 9 }, { wch: 10 }, { wch: 22 },
  { wch: 13 }, { wch: 20 }, { wch: 20 }, { wch: 13 }, { wch: 18 }, { wch: 13 }, { wch: 48 }, { wch: 26 }, { wch: 62 },
];

const DISCLAIMER = 'This is an estimating workbook, not a design of record. Check every value against the API 650 edition in force before fabrication.';

const num = (v, d = 0) => { const x = Number(v); return Number.isFinite(x) ? x : d; };
const r = (v, n = 0) => Math.round(num(v) * 10 ** n) / 10 ** n;
const a1 = (row, col) => XLSX.utils.encode_cell({ r: row - 1, c: col - 1 });
const qsheet = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `'${String(name).replace(/'/g, "''")}'`);
const ncell = (v, z) => (z ? { t: 'n', v: num(v), z } : { t: 'n', v: num(v) });
const fcell = (f, v, z) => (z ? { t: 'n', f, v: num(v), z } : { t: 'n', f, v: num(v) });
const decFmt = (cur) => {
  const c = CURRENCIES.find((x) => x.id === cur);
  const d = c ? c.decimals : 2;
  return `#,##0.${'0'.repeat(Math.max(d, 1))}`;
};

function makeCtx(layout) {
  const sheetOf = (key) => (layout[key] || {}).sheet;
  const startOf = (key) => (layout[key] || {}).start || 1;
  return {
    ref(from, to, row, col) {
      const addr = a1(startOf(to) + row - 1, col);
      return sheetOf(to) === sheetOf(from) ? addr : `${qsheet(sheetOf(to))}!${addr}`;
    },
    absRef(from, to, row, col) {
      const addr = a1(startOf(to) + row - 1, col).replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2');
      return sheetOf(to) === sheetOf(from) ? addr : `${qsheet(sheetOf(to))}!${addr}`;
    },
    range(from, to, row1, col, row2) {
      const p = a1(startOf(to) + row1 - 1, col);
      const q = a1(startOf(to) + row2 - 1, col);
      return sheetOf(to) === sheetOf(from) ? `${p}:${q}` : `${qsheet(sheetOf(to))}!${p}:${q}`;
    },
  };
}

// Clause text for the checks that do not carry the clause in their item name.
const CLAUSE_FALLBACK = {
  'Shell release for construction': '5.6.1.1',
  'Annular plate': '5.5.1 / 5.5.2 / 5.5.3',
  'Annular plate override': '5.5.3',
  'Bottom plate override': '5.4.1',
  'Roof plate thickness': '5.10.2.2',
  'Roof plate override': '5.10.2.2',
  'Roof deck plate thickness': '5.10.2.2 / C.3.3.2',
  'Wind overturning': '5.11.1',
  'Top wind girder': '5.9.5.3',
  'Intermediate wind girders': '5.9.6',
  'Anchor bolts': '5.12',
  'Double-deck roof compartments': 'C.3',
  'Corrosion allowance': '5.3.2',
  'Roof selection vs product': '5.10 / App. C',
  'Manual shell thickness': '5.6.1.1',
  'Sizing basis': '—',
  'Height / diameter ratio': '—',
};

function splitCheck(item) {
  const s = String(item || '');
  const m = s.match(/\(([^()]*)\)\s*$/);
  if (m) return { name: s.slice(0, m.index).trim(), clause: m[1].trim() };
  return { name: s, clause: CLAUSE_FALLBACK[s] || '—' };
}

/* ------------------------------------------------------------------ rates */
function buildRates(d, ctx) {
  const { boq, inp } = d;
  const cur = boq.currency || inp.currency || 'BHD';
  const fx = num(boq.fx, 1);
  const tax = num(boq.taxPct, 0);
  const rows = [];
  const selfRef = (row, col) => ctx.absRef('rates', 'rates', row, col);
  rows.push([`RATE LIBRARY — rates used in this estimate`]);
  rows.push([`Project: ${inp.projectName} · Tank: ${inp.tankTag} · Base currency: INR · Quotation currency: ${cur}`]);
  rows.push([]);
  rows.push(['Quotation currency', cur, '', 'Project currency setting.']);
  const fxRow2 = rows.length + 1;
  rows.push(['Exchange rate (units of quotation currency per 1 INR)', ncell(fx, '0.00000'), '', 'BOQ currency column = Amount (INR) × this cell.']);
  const taxRow = rows.length + 1;
  rows.push(['Tax rate', ncell(tax, '0.0%'), '', 'Applied to the taxable total in the BOQ build-up.']);
  rows.push(['Rate date', inp.rateDate || '—']);
  rows.push(['Rate factor', ncell(inp.rateFactor || 1, '0.000')]);
  rows.push(['Note', 'Edit a Rate (INR) cell below. The BOQ amount is ROUND(Qty × Rate, 0) and moves with it.']);
  rows.push([]);
  rows.push(['Code', 'Group', 'Description', 'Unit', 'Rate (INR)', `Rate (${cur})`, 'Note']);
  const rateFirstRow = rows.length + 1;
  for (const i of boq.items) {
    const row = rows.length + 1;
    const curCell = fcell(`${selfRef(row, 5)}*${selfRef(fxRow2, 2)}`, i.rate * fx, '0.0000');
    rows.push([i.code, i.group, i.desc, i.unit, ncell(i.rate, '#,##0'), curCell, 'Rate used in the BOQ for this line']);
  }
  rows.push([]);
  rows.push(['Lump-sum and percentage rates used in the price build-up', 'Value', 'In quotation currency', 'Note']);
  const engRow = rows.length + 1;
  rows.push(['Engineering', ncell(boq.engineering, '#,##0'), fcell(`${selfRef(engRow, 2)}*${selfRef(fxRow2, 2)}`, boq.engineering * fx, decFmt(cur)), 'Lump sum from the rate library (engineering).']);
  const mobRow = rows.length + 1;
  rows.push(['Mobilisation', ncell(boq.mobilisation, '#,##0'), fcell(`${selfRef(mobRow, 2)}*${selfRef(fxRow2, 2)}`, boq.mobilisation * fx, decFmt(cur)), 'Lump sum from the rate library (mobilisation).']);
  const contRow = rows.length + 1;
  rows.push(['Contingency rate (share of direct cost)', ncell(0.05, '0.0%'), '', 'Price build-up: contingency = ROUND(direct × this rate, 0).']);
  rows.push([]);
  rows.push(['Notes']);
  rows.push(['1', 'Rates are in INR (rate-library base). The BOQ and Summary convert to the quotation currency with the exchange rate above.']);
  rows.push(['2', 'Each rate includes the global rate factor and any BOQ line override saved in the project.']);
  rows.push(['3', 'Rates are estimating indicators, not vendor quotations. Quantities come from the API 650 calculations.']);
  return { rows, refs: { fxRow: fxRow2, taxRow, rateFirstRow, engRow, mobRow, contRow } };
}

/* -------------------------------------------------------------------- BOQ */
function buildBoq(d, ctx, rr) {
  const { boq, inp } = d;
  const cur = boq.currency || inp.currency || 'BHD';
  const fx = num(boq.fx, 1);
  const zc = decFmt(cur);
  const fxRef = ctx.ref('boq', 'rates', rr.fxRow, 2);
  const ref = (row, col) => ctx.ref('boq', 'boq', row, col);
  const rows = [];
  rows.push([`BILL OF QUANTITIES — ${inp.projectName} — ${inp.tankTag}`]);
  rows.push([`Code basis: ${inp.codeEdition} · Currency ${cur} (1 INR = ${fx} ${cur}) · Tax ${r(num(boq.taxPct) * 100, 2)}% · Amount = ROUND(Qty × Rate, 0) in INR; currency column = Amount × exchange rate.`]);
  rows.push([]);
  rows.push(['Code', 'Group', 'Description', 'Unit', 'Qty', 'Rate (INR)', 'Amount (INR)', `Amount (${cur})`, 'Note']);
  const first = rows.length + 1;
  for (let idx = 0; idx < boq.items.length; idx++) {
    const i = boq.items[idx];
    const row = rows.length + 1;
    const rateRef = ctx.ref('boq', 'rates', rr.rateFirstRow + idx, 5);
    rows.push([
      i.code, i.group, i.desc, i.unit,
      ncell(i.qty, '#,##0.00'),
      fcell(rateRef, i.rate, '#,##0'),
      fcell(`ROUND(${ref(row, 5)}*${ref(row, 6)},0)`, i.amount, '#,##0'),
      fcell(`${ref(row, 7)}*${fxRef}`, i.amount * fx, zc),
      "Rate linked to the 'Rate library' tab; amount = ROUND(Qty × Rate, 0).",
    ]);
  }
  const last = rows.length;
  rows.push([]);
  const addLine = (label, row, g, h, note) => {
    rows.push([null, null, label, null, null, null, g, h, note || '']);
    return row;
  };
  const hOf = (row, g) => fcell(`${ref(row, 7)}*${fxRef}`, g.v * fx, zc);

  const subtotalRow = rows.length + 1;
  {
    const g = fcell(`SUM(${ctx.range('boq', 'boq', first, 7, last)})`, boq.subtotal, '#,##0');
    const h = fcell(`SUM(${ctx.range('boq', 'boq', first, 8, last)})`, boq.subtotal * fx, zc);
    addLine('BOQ lines total (all-in rates)', subtotalRow, g, h, 'Sum of the line amounts above.');
  }
  const worksRow = rows.length + 1;
  {
    const g = ncell(-boq.worksSubtotal, '#,##0');
    addLine('Less labour, plant, consumables & NDT carried in the BOQ rates', worksRow, g, hOf(worksRow, g),
      'Hard value: works share removed from each BOQ rate (sum of the line works amounts).');
  }
  const supplyRow = rows.length + 1;
  {
    const g = fcell(`${ref(subtotalRow, 7)}+${ref(worksRow, 7)}`, boq.supplySubtotal, '#,##0');
    addLine('Materials & vendor supply', supplyRow, g, hOf(supplyRow, g), 'Lines total less the works share.');
  }
  const resourcesRow = rows.length + 1;
  {
    const g = ncell(boq.resourcesTotal, '#,##0');
    addLine('Construction resources (manpower, plant, consumables, temporary, NDT)', resourcesRow, g, hOf(resourcesRow, g),
      'Hard value: construction resource build-up from the manpower, plant, consumables, temporary and NDT calculation.');
  }
  const directRow = rows.length + 1;
  {
    const g = fcell(`${ref(supplyRow, 7)}+${ref(resourcesRow, 7)}`, boq.direct, '#,##0');
    addLine('Direct cost', directRow, g, hOf(directRow, g), 'Materials & vendor supply + construction resources.');
  }
  const engRow = rows.length + 1;
  {
    const g = fcell(ctx.ref('boq', 'rates', rr.engRow, 2), boq.engineering, '#,##0');
    addLine('Engineering', engRow, g, hOf(engRow, g), "Linked to 'Rate library' (lump sum).");
  }
  const mobRow = rows.length + 1;
  {
    const g = fcell(ctx.ref('boq', 'rates', rr.mobRow, 2), boq.mobilisation, '#,##0');
    addLine('Mobilisation', mobRow, g, hOf(mobRow, g), "Linked to 'Rate library' (lump sum).");
  }
  const contRow = rows.length + 1;
  {
    const g = fcell(`ROUND(${ref(directRow, 7)}*${ctx.ref('boq', 'rates', rr.contRow, 2)},0)`, boq.contingency, '#,##0');
    addLine('Contingency', contRow, g, hOf(contRow, g), "Direct cost × contingency rate on 'Rate library' (5%).");
  }
  const taxableRow = rows.length + 1;
  {
    const g = fcell(`${ref(directRow, 7)}+${ref(engRow, 7)}+${ref(mobRow, 7)}+${ref(contRow, 7)}`, boq.taxable, '#,##0');
    addLine('Taxable total', taxableRow, g, hOf(taxableRow, g), 'Direct cost + engineering + mobilisation + contingency.');
  }
  const taxRow = rows.length + 1;
  {
    const g = fcell(`ROUND(${ref(taxableRow, 7)}*${ctx.ref('boq', 'rates', rr.taxRow, 2)},0)`, boq.tax, '#,##0');
    addLine(`Tax (${r(num(boq.taxPct) * 100, 2)}%)`, taxRow, g, hOf(taxRow, g), 'Taxable total × tax rate on the Rate library tab.');
  }
  const totalRow = rows.length + 1;
  {
    const g = fcell(`${ref(taxableRow, 7)}+${ref(taxRow, 7)}`, boq.total, '#,##0');
    addLine('Total price incl. tax', totalRow, g, hOf(totalRow, g), 'Total price in INR and in the quotation currency.');
  }
  rows.push([]);
  rows.push(['Notes']);
  rows.push(['1', 'Change a rate on the Rate library tab: the BOQ line amount, the totals, tax and the Summary update by formula.']);
  rows.push(['2', 'Hard values are the works share removed from the BOQ rates and the construction resource build-up. Both come from the engine calculation, not from a single formula.']);
  rows.push(['3', 'Quantities come from the API 650 calculations: 5.6 shell, 5.4/5.5 bottom and annular, 5.10 roof, 5.7 openings, 5.9 wind girder, 5.12 anchors, Annex C floating roof.']);
  return { rows, refs: { totalRow, subtotalRow, supplyRow, directRow, taxableRow, firstRow: first, lastRow: last } };
}

/* ------------------------------------------------------------------- MTO */
function ringWeights(rings, plateWeight) {
  const areas = rings.map((x) => Math.PI * (num(x.radiusOut) ** 2 - num(x.radiusIn) ** 2));
  const total = areas.reduce((a, b) => a + b, 0) || 1;
  const out = [];
  let acc = 0;
  rings.forEach((x, i) => {
    let w;
    if (i === rings.length - 1) w = plateWeight - acc;
    else { w = r(plateWeight * (areas[i] / total), 0); acc += w; }
    out.push(w);
  });
  return out;
}

function buildMto(d, ctx) {
  const { inp, shell, bottom, roof, girder, quantities, layouts, appurts } = d;
  const rows = [];
  const self = (row, col) => ctx.ref('mto', 'mto', row, col);
  const sum = (row1, row2, col) => ctx.range('mto', 'mto', row1, col, row2);
  rows.push([`MATERIAL TAKE-OFF — plates and fittings by course and ring`]);
  rows.push([`Project: ${inp.projectName} · Tank: ${inp.tankTag} · Weights from the API 650 calculations (kg, tonne = 1000 kg)`]);
  rows.push([]);

  // Shell plates by course.
  rows.push(['Shell plates — by course']);
  rows.push(['Course', 'Bottom elevation (m)', 'Top elevation (m)', 'Height (m)', 'Thickness (mm)', 'Plates', 'Course weight (kg)', 'Basis / clause']);
  const shellFirst = rows.length + 1;
  for (const c of shell.courses) {
    const clause = shell.method === 'vdp' && c.tVdp < c.tOneFoot - 1e-9
      ? 'API 650 5.6.4.4 variable design point; 5.6.1.1 design + CA, test and Table 5.6a minimum'
      : 'API 650 5.6.3.2 one-foot method; 5.6.1.1 design + CA, test and Table 5.6a minimum';
    rows.push([c.no, ncell(c.elevBottom, '0.00'), ncell(c.elevTop, '0.00'), ncell(c.height, '0.000'), ncell(c.t, '0'), ncell(c.nPlates, '0'),
      ncell(c.weight, '#,##0'), `${clause} (${c.governedBy})`]);
  }
  const shellLast = rows.length;
  rows.push([null, null, null, null, null, 'Shell total', fcell(`SUM(${sum(shellFirst, shellLast, 7)})`, shell.shellWeight, '#,##0'), 'Includes 5% lap and wastage allowance (5.6.1.1).']);
  rows.push([]);

  // Bottom plates and annular ring.
  rows.push(['Bottom plates and annular ring']);
  rows.push(['Item', 'Thickness (mm)', 'Plates / segments', 'Width (mm)', 'Weight (kg)', 'Basis / clause']);
  const bottomFirst = rows.length + 1;
  rows.push(['Bottom centre plates', ncell(bottom.tBottom, '0.0'), ncell(layouts.bottomSchedule.centreCount, '0'), ncell(layouts.bottomSchedule.plateW, '0'),
    ncell(bottom.weightBottom, '#,##0'), 'API 650 5.4.1 / 5.4.3; includes 8% lap allowance']);
  const annT = bottom.annular ? bottom.tAnn : bottom.tBottom;
  rows.push([bottom.annular ? 'Annular ring plates' : 'Sketch plates at shell junction', ncell(annT, '0.0'),
    ncell(bottom.annular ? bottom.annularSegments : bottom.sketchPlates, '0'), ncell(bottom.wAnn, '0'),
    ncell(bottom.weightAnn, '#,##0'), bottom.annular ? 'API 650 5.5.1–5.5.3, Table 5.1a; includes 10% lap allowance' : 'API 650 5.5 practice (no annular ring); sketch plates at shell junction']);
  const bottomLastItems = rows.length;
  const bottomRound = r(bottom.weight - (num(bottom.weightBottom) + num(bottom.weightAnn)), 0);
  if (bottomRound !== 0) {
    rows.push(['Rounding adjustment (line weights rounded to 1 kg)', null, null, null, ncell(bottomRound, '#,##0'), 'Balances the rounded line weights to the engine bottom total.']);
  }
  const bottomLast = rows.length;
  rows.push([null, null, null, null, fcell(`SUM(${sum(bottomFirst, bottomLast, 5)})`, bottom.weight, '#,##0'), 'Bottom plates + annular ring (5.4 / 5.5).']);
  void bottomLastItems;
  rows.push([]);

  // Roof plates and structure, by ring for a fixed roof.
  rows.push(['Roof plates and structure']);
  const roofStart = rows.length + 1;
  if (roof.type === 'fixed' && layouts.roofSchedule.mode === 'radial') {
    rows.push(['Roof plate ring', 'Radius in (m)', 'Radius out (m)', 'Width (m)', 'Plates', 'Thickness (mm)', 'Weight (kg)', 'Basis / clause']);
    const rw = ringWeights(layouts.roofSchedule.rows, roof.plateWeight);
    const ringFirst = rows.length + 1;
    layouts.roofSchedule.rows.forEach((x, i) => {
      rows.push([`Ring ${x.ring}`, ncell(x.radiusIn, '0.00'), ncell(x.radiusOut, '0.00'), ncell(x.width, '0.00'), ncell(x.plates, '0'),
        ncell(x.t, '0.0'), ncell(rw[i], '#,##0'), 'API 650 5.10.2.2 roof plate 5 mm + CA; ring weight allocated from the roof plate total']);
    });
    const ringLast = rows.length;
    const platesTotalRow = rows.length + 1;
    rows.push([null, null, null, null, null, 'Roof plates total', fcell(`SUM(${sum(ringFirst, ringLast, 7)})`, roof.plateWeight, '#,##0'),
      `${layouts.roofSchedule.rings} rings; API 650 5.10.2.2 (including 8% lap allowance)`]);
    const structRow = rows.length + 1;
    rows.push(['Roof structure — columns, rafters, ring beams', null, null, null, null, null, ncell(roof.structureWeight, '#,##0'),
      `API 650 ${roof.supported ? '5.10.4 supported roof structure' : '5.10.5 / 5.10.6 self-supporting roof'}; ${roof.columns} column(s), ${roof.rafters} rafter(s)`]);
    rows.push([null, null, null, null, null, 'Roof total', fcell(`${self(platesTotalRow, 7)}+${self(structRow, 7)}`, roof.plateWeight + roof.structureWeight, '#,##0'), 'Roof plates + roof structure.']);
  } else {
    rows.push(['Item', 'Thickness (mm)', 'Plates', 'Deck diameter (m)', 'Weight (kg)', 'Basis / clause']);
    const deckRow = rows.length + 1;
    const deckT = roof.deckT;
    rows.push([`${roof.shape} — deck plates`, ncell(deckT, '0.0'), ncell(layouts.roofSchedule.nPlates || layouts.roofSchedule.radialCount || 0, '0'),
      ncell(roof.deckDia, '0.00'), ncell(roof.plateWeight, '#,##0'), 'API 650 C.3.3.2 deck plate (4.8 mm nominal) and C.3.3; includes lap allowance']);
    const floatStructRow = rows.length + 1;
    rows.push(['Pontoon / rim, bulkheads and roof fittings', null, null, null, ncell(roof.structureWeight, '#,##0'),
      'API 650 C.3.3 / C.3.4 floating roof structure']);
    rows.push([null, null, null, null, fcell(`${self(deckRow, 5)}+${self(floatStructRow, 5)}`, roof.plateWeight + roof.structureWeight, '#,##0'), 'Roof plates + structure.']);
  }
  if (roof.type === 'fixed' && roof.plateWeight + roof.structureWeight !== roof.weight) {
    rows.push(['Rounding adjustment', null, null, null, null, null, ncell(r(roof.weight - roof.plateWeight - roof.structureWeight, 0), '#,##0'), 'Balances rounded lines to the engine roof total.']);
  }
  void roofStart;
  rows.push([]);

  // Wind girder rings.
  rows.push(['Wind girder rings']);
  if (girder && (girder.top || (girder.intermediate && girder.intermediate.n))) {
    rows.push(['Ring', 'Elevation (m)', 'Section', 'Weight (kg)', 'Basis / clause']);
    const gFirst = rows.length + 1;
    if (girder.top) rows.push(['Top wind girder', 'Top', girder.top.section.name, ncell(girder.top.weight, '#,##0'), 'API 650 5.9.1 / 5.9.5.3 top wind girder']);
    if (girder.intermediate && girder.intermediate.n) {
      girder.intermediate.rings.forEach((x, i) => {
        rows.push([`Intermediate ring ${i + 1}`, ncell(x.elevation, '0.00'), x.section ? x.section.name : '—', ncell(x.weight, '#,##0'), 'API 650 5.9.6 intermediate wind girder']);
      });
    }
    const gLast = rows.length;
    rows.push([null, null, 'Wind girder total', fcell(`SUM(${sum(gFirst, gLast, 4)})`, girder.weight, '#,##0'), '5.9 wind girder weight.']);
  } else {
    rows.push(['No wind girder required for this tank.']);
  }
  rows.push([]);

  // Fittings.
  rows.push(['Fittings (appurtenances and attachments)']);
  rows.push(['Code', 'Group', 'Description', 'Specification', 'Qty', 'Unit']);
  const fitFirst = rows.length + 1;
  for (const x of appurts) rows.push([x.code, x.group, x.desc, x.spec, ncell(x.qty, '#,##0.00'), x.unit]);
  const fitLast = rows.length;
  rows.push([null, null, 'Fittings listed', fcell(`COUNTA(${sum(fitFirst, fitLast, 1)})`, appurts.length, '0'), 'codes; quantities in the unit column', null, null]);
  rows.push([]);

  // Steel weight summary.
  rows.push(['Steel weight summary']);
  rows.push(['Item', 'Weight (kg)', 'Weight (t)', 'Basis / clause']);
  const swFirst = rows.length + 1;
  const addWeight = (label, kg, clause) => {
    const row = rows.length + 1;
    rows.push([label, ncell(kg, '#,##0'), fcell(`ROUND(${self(row, 2)}/1000,2)`, r(kg / 1000, 2), '#,##0.00'), clause]);
  };
  addWeight('Shell plates', shell.shellWeight, 'API 650 5.6.1.1 / 5.6.3.2');
  addWeight('Bottom plates and annular ring', bottom.weight, 'API 650 5.4 / 5.5');
  addWeight('Roof plates and structure', roof.weight, 'API 650 5.10 / App. C');
  addWeight('Stairway and handrail', num(quantities.stairsKg) + num(quantities.handrailKg), 'API 650 5.10.6 / access standard');
  addWeight('Wind girders', girder ? girder.weight : 0, 'API 650 5.9');
  const swLast = rows.length;
  const totalKgRow = rows.length + 1;
  rows.push(['Total steel weight', fcell(`SUM(${sum(swFirst, swLast, 2)})`, shell.shellWeight + bottom.weight + roof.weight + num(quantities.stairsKg) + num(quantities.handrailKg) + (girder ? girder.weight : 0), '#,##0'),
    fcell(`ROUND(${self(totalKgRow, 2)}/1000,1)`, quantities.totalSteel, '#,##0.0'), 'Total steel weight (t) as shown in the app.']);
  rows.push([]);
  rows.push(['Notes']);
  rows.push(['1', 'Weights are hard values from the API 650 calculation, with the clause in the Basis column. Tonnage totals are live SUM formulas.']);
  rows.push(['2', 'Fittings are counted in their own unit (each, m, m², litre); they are not weighed here.']);
  rows.push(['3', 'Plate weights include the lap and wastage allowance stated in each section: 5% shell, 8% bottom, 10% annular, 8% fixed roof.']);
  return { rows, refs: {} };
}

/* ---------------------------------------------------------------- checks */
function buildChecks(d, ctx) {
  const { inp, checks } = d;
  const rows = [];
  rows.push([`COMPLIANCE CHECKS — ${inp.projectName} — ${inp.tankTag}`]);
  rows.push([`Code basis: ${inp.codeEdition} · ${checks.length} checks · value and limit as the engine computes them`]);
  rows.push([]);
  rows.push(['No', 'Clause', 'What was checked', 'Value', 'Limit', 'Result', 'Note']);
  const firstRow = rows.length + 1;
  checks.forEach((c, idx) => {
    const { name, clause } = splitCheck(c.item);
    rows.push([idx + 1, clause, name, String(c.provided == null ? '' : c.provided), String(c.required == null ? '' : c.required), c.ok ? 'PASS' : 'FAIL', String(c.note == null ? '' : c.note)]);
  });
  const lastRow = rows.length;
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  rows.push([]);
  rows.push([null, null, 'Checks passed', null, null, fcell(`COUNTIF(${ctx.range('checks', 'checks', firstRow, 6, lastRow)},"PASS")`, passed, '0')]);
  rows.push([null, null, 'Checks failed', null, null, fcell(`COUNTIF(${ctx.range('checks', 'checks', firstRow, 6, lastRow)},"FAIL")`, failed, '0')]);
  rows.push([]);
  rows.push(['Note', 'Result PASS = the value is inside the limit. Result FAIL = the value is outside the limit and needs action before construction.']);
  return { rows, refs: { firstRow, lastRow, passed, failed } };
}

/* -------------------------------------------------------------- schedule */
function buildSchedule(d, ctx) {
  const { inp, schedule } = d;
  const rows = [];
  const self = (row, col) => ctx.ref('schedule', 'schedule', row, col);
  rows.push([`PROJECT SCHEDULE — ${inp.projectName} — ${inp.tankTag}`]);
  rows.push([`Start ${schedule.start} · Finish ${schedule.end} · ${schedule.projectDur} working days (Sundays excluded) · ${schedule.tasks.length} activities`]);
  rows.push([]);
  rows.push(['ID', 'Activity', 'Trade', 'Predecessors', 'Duration (days)', 'Early start (day)', 'Early finish (day)', 'Float (days)', 'Critical', 'Start date', 'Finish date', 'Milestone']);
  const first = rows.length + 1;
  for (const t of schedule.tasks) {
    rows.push([t.id, t.name, t.trade, (t.pred || []).join(', '), ncell(t.dur, '0'), ncell(t.ES, '0'), ncell(t.EF, '0'), ncell(t.float, '0'),
      t.critical ? 'Yes' : 'No', t.start, t.finish, t.milestone ? 'Yes' : 'No']);
  }
  const last = rows.length;
  rows.push([]);
  const durRow = rows.length + 1;
  rows.push([null, 'Project duration (working days)', null, null, fcell(`MAX(${ctx.range('schedule', 'schedule', first, 7, last)})`, schedule.projectDur, '0')]);
  rows.push([null, 'Schedule start', null, null, schedule.start]);
  rows.push([null, 'Schedule finish', null, null, schedule.end]);
  rows.push([null, 'Man-hours', null, null, ncell(schedule.manhours, '#,##0'), null, 'Hard value: welding, civil and steel erection build-up in buildSchedule.']);
  rows.push([null, 'Peak manpower', null, null, ncell(schedule.peakManpower, '#,##0')]);
  rows.push([null, 'Critical activities', null, null, fcell(`COUNTIF(${ctx.range('schedule', 'schedule', first, 9, last)},"Yes")`, schedule.critical.length, '0')]);
  void self;
  void durRow;
  rows.push([]);
  rows.push(['Note', 'Durations and dates are produced by the app CPM calculation (working days exclude Sundays). Weather, monsoon and approval delays are excluded.']);
  return { rows, refs: {} };
}

/* --------------------------------------------------------------- summary */
function buildSummary(d, ctx, refs) {
  const { inp, tt, fluid, mat, geo, quantities, boq, checks } = d;
  const cur = boq.currency || inp.currency || 'BHD';
  const fx = num(boq.fx, 1);
  const zc = decFmt(cur);
  const rows = [];
  const self = (row, col) => ctx.ref('summary', 'summary', row, col);
  rows.push([`SUMMARY — ${inp.projectName} — ${inp.tankTag}`]);
  rows.push([`Working Excel workbook for the buyer · ${inp.codeEdition}`]);
  rows.push([]);
  rows.push(['Item', 'Value', 'Basis / clause']);
  const add = (label, value, note) => { rows.push([label, value, note || '']); return rows.length; };
  add('Project', inp.projectName);
  add('Tank', inp.tankTag);
  add('Tank type', tt.name, 'API 650 tank configuration');
  add('Product', fluid.name, `Relative density ${fluid.G}, design metal temperature ${inp.designMetalTemp} °C`);
  add('Client', inp.client || '—');
  add('Location', [inp.location, inp.country].filter(Boolean).join(', ') || '—');
  add('Document', `${inp.docNo} rev ${inp.rev}`);
  add('Code basis', `${inp.codeEdition} — metric, ${d.shell.methodLabel} shell method`, 'All checks in this workbook use this edition.');
  const matTxt = d.materialAuto ? `${mat.name} (switched by the engine from ${d.materialAuto.from})` : mat.name;
  add('Material', matTxt, d.materialAuto ? d.materialAuto.note : 'Material and temperature rules: 5.2, 4.2.2, Table 4.4a, Annex M, Annex S.');
  add('Design pressure (kPa)', ncell(inp.designPressure, '0.00'), 'kPa gauge; Annex F internal pressure applies to fixed roofs.');
  const workingRow = add('Working capacity (m³)', ncell(geo.working, '#,##0.00'), 'Working volume at HHLL after freeboard.');
  add('Gross capacity (m³)', ncell(geo.capacity, '#,##0.00'), 'Shell volume.');
  add('Diameter (m)', ncell(geo.D, '0.000'));
  add('Shell height (m)', ncell(geo.H, '0.000'));
  add('Shell courses', ncell(geo.nCourses, '0'));
  add('Steel weight (t)', ncell(quantities.totalSteel, '#,##0.0'), 'Shell, bottom, roof, structure, stairs, handrail and wind girders.');
  add('Quotation currency', cur, 'Project currency setting.');
  add('Base currency', 'INR', 'Rate-library base currency.');
  add('Exchange rate (1 INR)', fcell(ctx.ref('summary', 'rates', refs.rates.fxRow, 2), fx, '0.00000'), 'Units of quotation currency per 1 INR.');
  add('Tax rate', fcell(ctx.ref('summary', 'rates', refs.rates.taxRow, 2), boq.taxPct, '0.0%'), 'Tax rate kept with the project.');
  const priceRow = add('Price, base currency (INR)', fcell(ctx.ref('summary', 'boq', refs.boq.totalRow, 7), boq.total, '#,##0'), 'Total price incl. tax from the BOQ tab.');
  const priceCurRow = add(`Price, quotation currency (${cur})`, fcell(`${self(priceRow, 2)}*${ctx.ref('summary', 'rates', refs.rates.fxRow, 2)}`, boq.total * fx, zc), 'Price in INR × exchange rate.');
  const costRow = add('Cost per m³, base currency (INR)', fcell(`ROUND(${self(priceRow, 2)}/${self(workingRow, 2)},0)`, boq.costPerM3, '#,##0'), 'Price incl. tax ÷ working capacity.');
  add(`Cost per m³, quotation currency (${cur})`, fcell(`${self(costRow, 2)}*${ctx.ref('summary', 'rates', refs.rates.fxRow, 2)}`, boq.costPerM3 * fx, zc), 'Cost per m³ in INR × exchange rate.');
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  const passRow = add('Checks passed', fcell(`COUNTIF(${ctx.range('summary', 'checks', refs.checks.firstRow, 6, refs.checks.lastRow)},"PASS")`, passed, '0'), 'Count of PASS rows on the Checks tab.');
  const failRow = add('Checks failed', fcell(`COUNTIF(${ctx.range('summary', 'checks', refs.checks.firstRow, 6, refs.checks.lastRow)},"FAIL")`, failed, '0'), 'Count of FAIL rows on the Checks tab.');
  add('Checks total', fcell(`${self(passRow, 2)}+${self(failRow, 2)}`, checks.length, '0'), 'One row per check on the Checks tab.');
  add('Rate date', inp.rateDate || '—', 'Date of the rate library.');
  rows.push([]);
  rows.push(['Notes']);
  rows.push([DISCLAIMER]);
  if (d.materialAuto) rows.push([d.materialAuto.note]);
  rows.push(['Live formulas: edit a rate on the Rate library tab and the BOQ, totals, tax, price and cost per m³ update. Hard values: code calculations, steel weight, capacity, checks and schedule.']);
  void priceCurRow;
  return { rows, refs: {} };
}

/* -------------------------------------------------------- nozzle schedule */
function buildNozzleSheet(designs) {
  const rows = [];
  designs.forEach((d, idx) => {
    const s = buildNozzleSchedule(d);
    if (idx) rows.push([]);
    rows.push([`NOZZLE SCHEDULE — ${d.inp.projectName} — ${d.inp.tankTag}`]);
    rows.push([`Fabrication schedule for every shell opening and every roof/deck fitting · ${d.inp.codeEdition} · Tank ${d.inp.tankTag} · Rev ${d.inp.rev} · ${d.inp.startDate}`]);
    rows.push([`Marks ${s.summary.total} (shell ${s.summary.shell}, roof/deck ${s.summary.roofDeck}); pads required ${s.summary.pads}; reinforcement PASS ${s.summary.pass}, FAIL ${s.summary.fail}, exempt ${s.summary.exempt}, not checked ${s.summary.notChecked}. “—” = value not held by the engine model.`]);
    rows.push([]);
    rows.push(['Mark', 'Code', 'Service / description', 'Location', 'Qty', 'Size NPS', 'Size mm', 'Schedule / wall', 'Flange rating', 'Facing', 'Flange standard', 'Projection from shell (mm)', 'Orientation (clock / deg)', 'Height from bottom to centre line (mm)', 'Reinforcement pad', 'Thermal relief / vacuum breaker', 'Remarks']);
    for (const r of s.rows) {
      rows.push([r.mark, r.code, r.service, r.location, r.qty, r.sizeNps, r.sizeMm, r.wall,
        r.flangeRating, r.flangeFacing, r.flangeStandard, r.projection, r.orientation, r.heightMm,
        r.pad, r.relief, r.remarks]);
    }
    rows.push([]);
    rows.push(['Opening reinforcement check — API 650 5.7.2 and 5.7.3']);
    rows.push(['Mark', 'Code', 'Location', 'Clause', 'A required (mm2)', 'A available (mm2)', 'A1 + A2 + A3 (mm2)', '5.7.2 area result', '5.7.3 seams clear / required (mm)', '5.7.3 seam result', 'Neck t (mm) / min 5.7.6.4', 'Pad weld cap / req (kN) 5.7.2.6', 'Result', 'Pad reason / note']);
    for (const c of s.checks) {
      if (!c.checked) {
        rows.push([c.mark, c.code, c.location, c.clause, '—', '—', '—', '—', '—', '—', '—', '—', '— (not checked)', c.note]);
      } else {
        rows.push([
          c.mark, c.code, c.location, c.clause,
          c.exempt ? '0 (exempt)' : c.AReq, c.AAvail, `${c.A1} + ${c.A2} + ${c.A3}`,
          c.areaOK ? 'PASS' : 'FAIL',
          c.seam ? `${c.seam.horiz} / ${c.seam.reqHoriz}${c.seam.bottomAlt ? ' (bottom joint exempt)' : ''}` : '—',
          c.seamOK ? 'PASS' : 'FAIL',
          `${c.tn} / ${c.tNeckMin} ${c.neckOK ? 'PASS' : 'FAIL'}`,
          c.A3 > 0 ? `${c.weldCap} / ${c.weldReq} ${c.weldOK ? 'PASS' : 'FAIL'}` : '—',
          c.ok ? 'PASS' : 'FAIL',
          c.note,
        ]);
      }
    }
    rows.push([]);
    rows.push(['Basis and model gaps']);
    for (const b of s.basis) rows.push([b]);
  });
  rows.push([]);
  rows.push([DISCLAIMER]);
  return rows;
}

/* ------------------------------------------------------------- assembly */
function measureCounts(d) {
  const ctx = makeCtx({});
  const dummy = { fxRow: 4, taxRow: 5, rateFirstRow: 10, engRow: 60, mobRow: 61, contRow: 62, totalRow: 80, firstRow: 5, lastRow: 40 };
  return {
    rates: buildRates(d, ctx).rows.length,
    boq: buildBoq(d, ctx, dummy).rows.length,
    checks: buildChecks(d, ctx).rows.length,
    schedule: buildSchedule(d, ctx).rows.length,
    mto: buildMto(d, ctx).rows.length,
    summary: buildSummary(d, ctx, { boq: dummy, checks: dummy, rates: dummy }).rows.length,
  };
}

function buildTankSections(d, mode, sheetName) {
  const counts = measureCounts(d);
  const layout = {};
  if (mode === 'single') {
    for (const k of ORDER) layout[k] = { sheet: SECTIONS[k], start: 1 };
  } else {
    let start = 1;
    for (const k of ORDER) { layout[k] = { sheet: sheetName, start }; start += counts[k] + 1; }
  }
  const ctx = makeCtx(layout);
  const rates = buildRates(d, ctx);
  const boq = buildBoq(d, ctx, rates.refs);
  const checks = buildChecks(d, ctx);
  const schedule = buildSchedule(d, ctx);
  const mto = buildMto(d, ctx);
  const summary = buildSummary(d, ctx, { boq: boq.refs, checks: checks.refs, rates: rates.refs });
  const out = { summary: summary.rows, boq: boq.rows, mto: mto.rows, checks: checks.rows, schedule: schedule.rows, rates: rates.rows };
  for (const k of ORDER) {
    if (out[k].length !== counts[k]) throw new Error(`Excel section ${k} row count changed (${out[k].length} vs ${counts[k]})`);
  }
  return out;
}

function sheetFromRows(rows, widths) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = widths;
  return ws;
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

function uniqueSheetName(tag, used) {
  let base = String(tag == null ? '' : tag).replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '') || 'Tank';
  base = base.slice(0, 31);
  let name = base;
  let i = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` (${i})`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    i += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

export function excelFileName(designs) {
  const list = (designs || []).filter(Boolean);
  if (!list.length) return 'TankForge.xlsx';
  const project = safePart(list[0].inp.projectName, 'TankForge');
  if (list.length === 1) return `${project}-${safePart(list[0].inp.tankTag, 'Tank')}.xlsx`;
  return `${project}-tank-farm.xlsx`;
}

export function buildExcelWorkbook(rawDesigns) {
  const designs = (rawDesigns || []).filter(Boolean);
  if (!designs.length) throw new Error('No tank design to export');
  const wb = XLSX.utils.book_new();
  if (designs.length === 1) {
    const sections = buildTankSections(designs[0], 'single');
    for (const k of ORDER) {
      XLSX.utils.book_append_sheet(wb, sheetFromRows(sections[k], COLS[k]), SECTIONS[k]);
    }
  } else {
    const used = new Set();
    for (const d of designs) {
      const sheetName = uniqueSheetName(d.inp.tankTag, used);
      const sections = buildTankSections(d, 'stacked', sheetName);
      const rows = [];
      ORDER.forEach((k, i) => {
        if (i) rows.push([]);
        rows.push(...sections[k]);
      });
      XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, FARM_COLS), sheetName);
    }
  }
  const nozzleRows = buildNozzleSheet(designs);
  const nozzleName = wb.SheetNames.includes('Nozzle schedule')
    ? uniqueSheetName('Nozzle schedule', new Set(wb.SheetNames)) : 'Nozzle schedule';
  XLSX.utils.book_append_sheet(wb, sheetFromRows(nozzleRows, NOZZLE_COLS), nozzleName);
  return wb;
}

// Returns the .xlsx bytes (Uint8Array) and the file name. Works in the browser
// and in the Bun/desktop build: the SheetJS module is bundled/imported directly.
export function excelExport(rawDesigns) {
  const designs = (rawDesigns || []).filter(Boolean);
  if (!designs.length) throw new Error('No tank design to export');
  const wb = buildExcelWorkbook(designs);
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const data = out instanceof Uint8Array ? out : new Uint8Array(out);
  return { data, filename: excelFileName(designs), sheetNames: wb.SheetNames.slice() };
}

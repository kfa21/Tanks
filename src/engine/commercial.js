// Commercial add-ons: milestone payment plan, transport plan between the
// prefabrication city and the site city, and automation / robotics options.
// All money is in the rate-library base (INR); the UI applies the currency fx.
import { r2 } from './core.js';
import { findCity, haversineKm, cityLabel } from '../data/cities.js';

/* ------------------------------------------------------------ payment plan */
const MILESTONES = [
  { pct: 10, kind: 'material', short: 'advance with the purchase order', milestone: 'Advance along with the purchase order', trigger: 'Signed contract and advance payment guarantee' },
  { pct: 10, kind: 'engineering', short: 'design approval', milestone: 'Approval of the design and drawings', trigger: 'Client / third-party approval of the calculation report and drawings' },
  { pct: 25, kind: 'material', short: 'material at works', milestone: 'Material received at the fabrication premises, with mill certificates and unpriced purchase order copies', trigger: 'EN 10204 3.1 certificates, MTR and stock verification at the workshop' },
  { pct: 12, kind: 'material', short: 'monthly fabrication', milestone: 'Against monthly progressive manufacturing / fabrication milestones', trigger: 'Monthly progress certificate signed by the inspector' },
  { pct: 15, kind: 'material', short: 'pre-dispatch', milestone: 'Before dispatch from the workshop', trigger: 'FAT, NDT records, painting DFT records and dispatch clearance' },
  { pct: 20, kind: 'site', short: 'hydro test', milestone: 'Against completion of the hydrostatic test, on a progressive basis', trigger: 'Erection complete, hydro test passed and settlement readings accepted' },
  { pct: 8, kind: 'documentation', short: 'MDR and handover', milestone: 'On submission of the final documentation dossier (MDR)', trigger: 'As-built dossier and O&M manual accepted' },
];

export function buildPaymentPlan({ contract, materialValue, retentionPct }) {
  const value = Math.max(0, Number(contract) || 0);
  const material = Math.max(0, Number(materialValue) || 0);
  const ret = Math.min(20, Math.max(0, Number(retentionPct) || 0));
  const milestones = MILESTONES.map((m, i) => ({
    no: i + 1,
    ...m,
    amount: r2((value * m.pct) / 100, 0),
  }));
  const totalPct = milestones.reduce((a, m) => a + m.pct, 0);
  const earlyPct = milestones.slice(0, 3).reduce((a, m) => a + m.pct, 0);
  const materialPct = milestones.filter((m) => m.kind === 'material').reduce((a, m) => a + m.pct, 0);
  const dispatchPct = milestones.slice(0, 5).reduce((a, m) => a + m.pct, 0);
  const retentionAmount = r2((value * ret) / 100, 0);
  return {
    contract: r2(value, 0),
    materialValue: r2(material, 0),
    materialShare: value > 0 ? r2((material / value) * 100, 1) : 0,
    milestones,
    totalPct,
    totalAmount: r2(milestones.reduce((a, m) => a + m.amount, 0), 0),
    retentionPct: r2(ret, 1),
    retentionAmount,
    netContract: r2(value - retentionAmount, 0),
    earlyPct: r2(earlyPct, 1),
    earlyRecoveryPct: material > 0 ? r2((value * earlyPct) / 100 / material * 100, 0) : 0,
    materialFundedPct: r2(materialPct, 1),
    dispatchPct: r2(dispatchPct, 1),
    notes: [
      ret === 0
        ? `Retention is set to 0% — no retention is withheld, and the seven milestones total ${totalPct}% of the price.`
        : `${r2(ret, 1)}% retention is held from each certificate and released on the defect liability certificate after 12 months.`,
      material > 0 && (value * earlyPct) / 100 >= material
        ? `Milestones 1 to 3 are ${r2(earlyPct, 1)}% of the price — they cover the material cost of ${r2(material, 0)} before fabrication starts.`
        : `Milestones 1 to 3 are ${r2(earlyPct, 1)}% of the price — about ${r2(material > 0 ? (value * earlyPct) / 100 / material * 100 : 0, 0)}% of the material cost; the plate order needs the advance and the material payment together.`,
      'Milestone 3 needs mill certificates and unpriced purchase order copies. The client can audit the plate cost.',
      'The last two milestones can move to a separate erection contract if the client splits supply and site work.',
    ],
  };
}

/* ----------------------------------------------------------- transport plan */
export const TRANSPORT_RATES = {
  labourPerMH: 480,          // INR per site man-hour
  delayPctPerDay: 0.0015,    // contract value per day of programme
  roadPerTKm: 4.4,
  roadMinPerT: 900,
  seaPerTKm: 0.55,
  seaMinPerT: 2600,
  airPerTKm: 26,
  portPerT: 620,
  feederKm: 55,              // workshop / site to the port
  permitFixed: 240000,       // abnormal-load permits and escort
  clearanceFixed: 145000,
  clearancePerT: 90,
  docsFixed: 165000,
  docsPerT: 55,
  insurancePct: 0.0035,
  clearanceDays: 3,
};

const MODES = [
  { id: 'auto', name: 'Automatic (road or sea by route)' },
  { id: 'road', name: 'Road / trailer' },
  { id: 'sea', name: 'Sea freight (break-bulk)' },
  { id: 'air', name: 'Air freight (schedule recovery)' },
];

export function transportModes() { return MODES; }

// One cost model for every route. The Transport tab and the proposal's
// fabrication location study both call this function, so freight, duty and
// transit time for a city pair cannot disagree between the two pages.
export function costRoute({ fabCity, siteCity, mode: requestedMode, tonnes, cargo: cargoValue, geo, dutyRate }) {
  const R = TRANSPORT_RATES;
  const fab = findCity(fabCity);
  const site = findCity(siteCity);
  const sameCity = fab.id === site.id;
  const sameCountry = fab.cc === site.cc;
  const crossBorder = !sameCountry;
  const straightKm = sameCity ? 0 : haversineKm(fab, site);
  const requested = MODES.some((m) => m.id === requestedMode) ? requestedMode : 'auto';
  const mode = sameCity ? 'none'
    : requested !== 'auto' ? requested
      : !crossBorder ? 'road'
        : fab.coastal && site.coastal ? 'sea'
          : straightKm < 1200 ? 'road' : 'sea';

  const mainKm = mode === 'none' ? 0 : Math.round(straightKm * (mode === 'sea' ? 1.34 : mode === 'air' ? 1.12 : 1.3));
  const tonnesN = Math.max(0, Number(tonnes) || 0);
  const cargo = Math.max(0, Number(cargoValue) || 0);
  const sea = mode === 'sea';
  const air = mode === 'air';
  const road = mode === 'road';
  const feeder = (sea || air) && !sameCity ? R.feederKm * 2 : 0;

  const freight = sameCity ? 0
    : sea ? tonnesN * (R.seaMinPerT + mainKm * R.seaPerTKm)
      : air ? tonnesN * mainKm * R.airPerTKm
        : tonnesN * (R.roadMinPerT + mainKm * R.roadPerTKm);
  const feederCost = feeder * tonnesN * R.roadPerTKm;
  const portCost = sea ? tonnesN * R.portPerT : 0;
  const permitCost = road && geo.D > 4.2 && !sameCity ? R.permitFixed : 0;
  const clearanceCost = crossBorder ? R.clearanceFixed + tonnesN * R.clearancePerT : 0;
  const docsCost = crossBorder ? R.docsFixed + tonnesN * R.docsPerT : 0;
  const insurance = crossBorder ? (cargo + freight) * R.insurancePct : 0;
  const gccFree = crossBorder && fab.gcc && site.gcc;
  const duty = crossBorder && !gccFree ? (cargo + freight + insurance) * Math.min(0.5, Math.max(0, Number(dutyRate) || site.duty)) : 0;

  const rows = [
    { kind: 'feeder', label: 'Workshop to load-out / border', basis: sea ? `${R.feederKm} km road` : air ? `${R.feederKm} km road` : 'included in the road leg', amount: (sea || air) ? feederCost / 2 : 0 },
    { kind: 'main', label: sea ? 'Sea freight (break-bulk)' : air ? 'Air freight' : 'Road freight', basis: mode === 'none' ? 'same city' : `${Math.round(mainKm).toLocaleString('en-US')} km`, amount: freight },
    { kind: 'port', label: 'Port handling & terminal charges', basis: sea ? `${tonnesN.toFixed(1)} t × 2 ends` : 'not applicable', amount: portCost },
    { kind: 'permit', label: 'Abnormal-load permits & escort', basis: road && geo.D > 4.2 ? `oversize shell, ${r2(geo.D, 1)} m dia` : 'not required', amount: permitCost },
    { kind: 'clearance', label: 'Customs clearance & brokerage', basis: crossBorder ? 'import declaration and inspection' : 'same country', amount: clearanceCost },
    { kind: 'duty', label: 'Customs duty', basis: crossBorder ? (gccFree ? 'GCC origin — 0%' : `${r2(dutyRate * 100, 1)}% of CIF`) : 'none', amount: duty },
    { kind: 'insurance', label: 'Cargo / marine insurance', basis: crossBorder ? `${r2(R.insurancePct * 100, 2)}% of CIF` : 'none', amount: insurance },
    { kind: 'docs', label: 'Documentation, COO & legalisation', basis: crossBorder ? 'certificate of origin, B/L, legalisation, courier' : 'delivery notes only', amount: docsCost },
    { kind: 'delivery', label: 'Site-side delivery to foundation', basis: (sea || air) ? `${R.feederKm} km road` : road ? 'last mile included' : 'not applicable', amount: (sea || air) ? feederCost / 2 : 0 },
  ].map((r) => ({ ...r, amount: r2(r.amount, 0) }));

  const total = rows.reduce((a, r) => a + r.amount, 0);
  const transitDays = sameCity ? 0
    : (sea ? Math.max(4, Math.round(mainKm / 380) + 6)
      : air ? Math.max(2, Math.round(mainKm / 8000) + 2)
        : Math.max(1, Math.round(mainKm / 450) + 1)) + (crossBorder ? R.clearanceDays : 0);

  const sum = (...kinds) => rows.filter((r) => kinds.includes(r.kind)).reduce((a, r) => a + r.amount, 0);
  const groups = {
    movement: sum('feeder', 'main', 'port', 'permit', 'delivery'),
    clearance: sum('clearance'),
    insurance: sum('insurance'),
    docs: sum('docs'),
    duty: sum('duty'),
  };
  groups.handling = groups.clearance + groups.insurance + groups.docs;
  groups.transport = groups.movement + groups.handling + groups.duty;

  return {
    fab: { id: fab.id, name: cityLabel(fab), country: fab.country, port: fab.port, coastal: fab.coastal, gcc: fab.gcc },
    site: { id: site.id, name: cityLabel(site), country: site.country, port: site.port, coastal: site.coastal, gcc: site.gcc },
    sameCity, sameCountry, crossBorder, gccFree,
    requestedMode: requested,
    mode,
    modeName: (MODES.find((m) => m.id === (mode === 'none' ? 'auto' : mode)) || MODES[0]).name,
    straightKm,
    mainKm,
    tonnes: r2(tonnesN, 1),
    rows,
    total: r2(total, 0),
    costPerTonne: tonnesN > 0 ? r2(total / tonnesN, 0) : 0,
    transitDays,
    transitWeeks: r2(transitDays / 7, 1),
    dutyRate: r2((crossBorder && !gccFree ? dutyRate : 0) * 100, 2),
    insurancePct: r2(R.insurancePct * 100, 2),
    groups,
  };
}

export function buildLogistics({ inp, tonnes, fabValue, geo, dutyRate }) {
  const route = costRoute({
    fabCity: inp.fabCity, siteCity: inp.siteCity, mode: inp.transportMode,
    tonnes, cargo: fabValue, geo, dutyRate,
  });
  const notes = [];
  if (route.sameCity) notes.push('Prefabrication and erection are in the same city — no freight, customs or insurance applies.');
  if (route.sameCountry && !route.sameCity) notes.push('Same country — no customs duty, import documentation or marine insurance. Road permits apply to oversize loads only.');
  if (route.crossBorder) notes.push(`${route.fab.country} to ${route.site.country}: customs clearance, duty and import documentation apply. The estimate assumes DAP site terms, not DDP.`);
  if (route.gccFree) notes.push('Both cities are in the GCC — goods in free circulation pay no customs duty, but clearance and documentation are still charged.');
  if (geo.D > 4.2) notes.push(`The shell is ${r2(geo.D, 1)} m in diameter. Complete shell rings cannot travel by road; ship plates flat and roll at site, or split the shell into transportable segments.`);
  if (route.mode === 'air') notes.push('Air freight is not economic at this tonnage. Use it only to recover a delay on critical small items, not for plates.');
  if (route.mode === 'sea' && route.crossBorder && !route.fab.coastal) notes.push(`${route.fab.name} is inland. Add a road leg from the workshop to ${route.fab.port} before the sea freight.`);
  notes.push('This transport estimate is separate from the quoted price. Add it to the offer when the scope is DDP, or delete it when the client collects ex-works.');
  return { ...route, notes };
}

/* -------------------------------------------------------- automation plan */
const MEASURES = [
  {
    id: 'agw', name: 'Automated girth welder (AGW)',
    what: 'Track-mounted carriage welds the horizontal shell seams with flux-cored wire. One operator runs two units.',
    mh: 0.05, days: 5, cost: 850000, trade: 'Welding',
    applies: (c) => c.weldLength > 200, why: 'Long girth seams justify the setup time.',
  },
  {
    id: 'vseam', name: 'Automated vertical seam welding (column-boom SAW)',
    what: 'Column and boom with a seam tracker and SAW head welds the vertical butt joints in one pass.',
    mh: 0.045, days: 6, cost: 700000, trade: 'Welding',
    applies: (c) => c.geo.nCourses >= 3, why: 'Three or more courses give enough seam length to amortise the setup.',
  },
  {
    id: 'cut', name: 'CNC plasma cutting & bevelling',
    what: 'Nested CNC cutting with automatic bevelling removes manual marking, flame cutting and grinding.',
    mh: 0.03, days: 3, cost: 350000, trade: 'Fabrication',
    applies: (c) => c.tonnes >= 80, why: 'Worth it above about 80 t of plate.',
  },
  {
    id: 'blast', name: 'Robotic blast & coating crawler',
    what: 'Remote crawler blasts and sprays the shell. Fewer painters at height and less scaffolding time.',
    mh: 0.035, days: 3, cost: 400000, trade: 'Painting',
    applies: () => true, why: 'Applies to every painted shell.',
  },
  {
    id: 'paut', name: 'Automated PAUT / TOFD crawler',
    what: 'Encoded ultrasonic crawler records the welds digitally and replaces most of the radiography.',
    mh: 0.02, days: 2, cost: 350000, trade: 'QC',
    applies: () => true, why: 'Digital records and no radiation exclusion zone.',
  },
  {
    id: 'scan', name: 'Laser scanning & drone inspection',
    what: 'Terrestrial laser scan of the shell and drone photos of the roof replace manual dimensional surveys and scaffold inspection.',
    mh: 0.015, days: 2, cost: 200000, trade: 'Survey',
    applies: (c) => c.geo.D >= 10, why: 'Large diameters take too long to survey by tape and level.',
  },
  {
    id: 'clean', name: 'Tank cleaning robot',
    what: 'Remote crawler removes sludge and grit before the hydro test and internal coating.',
    mh: 0.015, days: 2, cost: 450000, trade: 'Preparation',
    applies: (c) => /crude|bitumen|fuel oil|sludge/i.test(c.fluidName), why: 'Only for heavy or dirty service, where manual entry is slow and hazardous.',
  },
  {
    id: 'jacking', name: 'Computer-controlled hydraulic jacking',
    what: 'Synchronised jacks lift course by course. Removes most crane time and the heavy ring lifts.',
    mh: 0.015, days: 6, cost: 900000, trade: 'Erection',
    applies: (c) => c.geo.D <= 40 && c.geo.nCourses >= 4, why: 'Best fit for tanks up to 40 m with four or more courses.',
  },
  {
    id: 'lifters', name: 'Vacuum / magnetic plate lifters and exoskeletons',
    what: 'Lifting aids and back-assist exoskeletons cut fatigue and the number of plate handlers per gang.',
    mh: 0.02, days: 2, cost: 250000, trade: 'Handling',
    applies: (c) => c.tonnes >= 50, why: 'Manual plate handling is the main lost-time risk above 50 t.',
  },
  {
    id: 'track', name: '4D progress tracking (RFID plates + weekly scan)',
    what: 'Each plate is tagged; a weekly scan against the model shows real progress and predicts slippage.',
    mh: 0.008, days: 3, cost: 180000, trade: 'Management',
    applies: () => true, why: 'Cheap early warning on a short programme.',
  },
];

export function buildAutomation({ inp, geo, fluid, schedule, contract, tonnes, weldLength }) {
  const baselineMH = Math.max(1, Number(schedule.manhours) || 1);
  const contractValue = Math.max(0, Number(contract) || 0);
  const ctx = { geo, fluidName: fluid ? fluid.name : '', tonnes: Number(tonnes) || 0, weldLength: Number(weldLength) || 0 };
  const raw = String(inp.autoSet || '').trim();
  const explicit = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : null;

  const measures = MEASURES.map((m) => {
    const applies = !!m.applies(ctx);
    const savedMH = m.mh * baselineMH;
    const labour = savedMH * TRANSPORT_RATES.labourPerMH;
    const delay = m.days * contractValue * TRANSPORT_RATES.delayPctPerDay;
    const net = labour + delay - m.cost;
    return {
      id: m.id, name: m.name, what: m.what, trade: m.trade, why: m.why,
      mhPct: r2(m.mh * 100, 1), days: m.days, cost: r2(m.cost, 0),
      savedMH: r2(savedMH, 0), labour: r2(labour, 0), delay: r2(delay, 0),
      net: r2(net, 0), applies, recommended: applies && net > 0,
    };
  });
  const recommended = measures.filter((m) => m.recommended).map((m) => m.id);
  const selected = measures.map((m) => {
    const on = explicit === null ? m.recommended : explicit.includes(m.id) && m.applies;
    return { ...m, selected: on };
  });
  const adopted = selected.filter((m) => m.selected);

  const savedMH = adopted.reduce((a, m) => a + m.savedMH, 0);
  // The measures overlap on site (welding, coating and NDT run partly in parallel),
  // so only 60% of the sum of the individual day savings is credited.
  const daysGross = adopted.reduce((a, m) => a + m.days, 0);
  const daysSaved = Math.round(daysGross * 0.6);
  const cost = adopted.reduce((a, m) => a + m.cost, 0);
  const labour = adopted.reduce((a, m) => a + m.labour, 0);
  const delay = adopted.reduce((a, m) => a + m.delay, 0);
  const net = labour + delay - cost;

  return {
    measures: selected,
    recommended,
    adopted: adopted.map((m) => m.id),
    explicit: explicit !== null,
    baselineMH: r2(baselineMH, 0),
    savedMH: r2(savedMH, 0),
    manhoursAfter: r2(Math.max(0, baselineMH - savedMH), 0),
    mhSavedPct: r2((savedMH / baselineMH) * 100, 1),
    peakManpower: schedule.peakManpower,
    peakAfter: Math.round(schedule.peakManpower * Math.max(0.35, 1 - savedMH / baselineMH)),
    daysSaved,
    weeksSaved: r2(daysSaved / 7, 1),
    programmeAfter: Math.max(1, schedule.projectDur - daysSaved),
    cost: r2(cost, 0),
    labour: r2(labour, 0),
    delay: r2(delay, 0),
    savings: r2(labour + delay, 0),
    net: r2(net, 0),
    paybackPct: cost > 0 ? r2(((labour + delay) / cost) * 100, 0) : 0,
    rates: { labourPerMH: TRANSPORT_RATES.labourPerMH, delayPctPerDay: TRANSPORT_RATES.delayPctPerDay * 100 },
    notes: [
      `Saved man-hours are valued at ${TRANSPORT_RATES.labourPerMH} INR per site man-hour. Each saved programme day is valued at ${r2(TRANSPORT_RATES.delayPctPerDay * 100, 2)}% of the contract (delay cost and liquidated damages).`,
      'Manpower and programme savings are typical vendor ranges, not measured results. Ask the fabricator for references and a trial on the first course. The measures overlap, so only 60% of the sum of the individual day savings is credited.',
      'Automation moves work from site to the shop. It reduces site manpower more than total man-hours — the shop must have the machines and the trained operators.',
      net >= 0 && adopted.length
        ? `The selected set pays back ${r2(((labour + delay) / Math.max(cost, 1)) * 100, 0)}% within this contract and removes about ${r2((savedMH / baselineMH) * 100, 0)}% of site man-hours.`
        : 'No measure pays back on this tank alone. Consider them for a multi-tank programme, where the mobilisation is shared.',
    ],
  };
}

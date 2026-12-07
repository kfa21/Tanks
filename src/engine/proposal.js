// Commercial proposal: scope, responsibility matrix, construction method,
// fabrication-location study (BHD / Bahrain basis) and attachment register.
import { r2 } from './core.js';
import { COUNTRIES, BHD_TO_USD } from '../data/standards.js';

const VALIDITY_DAYS = 90;
const pctTxt = (v) => `${r2(v * 100, 1)}%`;

const METHOD_CATALOG = [
  {
    id: 'prefab', name: 'Shop fabrication & transport (complete unit)',
    when: 'D < 3 m — the tank is built, tested and painted in the workshop and shipped complete.',
    cost: 'Lowest', schedule: '4–6 weeks', risk: 'Road permit and lifting at site; size limited by transport envelope.',
  },
  {
    id: 'prefab-sections', name: 'Shop fabrication in sections, site assembly',
    when: 'D 3–8 m with H ≤ 10 m — shell rolled and trial-assembled in the shop, shipped as 2–4 sections.',
    cost: 'Low', schedule: '6–9 weeks', risk: 'Weld joints doubled at site; ovality control on assembly.',
  },
  {
    id: 'conventional', name: 'Conventional bottom-to-top erection',
    when: 'D > 8 m, H ≤ 20 m, open site with crane access — bottom, then courses one by one, roof last.',
    cost: 'Baseline', schedule: 'Baseline', risk: 'Work at height, scaffolding, wind restrictions on plate lifts.',
  },
  {
    id: 'jacking', name: 'Jacking (top-to-bottom) erection',
    when: 'H > 20 m, or H/D > 1.3 with D < 18 m, or a congested site where cranes cannot reach.',
    cost: '+6–10%', schedule: '+1–2 weeks', risk: 'Jacking system design and load monitoring; wind window for the lift.',
  },
  {
    id: 'roof-after-shell', name: 'Roof erected after the shell',
    when: 'Fixed cone/dome roofs up to about 20 m diameter with crane access.',
    cost: 'Baseline', schedule: 'Baseline', risk: 'Roof work at height; temporary ventilation during coating.',
  },
  {
    id: 'roof-ground-lift', name: 'Roof assembled on the ground and lifted',
    when: 'Fixed roofs above 20 m diameter, or where roof work at height must be minimised.',
    cost: '+2–4%', schedule: '−1 week', risk: 'Heavy lift plan and crane capacity; tandem lift for large roofs.',
  },
  {
    id: 'roof-inside', name: 'Roof assembled inside the tank and lifted / floated',
    when: 'Floating roofs (EFR / IFR / aluminium), or fixed roofs with no crane access.',
    cost: '+1–3%', schedule: '+1 week', risk: 'Confined space, ventilation, controlled flotation and guide alignment.',
  },
];

const ROLLING = {
  spec: '3-roll initial-pinch plate rolling machine, 3000 mm × 40 mm capacity',
  footprint: 'approx. 14 m × 5 m, 38 t, 45 kW',
  crew: '4 operators + 1 fitter per shift',
  output: '6–8 shell plates per shift (2 m course height)',
  mobilisation: 1800000,
  monthly: 1200000,
  note: 'Justified when the shell cannot be transported (D > 4.2 m by road), when steel exceeds about 600 t, for multiple tanks on one site, or where the site is remote from any rolling shop.',
};

const CRANE_CLASSES = [
  { max: 8, label: '50 t truck crane', cost: 1500000 },
  { max: 20, label: '100 t crawler crane', cost: 2600000 },
  { max: 45, label: '160 t crawler crane', cost: 3800000 },
  { max: 80, label: '220 t crawler crane', cost: 5200000 },
  { max: 1e9, label: '300 t crawler (or tandem lift)', cost: 7000000 },
];

function pickMethod(D, H) {
  if (D < 3) return 'prefab';
  if (D <= 8 && H <= 10) return 'prefab-sections';
  if (H > 20 || (D < 18 && H / D > 1.3)) return 'jacking';
  return 'conventional';
}

function pickRoof(D, floating) {
  if (floating) return 'roof-inside';
  return D <= 20 ? 'roof-after-shell' : 'roof-ground-lift';
}

export function buildProposal(ctx) {
  const { geo, tt, fluid, inp, boq, quantities, shell, roof, appurts, schedule, layouts, rates, civil } = ctx;
  const D = geo.D;
  const H = geo.H;
  const tonnes = quantities.totalSteel;
  const floating = !tt.fixed || tt.roofShape === 'ifr' || tt.roofShape === 'alu';
  const country = COUNTRIES.find((c) => c.id === inp.country) || COUNTRIES[0];
  const fx = Number(boq.fx) || Number(inp.fx) || 0.00444;

  // Price build-up factors. Every value below is editable from the Proposal tab
  // and persisted with the project; the defaults are the estimating baseline.
  const fact = (k, d, lo, hi) => {
    const x = Number(inp[k]);
    return Math.min(hi, Math.max(lo, Number.isFinite(x) ? x : d));
  };
  const supplyShare = fact('propSupplyShare', 0.62, 0.2, 0.95);
  const appurtShare = fact('propAppurtShare', 0.90, 0, 1);
  const engShare = fact('propEngShare', 0.50, 0, 1);
  const mobShare = fact('propMobShare', 0.60, 0, 1);
  const uplift = fact('propUplift', 0.05, 0, 0.5);
  const fabKsa = fact('propFabKsa', 0.92, 0.3, 1.5);
  const fabUae = fact('propFabUae', 0.90, 0.3, 1.5);
  const fabInd = fact('propFabInd', 0.72, 0.3, 1.5);
  const frKsa = fact('propFrKsa', 4200, 0, 1e6);
  const frUae = fact('propFrUae', 5800, 0, 1e6);
  const frInd = fact('propFrInd', 9500, 0, 1e6);
  const dutyRate = fact('propDuty', 0.05, 0, 0.5);
  const assemblyRate = fact('propAssembly', 0.06, 0, 0.5);
  const threshold = fact('propThreshold', 0.05, 0, 0.5);
  const scaleCap = fact('propScaleCap', 0.05, 0, 0.5);

  const group = (g) => boq.items.filter((i) => i.group === g).reduce((a, i) => a + i.amount, 0);
  const steelwork = group('Tank steelwork');
  const appurtValue = group('Appurtenances');
  const sealValue = group('Seals');
  const systems = group('Fire & foam') + group('Cathodic protection') + group('Leak detection');
  const civilCost = group('Civil & foundation');
  const bundCost = group('Dyke / bund');
  const engineering = boq.engineering;
  const mobilisation = boq.mobilisation;
  const contingency = boq.contingency;

  // ---------------------------------------------------------------- options
  const otherItems = Math.max(0, boq.subtotal - steelwork - appurtValue - sealValue - civilCost - bundCost - systems);
  const aSteel = steelwork * supplyShare;
  const aApp = (appurtValue + sealValue) * appurtShare;
  const aEng = engineering * engShare;
  const aBase = aSteel + aApp + aEng;
  const bMob = mobilisation * mobShare;
  const bBase = steelwork + appurtValue + sealValue + otherItems + engineering + bMob;
  const cBase = boq.subtotal + engineering + mobilisation + contingency;
  const optA = aBase * (1 + uplift);
  const optB = bBase * (1 + uplift);
  const optC = cBase;
  const buildUp = {
    rows: [
      { label: 'Steelwork plates, rolling & fabrication', note: `${pctTxt(supplyShare)} of the installed plate rate`, A: aSteel, B: steelwork, C: steelwork },
      { label: 'Appurtenances, seals & internals', note: `${pctTxt(appurtShare)} in supply-only`, A: aApp, B: appurtValue + sealValue, C: appurtValue + sealValue },
      { label: 'Other BOQ items', note: 'testing, consumables and sundries in the BOQ', A: 0, B: otherItems, C: otherItems },
      { label: 'Civil, bund, fire, CP & leak detection', note: 'turnkey only', A: 0, B: 0, C: civilCost + bundCost + systems },
      { label: 'Engineering & documentation', note: `${pctTxt(engShare)} in supply-only`, A: aEng, B: engineering, C: engineering },
      { label: 'Site mobilisation & craneage', note: `${pctTxt(mobShare)} in supply + erect`, A: 0, B: bMob, C: mobilisation },
      { label: 'Contingency', note: 'turnkey only', A: 0, B: 0, C: contingency },
    ].map((r) => ({ ...r, A: r2(r.A, 0), B: r2(r.B, 0), C: r2(r.C, 0) })),
    subtotal: { A: r2(aBase, 0), B: r2(bBase, 0), C: r2(cBase, 0) },
    uplift: { pct: r2(uplift * 100, 1), A: r2(optA - aBase, 0), B: r2(optB - bBase, 0), C: 0 },
    totals: { A: r2(optA, 0), B: r2(optB, 0), C: r2(optC, 0) },
  };
  const optionRows = [
    { id: 'A', name: 'Supply only (ex-works Bahrain)', amount: optA, note: 'Plates, appurtenances, structure; transport, erection, civil and systems by client.' },
    { id: 'B', name: 'Supply + erection (tank only)', amount: optB, note: 'Complete tank erected, tested and painted; civil, bund and systems excluded.' },
    { id: 'C', name: 'Turnkey (tank, foundation, bund, systems)', amount: optC, note: 'Full scope as described in the technical scope below.' },
  ];

  // ------------------------------------------------------------- scope text
  const technicalScope = [
    { area: 'Design & engineering', scope: 'API 650 design basis, shell/bottom/roof calculations, wind and seismic screening, GA and plate layouts, 3D model, MTO.', deliverable: 'D-01 to D-07, D-18' },
    { area: 'Materials & fabrication', scope: `${tonnes} t of plate and structural steel, mill certificates EN 10204 3.1, rolling, fit-up, welding to qualified WPS/PQR (ASME IX).`, deliverable: 'D-03, D-05, D-08' },
    { area: 'Erection', scope: `${geo.nCourses} shell courses, ${tt.short} roof, appurtenances and internals, plumbness and roundness survey.`, deliverable: 'D-02, D-11' },
    { area: 'Welding & NDT', scope: `RT/UT/PT to the ITP, vacuum box on bottom laps, weld maps and welder records.`, deliverable: 'D-08, D-09' },
    { area: 'Surface protection', scope: 'Blast Sa 2.5, internal lining and external epoxy/PU system, stripe coats and DFT records.', deliverable: 'ITP item 14' },
    { area: 'Testing & commissioning', scope: 'Hydrostatic test to design liquid level, settlement readings, calibration of gauges, drying and handover.', deliverable: 'D-10, D-12' },
    { area: 'Civil & foundation', scope: `Ringwall ${r2(civil.ringW, 2)} m × ${r2(civil.ringH, 2)} m, PCC, sand/bitumen layers, backfill; dyke wall and lining.`, deliverable: 'D-06, D-07' },
    { area: 'Fire, CP & leak detection', scope: 'Foam system, fire water ring main, CP anodes and rectifier, interstitial leak detection and overfill switch.', deliverable: 'D-15 to D-17' },
    { area: 'Documentation', scope: 'As-built drawings, ITP/QC records, mill certificates, O&M manual, spare parts list.', deliverable: 'D-19' },
  ];

  const commercialScope = [
    { item: 'Price basis', detail: `DDP ${inp.location || 'site'}, Kingdom of Bahrain — supply, fabrication, transport, erection and testing` },
    { item: 'Quotation currency', detail: `${boq.currency || 'BHD'} (Bahraini Dinar), pegged at 1 BHD = ${BHD_TO_USD} USD` },
    { item: 'Validity', detail: `${VALIDITY_DAYS} days from the date of this proposal` },
    { item: 'Taxes', detail: `VAT ${Math.round((boq.taxPct || 0.1) * 100)}% shown separately; customs duty on non-GCC goods included in the sourcing study` },
    { item: 'Payment terms', detail: '10% advance, 60% against fabrication and dispatch, 25% on mechanical completion, 5% on handover' },
    { item: 'Retention', detail: '5% for 12 months from provisional acceptance, or bank guarantee in lieu' },
    { item: 'Performance security', detail: '10% performance bond valid to the end of the warranty period' },
    { item: 'Warranty', detail: '24 months from commissioning or 30 months from dispatch, whichever is earlier' },
    { item: 'Liquidated damages', detail: '0.5% of contract value per week of delay, capped at 10%' },
    { item: 'Delivery', detail: `Fabrication and delivery ${schedule.projectWeeks} weeks (local fabrication); add the sourcing lead time if imported` },
    { item: 'Documentation', detail: '3 hard copies + PDF of the as-built dossier and O&M manual' },
    { item: 'Spares', detail: 'Two-year recommended spares list priced separately on request' },
  ];

  const payment = [
    { milestone: 'Contract award / advance payment', pct: 10, trigger: 'Signed contract and advance guarantee' },
    { milestone: 'Fabrication and dispatch', pct: 60, trigger: 'FAT, NDT records and dispatch clearance' },
    { milestone: 'Mechanical completion', pct: 25, trigger: 'Erection complete and hydro test passed' },
    { milestone: 'Handover', pct: 5, trigger: 'As-built dossier accepted and retention released' },
  ];

  const Y = '●';
  const S = '○';
  const N = '—';
  const matrix = [
    { activity: 'Design, calculations & drawings', A: Y, B: Y, C: Y },
    { activity: 'Plate supply & shop fabrication', A: Y, B: Y, C: Y },
    { activity: 'Surface preparation & painting', A: S, B: Y, C: Y },
    { activity: 'Transport to Bahrain site', A: N, B: Y, C: Y },
    { activity: 'Foundation, ringwall & bund', A: N, B: N, C: Y },
    { activity: 'Tank erection & appurtenances', A: N, B: Y, C: Y },
    { activity: 'Welding, NDT & hydro test', A: N, B: Y, C: Y },
    { activity: 'Fire, CP & leak detection', A: N, B: N, C: Y },
    { activity: 'Third-party inspection (TPI)', A: S, B: S, C: S },
    { activity: 'Building permit & authority approvals', A: N, B: N, C: S },
    { activity: 'Electrical power, MCC & lighting', A: N, B: N, C: N },
    { activity: 'Site power, water & security', A: N, B: N, C: S },
    { activity: 'As-built dossier & O&M manuals', A: Y, B: Y, C: Y },
  ];

  const inclusions = [
    'Design basis, calculations and drawings to API 650 (latest edition), with support during client / third-party review.',
    'Supply of plates, structural steel and all attachments listed in the attachment register, with EN 10204 3.1 mill certificates.',
    'Shop fabrication, rolling, fit-up and welding with qualified WPS/PQR to ASME IX and welder performance records.',
    'Blast cleaning to Sa 2.5 and the specified internal / external coating system, with DFT and holiday test records.',
    'Transport to site, unloading, craneage and erection including temporary works and scaffolding.',
    'NDT per the ITP: RT 10% of vertical seams, UT on T-joints, PT/MT, vacuum box on bottom laps.',
    'Hydrostatic test to design liquid level, settlement monitoring, gauge calibration and drying.',
    'Ringwall foundation, PCC, sand and bituminous sand layers, backfill and dyke wall (turnkey option).',
    'Fire/foam, cathodic protection and leak detection per the design (turnkey option).',
    'As-built drawings, ITP/QC records, mill certificates and O&M manual — 3 sets plus PDF.',
    '24-month warranty on workmanship and supplied materials.',
  ];

  const exclusions = [
    'Piling, ground improvement, rock excavation, dewatering and shoring.',
    'Fire water network beyond the listed ring main, pump house, jockey pumps and deluge system beyond shell cooling.',
    'Electrical power supply, MCC, site lighting and lightning protection (earthing lugs only).',
    'DCS / SCADA integration, field wiring and control room equipment beyond the listed gauges and switches.',
    'Thermal insulation and aluminium cladding unless the option is selected.',
    'Product filling, first fill and commissioning product.',
    'Site security, temporary power and water, site offices and staff accommodation.',
    'Authority fees, building permits, environmental clearance and utility connection charges.',
    'Third-party inspection fees, laboratory testing beyond routine and independent verification.',
    'Spare parts beyond the recommended two-year list.',
    'Civil works other than those listed — roads, storm drainage, fencing, landscaping.',
    'Escalation beyond the validity period and currency variation.',
  ];

  const assumptions = [
    `Allowable soil bearing of ${Math.round(civil.bearing)} kPa at the founding level, confirmed by a geotechnical investigation.`,
    'Site access for a 160 t crane and 12 m trailers; road permits and port clearance arranged by the client.',
    'Design wind, seismic and ambient data as stated in the design basis; no snow or extreme low-temperature service.',
    'Power and water available at the site boundary; working hours 10 h/day, 6 days/week.',
    'Fabrication starts after drawing approval and release of the advance payment.',
    'Prices based on 2026 steel, labour and freight indices; BHD conversion at the pegged rate.',
    'The tank is erected on a prepared, compacted and surveyed platform supplied by the client.',
  ];

  // ---------------------------------------------------------- construction
  const methodId = pickMethod(D, H);
  const roofId = pickRoof(D, floating);
  const methodRow = METHOD_CATALOG.find((m) => m.id === methodId);
  const roofRow = METHOD_CATALOG.find((m) => m.id === roofId);
  const methodWhy = {
    prefab: [`Diameter ${r2(D, 2)} m is below the 3 m transport envelope, so the complete unit can be shop-built and shipped.`, 'Shop testing and painting give the best quality control and the shortest site programme.'],
    'prefab-sections': [`Diameter ${r2(D, 2)} m and height ${r2(H, 2)} m allow the shell to be rolled, trial-assembled and shipped in 2–4 sections.`, 'Fewer site welds than plate-by-plate erection, and no site rolling machine is needed.'],
    conventional: [`Diameter ${r2(D, 2)} m and height ${r2(H, 2)} m suit plate-by-plate erection with a mobile crane; the roof is light enough for the same crane.`, 'This is the lowest-risk and best-understood method for tanks in this size range on an open site.'],
    jacking: [`Height ${r2(H, 2)} m with H/D ${r2(H / D, 2)} makes conventional top-level work slow and crane-dependent; jacking keeps work at grade.`, 'The roof and top courses are built at grade and the tank is jacked course by course.'],
  }[methodId] || [];
  const roofWhy = {
    'roof-after-shell': ['Roof is assembled on the completed shell — no heavy lift and the crane is released early.'],
    'roof-ground-lift': [`At ${r2(D, 2)} m diameter the roof is safer and faster to assemble at grade and lift as one package.`, 'Requires a crane sized for the roof package (see lifting plan).'],
    'roof-inside': [floating ? 'Floating roof decks are assembled on the tank bottom and floated / lifted into service — standard practice for EFR, IFR and aluminium decks.' : 'Roof is assembled inside the shell where crane access is restricted.', 'Avoids a large external lift and protects the roof from wind during assembly.'],
  }[roofId] || [];

  const ringWeight = shell.courses[0].weight;
  const roofPackage = roof.weight;
  const heaviest = Math.max(ringWeight / 2, roofId === 'roof-ground-lift' ? roofPackage : 0, layouts.summary.heaviestPlate);
  const required = heaviest * 1.7;
  const craneClass = CRANE_CLASSES.find((c) => required <= c.max) || CRANE_CLASSES[CRANE_CLASSES.length - 1];
  const lifts = {
    heaviest: r2(heaviest, 1),
    roofPackage: r2(roofPackage, 1),
    halfRing: r2(ringWeight / 2, 1),
    plate: layouts.summary.heaviestPlate,
    required: r2(required, 1),
    crane: craneClass.label,
    radius: r2(D / 2 + 12, 1),
    cost: craneClass.cost,
  };

  // --------------------------------------------------------------- sourcing
  const localFab = steelwork * supplyShare;
  const common = steelwork * (1 - supplyShare) + appurtValue + sealValue;
  const sources = [
    { id: 'bh', short: 'Bahrain', name: 'Bahrain — local fabrication', country: 'Bahrain', mode: 'Road within Bahrain', fabFactor: 1.0, freight: 0, duty: 0, lead: 0, imported: false, extra: 0, note: 'Baseline. Local shop rolling, short delivery, easiest inspection and no customs.' },
    { id: 'ksa', short: 'KSA', name: 'Saudi Arabia — Dammam / Jubail', country: 'KSA', mode: 'Road via King Fahd Causeway', fabFactor: fabKsa, freight: frKsa, duty: 0, lead: 3, imported: true, extra: 0, note: 'GCC goods in free circulation — no customs duty. Road permits for wide loads.' },
    { id: 'uae', short: 'UAE', name: 'UAE — Jebel Ali / Sharjah', country: 'UAE', mode: 'Sea freight to Khalifa Bin Salman', fabFactor: fabUae, freight: frUae, duty: 0, lead: 4, imported: true, extra: 0, note: 'GCC duty-free, 2–3 days sailing, well-established heavy fabrication yards.' },
    { id: 'ind', short: 'India', name: 'India — Mundra / Chennai', country: 'India', mode: 'Sea freight, break-bulk', fabFactor: fabInd, freight: frInd, duty: dutyRate, lead: 10, imported: true, extra: 0, note: `Lowest fabrication cost, but ${pctTxt(dutyRate)} customs duty, longer voyage and mandatory TPI before shipment.` },
    { id: 'onsite', short: 'On-site BH', name: 'On-site fabrication in Bahrain (mobile rolling line)', country: 'Bahrain', mode: 'Site workshop', fabFactor: 1.06, freight: 0, duty: 0, lead: 2, imported: false, extra: ROLLING.mobilisation + 900000, note: 'Rolling machine and workshop mobilised to site; avoids all transport limits and large crane lifts of fabricated sections.' },
  ];
  const scale = Math.min(scaleCap, tonnes / 20000);   // larger packages attract better shop and freight rates
  const sourcing = sources.map((s) => {
    const factor = s.imported ? Math.max(0.65, s.fabFactor - scale) : s.fabFactor;
    const fab = localFab * factor;
    const freightCost = tonnes * s.freight;
    const dutyCost = (fab + freightCost) * s.duty;
    const assemblyCost = s.imported ? localFab * assemblyRate : 0;
    const amount = fab + common + freightCost + dutyCost + s.extra + assemblyCost;
    return {
      ...s, fabFactor: r2(factor, 3), fab: r2(fab, 0), common: r2(common, 0),
      freightCost: r2(freightCost, 0), dutyCost: r2(dutyCost, 0), assemblyCost: r2(assemblyCost, 0),
      extraCost: r2(s.extra, 0), amount: r2(amount, 0), delta: r2(amount - (localFab + common), 0),
      leadTotal: schedule.projectWeeks + s.lead,
    };
  });
  const best = sourcing.reduce((a, b) => (b.amount < a.amount ? b : a), sourcing[0]);
  const local = sourcing[0];
  const savingPct = local.amount > 0 ? (local.amount - best.amount) / local.amount : 0;
  // Importing only pays if it beats local by enough to cover duty, inspection and schedule risk.
  let recommended = best;
  let recommendWhy = '';
  if (best.id === 'bh') {
    recommendWhy = `Local fabrication in Bahrain is the lowest-cost route at ${r2(tonnes, 0)} t — imported plate savings are absorbed by freight, duty and re-assembly.`;
  } else if (savingPct < threshold) {
    recommended = local;
    recommendWhy = `${best.name} is ${r2(savingPct * 100, 1)}% cheaper, below the ${pctTxt(threshold)} minimum saving set for imports — duty, pre-shipment inspection and the ${best.lead}-week longer lead time absorb the difference. Local fabrication is recommended.`;
  } else {
    recommendWhy = `${best.name} lands about ${r2(savingPct * 100, 1)}% below local fabrication at ${r2(tonnes, 0)} t. Recommended subject to a ${best.lead}-week longer lead time, pre-shipment TPI and firm freight quotes.`;
  }
  const recommendSource = { id: recommended.id, text: recommendWhy };

  const rolling = {
    ...ROLLING,
    needed: D > 4.2 ? true : tonnes > 600,
    reason: D > 4.2
      ? `Shell sections are ${r2(D, 1)} m in diameter — too wide for road transport, so plates must be rolled at or near site (or shipped as flat plate and rolled locally).`
      : 'Shop rolling is adequate at this diameter; an on-site machine is only justified above about 600 t of steel or for multiple tanks.',
  };

  // ------------------------------------------------------------ attachments
  const attachmentFactor = (rates && Number(rates.steelPlate) > 0) ? Number(rates.steelPlate) / 118 : 1;
  const attachments = appurts.map((a) => ({
    group: a.group || 'Accessories',
    code: a.code,
    desc: a.desc,
    spec: a.spec,
    qty: a.qty,
    unit: a.unit,
    rate: r2(a.rate * attachmentFactor, 0),
    amount: r2(a.qty * a.rate * attachmentFactor, 0),
  }));
  const attachmentTotal = attachments.reduce((a, i) => a + i.amount, 0);
  const attachmentGroups = [...new Set(attachments.map((a) => a.group))].map((g) => ({
    group: g,
    items: attachments.filter((a) => a.group === g),
    amount: attachments.filter((a) => a.group === g).reduce((x, i) => x + i.amount, 0),
  }));

  return {
    reference: `TF-PRO-${inp.docNo || '001'}`,
    date: inp.startDate,
    country: country.name,
    city: inp.location || 'Sitra',
    currency: boq.currency || 'BHD',
    fx,
    usdRate: BHD_TO_USD,
    validityDays: VALIDITY_DAYS,
    tank: {
      type: tt.name,
      D: r2(D, 2),
      H: r2(H, 2),
      capacity: Math.round(geo.capacity),
      working: Math.round(geo.working),
      fluid: fluid.name,
      tonnes,
      courses: geo.nCourses,
    },
    options: optionRows,
    recommendedOption: 'C',
    technicalScope,
    commercialScope,
    payment,
    matrix,
    matrixLegend: '● Contractor   ○ Client / third party   — Not in scope',
    inclusions,
    exclusions,
    assumptions,
    construction: {
      methodId,
      method: methodRow,
      methodWhy,
      roofId,
      roof: roofRow,
      roofWhy,
      catalog: METHOD_CATALOG,
      lifts,
    },
    sourcing: {
      options: sourcing,
      baseline: local.amount,
      bestId: best.id,
      recommendedId: recommended.id,
      savingPct: r2(savingPct * 100, 1),
      recommendation: recommendSource,
      rolling,
      crane: lifts,
    },
    buildUp,
    priceBasis: {
      supplyShare: r2(supplyShare * 100, 1),
      appurtShare: r2(appurtShare * 100, 1),
      engShare: r2(engShare * 100, 1),
      mobShare: r2(mobShare * 100, 1),
      uplift: r2(uplift * 100, 1),
      importAssembly: r2(assemblyRate * 100, 1),
      duty: r2(dutyRate * 100, 1),
      threshold: r2(threshold * 100, 1),
      scaleCap: r2(scaleCap * 100, 1),
      scale: r2(scale * 100, 2),
      fabFloor: 65,
      freight: { ksa: r2(frKsa, 0), uae: r2(frUae, 0), ind: r2(frInd, 0) },
      fab: { ksa: r2(fabKsa * 100, 0), uae: r2(fabUae * 100, 0), ind: r2(fabInd * 100, 0) },
    },
    attachments,
    attachmentGroups,
    attachmentTotal,
    boughtOut: ctx.boughtOut,
    roofSelection: ctx.roofSel,
    rates: boq.rates,
    discipline: boq.discipline,
    systemTotals: {
      steelwork: steelwork,
      appurtenances: appurtValue,
      seals: sealValue,
      civil: civilCost,
      bund: bundCost,
      systems: systems,
    },
  };
}

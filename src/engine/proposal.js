// Commercial proposal: scope, responsibility matrix, construction method,
// fabrication-location study (BHD / Bahrain basis) and attachment register.
import { r2, recommendErection, ERECTION_METHODS } from './core.js';
import { COUNTRIES, BHD_TO_USD } from '../data/standards.js';
import { buildPaymentPlan, buildLogistics, buildAutomation, costRoute, TRANSPORT_RATES } from './commercial.js';
import { findCity, cityLabel } from '../data/cities.js';

const VALIDITY_DAYS = 90;
const pctTxt = (v) => `${r2(v * 100, 1)}%`;

// Roof erection methods. The shell erection rows live in the engine catalogue
// (ERECTION_METHODS) and are appended here, so the proposal, the printed method
// statement and the Methodology tab all quote one set of names and figures.
const ROOF_METHODS = [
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

function pickRoof(D, floating) {
  if (floating) return 'roof-inside';
  return D <= 20 ? 'roof-after-shell' : 'roof-ground-lift';
}

export function buildProposal(ctx) {
  const { geo, tt, fluid, inp, boq, quantities, shell, roof, appurts, schedule, layouts, rates, civil, fire, cp, leak, inspection } = ctx;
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
  const dutyRate = fact('propDuty', 0.05, 0, 0.5);
  const assemblyRate = fact('propAssembly', 0.06, 0, 0.5);
  const threshold = fact('propThreshold', 0.05, 0, 0.5);
  const scaleCap = fact('propScaleCap', 0.05, 0, 0.5);

  const group = (g) => boq.items.filter((i) => i.group === g).reduce((a, i) => a + i.amount, 0);
  // The build-up reads the supply part of each group, so it adds up to the
  // direct cost (supply plus construction resources) and not to an all-in subtotal.
  const supplyGroup = (g) => boq.items.filter((i) => i.group === g).reduce((a, i) => a + (i.supplyAmount ?? i.amount), 0);
  const steelwork = supplyGroup('Tank steelwork');
  const appurtValue = supplyGroup('Appurtenances');
  const sealValue = supplyGroup('Seals');
  const systems = supplyGroup('Fire & foam') + supplyGroup('Cathodic protection') + supplyGroup('Leak detection');
  const civilCost = supplyGroup('Civil & foundation');
  const bundCost = supplyGroup('Dyke / bund');
  const engineering = boq.engineering;
  const mobilisation = boq.mobilisation;
  const contingency = boq.contingency;

  // Services the client supplies are already out of the price. Every word below
  // reads the same list, so no option name, inclusion or matrix row can claim
  // work that the BOQ does not carry.
  const clientRows = boq.clientScope || [];
  const byClient = (id) => clientRows.some((s) => s.id === id);
  const clientLabels = clientRows.map((s) => s.label);
  const civilClient = byClient('civil');
  const cpClient = byClient('cp');
  const instrumentClient = byClient('instrumentation');
  const insulationClient = byClient('insulation');
  const testWaterClient = byClient('testwater');
  const insulationIncluded = boq.items.some((i) => i.code === 'I-03');
  // One sentence carries the inspection scope, so the page, the printed
  // proposal and the BOQ all name the same checks and the same water source.
  const inspectionScope = inspection
    ? `Water fill (hydrostatic) test to the design liquid level: ${inspection.water.volume} m³ filled over ${inspection.water.fillHours} h, held ${inspection.water.holdHours} h, then drained. ${inspection.dimensional.points}-point dimensional survey, capacity table and gauge calibration, and settlement readings at ${inspection.settlement.points} points. Test water supplied by the ${inspection.waterBy}.`
    : 'Hydrostatic test to design liquid level, settlement readings, gauge calibration and drying.';

  // ---------------------------------------------------------------- options
  // The reference total for the build-up is the direct cost: material and vendor
  // supply plus the construction resources. The package total must not read a
  // subtotal that still carries labour inside it.
  const direct = Number(boq.direct) || boq.subtotal;
  const otherItems = Math.max(0, direct - steelwork - appurtValue - sealValue - civilCost - bundCost - systems);
  const aSteel = steelwork * supplyShare;
  const aApp = (appurtValue + sealValue) * appurtShare;
  const aEng = engineering * engShare;
  const aBase = aSteel + aApp + aEng;
  const bMob = mobilisation * mobShare;
  const bBase = steelwork + appurtValue + sealValue + otherItems + engineering + bMob;
  const cBase = direct + engineering + mobilisation + contingency;
  const optA = aBase * (1 + uplift);
  const optB = bBase * (1 + uplift);
  const optC = cBase;
  const scopeParts = [
    civilClient ? null : 'civil and bund',
    'fire',
    cpClient ? null : 'CP',
    instrumentClient ? null : 'leak detection',
  ].filter(Boolean);
  const scopeRowLabel = scopeParts.length ? scopeParts.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Systems';
  const buildUp = {
    rows: [
      { label: 'Steelwork plates, rolling & fabrication', note: `${pctTxt(supplyShare)} of the installed plate rate`, A: aSteel, B: steelwork, C: steelwork },
      { label: 'Appurtenances, seals & internals', note: `${pctTxt(appurtShare)} in supply-only`, A: aApp, B: appurtValue + sealValue, C: appurtValue + sealValue },
      { label: 'Other BOQ items', note: 'testing, consumables and sundries in the BOQ', A: 0, B: otherItems, C: otherItems },
      { label: scopeRowLabel, note: 'turnkey only', A: 0, B: 0, C: civilCost + bundCost + systems },
      { label: 'Engineering & documentation', note: `${pctTxt(engShare)} in supply-only`, A: aEng, B: engineering, C: engineering },
      { label: 'Site mobilisation & craneage', note: `${pctTxt(mobShare)} in supply + erect`, A: 0, B: bMob, C: mobilisation },
      { label: 'Contingency', note: 'turnkey only', A: 0, B: 0, C: contingency },
    ].map((r) => ({ ...r, A: r2(r.A, 0), B: r2(r.B, 0), C: r2(r.C, 0) })),
    subtotal: { A: r2(aBase, 0), B: r2(bBase, 0), C: r2(cBase, 0) },
    uplift: { pct: r2(uplift * 100, 1), A: r2(optA - aBase, 0), B: r2(optB - bBase, 0), C: 0 },
    totals: { A: r2(optA, 0), B: r2(optB, 0), C: r2(optC, 0) },
  };
  // The option name lists only the works this offer carries. When part of the
  // systems package moves to the client, the remaining parts are named.
  const turnkeyParts = ['tank'];
  if (!civilClient) turnkeyParts.push('foundation', 'bund');
  if (cpClient || instrumentClient) {
    turnkeyParts.push(fire.needsFoam ? 'fire & foam' : 'fire water');
    if (!cpClient) turnkeyParts.push('CP');
    if (!instrumentClient) turnkeyParts.push('leak detection');
  } else {
    turnkeyParts.push('systems');
  }
  const clientTxt = clientLabels.length ? ` Client supplies: ${clientLabels.join('; ')}.` : '';
  const optionRows = [
    { id: 'A', name: 'Supply only (ex-works Bahrain)', amount: optA, note: 'Plates, appurtenances, structure; transport, erection, civil and systems by client.' },
    { id: 'B', name: 'Supply + erection (tank only)', amount: optB, note: `Complete tank erected, tested and painted; civil, bund and systems excluded.${clientTxt}` },
    { id: 'C', name: `Turnkey (${turnkeyParts.join(', ')})`, amount: optC, note: clientLabels.length ? `Tank package plus the scope listed below.${clientTxt}` : 'Full scope as described in the technical scope below.' },
  ];

  // ------------------------------------------------------------- scope text
  const technicalScope = [
    { area: 'Design & engineering', scope: 'API 650 design basis, shell/bottom/roof calculations, wind and seismic screening, GA and plate layouts, 3D model, MTO.', deliverable: 'D-01 to D-07, D-18' },
    { area: 'Materials & fabrication', scope: `${tonnes} t of plate and structural steel, mill certificates EN 10204 3.1, rolling, fit-up, welding to qualified WPS/PQR (ASME IX).`, deliverable: 'D-03, D-05, D-08' },
    { area: 'Shell & wind design', scope: `${shell.methodLabel} shell method (${inp.codeEdition}), plate ${shell.courses.map((c) => c.t).join('/')} mm bottom to top. Top wind girder ${ctx.girder && ctx.girder.top ? `${ctx.girder.top.section.name}, Z ${ctx.girder.top.provided} cm³ against ${ctx.girder.top.required} required` : 'at the roof junction'}${ctx.girder && ctx.girder.intermediate.n ? `; ${ctx.girder.intermediate.n} intermediate ring(s)` : ''}.`, deliverable: 'D-01, D-02' },
    { area: 'Erection', scope: `${geo.nCourses} shell courses, ${tt.short} roof, appurtenances and internals, plumbness and roundness survey.`, deliverable: 'D-02, D-11' },
    { area: 'Welding & NDT', scope: `RT/UT/PT to the ITP, vacuum box on bottom laps, weld maps and welder records.`, deliverable: 'D-08, D-09' },
    { area: 'Surface protection', scope: `${boq.coating ? boq.coating.text : 'Blast Sa 2.5 with internal lining and external epoxy/PU system'} Stripe coats and DFT records.${insulationClient ? ' Thermal insulation and cladding by the client.' : insulationIncluded ? ' Thermal insulation and aluminium cladding included.' : ''}`, deliverable: 'ITP item 14' },
    { area: 'Testing & commissioning', scope: `${inspectionScope} Drying and handover after the test.`, deliverable: 'D-09, D-10, D-12' },
    { area: 'Civil & foundation', scope: civilClient ? 'By the client: ringwall, PCC, sand and bitumen layers, backfill, dyke wall and lining are not in this offer.' : `Ringwall ${r2(civil.ringW, 2)} m × ${r2(civil.ringH, 2)} m, PCC, sand/bitumen layers, backfill; dyke wall and lining.`, deliverable: civilClient ? 'Client scope' : 'D-06, D-07' },
    {
      area: 'Fire, CP & leak detection',
      scope: [
        fire.needsFoam ? 'Foam system' : 'No foam system for this product',
        'fire water ring main and hydrants',
        cpClient ? 'CP by the client' : `${cp.internalCP ? 'internal and external' : 'external'} CP anodes and rectifier`,
        instrumentClient ? 'leak detection and gauging (by the client)' : leak.flammable ? 'interstitial leak detection and overfill switch' : 'level gauging (no overfill switch)',
      ].join(', '),
      deliverable: cpClient && instrumentClient ? 'Client scope' : 'D-15 to D-17',
    },
    { area: 'Documentation', scope: 'As-built drawings, ITP/QC records, mill certificates, O&M manual, spare parts list.', deliverable: 'D-19' },
  ];

  // One payment plan feeds the Proposal tab, the printed proposal and the
  // commercial terms, so the milestone table and the wording cannot drift.
  const materialValue = steelwork + appurtValue + sealValue;
  const paymentPlan = buildPaymentPlan({ contract: optC, materialValue, retentionPct: inp.payRetention });
  const paymentTerms = paymentPlan.milestones.map((m) => `${m.pct}% ${m.short}`).join(', ');
  const logistics = buildLogistics({ inp, tonnes, fabValue: materialValue, geo, dutyRate });
  const automation = buildAutomation({
    inp, geo, fluid, schedule, contract: optC, tonnes,
    weldLength: ctx.weld ? ctx.weld.totalLength : 0,
  });

  const commercialScope = [
    { item: 'Price basis', detail: `DDP ${inp.location || 'site'}, Kingdom of Bahrain — supply, fabrication, transport, erection and testing` },
    ...(clientLabels.length ? [{ item: 'Client-supplied services', detail: `${clientLabels.join('; ')} — supplied by the client and excluded from every option` }] : []),
    { item: 'Quotation currency', detail: `${boq.currency || 'BHD'} (Bahraini Dinar), pegged at 1 BHD = ${BHD_TO_USD} USD` },
    { item: 'Validity', detail: `${VALIDITY_DAYS} days from the date of this proposal` },
    { item: 'Taxes', detail: `VAT ${Math.round((boq.taxPct || 0.1) * 100)}% shown separately; customs duty on non-GCC goods included in the sourcing study` },
    { item: 'Payment terms', detail: `${paymentTerms} — ${paymentPlan.totalPct}% in seven milestones, ${paymentPlan.dispatchPct}% paid before dispatch` },
    { item: 'Retention', detail: paymentPlan.retentionPct === 0 ? 'No retention withheld; a 0% hold is applied to each certificate' : `${paymentPlan.retentionPct}% for 12 months from provisional acceptance, or bank guarantee in lieu` },
    { item: 'Transport basis', detail: logistics.sameCity ? `Prefabrication and erection in ${logistics.fab.name} — no freight, duty or insurance` : `${logistics.fab.name} to ${logistics.site.name} by ${logistics.mode === 'none' ? 'local road' : logistics.mode}, ${logistics.transitDays} days transit; transport estimate shown separately` },
    { item: 'Performance security', detail: '10% performance bond valid to the end of the warranty period' },
    { item: 'Warranty', detail: '24 months from commissioning or 30 months from dispatch, whichever is earlier' },
    { item: 'Liquidated damages', detail: '0.5% of contract value per week of delay, capped at 10%' },
    { item: 'Delivery', detail: `Fabrication and delivery ${schedule.projectWeeks} weeks (local fabrication); add the sourcing lead time if imported` },
    { item: 'Documentation', detail: '3 hard copies + PDF of the as-built dossier and O&M manual' },
    { item: 'Spares', detail: 'Two-year recommended spares list priced separately on request' },
  ];

  const payment = paymentPlan.milestones.map((m) => ({ milestone: m.milestone, pct: m.pct, trigger: m.trigger }));

  const Y = '●';
  const S = '○';
  const N = '—';
  const matrix = [
    { activity: 'Design, calculations & drawings', A: Y, B: Y, C: Y },
    { activity: 'Plate supply & shop fabrication', A: Y, B: Y, C: Y },
    { activity: 'Surface preparation & painting', A: S, B: Y, C: Y },
    { activity: 'Transport to Bahrain site', A: N, B: Y, C: Y },
    { activity: 'Foundation, ringwall & bund', A: N, B: N, C: civilClient ? S : Y },
    { activity: 'Tank erection & appurtenances', A: N, B: Y, C: Y },
    { activity: 'Welding, NDT & water fill test', A: N, B: Y, C: Y },
    { activity: 'Dimensional survey, calibration & settlement survey', A: N, B: Y, C: Y },
    { activity: 'Test water supply', A: N, B: N, C: testWaterClient ? S : Y },
    { activity: 'Fire water & foam', A: N, B: N, C: Y },
    { activity: 'Cathodic protection', A: N, B: N, C: cpClient ? S : Y },
    { activity: 'Leak detection & gauging', A: N, B: N, C: instrumentClient ? S : Y },
    { activity: 'Thermal insulation & cladding', A: N, B: N, C: insulationClient ? S : insulationIncluded ? Y : N },
    { activity: 'Third-party inspection (TPI)', A: S, B: S, C: S },
    { activity: 'Building permit & authority approvals', A: N, B: N, C: S },
    { activity: 'Electrical power, MCC & lighting', A: N, B: N, C: S },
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
    `Water fill test to the design liquid level with a dimensional survey, capacity table calibration and settlement survey${testWaterClient ? '; the client supplies the test water' : ''}.`,
    'Drying and handover after the test, with the survey and calibration records in the as-built dossier.',
    'As-built drawings, ITP/QC records, mill certificates and O&M manual — 3 sets plus PDF.',
    '24-month warranty on workmanship and supplied materials.',
  ];
  // An inclusion is written only for work this offer carries.
  if (!civilClient) inclusions.push('Ringwall foundation, PCC, sand and bituminous sand layers, backfill and dyke wall (turnkey option).');
  const systemInclusions = [
    fire.needsFoam ? 'Fire/foam system' : 'Fire water ring main and hydrants',
    cpClient ? null : 'cathodic protection',
    instrumentClient ? null : 'leak detection and gauging',
  ].filter(Boolean);
  if (systemInclusions.length) inclusions.push(`${systemInclusions.join(', ')} per the design (turnkey option).`);
  if (!insulationClient && insulationIncluded) inclusions.push('Thermal insulation and aluminium cladding (turnkey option).');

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
  // Services the client supplies are both removed from the price and named here,
  // so the offer cannot read as if they were included.
  if (clientRows.length) {
    exclusions.push(`Client-supplied scope, excluded from the price: ${clientLabels.join('; ')}.`);
  }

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
  const erectionRec = ctx.erection || recommendErection(geo, inp);
  const roofId = pickRoof(D, floating);
  const roofRow = ROOF_METHODS.find((m) => m.id === roofId);
  const catalog = [...ERECTION_METHODS, ...ROOF_METHODS];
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
  // Every option is a prefabrication city for the same site city. Freight,
  // duty and transit time come from costRoute — the same model that feeds the
  // Transport tab — so the two pages cannot quote different numbers.
  const localFab = steelwork * supplyShare;
  const common = steelwork * (1 - supplyShare) + appurtValue + sealValue;
  const siteCity = findCity(inp.siteCity);
  const routeOf = (cityId) => costRoute({
    fabCity: cityId, siteCity: siteCity.id, mode: inp.transportMode,
    tonnes, cargo: materialValue, geo, dutyRate,
  });
  const routeNote = (r, s) => {
    if (s.id === 'onsite') return 'Mobile rolling line at site — no transport of rolled sections.';
    if (r.sameCity) return 'Same city — no freight, duty or clearance.';
    if (r.gccFree) return 'GCC free circulation — duty free; clearance and documents included.';
    return 'Import — duty, clearance, insurance and documents included.';
  };
  const sources = [
    { id: 'local', short: 'Local', cityId: siteCity.id, name: `Local fabrication — ${siteCity.name}`, country: siteCity.country, fabFactor: 1.0, imported: false, extra: 0 },
    { id: 'ksa', short: 'KSA', cityId: 'jubail', name: 'Saudi Arabia — Jubail / Dammam', country: 'Saudi Arabia', fabFactor: fabKsa, imported: true, extra: 0 },
    { id: 'uae', short: 'UAE', cityId: 'dubai', name: 'UAE — Jebel Ali / Sharjah', country: 'UAE', fabFactor: fabUae, imported: true, extra: 0 },
    { id: 'ind', short: 'India', cityId: 'mundra', name: 'India — Mundra / Chennai', country: 'India', fabFactor: fabInd, imported: true, extra: 0 },
    { id: 'onsite', short: 'On-site', cityId: siteCity.id, name: `${siteCity.name} — on-site workshop`, country: siteCity.country, fabFactor: 1.06, imported: false, extra: ROLLING.mobilisation + 900000 },
  ];
  const scale = Math.min(scaleCap, tonnes / 20000);   // larger packages attract better shop and freight rates
  const localAmount = localFab + common;               // the local route has no freight or duty
  let localRef = null;
  const sourcing = sources.map((s) => {
    const route = routeOf(s.cityId);
    const factor = s.imported ? Math.max(0.65, s.fabFactor - scale) : s.fabFactor;
    const fab = localFab * factor;
    const freightCost = route.groups.movement;
    const handlingCost = route.groups.handling;
    const dutyCost = route.groups.duty;
    const assemblyCost = s.imported ? localFab * assemblyRate : 0;
    const amount = fab + common + freightCost + handlingCost + dutyCost + s.extra + assemblyCost;
    const leadWeeks = Math.ceil(route.transitDays / 7);
    const row = {
      ...s, mode: route.sameCity ? 'Same city' : `${route.mode === 'sea' ? 'Sea' : route.mode === 'air' ? 'Air' : 'Road'} · ${route.transitDays} d`,
      modeName: route.modeName, transitDays: route.transitDays, lead: leadWeeks,
      leadTotal: schedule.projectWeeks + leadWeeks,
      gccFree: route.gccFree, dutyPct: route.dutyRate,
      transportTotal: r2(route.total, 0),
      fabFactor: r2(factor, 3), fab: r2(fab, 0), common: r2(common, 0),
      freightCost: r2(freightCost, 0), handlingCost: r2(handlingCost, 0), dutyCost: r2(dutyCost, 0),
      assemblyCost: r2(assemblyCost, 0), extraCost: r2(s.extra, 0),
      amount: r2(amount, 0), delta: r2(amount - localAmount, 0),
      note: routeNote(route, s),
    };
    if (s.id === 'local') localRef = row;
    return row;
  });
  const best = sourcing.reduce((a, b) => (b.amount < a.amount ? b : a), sourcing[0]);
  const local = localRef || sourcing[0];
  const savingPct = local.amount > 0 ? (local.amount - best.amount) / local.amount : 0;
  // Importing only pays if it beats local by enough to cover duty, inspection and schedule risk.
  let recommended = best;
  let recommendWhy = '';
  if (best.id === 'local') {
    recommendWhy = `Local fabrication in ${siteCity.name} is the lowest-cost route at ${r2(tonnes, 0)} t — imported plate savings are absorbed by freight, duty and re-assembly.`;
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
  // Only the attachments that the BOQ still carries. A client-supplied gauge or
  // instrument must not reappear in the register or in its total.
  const priced = new Set(boq.items.map((i) => i.code));
  const attachments = appurts.filter((a) => priced.has(a.code)).map((a) => ({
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
    hold: shell.release || null,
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
    paymentPlan,
    logistics,
    automation,
    matrix,
    matrixLegend: '● Contractor   ○ Client / third party   — Not in scope',
    inclusions,
    exclusions,
    assumptions,
    construction: {
      recommendation: erectionRec,
      roofId,
      roof: roofRow,
      roofWhy,
      catalog,
      lifts,
    },
    sourcing: {
      options: sourcing,
      baseline: local.amount,
      bestId: best.id,
      recommendedId: recommended.id,
      savingPct: r2(savingPct * 100, 1),
      recommendation: recommendSource,
      site: { id: siteCity.id, name: cityLabel(siteCity), country: siteCity.country },
      selectedFabCity: inp.fabCity,
      selectedRoute: logistics.total,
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
      transportModel: {
        roadPerTKm: TRANSPORT_RATES.roadPerTKm, roadMinPerT: TRANSPORT_RATES.roadMinPerT,
        seaPerTKm: TRANSPORT_RATES.seaPerTKm, seaMinPerT: TRANSPORT_RATES.seaMinPerT,
        airPerTKm: TRANSPORT_RATES.airPerTKm, portPerT: TRANSPORT_RATES.portPerT,
      },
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

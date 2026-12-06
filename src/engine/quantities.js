// Bill of materials, appurtenances, BOQ and cost optimisation.
import { r2 } from './core.js';

export function buildAppurtenances(geo, tt, inp, fluid) {
  const D = geo.D;
  const H = geo.H;
  const big = D >= 30;
  const small = D < 6;
  const isFloating = !tt.fixed || tt.roofShape === 'ifr' || tt.roofShape === 'alu';
  const efr = tt.id === 'efr';
  const items = [];
  const add = (group, code, desc, spec, qty, unit, rate) => {
    if (!(qty > 0)) return;
    items.push({ code, group, desc, spec, qty: r2(qty, 0), unit, rate });
  };

  // access & openings
  add('Access & openings', 'APP-01', 'Shell manhole', '24" (600 NB) Class 150 to API 650 Fig. 5-7, cover, gasket and davit', small ? 1 : D < 20 ? 2 : 3, 'each', 62000);
  if (!efr) add('Access & openings', 'APP-02', 'Roof manhole', '24" hinged with gasket, davit and safety interlock', 1, 'each', 58000);
  add('Access & openings', 'APP-03', 'Shell cleanout door', '24" x 36" rectangular, reinforced, gasketed and hinged', 1, 'each', 56000);
  add('Access & openings', 'APP-04', 'Gauge / dip hatch', '8" API MPMS with cap, chain and vapour seal', 1, 'each', 48000);
  add('Access & openings', 'APP-05', 'Sampling hatch', '4" vapour-tight sampling hatch with closure', 1, 'each', 36000);

  // nozzles & connections
  const inlet = D >= 20 ? '12"' : '8"';
  add('Nozzles & connections', 'APP-06', 'Inlet nozzle', `${inlet} WN RF 150# with reinforcing pad and blind`, 1, 'each', 54000);
  add('Nozzles & connections', 'APP-07', 'Outlet nozzle', `${inlet} WN RF 150# with reinforcing pad`, 1, 'each', 54000);
  add('Nozzles & connections', 'APP-08', 'Drain / water draw-off nozzle', '6" with internal sump, isolation valve and blind', 1, 'each', 48000);
  add('Nozzles & connections', 'APP-09', 'Vent nozzle with flame arrestor', '8" open vent with SS flame arrestor and weather hood', 1, 'each', 92000);
  add('Nozzles & connections', 'APP-10', 'Foam connection nozzle', '4" with blind, foam chamber and deflector', 1, 'each', 52000);
  add('Nozzles & connections', 'APP-11', 'Instrument nozzle', '4" for level gauge / ATG with reinforcing pad', 1, 'each', 38000);
  add('Nozzles & connections', 'APP-12', 'Sample connection', '2" with valve, cooler and closure', 1, 'each', 30000);
  add('Nozzles & connections', 'APP-13', 'Spare nozzle', '6" blanked with reinforcing pad', big ? 2 : 1, 'each', 34000);

  // relief & pressure protection
  if (!efr) add('Relief & pressure protection', 'APP-14', 'Pressure / vacuum relief valve', '8" breather valve set to design pressure and vacuum', 1, 'each', 98000);
  if (!efr) add('Relief & pressure protection', 'APP-15', 'Emergency vent', '12" emergency vent with flame arrestor', 1, 'each', 125000);
  if (isFloating) add('Relief & pressure protection', 'APP-16', 'Rim vent', '4" rim vent with flame arrestor', Math.max(2, Math.round((Math.PI * D) / 12)), 'each', 26000);
  if (isFloating) add('Relief & pressure protection', 'APP-17', 'Vacuum breaker', '4" vacuum breaker on roof drain / rim', 2, 'each', 38000);

  // level & instrumentation
  add('Level & instrumentation', 'APP-18', 'Float & tape level gauge', 'API MPMS float, tape, guide and calibrated scale', 1, 'each', 62000);
  if (small) add('Level & instrumentation', 'APP-19', 'Sight glass level indicator', 'Reflex glass, 3/4" connections with isolation valves', 1, 'each', 26000);
  add('Level & instrumentation', 'APP-20', 'Stilling well for level gauge', '6" perforated well with bracket', 1, 'each', 42000);

  // ladders & platforms
  add('Ladders & platforms', 'APP-21', 'Spiral / straight stairway to roof', 'Galvanised, 30 deg, handrail and toe plate', 1, 'lot', 1200 + 780 * H);
  if (efr) add('Ladders & platforms', 'APP-22', 'Rolling roof ladder', 'Rail-mounted rolling ladder with counterweight and self-levelling steps', 1, 'each', 175000);
  if (small) add('Ladders & platforms', 'APP-23', 'Caged shell ladder', 'Galvanised with safety cage and rest platform', 1, 'each', 145000);
  add('Ladders & platforms', 'APP-24', 'Roof walkway and platform', 'Galvanised grating 1.0 m wide with handrail', 1, 'lot', 85000);

  // sumps & drains
  add('Sumps & drains', 'APP-25', 'Bottom sump', '600 x 600 x 300 with drain connection and grating', 1, 'each', 34000);
  if (isFloating) add('Sumps & drains', 'APP-26', 'Roof drain with swing joint', '6" with strainer, swing joint, check valve and sump', efr ? 4 : 2, 'each', 46000);
  else if (tt.roofShape !== 'dome') add('Sumps & drains', 'APP-26', 'Roof drain with sump', '4" with strainer and downpipe', 2, 'each', 42000);
  add('Sumps & drains', 'APP-27', 'Overflow / emergency drain', '12" overflow with deflector and seal', 1, 'each', 68000);

  // heating
  if ((fluid && fluid.insulate) || inp.insulate) {
    add('Heating', 'APP-28', 'Steam coil / suction heater', 'Sized for 15 C rise, 10 bar steam, with traps and valves', 1, 'lot', 950000);
    add('Heating', 'APP-29', 'Steam tracing and pipe insulation', 'Tracing on outlet and drain lines with mineral wool and Al cladding', 1, 'lot', 380000);
  }

  // earthing & miscellaneous
  add('Earthing & miscellaneous', 'APP-30', 'Grounding lugs and earthing strip', '4 lugs with 25 x 6 mm Cu strip', 4, 'each', 6500);
  add('Earthing & miscellaneous', 'APP-31', 'Tank nameplate', 'SS with design data and calibration table', 1, 'each', 9500);
  if (efr) add('Earthing & miscellaneous', 'APP-32', 'Foam dam', 'SS 300 mm high on rim with drain slots', 1, 'lot', 48000);
  if (isFloating) add('Earthing & miscellaneous', 'APP-33', 'Guide pole and well', 'With roller, seal and sampling platform', 1, 'each', 78000);
  if (isFloating) add('Earthing & miscellaneous', 'APP-34', 'Earthing shunts', 'SS braid between roof and shell', 8, 'each', 4500);
  return items;
}

export function buildQuantities(ctx) {
  const { geo, tt, inp, shell, bottom, roof, appurts, fluid } = ctx;
  const paintIntArea = geo.area + Math.PI * geo.D * geo.liquidLevel + roof.deckArea * (tt.fixed ? 1 : 0.4);
  const paintExtArea = Math.PI * geo.D * geo.H + roof.deckArea;
  const insulArea = (fluid && fluid.insulate) || inp.insulate ? Math.PI * geo.D * geo.H + roof.deckArea : 0;
  const structureKg = (roof.structureWeight || 0) + (appurts.find((a) => a.code === 'APP-04') ? 0 : 0);
  const stairsKg = geo.H * 105;
  const handrailKg = Math.PI * geo.D * 16;
  const shellT = shell.shellWeight / 1000;
  const bottomT = bottom.weight / 1000;
  const roofT = roof.weight / 1000;
  const totalSteel = r2(shellT + bottomT + roofT + stairsKg / 1000 + handrailKg / 1000, 1);
  return {
    shellT: r2(shellT, 2), bottomT: r2(bottomT, 2), roofT: r2(roofT, 2),
    structureT: r2((structureKg + stairsKg + handrailKg) / 1000, 2),
    totalSteel, paintIntArea: r2(paintIntArea, 0), paintExtArea: r2(paintExtArea, 0),
    insulArea: r2(insulArea, 0), stairsKg: r2(stairsKg, 0), handrailKg: r2(handrailKg, 0),
    steelPerM3: r2((totalSteel * 1000) / Math.max(geo.working, 1), 1),
    steelPerM2: r2(totalSteel * 1000 / geo.area, 1),
  };
}

export function buildBoq(ctx) {
  const { geo, inp, tt, fluid, mat, shell, bottom, roof, civil, bund, fire, cp, leak, seals, appurts, quantities, weld, rates } = ctx;
  const items = [];
  const add = (code, group, desc, unit, qty, rate) => {
    const q = r2(qty, 2);
    if (!(q > 0)) return;
    // per-line rate override captured from the BOQ table (stored in base currency)
    const override = rates && Object.prototype.hasOwnProperty.call(rates, code) ? Number(rates[code]) : NaN;
    const r = Number.isFinite(override) && override > 0 ? override : rate;
    items.push({ code, group, desc, unit, qty: q, rate: r2(r, 0), amount: r2(q * r, 0) });
  };
  const isSS = mat.id.startsWith('A240');
  const plateRate = isSS ? rates.ssPlate : rates.steelPlate;
  const aluRoof = tt.id === 'ifr-alu';

  // A - steelwork
  add('A-01', 'Tank steelwork', `Shell plates, ${geo.nCourses} courses (supply + fabricate + erect)`, 'kg', shell.shellWeight, plateRate);
  add('A-02', 'Tank steelwork', 'Bottom plates (excluding annular ring)', 'kg', bottom.weightBottom, plateRate);
  add('A-03', 'Tank steelwork', 'Annular plates / sketch plates', 'kg', bottom.weightAnn, plateRate);
  if (!aluRoof) add('A-04', 'Tank steelwork', `${roof.shape} plates`, 'kg', roof.plateWeight, plateRate);
  add('A-05', 'Tank steelwork', 'Roof structure (rafters, columns, ring beams, wind girder)', 'kg', roof.structureWeight, rates.steelStruct);
  add('A-06', 'Tank steelwork', 'Roof perimeter handrail, toe plate & platform (stairway priced under APP-21)', 'kg', quantities.handrailKg, rates.steelStruct);
  add('A-07', 'Tank steelwork', 'Anchor bolts, chairs & templates', 'kg', ctx.anchor.weight, rates.anchorBolt);
  if (aluRoof) add('A-08', 'Tank steelwork', 'Aluminium internal floating roof (complete with pontoons, legs, fittings)', 'm2', roof.deckArea, rates.aluIfr);

  // B - appurtenances
  for (const a of appurts) add(a.code, 'Appurtenances', `${a.desc} - ${a.spec}`, a.unit, a.qty, a.rate * (rates.steelPlate / 118 || 1));
  if (seals.required) {
    add('H-01', 'Seals', 'Primary rim seal, liquid mounted, complete with shoe plates', 'm', seals.primary, rates.primarySeal);
    add('H-02', 'Seals', 'Secondary rim seal, vapour mounted wiper', 'm', seals.secondary, rates.secondarySeal);
  }

  // C - civil
  add('C-01', 'Civil & foundation', 'Excavation in ordinary soil incl. disposal', 'm3', civil.excavation, rates.excavation);
  add('C-02', 'Civil & foundation', 'PCC M10 levelling course under ringwall', 'm3', civil.pccVolume, rates.pcc);
  add('C-03', 'Civil & foundation', 'RCC M30 ringwall foundation', 'm3', civil.ringVolume, rates.rcc);
  add('C-04', 'Civil & foundation', 'TMT Fe500 reinforcement incl. cutting, bending, binding', 'kg', civil.rebarKg, rates.rebar);
  add('C-05', 'Civil & foundation', 'Formwork to ringwall (both faces)', 'm2', civil.formArea, rates.formwork);
  add('C-06', 'Civil & foundation', 'Compacted sand cushion under bottom', 'm3', civil.sandVolume, rates.sandFill);
  add('C-07', 'Civil & foundation', 'Hot bituminous sand layer (75 mm)', 'm3', civil.bitumenVolume, rates.bitumenSand);
  add('C-08', 'Civil & foundation', 'Backfilling & compaction around ringwall', 'm3', civil.backfill, rates.backfill);
  add('C-09', 'Civil & foundation', 'Ringwall top waterproofing / drip detail', 'm2', Math.PI * (geo.D + civil.ringW) * civil.ringW, rates.ringwallWaterproof);
  if (civil.piles) add('C-10', 'Civil & foundation', 'Piles / ground improvement (indicative)', 'each', civil.piles, 185000);
  add('C-11', 'Civil & foundation', 'Settlement monitoring points & initial survey', 'each', civil.settlementPoints, 8500);

  // D - bund
  add('D-01', 'Dyke / bund', 'RCC M30 dyke wall incl. movement joints', 'm3', bund.wallVolume, rates.bundWall);
  add('D-02', 'Dyke / bund', 'Impervious lining to bund floor & wall (HDPE/FRP)', 'm2', bund.liningArea, rates.bundLining);
  add('D-03', 'Dyke / bund', 'Bund drainage sump, valve & ramp', 'lot', 1, 385000);

  // E - fire & foam
  if (fire.foamSolution > 0) {
    add('E-01', 'Fire & foam', `Foam concentrate ${fire.foamPct}% AFFF/AR stock`, 'litre', fire.foamStock, rates.foamConcentrate);
    add('E-02', 'Fire & foam', 'Foam pourer / foam chamber with deflector', 'each', fire.pourers, rates.foamPourer);
  }
  add('E-03', 'Fire & foam', 'Foam / water monitor with nozzle & isolation valve', 'each', fire.monitors, rates.foamMonitor);
  add('E-04', 'Fire & foam', 'Fire water ring main, supports & fittings', 'm', fire.pipeLength, rates.firePipe);
  add('E-05', 'Fire & foam', 'Fire hydrant with hose box & branch', 'each', fire.hydrants, rates.hydrant);
  add('E-06', 'Fire & foam', 'Deluge nozzles for shell cooling', 'each', fire.delugeNozzles, rates.delugeNozzle);
  add('E-07', 'Fire & foam', 'Fire water storage (dedicated) & 2 x 100% pumps', 'm3', fire.waterStorage, rates.waterTank);

  // F - CP
  add('F-01', 'Cathodic protection', 'MMO / Ti anode with cable & canister', 'each', cp.internalAnodes + cp.externalAnodes, rates.cpAnode);
  add('F-02', 'Cathodic protection', 'Transformer-rectifier with control panel', 'each', 1, rates.cpRectifier);
  add('F-03', 'Cathodic protection', 'Test point / reference electrode station', 'each', cp.testPoints + cp.referenceElectrodes, rates.cpTestPoint);

  // G - leak detection
  add('G-01', 'Leak detection', 'Interstitial / sump hydrocarbon sensor with controller', 'each', leak.sensors, rates.leakSensor);
  add('G-02', 'Leak detection', 'Groundwater monitoring well with bentonite seal', 'each', leak.wells, rates.monitoringWell);
  add('G-03', 'Leak detection', 'Automatic tank gauge (servo / radar) with software licence', 'each', leak.atg, rates.atg);
  add('G-04', 'Leak detection', 'Independent high-high level switch (API 2350)', 'each', leak.overfillSwitch, rates.overfillSwitch);

  // I - painting & insulation
  add('I-01', 'Surface protection', 'Internal lining / painting system', 'm2', quantities.paintIntArea, rates.paintInternal);
  add('I-02', 'Surface protection', 'External paint system (blast Sa 2.5 + epoxy + PU)', 'm2', quantities.paintExtArea, rates.paintExternal);
  if (quantities.insulArea > 0) add('I-03', 'Surface protection', 'Thermal insulation with Al cladding (shell + roof)', 'm2', quantities.insulArea, rates.insulate);

  // J - welding & NDT
  add('J-01', 'Welding & NDT', 'Welding consumables & WPS/PQR qualification', 'kg', weld.consumablesKg, 480);
  add('J-02', 'Welding & NDT', 'Radiographic testing of butt welds', 'm', weld.rtLength, rates.ndtRT);
  add('J-03', 'Welding & NDT', 'Ultrasonic testing of T-joints / thick sections', 'm', weld.utLength, rates.ndtUT);
  add('J-04', 'Welding & NDT', 'Penetrant / magnetic particle testing', 'm', weld.ptLength, rates.ndtPT);
  add('J-05', 'Welding & NDT', 'Vacuum box testing of bottom lap welds', 'm', weld.vacuumLength, rates.vacuumBox);

  // K - testing & commissioning
  add('K-01', 'Testing & commissioning', 'Hydrostatic test water (fill, hold, drain)', 'm3', geo.working * 1.02, rates.hydroWater);
  add('K-02', 'Testing & commissioning', 'Test water treatment & disposal', 'm3', geo.working * 1.02, rates.waterDisposal);
  add('K-03', 'Testing & commissioning', 'Scaffolding, access & temporary works', 'm2', Math.PI * geo.D * geo.H * 0.85, rates.scaffold);
  add('K-04', 'Testing & commissioning', 'Pre-commissioning, drying, inerting & handover', 'lot', 1, 420000 + geo.working * 45);

  const subtotal = r2(items.reduce((a, i) => a + i.amount, 0), 0);
  const engineering = r2(rates.engineering, 0);
  const mobilisation = r2(rates.mobilisation, 0);
  const contingency = r2(subtotal * 0.05, 0);
  const taxPct = Number(inp.taxPct);
  const taxable = subtotal + engineering + mobilisation + contingency;
  const tax = r2(taxable * (isNaN(taxPct) ? 0.18 : taxPct), 0);
  const total = r2(taxable + tax, 0);

  const groups = {};
  for (const i of items) groups[i.group] = r2((groups[i.group] || 0) + i.amount, 0);

  return {
    items, groups, subtotal, engineering, mobilisation, contingency, tax,
    taxPct: isNaN(taxPct) ? 0.18 : taxPct, total,
    costPerM3: r2(total / Math.max(geo.working, 1), 0),
    currency: rates.currency, fx: rates.fx,
    steelCost: r2(items.filter((i) => ['Tank steelwork', 'Appurtenances', 'Seals'].includes(i.group)).reduce((a, i) => a + i.amount, 0), 0),
    civilCost: r2(items.filter((i) => i.group === 'Civil & foundation').reduce((a, i) => a + i.amount, 0), 0),
    mepCost: r2(items.filter((i) => ['Fire & foam', 'Cathodic protection', 'Leak detection', 'Welding & NDT', 'Testing & commissioning'].includes(i.group)).reduce((a, i) => a + i.amount, 0), 0),
  };
}

export function compareCost(a, b) {
  return b.total - a.total;
}

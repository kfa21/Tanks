// Construction resources: manpower, plant and equipment, consumables, temporary
// materials and NDT, priced per discipline. The estimate is built from the same
// quantities as the design, so it moves when the tank changes. Every cell can be
// overridden on the page; an override is stored with the tank input (resOvr) and
// survives save, export and import.
import { RATES } from '../data/standards.js';
import { CITIES } from '../data/cities.js';
import { r2 } from './core.js';

// Labour cost index by city (1.00 = Bahrain site rates). A city that is not in
// the table falls back to its country, then to 1.00.
const CITY_INDEX = {
  manama: 1.00, riyadh: 0.98, dammam: 1.02, jubail: 1.02, jeddah: 1.00, yanbu: 1.00,
  dubai: 1.12, abudhabi: 1.12, sharjah: 1.08, doha: 1.08, muscat: 0.95, sohar: 0.95,
  kuwait: 1.05, basra: 0.90, baghdad: 0.90, mumbai: 0.42, chennai: 0.40, pune: 0.44,
  karachi: 0.35, dhaka: 0.33, colombo: 0.42, cairo: 0.40, istanbul: 0.62,
  london: 2.60, rotterdam: 2.30, singapore: 1.85, shanghai: 1.10, houston: 2.10,
  lagos: 0.55, nairobi: 0.50, johannesburg: 0.70, perth: 2.40, sydney: 2.45,
};
const COUNTRY_INDEX = {
  BH: 1.00, SA: 1.00, AE: 1.12, QA: 1.08, OM: 0.95, KW: 1.05, IQ: 0.90,
  IN: 0.42, PK: 0.35, BD: 0.33, LK: 0.42, EG: 0.40, TR: 0.62, GB: 2.60,
  NL: 2.30, SG: 1.85, CN: 1.10, US: 2.10, NG: 0.55, KE: 0.50, ZA: 0.70,
  AU: 2.40,
};

export function cityIndex(inp) {
  const city = CITIES.find((c) => c.id === inp.siteCity) || null;
  const byCity = city ? CITY_INDEX[city.id] : undefined;
  const byCountry = city ? COUNTRY_INDEX[city.cc] : undefined;
  const index = byCity !== undefined ? byCity : byCountry !== undefined ? byCountry : 1;
  return {
    index: r2(index, 2),
    label: city ? `${city.name}, ${city.country}` : 'the site city',
    source: byCity !== undefined ? 'city' : byCountry !== undefined ? 'country' : 'default',
  };
}

// Base man-hour cost in INR, skilled site labour, 2026. The city index and the
// project rate factor scale these, and any row can be overridden.
const TRADE_RATE = {
  welder: 330, fitter: 290, rigger: 250, craneOp: 430, millwright: 300, painter: 245,
  insulator: 260, mason: 240, rebar: 250, carpenter: 265, concrete: 205, labour: 185,
  electrician: 305, instrument: 395, radiographer: 440, ndt: 405, qc: 385,
  supervisor: 560, safety: 390, surveyor: 410, store: 225, driver: 230, mechanic: 265,
};

// Base hourly plant cost in INR, with the mobilisation and running cost inside.
const PLANT_RATE = {
  crawler250: 2850, crawler100: 1450, mobile50: 950, mobile25: 620, roller: 560,
  welder: 190, gen: 260, compressor: 310, excavator: 1120, concretePump: 1450,
  vibrator: 65, blast: 470, spray: 260, hydroPump: 360, rtCrawler: 1250,
  heater: 210, lightTower: 210, trailer: 420, jack: 2600, forklift: 480, bender: 180,
};

const hoursOf = (inp) => {
  const h = Number(inp.hoursPerDay);
  return Number.isFinite(h) && h > 0 ? Math.min(24, Math.max(4, h)) : 12;
};

// The working days of a set of schedule activities, so a trade starts and stops
// with the programme it belongs to.
function taskDays(schedule, ids, fallback) {
  if (!schedule || !Array.isArray(schedule.tasks)) return fallback;
  const rows = schedule.tasks.filter((t) => ids.includes(t.id));
  if (!rows.length) return fallback;
  return Math.max(1, ...rows.map((t) => Number(t.dur) || 0));
}

function applyOverride(row, ovr) {
  const o = ovr && ovr[row.id] ? ovr[row.id] : null;
  if (!o) return row;
  const pick = (v, def) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : def);
  const qty = pick(o.qty, row.qty);
  const days = pick(o.days, row.days);
  const hours = pick(o.hours, row.hours);
  const rate = pick(o.rate, row.rate);
  return { ...row, qty, days, hours, rate, overridden: true };
}

const amountOf = (r) => (r.measured ? r.qty * r.rate : r.qty * r.days * r.hours * r.rate);

export function buildResources(d) {
  const { inp, geo, shell, bottom, roof, quantities, weld, civil, fire, cp, appurts, boq } = d;
  const schedule = d.schedule || null;
  const hours = hoursOf(inp);
  const ci = cityIndex(inp);
  const f = (Number(inp.rateFactor) || 1) * ci.index;
  const steelT = Number(quantities.totalSteel) || 1;
  const weldMH = Number(weld.weldingMH) || 0;
  const totalMHw = Number(weld.totalMH) || 0;
  const paintArea = (Number(quantities.paintIntArea) || 0) + (Number(quantities.paintExtArea) || 0);
  const projectDays = schedule ? schedule.projectDur : Math.max(30, Math.round(steelT * 1.6));
  const ovr = inp.resOvr && typeof inp.resOvr === 'object' ? inp.resOvr : {};

  const crew = (mhTotal, days) => Math.max(1, Math.ceil(mhTotal / Math.max(1, days * hours)));

  // `serves` names the scope a row works for when its discipline does not say
  // it. The electricians do fire water, cathodic protection and site power, so
  // each of their rows carries the scope it serves.
  const addMan = (rows, id, discipline, trade, mhTotal, days, tradeKey, note, serves) => {
    const qty = crew(mhTotal, days);
    rows.push(applyOverride({
      id, discipline, trade, note, qty, days, hours, serves,
      rate: r2(TRADE_RATE[tradeKey] * f, 0), manhours: r2(mhTotal, 0),
    }, ovr));
  };

  const mech = [];
  const mechDays = taskDays(schedule, ['T09', 'T11', 'T12', 'T13'], Math.max(20, Math.round(steelT * 1.4)));
  addMan(mech, 'MP-01', 'Mechanical', 'Welders (SMAW / FCAW / SAW)', mh_total_weld(weldMH, weld), mechDays, 'welder',
    `${n0(weld.totalLength)} m of weld at ${n0(weld.consumablesKg)} kg consumables`);
  addMan(mech, 'MP-02', 'Mechanical', 'Plate fitters & fabricators', steelT * 6.5, mechDays, 'fitter',
    `${n1(steelT)} t of plate cut, fitted and erected`);
  addMan(mech, 'MP-03', 'Mechanical', 'Riggers & scaffold hands', steelT * 2.6, mechDays, 'rigger',
    'plate lifts, roof sections and access erection');
  addMan(mech, 'MP-04', 'Mechanical', 'Crane operators', mechDays * hours * 1.0, mechDays, 'craneOp',
    'one operator per crane shift');
  addMan(mech, 'MP-05', 'Mechanical', 'Mechanical fitters — nozzles & appurtenances', (Number(appurts.length) || 10) * 9, taskDays(schedule, ['T13'], 12), 'millwright',
    `${appurts.length} nozzles, manways and attachments`);
  addMan(mech, 'MP-06', 'Mechanical', 'Painters & blasters', paintArea * 0.075, taskDays(schedule, ['T15', 'T17'], 20), 'painter',
    `${n0(paintArea)} m² internal and external surface`);
  if (inp.insulate) addMan(mech, 'MP-07', 'Mechanical', 'Insulators & cladders', (Number(quantities.paintExtArea) || 0) * 0.16, taskDays(schedule, ['T17'], 15), 'insulator',
    'mineral wool and aluminium cladding');

  const civ = [];
  const civDays = taskDays(schedule, ['T04', 'T05', 'T06', 'T19'], 25);
  addMan(civ, 'CP-01', 'Civil', 'Rebar fixers', (Number(civil.rebarKg) || 0) * 0.022, civDays, 'rebar',
    `${n0(civil.rebarKg)} kg of reinforcement`);
  addMan(civ, 'CP-02', 'Civil', 'Carpenters — formwork', (Number(civil.formArea) || 0) * 0.32, civDays, 'carpenter',
    `${n0(civil.formArea)} m² of formwork`);
  addMan(civ, 'CP-03', 'Civil', 'Concrete workers & vibrator hands', (Number(civil.concreteM3) || 0) * 1.4, civDays, 'concrete',
    `${n1(civil.concreteM3)} m³ of concrete`);
  addMan(civ, 'CP-04', 'Civil', 'Masons — ringwall & bund', (Number(civil.ringVolume) + Number(d.bund && d.bund.wallVolume) || 0) * 2.2, civDays, 'mason',
    'ringwall, dyke wall and plinth');
  addMan(civ, 'CP-05', 'Civil', 'Site labourers', (Number(civil.excavation) || 0) * 0.9 + steelT * 3, civDays, 'labour',
    'excavation support, backfill and general site work');

  const eandi = [];
  const eDays = taskDays(schedule, ['T18'], 15);
  // The electrician hours are split by the scope they are spent on, so the share
  // check can compare fire water, CP and site power with the BOQ lines that pay
  // for them. The hours follow the work: cable and glands per metre of fire
  // main, cable and junction per anode, and a fixed set-up for the panel.
  addMan(eandi, 'EP-01', 'Electrical & instrument', 'Electricians — fire water & foam', (Number(fire.pipeLength) || 0) * 0.55, eDays, 'electrician',
    'fire main, hydrants, monitors, deluge valves and their cable', 'mechanical');
  addMan(eandi, 'EP-02', 'Electrical & instrument', 'Electricians — cathodic protection', (Number(cp.internalAnodes) || 0) * 2.2 + (Number(cp.externalAnodes) || 0) * 1.2 + (Number(cp.testPoints) || 0) * 1.5 + 16, eDays, 'electrician',
    'anode cables, rectifier, junction box and test stations', 'electrical');
  addMan(eandi, 'EP-03', 'Electrical & instrument', 'Electricians — site power & lighting', 60, eDays, 'electrician',
    'distribution boards, lighting towers and small tools', 'shared');
  addMan(eandi, 'EP-04', 'Electrical & instrument', 'Instrument technicians', (Number(appurts.filter((a) => /level|gauge|sensor|transmitter|switch/i.test(a.desc)).length) || 3) * 14, eDays, 'instrument',
    'level gauges, switches, leak sensors and ATG', 'instrument');

  const qc = [];
  const nDays = taskDays(schedule, ['T14'], 12);
  addMan(qc, 'QP-01', 'NDT & QC', 'Radiographers', (Number(weld.rtLength) || 0) * 0.55, nDays, 'radiographer',
    `${n1(weld.rtLength)} m of radiography`);
  addMan(qc, 'QP-02', 'NDT & QC', 'UT / PT / MT technicians', ((Number(weld.utLength) || 0) + (Number(weld.ptLength) || 0)) * 0.45, nDays, 'ndt',
    'ultrasonic, penetrant and magnetic testing');
  addMan(qc, 'QP-03', 'NDT & QC', 'Welding inspectors & QC engineers', (Number(weld.totalLength) || 0) * 0.035 + nDays * hours * 0.4, projectDays * 0.6, 'qc',
    'fit-up, weld and dimensional inspection');

  const site = [];
  addMan(site, 'SP-01', 'Site & management', 'Site supervisors', projectDays * hours * 1.0, projectDays, 'supervisor',
    'one supervisor for the whole programme');
  addMan(site, 'SP-02', 'Site & management', 'Safety officers', projectDays * hours * 0.9, projectDays, 'safety',
    'HSE cover for every shift');
  addMan(site, 'SP-03', 'Site & management', 'Surveyors', projectDays * hours * 0.35, projectDays, 'surveyor',
    'setting out, plumb and settlement survey');
  addMan(site, 'SP-04', 'Site & management', 'Store keeper & material control', projectDays * hours * 0.5, projectDays, 'store',
    'plate, consumable and tool control');
  addMan(site, 'SP-05', 'Site & management', 'Drivers & plant helpers', projectDays * hours * 0.6, projectDays, 'driver',
    'trailer, forklift and crane support');

  const manpower = [...mech, ...civ, ...eandi, ...qc, ...site];

  /* ---------------------------------------------------------------- plant */
  const plant = [];
  const addPlant = (id, discipline, item, spec, qty, days, key, note) => {
    plant.push(applyOverride({
      id, discipline, item, spec, note, qty: Math.max(1, Math.round(qty)), days: Math.max(1, Math.round(days)), hours,
      rate: r2(PLANT_RATE[key] * f, 0),
    }, ovr));
  };
  const craneClass = steelT > 400 ? 'crawler250' : steelT > 150 ? 'crawler100' : 'mobile50';
  const craneName = craneClass === 'crawler250' ? 'Crawler crane 250 t' : craneClass === 'crawler100' ? 'Crawler crane 100 t' : 'Mobile crane 50 t';
  addPlant('EQ-01', 'Mechanical', craneName, 'main hook, boom and spreader beam', 1, mechDays, craneClass,
    'shell, roof and appurtenance lifts');
  addPlant('EQ-02', 'Mechanical', 'Mobile crane 25 t', 'service crane for plates and tools', 1, mechDays * 0.7, 'mobile25', 'plate handling at grade');
  addPlant('EQ-03', 'Mechanical', 'Plate rolling machine', '3-roll, 25 mm capacity', 1, taskDays(schedule, ['T10'], 15), 'roller', 'shell course rolling');
  addPlant('EQ-04', 'Mechanical', 'Welding machines (rectifier / inverter)', '400 A, one per welder pair', Math.max(4, Math.ceil(weld.welders / 2)), mechDays, 'welder', 'welding power at each station');
  addPlant('EQ-05', 'Mechanical', 'Air compressor 500 cfm', 'diesel, with receiver', 1, mechDays, 'compressor', 'blasting, chipping and air tools');
  addPlant('EQ-06', 'Mechanical', 'Blasting unit & airless spray', 'wet or dry blast, 2 spray units', 1, taskDays(schedule, ['T15', 'T17'], 20), 'blast', 'surface preparation and coating');
  addPlant('EQ-07', 'Civil', 'Excavator 20 t', 'bucket and breaker', 1, civDays * 0.6, 'excavator', 'excavation and backfill');
  addPlant('EQ-08', 'Civil', 'Concrete pump & vibrators', 'boom pump, 4 poker vibrators', 1, civDays * 0.5, 'concretePump', 'ringwall and dyke concrete');
  addPlant('EQ-09', 'Civil', 'Bar bending & cutting machine', 'CNC bender, cutter', 1, civDays * 0.5, 'bender', 'reinforcement preparation');
  addPlant('EQ-10', 'Mechanical', 'Welding shelters & drying heaters', 'wind screens with heater', 4, mechDays, 'heater', 'weld quality in wind or rain');
  addPlant('EQ-11', 'Site & management', 'Generator 250 kVA', 'site power with distribution', 1, projectDays, 'gen', 'power for tools and lighting');
  addPlant('EQ-12', 'Site & management', 'Lighting towers', '4 x 1000 W LED', 2, projectDays * 0.8, 'lightTower', 'night shift lighting');
  addPlant('EQ-13', 'Site & management', 'Forklift 5 t & trailer', 'yard and site transport', 1, projectDays * 0.7, 'forklift', 'plate and consumable movement');
  addPlant('EQ-14', 'NDT & QC', 'Radiography crawler & source', 'Ir-192 with collimator', 1, nDays, 'rtCrawler', 'radiographic testing');
  addPlant('EQ-15', 'Mechanical', 'Hydrostatic test pump', 'diesel, 100 m head', 1, taskDays(schedule, ['T16'], 12), 'hydroPump', 'water fill test');
  if (d.erection && d.erection.methodId === 'jacking') {
    addPlant('EQ-16', 'Mechanical', 'Hydraulic jacking system', 'jacks, brackets, guide rails and pump', 1, taskDays(schedule, ['T11', 'T12'], 20), 'jack', 'top-to-bottom erection');
  }

  /* --------------------------------------------------------- consumables */
  const cons = [];
  const consKg = Number(weld.consumablesKg) || 0;
  const cutLength = (Number(weld.totalLength) || 0) * 0.25;
  const addCons = (id, group, desc, unit, qty, rateKey, note) => {
    cons.push(applyOverride({
      id, discipline: group, desc, unit, note, qty: r2(qty, 2), days: 0, hours: 0,
      rate: r2((Number(RATES[rateKey]) || rateKey) * f, 0), measured: true,
    }, ovr));
  };
  addCons('CS-01', 'Welding', 'SMAW electrodes E7018 (3.2 / 4.0 mm)', 'kg', consKg * 0.5, 480, 'root, fill and cap by stick');
  addCons('CS-02', 'Welding', 'FCAW wire E71T-1 (1.2 mm)', 'kg', consKg * 0.32, 420, 'semi-automatic fill and cap');
  addCons('CS-03', 'Welding', 'SAW wire F7A2-EM12K + flux', 'kg', consKg * 0.18, 395, 'long seams and thick plate');
  addCons('CS-04', 'Welding', 'Shielding gas CO₂ / Ar mix', 'm³', consKg * 0.14, 260, 'gas-shielded processes');
  addCons('CS-05', 'Welding', 'Oxygen for cutting', 'm³', cutLength * 0.42, 95, 'plate edge and opening cutting');
  addCons('CS-06', 'Welding', 'Acetylene / LPG for cutting', 'm³', cutLength * 0.21, 340, 'cutting and preheat');
  addCons('CS-07', 'Welding', 'Cutting discs 180 / 230 mm', 'each', Math.ceil(cutLength / 22), 190, 'one disc per 22 m of cut');
  addCons('CS-08', 'Welding', 'Grinding discs 180 mm', 'each', Math.ceil((Number(weld.totalLength) || 0) / 55), 175, 'weld dressing and blend');
  addCons('CS-09', 'Welding', 'Wire brushes, chipping hammers & files', 'set', Math.max(6, Math.ceil(steelT)), 240, 'one set per 1 t of steel');
  addCons('CS-10', 'Welding', 'Anti-spatter, thinner and cleaning rags', 'litre', Math.max(10, Math.round(paintArea * 0.01)), 320, 'weld and surface cleaning');
  addCons('CS-11', 'Painting', 'Blast abrasive (copper slag)', 'kg', paintArea * 1.4, 22, 'Sa 2.5 preparation');
  addCons('CS-12', 'Painting', 'Masking tape, stripe coat and touch-up', 'lot', 1, 24000, 'coat edges and damage');
  addCons('CS-13', 'Mechanical', 'Temporary bolts, clamps, wedges & shims', 'set', 1, 18500, 'alignment and fit-up');
  addCons('CS-14', 'Mechanical', 'Slings, shackles, chain blocks & pull lifts', 'set', Math.max(2, Math.ceil(steelT / 120)), 42000, 'lifting gear certification included');

  /* ------------------------------------------------- temporary materials */
  const temp = [];
  const shellArea = (Math.PI * geo.D * geo.H) || 0;
  const addTemp = (id, group, desc, unit, qty, rate, note) => {
    temp.push(applyOverride({
      id, discipline: group, desc, unit, note, qty: r2(qty, 1), days: 0, hours: 0,
      rate: r2(Number(rate) * f, 0), measured: true,
    }, ovr));
  };
  addTemp('TM-01', 'Access & scaffolding', 'Scaffolding — external shell access', 'm²', shellArea * 0.75, 260, 'double lift around the shell');
  addTemp('TM-02', 'Access & scaffolding', 'Internal scaffolding & trestles', 'm²', (Number(geo.area) || 0) * 1.2, 240, 'roof framing and internal welds');
  addTemp('TM-03', 'Access & scaffolding', 'Mobile scaffold towers & ladders', 'each', Math.max(4, Math.ceil(geo.H / 6) + 3), 42000, 'nozzle and seam access');
  addTemp('TM-04', 'Access & scaffolding', 'Safety nets, edge protection & harness lines', 'm', Math.max(40, Math.ceil((Math.PI * geo.D) * 1.2)), 340, 'work at height protection');
  addTemp('TM-05', 'Site works', 'Hardstand — crushed stone / gravel', 'm²', (Number(geo.area) || 0) * 1.8, 480, 'crane and laydown area');
  addTemp('TM-06', 'Site works', 'Timber dunnage, wedges & sleepers', 'm³', Math.max(2, steelT * 0.02), 39000, 'plate stacking and lifting');
  addTemp('TM-07', 'Site works', 'Temporary fencing & gates', 'm', Math.max(60, Math.ceil(Math.PI * geo.D * 3)), 900, 'site boundary and segregation');
  addTemp('TM-08', 'Site works', 'Site office, store container & toilets', 'each', 3, 165000, 'monthly hire, one programme');
  addTemp('TM-09', 'Site works', 'Temporary power cable & distribution boards', 'm', Math.max(100, projectDays * 4), 260, 'power to welding stations');
  addTemp('TM-10', 'Site works', 'Floodlights & temporary lighting', 'each', Math.max(6, Math.ceil(geo.D / 3)), 18000, 'night shift lighting');
  addTemp('TM-11', 'Site works', 'Tarpaulins, wind breaks & welding screens', 'm²', shellArea * 0.3, 320, 'weather protection');
  addTemp('TM-12', 'Site works', 'Water hoses, air lines & fittings', 'm', Math.max(80, Math.ceil(geo.D * 8)), 210, 'testing, cleaning and air tools');
  addTemp('TM-13', 'Site works', 'Temporary water tank & test water pump', 'each', 2, 78000, 'hydrostatic test');
  addTemp('TM-14', 'Site works', 'First aid post, fire extinguishers & HSE signage', 'lot', 1, 96000, 'site safety provision');
  addTemp('TM-15', 'Site works', 'Barricades, cones & warning lights', 'set', Math.max(10, Math.ceil(geo.D)), 4200, 'lifting and excavation areas');

  /* ------------------------------------------------------------------ NDT */
  const ndt = [];
  const addNdt = (id, desc, unit, qty, rateKey, note) => {
    ndt.push(applyOverride({
      id, discipline: 'NDT & QC', desc, unit, note, qty: r2(qty, 1), days: 0, hours: 0,
      rate: r2((Number(RATES[rateKey]) || 0) * f, 0), measured: true,
    }, ovr));
  };
  addNdt('ND-01', 'Radiography — vertical shell seams', 'm', (Number(weld.vertLength) || 0) * (Number(weld.rtPct) || 10) / 100, 'ndtRT',
    `${weld.rtPct}% of vertical seams, ASME VIII UW-51`);
  addNdt('ND-02', 'Radiography — horizontal shell seams', 'm', (Number(weld.horizLength) || 0) * 0.05, 'ndtRT', '5% of horizontal seams');
  addNdt('ND-03', 'Radiography — annular / bottom butt welds', 'each', Math.max(4, Math.ceil((Number(weld.bottomLength) || 0) / 30)), 760, 'spot RT on annular joints');
  addNdt('ND-04', 'Ultrasonic testing — T-joints & thick plate', 'm', Number(weld.utLength) || 0, 'ndtUT', 'ASME V Art. 4 / VIII UW-53');
  addNdt('ND-05', 'Penetrant testing — root passes & fillets', 'm', Number(weld.ptLength) || 0, 'ndtPT', 'ASME V Art. 6');
  addNdt('ND-06', 'Magnetic particle testing — corner & nozzle welds', 'm', Math.max(10, Number(weld.ptLength) * 0.4 || 10), 'ndtMT', 'ASME V Art. 7');
  addNdt('ND-07', 'Vacuum box testing — bottom lap welds', 'm', Number(weld.vacuumLength) || 0, 'vacuumBox', 'API 650 7.2.4');
  addNdt('ND-08', 'PMI — plate and weld chemical check', 'each', Math.max(4, shell.courses.length * 2), 4200, 'alloy verification of plate and filler');
  if (shell.maxT > 38) addNdt('ND-09', 'Hardness survey — thick plate welds', 'each', Math.max(6, Math.ceil((Number(weld.totalLength) || 0) / 20)), 1650, 'HIC / sour service check after PWHT');

  /* --------------------------------------------------------------- totals */
  const finish = (rows) => rows.map((r) => {
    return { ...r, amount: r2(amountOf(r), 0) };
  });
  const manRows = finish(manpower);
  const plantRows = finish(plant);
  const consRows = finish(cons);
  const tempRows = finish(temp);
  const ndtRows = finish(ndt);

  const sum = (rows) => rows.reduce((a, r) => a + r.amount, 0);
  const disciplineOf = (rows) => {
    const map = new Map();
    for (const r of rows) {
      const dsc = r.discipline || 'Other';
      const cur = map.get(dsc) || { discipline: dsc, manhours: 0, amount: 0, lines: 0 };
      cur.amount += r.amount;
      cur.manhours += r.measured ? 0 : r.qty * r.days * r.hours;
      cur.lines += 1;
      map.set(dsc, cur);
    }
    return [...map.values()].map((x) => ({ ...x, amount: r2(x.amount, 0), manhours: r2(x.manhours, 0) }));
  };

  const labour = sum(manRows);
  const equipment = sum(plantRows);
  const consumables = sum(consRows);
  const temporary = sum(tempRows);
  const ndtCost = sum(ndtRows);
  const total = labour + equipment + consumables + temporary + ndtCost;
  const manhours = manRows.reduce((a, r) => a + r.qty * r.days * r.hours, 0);
  const plantHours = plantRows.reduce((a, r) => a + r.qty * r.days * r.hours, 0);

  return {
    city: ci,
    hoursPerDay: hours,
    factor: r2(f, 3),
    manhours: r2(manhours, 0),
    plantHours: r2(plantHours, 0),
    manpower: manRows, plant: plantRows, consumables: consRows, temporary: tempRows, ndt: ndtRows,
    labour: r2(labour, 0),
    equipment: r2(equipment, 0),
    consumablesTotal: r2(consumables, 0),
    temporaryTotal: r2(temporary, 0),
    ndtTotal: r2(ndtCost, 0),
    total: r2(total, 0),
    perTonne: r2(total / Math.max(steelT, 0.01), 0),
    boqDirect: r2(boq ? boq.subtotal : 0, 0),
    disciplines: disciplineOf([...manRows, ...plantRows]),
    scopes: [
      { id: 'labour', label: 'Manpower', amount: r2(labour, 0), rows: manRows.length },
      { id: 'plant', label: 'Plant & equipment', amount: r2(equipment, 0), rows: plantRows.length },
      { id: 'cons', label: 'Consumables', amount: r2(consumables, 0), rows: consRows.length },
      { id: 'temp', label: 'Temporary materials', amount: r2(temporary, 0), rows: tempRows.length },
      { id: 'ndt', label: 'NDT', amount: r2(ndtCost, 0), rows: ndtRows.length },
    ].map((s) => ({ ...s, share: total > 0 ? r2(s.amount / total, 3) : 0 })),
    basis: [
      `Man-hours are ${hours} h per shift, at site labour rates for ${ci.label} (index ${ci.index.toFixed(2)} on the Bahrain base).`,
      'A crew size is the man-hours of the trade divided by its working days and shift hours, rounded up to a whole person.',
      'Plant is charged by the hour for the days it is on site; the rate includes mob / demob and running cost.',
      'Consumables, temporary materials and NDT are charged by quantity at the rate shown, and every cell can be overridden.',
      'The electrician hours are split by scope: fire water and foam, cathodic protection, and site power and lighting. Each group of hours is charged to the BOQ lines it serves.',
      'This build-up is the labour, plant, consumable, temporary and NDT half of the package price. The BOQ lines carry the material and vendor supply only, so nothing is counted twice.',
    ],
  };
}

function n0(v) { return Math.round(Number(v) || 0).toLocaleString('en-IN'); }
function n1(v) { return (Number(v) || 0).toFixed(1); }
function mh_total_weld(weldMH, weld) {
  return (Number(weldMH) || 0) + (Number(weld.fitupMH) || 0);
}

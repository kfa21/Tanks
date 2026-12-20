// Orchestration: normalise input, run the design, optimise the BOQ.
import { findFluid } from '../data/fluids.js';
import {
  findTankType, findMaterial, MATERIALS, CLIENT_SCOPE, SEAL_PRIMARY, SEAL_SECONDARY,
  CODE_EDITION, RATE_SET_DATE, findCodeEdition,
  stainlessDesignStress, STAINLESS_SD, ANNEX_S_MAX_TEMP, annexMDesignStress,
} from '../data/standards.js';
import { computeGeometry, buildShell, buildWindGirder, buildBottom, buildRoof, buildLoads, buildAnchor, buildChecks,
  recommendErection, r2,
} from './core.js';
import { buildCivil, buildBund, buildFire, buildCP, buildLeak, buildSeals, buildRates, buildScopePrices } from './systems.js';
import { buildAppurtenances, buildQuantities, buildBoq, buildVenting, buildRoofSelection, buildBoughtOut } from './quantities.js';
import { buildWelding } from './welding.js';
import { buildSchedule } from './schedule.js';
import { buildLayouts } from './layouts.js';
import { buildDocs } from './docs.js';
import { buildProposal } from './proposal.js';
import { buildMaterialAdvice } from './materials.js';
import { buildRecommendations } from './recommendations.js';
import { buildInspection } from './inspection.js';
import { buildResources } from './resources.js';
import { buildPaintPlan, paintRateFactor } from './painting.js';
import { buildOpenings } from './openings.js';
import { buildFloatingChecks } from './floating.js';
import { buildRoofChecks } from './roofchecks.js';
import { buildPressure } from './pressure.js';
import { buildMaterialChecks } from './materialchecks.js';
import { buildHydrotest } from './hydrotest.js';
import { buildInsulationPlan } from './insulation.js';
import { PAINT_CLIENTS } from '../data/paintSpecs.js';
import { CITY_IDS } from '../data/cities.js';

export const SCALAR_KEYS = [
  'projectName', 'client', 'location', 'country', 'docNo', 'rev', 'tankTag', 'fluidId', 'tankType', 'volume',
  'codeEdition', 'rateDate',
  'ratio', 'overrideD', 'overrideH', 'overrideLevel', 'plateWidth', 'plateLength', 'materialId',
  'ca', 'caManual', 'G', 'gManual', 'freeboard', 'freeboardManual', 'ratioManual', 'metalTemp', 'metalTempManual', 'neckSchedule', 'roofSlope', 'windSpeed', 'ss', 's1',
  'siteClass', 'importance', 'soil', 'soilBearing', 'bottomSlope', 'bundHeight', 'foamType',
  'cpCurrentDensity', 'cpScheme', 'leakSystem', 'leakScheme', 'insulate', 'currency', 'fx', 'rateFactor', 'taxPct', 'rtPct', 'startDate',
  'propSupplyShare', 'propAppurtShare', 'propEngShare', 'propMobShare', 'propUplift',
  'propFabKsa', 'propFabUae', 'propFabInd',
  'propDuty', 'propAssembly', 'propThreshold', 'propScaleCap',
  'courseOverride', 'courseCount', 'courseWidths', 'courseThk',
  'annularPlate', 'tBottomManual', 'tBottom', 'tAnnManual', 'tAnn', 'tRoofManual', 'tRoof',
  'erectionMethod', 'fabCity', 'siteCity', 'transportMode', 'payRetention', 'autoSet', 'mix',
  'sealPrimary', 'sealSecondary', 'hoursPerDay', 'resOvr', 'paintSpec',
  'shellMethod', 'girderTop', 'girderInt', 'designPressure',
];

export function defaultInput() {
  return {
    projectName: 'Tank Farm Package', client: '', location: 'Sitra', country: 'BH', docNo: 'TF-DES-001', rev: '0', tankTag: 'TK-001',
    codeEdition: CODE_EDITION, rateDate: RATE_SET_DATE,
    fluidId: 'diesel', tankType: 'fixed-cone', volume: 5000, ratio: 0, overrideD: 0, overrideH: 0,
    overrideLevel: 0, plateWidth: 2000, plateLength: 6000, materialId: 'A283-C',
    ca: 2, caManual: false, G: 0.84, gManual: false, freeboard: 0.3, freeboardManual: false, ratioManual: false,
    // 0 = automatic: product temperature + 15 °C, at least 40 °C.
    metalTemp: 0, metalTempManual: false, neckSchedule: 'code',
    roofSlope: 16, windSpeed: 150, ss: 0.36, s1: 0.15, siteClass: 'C', importance: 1.0,
    soil: 'medium', soilBearing: 0, bottomSlope: 120, bundHeight: 1.2, foamType: 'AFFF 3%',
    cpCurrentDensity: 100, cpScheme: 'simplified', leakSystem: 'double-bottom', leakScheme: 'simplified', insulate: false, currency: 'BHD', fx: 0.00444,
    propSupplyShare: 0.62, propAppurtShare: 0.90, propEngShare: 0.50, propMobShare: 0.60, propUplift: 0.05,
    propFabKsa: 0.92, propFabUae: 0.90, propFabInd: 0.72,
    propDuty: 0.05, propAssembly: 0.06, propThreshold: 0.05, propScaleCap: 0.05,
    courseOverride: false, courseCount: 0, courseWidths: [], courseThk: [],
    annularPlate: true, tBottomManual: false, tBottom: 0, tAnnManual: false, tAnn: 0,
    tRoofManual: false, tRoof: 0, erectionMethod: 'auto',
    fabCity: 'manama', siteCity: 'manama', transportMode: 'auto', payRetention: 0, autoSet: '',
    rateFactor: 1, taxPct: 0.10, rtPct: 10, startDate: new Date().toISOString().slice(0, 10), rates: {},
    mix: false, sealPrimary: 'auto', sealSecondary: 'auto', hoursPerDay: 12, resOvr: {}, paintSpec: 'auto',
    // The base code edition, the shell method and the girder choice are stored
    // with the project, so an old file reopens on the basis it was made with.
    shellMethod: 'auto', girderTop: 'auto', girderInt: 'auto',
    // Annex F internal design pressure, kPa gauge; 0 = atmospheric tank.
    designPressure: 0,
    clientScope: Object.fromEntries(CLIENT_SCOPE.map((s) => [s.id, false])),
  };
}

export function normalizeInput(raw = {}) {
  const inp = { ...defaultInput(), ...raw };
  const fluid = findFluid(inp.fluidId);
  const tt = findTankType(inp.tankType);
  const mat = findMaterial(inp.materialId);

  const n = (v, d) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : d;
  };
  inp.volume = Math.max(5, Math.min(200000, n(inp.volume, 5000)));
  // Ratio 0 means "find the best H/D": the design then picks the ratio with the
  // lowest steel, weld and course cost. A diameter or height override wins.
  const rat = n(inp.ratio, 0);
  inp.ratio = rat > 0 ? Math.min(1.2, Math.max(0.2, rat)) : 0;
  inp.overrideD = Math.max(0, n(inp.overrideD, 0));
  inp.overrideH = Math.max(0, n(inp.overrideH, 0));
  inp.overrideLevel = Math.max(0, n(inp.overrideLevel, 0));
  inp.plateWidth = Math.min(3000, Math.max(1500, n(inp.plateWidth, 2000)));
  inp.plateLength = Math.min(12000, Math.max(4000, n(inp.plateLength, 6000)));
  inp.G = Math.min(2.0, Math.max(0.5, inp.gManual ? n(inp.G, fluid.G) : fluid.G));
  inp.ca = Math.min(10, Math.max(0, inp.caManual ? n(inp.ca, fluid.ca) : fluid.ca));
  inp.freeboard = Math.min(2, Math.max(0.1, inp.freeboardManual ? n(inp.freeboard, tt.freeboard) : tt.freeboard));
  inp.roofSlope = Math.min(40, Math.max(6, n(inp.roofSlope, 16)));
  inp.windSpeed = Math.min(300, Math.max(80, n(inp.windSpeed, 150)));
  inp.ss = Math.min(2, Math.max(0, n(inp.ss, 0.36)));
  inp.s1 = Math.min(1.5, Math.max(0, n(inp.s1, 0.15)));
  inp.importance = n(inp.importance, 1);
  inp.soilBearing = Math.max(0, n(inp.soilBearing, 0));
  inp.bottomSlope = Math.max(50, n(inp.bottomSlope, 120));
  inp.bundHeight = Math.min(1.8, Math.max(0.6, n(inp.bundHeight, 1.2)));
  inp.cpCurrentDensity = Math.min(300, Math.max(10, n(inp.cpCurrentDensity, 100)));
  // CP and leak detection are offered in two scopes. The simplified scope is
  // the default; the full scope adds test stations, sensors and wells.
  inp.cpScheme = inp.cpScheme === 'full' ? 'full' : 'simplified';
  inp.leakScheme = inp.leakScheme === 'full' ? 'full' : 'simplified';
  inp.rateFactor = Math.max(0.2, n(inp.rateFactor, 1));
  inp.taxPct = Math.min(0.5, Math.max(0, n(inp.taxPct, 0.18)));
  inp.rtPct = Math.min(100, Math.max(0, n(inp.rtPct, 10)));
  inp.fx = Math.max(0.0001, n(inp.fx, 1));
  inp.propSupplyShare = Math.min(0.95, Math.max(0.2, n(inp.propSupplyShare, 0.62)));
  inp.propAppurtShare = Math.min(1, Math.max(0, n(inp.propAppurtShare, 0.9)));
  inp.propEngShare = Math.min(1, Math.max(0, n(inp.propEngShare, 0.5)));
  inp.propMobShare = Math.min(1, Math.max(0, n(inp.propMobShare, 0.6)));
  inp.propUplift = Math.min(0.5, Math.max(0, n(inp.propUplift, 0.05)));
  inp.propFabKsa = Math.min(1.5, Math.max(0.3, n(inp.propFabKsa, 0.92)));
  inp.propFabUae = Math.min(1.5, Math.max(0.3, n(inp.propFabUae, 0.9)));
  inp.propFabInd = Math.min(1.5, Math.max(0.3, n(inp.propFabInd, 0.72)));
  inp.propDuty = Math.min(0.5, Math.max(0, n(inp.propDuty, 0.05)));
  inp.propAssembly = Math.min(0.5, Math.max(0, n(inp.propAssembly, 0.06)));
  inp.propThreshold = Math.min(0.5, Math.max(0, n(inp.propThreshold, 0.05)));
  inp.propScaleCap = Math.min(0.5, Math.max(0, n(inp.propScaleCap, 0.05)));
  inp.courseOverride = !!inp.courseOverride;
  inp.courseCount = Math.min(40, Math.max(0, Math.round(n(inp.courseCount, 0))));
  inp.courseWidths = (Array.isArray(inp.courseWidths) ? inp.courseWidths : [])
    .map((w) => Number(w)).filter((w) => Number.isFinite(w) && w > 0)
    .map((w) => Math.min(4000, Math.max(300, w))).slice(0, 40);
  // Keep the index positions: 0 means "auto for this course".
  inp.courseThk = (Array.isArray(inp.courseThk) ? inp.courseThk : [])
    .map((t) => { const x = Number(t); return Number.isFinite(x) && x > 0 ? Math.min(80, x) : 0; }).slice(0, 40);
  inp.annularPlate = inp.annularPlate !== false;
  inp.tBottomManual = !!inp.tBottomManual;
  inp.tBottom = Math.min(80, Math.max(0, n(inp.tBottom, 0)));
  inp.tAnnManual = !!inp.tAnnManual;
  inp.tAnn = Math.min(80, Math.max(0, n(inp.tAnn, 0)));
  inp.tRoofManual = !!inp.tRoofManual;
  inp.tRoof = Math.min(40, Math.max(0, n(inp.tRoof, 0)));
  inp.mix = !!inp.mix;
  // Seal overrides are checked against the catalogue; 'auto' keeps the roof and
  // product recommendation. Test water is supplied by the contractor or the client.
  inp.sealPrimary = SEAL_PRIMARY.some((s) => s.id === inp.sealPrimary) ? inp.sealPrimary : 'auto';
  inp.sealSecondary = SEAL_SECONDARY.some((s) => s.id === inp.sealSecondary) ? inp.sealSecondary : 'auto';
  const cs = inp.clientScope && typeof inp.clientScope === 'object' ? inp.clientScope : {};
  inp.clientScope = Object.fromEntries(CLIENT_SCOPE.map((s) => [s.id, !!cs[s.id]]));
  inp.erectionMethod = ['conventional', 'jacking'].includes(inp.erectionMethod) ? inp.erectionMethod : 'auto';
  inp.fabCity = CITY_IDS.includes(inp.fabCity) ? inp.fabCity : 'manama';
  inp.siteCity = CITY_IDS.includes(inp.siteCity) ? inp.siteCity : 'manama';
  inp.transportMode = ['auto', 'road', 'sea', 'air'].includes(inp.transportMode) ? inp.transportMode : 'auto';
  inp.payRetention = Math.min(20, Math.max(0, n(inp.payRetention, 0)));
  inp.autoSet = String(inp.autoSet || '').slice(0, 200);
  inp.hoursPerDay = Math.min(24, Math.max(4, n(inp.hoursPerDay, 12)));
  // Code edition and shell method are resolved to a known value, so a stored
  // label from an older file still opens on the right basis.
  inp.codeEdition = findCodeEdition(inp.codeEdition).label;
  inp.shellMethod = ['vdp', 'one-foot', 'auto'].includes(inp.shellMethod) ? inp.shellMethod : 'auto';
  inp.girderTop = inp.girderTop || 'auto';
  inp.girderInt = inp.girderInt || 'auto';
  // Annex F design pressure, kPa gauge. Above 18 kPa the F.1.1 check fails.
  inp.designPressure = Math.min(50, Math.max(0, n(inp.designPressure, 0)));
  // Coating specification: auto follows the site country, otherwise the client
  // document the engineer picks in the sidebar.
  inp.paintSpec = inp.paintSpec === 'auto' || PAINT_CLIENTS.some((c) => c.id === inp.paintSpec) ? inp.paintSpec : 'auto';
  // Resource overrides: one flat map of row id to the values the engineer typed.
  const ro = inp.resOvr && typeof inp.resOvr === 'object' && !Array.isArray(inp.resOvr) ? inp.resOvr : {};
  inp.resOvr = Object.fromEntries(Object.entries(ro).slice(0, 400).map(([k, v]) => {
    const row = v && typeof v === 'object' ? v : {};
    const out = {};
    for (const key of ['qty', 'days', 'hours', 'rate']) {
      const x = Number(row[key]);
      if (Number.isFinite(x) && x >= 0) out[key] = x;
    }
    return [String(k).slice(0, 24), out];
  }));
  inp.codeEdition = String(inp.codeEdition || CODE_EDITION).slice(0, 80);
  inp.rateDate = String(inp.rateDate || RATE_SET_DATE).slice(0, 40);
  inp.fluidId = fluid.id;
  inp.tankType = tt.id;
  inp.materialId = mat.id;
  inp.ss = inp.ss;

  // Design metal temperature. 0 means automatic: the product temperature, and
  // at least 40 °C, so an ambient stainless tank stays on the 40 °C column.
  // Annex S covers 260 °C and below.
  const tempEntered = Math.min(300, Math.max(0, n(inp.metalTemp, 0)));
  inp.metalTemp = tempEntered;
  inp.metalTempManual = tempEntered > 0;
  // The automatic value follows the product without a cap of its own, so a
  // product above 260 °C shows up and the Annex M / Annex S limit check holds
  // the package instead of hiding the temperature.
  const autoTemp = Math.min(300, Math.max(40, Math.round(Number(fluid.tempC))));
  inp.designMetalTemp = tempEntered > 0 ? tempEntered : autoTemp;
  inp.metalTempBasis = tempEntered > 0 ? 'engineer input' : `product ${fluid.tempC} °C`;
  // Nozzle neck wall: the code schedule by default, Schedule 40 on request.
  inp.neckSchedule = inp.neckSchedule === 'sch40' ? 'sch40' : 'code';
  // Table S.2a Sd falls with temperature for stainless steel; carbon steel
  // above 93 °C follows Annex M M.3.2. St stays at the Table 5.2a value.
  const sdHot = STAINLESS_SD[mat.id] ? stainlessDesignStress(mat.id, inp.designMetalTemp) : null;
  const annexM = sdHot === null ? annexMDesignStress(mat, inp.designMetalTemp) : null;
  const sdEff = sdHot !== null ? Math.round(sdHot * 10) / 10
    : annexM ? annexM.Sd : mat.Sd;
  const matEff = { ...mat, designTemp: inp.designMetalTemp, ambientSd: mat.Sd, sdAtTemp: sdEff, Sd: sdEff, annexM };
  return { ...inp, fluid, tt, mat: matEff };
}

// The best H/D for this volume, plate width and tank type: the ratio with the
// lowest combined steel weight, weld length and number of courses. It is a
// relative comparison, so the units are not a price; the design still computes
// its real cost afterwards.
const AUTO_RATIOS = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8];
function bestRatio(inp, tt, fluid, mat) {
  let best = null;
  for (const ratio of AUTO_RATIOS) {
    const trial = { ...inp, ratio, overrideD: 0, overrideH: 0 };
    const geo = computeGeometry(trial, tt, fluid);
    const shell = buildShell(geo, trial, mat);
    const bottom = buildBottom(geo, trial, mat, shell);
    const roof = buildRoof(tt, geo, trial, mat, shell);
    const weld = buildWelding(geo, tt, trial, shell, bottom, roof, mat);
    const kg = shell.shellWeight + bottom.weight + roof.weight;
    const score = kg + weld.totalLength * 25 + geo.nCourses * 180;
    if (!best || score < best.score) best = { ratio, score };
  }
  return best ? best.ratio : tt.ratio;
}

// The package price has two halves: material and vendor supply from the BOQ
// (each all-in rate less its labour, plant and consumable share) and the
// construction build-up from the manpower, plant, consumable, temporary and NDT
// pages. An edit on any of those pages moves this total, so there is no second
// estimate beside it.
// What a gap between the two halves means, discipline by discipline. These
// lines are shown beside the check so a flagged row has a reason, not a
// mystery.
const DISC_NOTE = {
  mechanical: 'The shop line is plate rolling, shop welding and vendor assembly. It stays in the rate and the site crew cannot price it, so the ratio here compares the site crew with the site part only.',
  civil: 'Concrete, rebar and lining supply stay in the material half. The build-up prices the placing, fixing and masonry crew, so the strip sits below the supply.',
  electrical: 'The electrician hours are split in the build-up by the scope they serve: fire water, cathodic protection and site power. This row compares the CP hours with the CP lines, so the two sides measure the same work.',
  instrument: 'The instrument crew serves gauges, switches and the leak sensors. A small strip and a small crew can still differ by a wide ratio, because the amounts are small.',
};

export function pricePackage(boq, resources, geo) {
  const supply = r2(boq.supplySubtotal, 0);
  const works = r2(resources.total, 0);
  const direct = r2(supply + works, 0);
  const engineering = r2(boq.engineering, 0);
  const mobilisation = r2(boq.mobilisation, 0);
  const contingency = r2(direct * 0.05, 0);
  const taxable = r2(direct + engineering + mobilisation + contingency, 0);
  const tax = r2(taxable * boq.taxPct, 0);
  const total = r2(taxable + tax, 0);
  const tonnes = Number(boq.rates && boq.rates.tonnes) || 0;
  const rpt = (v) => (tonnes > 0 ? r2(v / tonnes, 0) : 0);

  // Discipline split: supply by line, then the resource crew of that discipline.
  // Site management and shared cost follow the supply share of each line.
  const disc = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  for (const row of boq.items) disc[row.discipline] += row.supplyAmount;
  // A row serves the scope it names, else the scope of its discipline.
  const key = { Mechanical: 'mechanical', Civil: 'civil', 'Electrical & instrument': 'electrical', 'NDT & QC': 'mechanical' };
  let shared = 0;
  for (const row of [...resources.manpower, ...resources.plant]) {
    const k = row.serves || key[row.discipline];
    // 'shared' work (site power and lighting) follows the supply share of every
    // line, so it goes to the shared pool and not to one discipline.
    if (k && k !== 'shared' && disc[k] !== undefined) disc[k] += row.amount; else shared += row.amount;
  }
  // Consumables and NDT are mechanical work; temporary materials serve every
  // discipline, so they follow the supply share of each line.
  disc.mechanical += resources.consumablesTotal + resources.ndtTotal;
  shared += resources.temporaryTotal;
  const supplyBase = Math.max(supply, 1);
  for (const row of boq.items) disc[row.discipline] += shared * (row.supplyAmount / supplyBase);
  const indirects = engineering + mobilisation + contingency;
  const mechShare = disc.mechanical / Math.max(direct, 1);
  const mechAllIn = (disc.mechanical + indirects * mechShare) * (1 + boq.taxPct);

  // The labour and plant that the strip removed from each BOQ group, set against
  // the resource cost that serves it, so the two halves can be compared.
  const worksByDisc = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  const shopByDisc = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  const supplyByDisc = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  for (const row of boq.items) {
    worksByDisc[row.discipline] = (worksByDisc[row.discipline] || 0) + row.worksAmount;
    shopByDisc[row.discipline] = (shopByDisc[row.discipline] || 0) + (row.shopAmount || 0);
    supplyByDisc[row.discipline] = (supplyByDisc[row.discipline] || 0) + row.supplyAmount;
  }
  const groups = [...new Set(boq.items.map((i) => i.group))].map((g) => {
    const rows = boq.items.filter((i) => i.group === g);
    return {
      group: g,
      share: rows[0] ? rows[0].worksShare : 0,
      shopShare: rows[0] ? (rows[0].shopShare || 0) : 0,
      allIn: r2(rows.reduce((a, i) => a + i.amount, 0), 0),
      works: r2(rows.reduce((a, i) => a + i.worksAmount, 0), 0),
      shop: r2(rows.reduce((a, i) => a + (i.shopAmount || 0), 0), 0),
      site: r2(rows.reduce((a, i) => a + (i.siteWorksAmount || 0), 0), 0),
      supply: r2(rows.reduce((a, i) => a + i.supplyAmount, 0), 0),
      lines: rows.length,
    };
  }).sort((a, b) => b.works - a.works);
  const disciplines = boq.discipline.map((row) => {
    const stripped = r2(worksByDisc[row.id] || 0, 0);
    const shop = r2(shopByDisc[row.id] || 0, 0);
    const site = r2(stripped - shop, 0);
    const resource = r2((disc[row.id] || 0) - (supplyByDisc[row.id] || 0), 0);
    return {
      id: row.id, label: row.label, stripped, shop, site, resource,
      difference: r2(resource - site, 0),
      ratio: site > 0 ? r2(resource / site, 2) : 0,
      note: DISC_NOTE[row.id] || '',
    };
  });
  const shopTotal = r2(groups.reduce((a, g) => a + g.shop, 0), 0);

  const priceBasis = [
    { id: 'supply', label: 'Materials & vendor supply — BOQ rates with labour and plant removed', amount: supply },
    { id: 'labour', label: 'Manpower — man-hours at the site city rate', amount: resources.labour },
    { id: 'plant', label: 'Plant & equipment', amount: resources.equipment },
    { id: 'cons', label: 'Consumables', amount: resources.consumablesTotal },
    { id: 'temp', label: 'Temporary materials', amount: resources.temporaryTotal },
    { id: 'ndt', label: 'NDT', amount: resources.ndtTotal },
  ];
  return {
    supplySubtotal: supply,
    resourcesTotal: works,
    worksSubtotal: r2(boq.worksSubtotal, 0),
    direct, contingency, taxable, tax, total,
    priceBasis,
    worksCheck: {
      groups, disciplines, shopTotal,
      siteTotal: r2(r2(boq.worksSubtotal, 0) - shopTotal, 0),
      strippedTotal: r2(boq.worksSubtotal, 0), resourceTotal: r2(resources.total, 0),
    },
    costPerM3: r2(total / Math.max((geo && geo.working) || 1, 1), 0),
    discipline: boq.discipline.map((row) => ({
      ...row,
      amount: r2(disc[row.id] || 0, 0),
      share: r2((disc[row.id] || 0) / Math.max(direct, 1), 3),
    })),
    rates: {
      ...boq.rates,
      overall: rpt(total),
      overallDirect: rpt(direct),
      mechanical: rpt(mechAllIn),
      mechanicalDirect: rpt(disc.mechanical),
      civil: rpt(disc.civil),
      instrument: rpt(disc.instrument),
      mechAllocated: r2(mechAllIn, 0),
      mechanicalShare: r2(mechShare, 3),
      perM3: r2(total / Math.max((geo && geo.working) || 1, 1), 0),
    },
  };
}

export function computeCore(raw) {
  const inp = raw.fluid && raw.tt && raw.mat ? raw : normalizeInput(raw);
  const fluid = inp.fluid;
  const tt = inp.tt;
  const mat = inp.mat;

  // With diameter, height and H/D all left at zero the design finds the best
  // H/D itself. A manual diameter or height wins, and so does a ratio above 0.
  const auto = !(Number(inp.ratio) > 0) && !(Number(inp.overrideD) > 0) && !(Number(inp.overrideH) > 0);
  // The chosen ratio is passed to the geometry, not written into the input, so
  // the saved tank keeps 0 = automatic and a new volume finds its own optimum.
  const autoRatioVal = auto ? bestRatio(inp, tt, fluid, mat) : 0;
  const geo = computeGeometry(inp, tt, fluid, autoRatioVal);
  const shell = buildShell(geo, inp, mat);
  const bottom = buildBottom(geo, inp, mat, shell);
  const roof = buildRoof(tt, geo, inp, mat, shell);
  const erection = recommendErection(geo, inp);
  // The wind girder design reads the chosen shell thicknesses, so it comes after
  // the shell and before the loads that print it.
  const girder = buildWindGirder(geo, inp, mat, shell, tt);
  const loads = buildLoads(geo, inp, mat, shell, roof, bottom, fluid, girder);
  const anchor = buildAnchor(geo, loads, shell, roof, bottom, inp);
  const civil = buildCivil(geo, inp, shell, roof, bottom, loads, anchor);
  const bund = buildBund(geo, inp);
  const fire = buildFire(geo, inp, tt, roof, fluid);
  const cp = buildCP(geo, inp, tt, bottom, fluid, mat);
  const leak = buildLeak(geo, inp, tt, bottom, fluid);
  const rates = buildRates(inp);
  const seals = buildSeals(geo, inp, tt, roof, fluid, rates);
  // Annex C checks for an external floating roof, C.3 to C.7.
  const floating = buildFloatingChecks({ roof, geo, inp, fluid, seals });
  const venting = buildVenting(geo, tt, inp, fluid);
  const appurts = buildAppurtenances(geo, tt, inp, fluid, venting);
  // Shell opening reinforcement reads the chosen shell courses and the
  // appurtenance register, so it comes after both.
  const openings = buildOpenings(geo, inp, mat, shell, appurts);
  const roofSel = buildRoofSelection(tt, fluid, roof, geo);
  const inspection = buildInspection(geo, inp, tt, roof, civil, fluid, mat, rates);
  const scopeCost = buildScopePrices(geo, inp, tt, bottom, rates, fluid, mat);
  // Build 3: roof and junctions (5.10), Annex F internal pressure (fixed roof
  // only), materials and temperature (5.2, Annex M, Annex S), hydrotest (7.3).
  const roofChecks = buildRoofChecks({ roof, geo, inp, mat, shell, tt, loads });
  const pressure = buildPressure({ roof, geo, inp, mat, shell, bottom, loads, roofChecks });
  const materialChecks = buildMaterialChecks({ geo, inp, mat, shell, roof, bottom, tt, fluid });
  const hydrotest = buildHydrotest({ geo, inp, mat, shell, roof, bottom, tt, pressure });
  const base = { inp, fluid, tt, mat, geo, shell, bottom, roof, erection, loads, girder, anchor, civil, bund, fire, cp, leak, seals, floating, inspection, appurts, openings, venting, roofSel, roofChecks, pressure, materialChecks, hydrotest, rates, scopeCost };
  const quantities = buildQuantities(base);
  const materialAdvice = buildMaterialAdvice(geo, inp, shell, fluid, mat, rates, quantities.paintIntArea);
  const weld = buildWelding(geo, tt, inp, shell, bottom, roof, mat);
  // The picked client coating system scales the two surface-protection rates
  // before the BOQ is built, so the plan page and the price use one system.
  const paintFactor = paintRateFactor(inp, fluid, mat);
  const boqBuilt = buildBoq({ ...base, quantities, weld, rates, paintFactor });
  // The construction programme and the resource build-up are part of the price,
  // so they are computed here, before the package total.
  const schedule = buildSchedule({ ...base, quantities, weld }, inp);
  const resources = buildResources({ ...base, quantities, weld, boq: boqBuilt, schedule });
  const boq = { ...boqBuilt, ...pricePackage(boqBuilt, resources, geo) };
  const recommendations = buildRecommendations({ ...base, quantities, boq, materialAdvice });
  // The package price adds 5% contingency and the VAT rate to the direct lines,
  // so the scope choice moves the price by the same factors.
  const contFactor = 1 + boq.contingency / Math.max(boq.direct, 1);
  scopeCost.packageDelta = r2(scopeCost.delta * contFactor * (1 + boq.taxPct), 0);
  scopeCost.packageTotal = { simplified: r2(scopeCost.simplified.total * contFactor * (1 + boq.taxPct), 0), full: r2(scopeCost.full.total * contFactor * (1 + boq.taxPct), 0) };
  const boughtOut = buildBoughtOut({ ...base, quantities, weld, boq });
  const checks = buildChecks(geo, inp, mat, shell, roof, bottom, loads, anchor, fluid, roofSel, girder, openings, floating, { roofChecks, pressure, materialChecks });

  // Code-permitted material by default: when the chosen grade is not permitted
  // at the required thickness (4.2.2) or at the design metal temperature
  // (M.1.1 / S.1.2), pick the lowest-cost grade that passes all material checks
  // and state the change and the clause in the note. An explicit permitted
  // grade is never changed.
  if (!inp._matAutoTried) {
    const bad = materialChecks.rows.find((r) => r.status === 'fail' && ['4.2.2', 'M.1.1', 'S.1.2'].includes(r.clause));
    if (bad) {
      let best = null;
      for (const m of MATERIALS) {
        if (m.id === mat.id) continue;
        let c = null;
        try { c = computeCore(normalizeInput({ ...inp, materialId: m.id, _matAutoTried: true })); } catch (e) { c = null; }
        if (!c || !c.materialChecks.ok) continue;
        if (!best || c.boq.total < best.boq.total) best = c;
      }
      if (best) {
        const from = mat.name, to = best.mat.name;
        const why = bad.clause === '4.2.2'
          ? `The chosen grade ${from} is not permitted at this thickness: ${bad.provided} exceeds its 4.2.2 limit (${bad.required}). The engine switched the shell to ${to}, the lowest-cost grade that meets 4.2.2 and Table 4.4a at every thickness and at the design metal temperature.`
          : `The chosen grade ${from} is not permitted at the design metal temperature ${inp.designMetalTemp} °C (${bad.clause}). The engine switched the shell to ${to}, the lowest-cost grade that passes the material and temperature checks.`;
        const note = `${why} Recheck the material selection and the package price before order.`;
        const auto = { from, fromId: mat.id, to, toId: best.mat.id, clause: bad.clause, note };
        best.materialChecks.rows.unshift({
          clause: '4.2.2 / Table 4.4a', item: 'Automatic material selection',
          required: 'chosen grade permitted at the required thickness and design metal temperature',
          provided: `${to} selected (was ${from})`, status: 'pass', note,
        });
        best.checks.push({ item: 'Automatic material selection (4.2.2 / Table 4.4a)', required: 'chosen grade permitted at the required thickness', provided: `${to} selected (was ${from})`, ok: true, note });
        best.materialAuto = auto;
        const ma = best.materialAdvice;
        if (ma) { ma.autoSelected = auto; ma.ok = true; ma.overridden = false; ma.current = best.mat.id; ma.currentName = best.mat.name; ma.why = note; }
        if (best.inp) { if (best.inp._matAutoTried) delete best.inp._matAutoTried; best.inp.materialId = mat.id; }
        return best;
      }
    }
  }

  return { ...base, quantities, weld, boq, boughtOut, checks, materialAdvice, recommendations, schedule, resources };
}

export function computeDesign(raw) {
  const core = computeCore(raw);
  const { schedule, resources } = core;
  const layouts = buildLayouts(core);
  const deliverables = [
    { no: 'D-01', title: 'Design basis & calculation report', status: 'Issued' },
    { no: 'D-02', title: 'General arrangement drawings', status: 'Issued' },
    { no: 'D-03', title: 'Shell plate layout', status: 'Issued' },
    { no: 'D-04', title: 'Bottom & annular plate layout', status: 'Issued' },
    { no: 'D-05', title: 'Roof plate layout / floating roof arrangement', status: 'Issued' },
    { no: 'D-06', title: 'Foundation drawing & design', status: 'Issued' },
    { no: 'D-07', title: 'Dyke / bund arrangement', status: 'Issued' },
    { no: 'D-08', title: 'Weld plan & WPS schedule', status: 'Issued' },
    { no: 'D-09', title: 'Inspection & Test Plan', status: 'Issued' },
    { no: 'D-10', title: 'QC / testing plan', status: 'Issued' },
    { no: 'D-11', title: 'Construction methodology', status: 'Issued' },
    { no: 'D-12', title: 'Project schedule', status: 'Issued' },
    { no: 'D-13', title: 'Bill of Quantities', status: 'Issued' },
    { no: 'D-14', title: 'Optimised BOQ & comparison', status: 'Issued' },
    { no: 'D-15', title: 'Fire & foam design', status: 'Issued' },
    { no: 'D-16', title: 'Cathodic protection design', status: 'Issued' },
    { no: 'D-17', title: 'Leak detection scheme', status: 'Issued' },
    { no: 'D-18', title: '3D model views', status: 'Issued' },
    { no: 'D-19', title: 'O&M / as-built dossier outline', status: 'Issued' },
  ].map((x) => ({ ...x, status: core.shell.release.held ? 'Not for construction' : x.status }));
  const docs = buildDocs({ ...core, schedule, layouts, deliverables });
  const proposal = buildProposal({ ...core, schedule, layouts, deliverables });
  // The painting plan reads the priced BOQ lines I-01 / I-02, so it comes after
  // the package price and cannot quote a different coating cost.
  const paintPlan = buildPaintPlan({ ...core, resources });
  const insulationPlan = buildInsulationPlan({ ...core });
  return { ...core, schedule, resources, layouts, docs, deliverables, proposal, paintPlan, insulationPlan };
}

export function optimizeDesign(raw) {
  const base = raw && raw.fluid && raw.tt ? raw : normalizeInput(raw);
  const baseline = computeCore(base);
  const ratios = [0.28, 0.32, 0.36, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8];
  const widths = [1800, 2000, 2438, 2500, 3000];
  const rows = [];
  for (const ratio of ratios) {
    for (const plateWidth of widths) {
      const trial = {
        ...base, ratio, plateWidth, overrideD: 0, overrideH: 0, overrideLevel: 0, courseOverride: false,
        caManual: base.caManual, gManual: base.gManual, freeboardManual: base.freeboardManual,
      };
      try {
        const c = computeCore(normalizeInput(trial));
        const capOK = c.geo.working >= base.volume * 0.97;
        const geomOK = c.geo.D <= 90 && c.geo.H <= 30 && c.shell.maxT <= 60;
        rows.push({
          ratio, plateWidth, D: c.geo.D, H: c.geo.H, nCourses: c.geo.nCourses,
          capacity: r2(c.geo.capacity, 0), working: r2(c.geo.working, 0),
          steel: c.quantities.totalSteel, maxT: c.shell.maxT,
          weld: c.weld.totalLength, concrete: r2(c.civil.ringVolume, 1),
          cost: c.boq.total, costPerM3: c.boq.costPerM3,
          valid: capOK && geomOK, core: c,
        });
      } catch (e) {
        // skip invalid configuration
      }
    }
  }
  const valid = rows.filter((r) => r.valid).sort((a, b) => a.cost - b.cost);
  const best = valid[0] || rows[0];
  const current = {
    ratio: baseline.geo.ratioActual, plateWidth: base.plateWidth, D: baseline.geo.D, H: baseline.geo.H,
    nCourses: baseline.geo.nCourses, capacity: baseline.geo.capacity, working: baseline.geo.working,
    steel: baseline.quantities.totalSteel, maxT: baseline.shell.maxT, weld: baseline.weld.totalLength,
    concrete: baseline.civil.ringVolume, cost: baseline.boq.total, costPerM3: baseline.boq.costPerM3, valid: true,
  };
  const savings = current.cost - (best ? best.cost : current.cost);
  return {
    best, valid: valid.slice(0, 8), all: rows.sort((a, b) => a.cost - b.cost).slice(0, 24),
    current,
    savings: r2(savings, 0),
    savingsPct: best && current.cost ? r2((savings / Math.max(current.cost, 1)) * 100, 1) : 0,
    baselineTotal: baseline.boq.total,
    bestTotal: best ? best.cost : baseline.boq.total,
    currency: base.currency,
  };
}

export function serializeInput(inp) {
  const out = {};
  for (const k of SCALAR_KEYS) if (inp[k] !== undefined) out[k] = inp[k];
  out.rates = inp.rates || {};
  out.clientScope = { ...(inp.clientScope || {}) };
  return out;
}

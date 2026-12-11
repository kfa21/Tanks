// Orchestration: normalise input, run the design, optimise the BOQ.
import { findFluid } from '../data/fluids.js';
import {
  findTankType, findMaterial, CLIENT_SCOPE, SEAL_PRIMARY, SEAL_SECONDARY,
} from '../data/standards.js';
import {
  computeGeometry, buildShell, buildBottom, buildRoof, buildLoads, buildAnchor, buildChecks,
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
import { CITY_IDS } from '../data/cities.js';

export const SCALAR_KEYS = [
  'projectName', 'client', 'location', 'country', 'docNo', 'rev', 'tankTag', 'fluidId', 'tankType', 'volume',
  'ratio', 'overrideD', 'overrideH', 'overrideLevel', 'plateWidth', 'plateLength', 'materialId',
  'ca', 'caManual', 'G', 'gManual', 'freeboard', 'freeboardManual', 'ratioManual', 'roofSlope', 'windSpeed', 'ss', 's1',
  'siteClass', 'importance', 'soil', 'soilBearing', 'bottomSlope', 'bundHeight', 'foamType',
  'cpCurrentDensity', 'cpScheme', 'leakSystem', 'leakScheme', 'insulate', 'currency', 'fx', 'rateFactor', 'taxPct', 'rtPct', 'startDate',
  'propSupplyShare', 'propAppurtShare', 'propEngShare', 'propMobShare', 'propUplift',
  'propFabKsa', 'propFabUae', 'propFabInd',
  'propDuty', 'propAssembly', 'propThreshold', 'propScaleCap',
  'courseOverride', 'courseCount', 'courseWidths', 'courseThk',
  'annularPlate', 'tBottomManual', 'tBottom', 'tAnnManual', 'tAnn', 'tRoofManual', 'tRoof',
  'erectionMethod', 'fabCity', 'siteCity', 'transportMode', 'payRetention', 'autoSet', 'mix',
  'sealPrimary', 'sealSecondary',
];

export function defaultInput() {
  return {
    projectName: 'Tank Farm Package', client: '', location: 'Sitra', country: 'BH', docNo: 'TF-DES-001', rev: '0', tankTag: 'TK-001',
    fluidId: 'diesel', tankType: 'fixed-cone', volume: 5000, ratio: 0.5, overrideD: 0, overrideH: 0,
    overrideLevel: 0, plateWidth: 2000, plateLength: 6000, materialId: 'A283-C',
    ca: 2, caManual: false, G: 0.84, gManual: false, freeboard: 0.3, freeboardManual: false, ratioManual: false,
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
    mix: false, sealPrimary: 'auto', sealSecondary: 'auto',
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
  inp.ratio = Math.min(1.2, Math.max(0.2, n(inp.ratio, tt.ratio)));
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
  inp.fluidId = fluid.id;
  inp.tankType = tt.id;
  inp.materialId = mat.id;
  inp.ss = inp.ss;
  return { ...inp, fluid, tt, mat };
}

export function computeCore(raw) {
  const inp = raw.fluid && raw.tt && raw.mat ? raw : normalizeInput(raw);
  const fluid = inp.fluid;
  const tt = inp.tt;
  const mat = inp.mat;

  const geo = computeGeometry(inp, tt, fluid);
  const shell = buildShell(geo, inp, mat);
  const bottom = buildBottom(geo, inp, mat, shell);
  const roof = buildRoof(tt, geo, inp, mat, shell);
  const erection = recommendErection(geo, inp);
  const loads = buildLoads(geo, inp, mat, shell, roof, bottom, fluid);
  const anchor = buildAnchor(geo, loads, shell, roof, bottom, inp);
  const civil = buildCivil(geo, inp, shell, roof, bottom, loads, anchor);
  const bund = buildBund(geo, inp);
  const fire = buildFire(geo, inp, tt, roof, fluid);
  const cp = buildCP(geo, inp, tt, bottom, fluid, mat);
  const leak = buildLeak(geo, inp, tt, bottom, fluid);
  const rates = buildRates(inp);
  const seals = buildSeals(geo, inp, tt, roof, fluid, rates);
  const venting = buildVenting(geo, tt, inp, fluid);
  const appurts = buildAppurtenances(geo, tt, inp, fluid, venting);
  const roofSel = buildRoofSelection(tt, fluid, roof, geo);
  const inspection = buildInspection(geo, inp, tt, roof, civil, fluid, mat, rates);
  const scopeCost = buildScopePrices(geo, inp, tt, bottom, rates, fluid, mat);
  const base = { inp, fluid, tt, mat, geo, shell, bottom, roof, erection, loads, anchor, civil, bund, fire, cp, leak, seals, inspection, appurts, venting, roofSel, rates, scopeCost };
  const quantities = buildQuantities(base);
  const materialAdvice = buildMaterialAdvice(geo, inp, shell, fluid, mat, rates, quantities.paintIntArea);
  const weld = buildWelding(geo, tt, inp, shell, bottom, roof, mat);
  const boq = buildBoq({ ...base, quantities, weld, rates });
  const recommendations = buildRecommendations({ ...base, quantities, boq, materialAdvice });
  // The package price adds 5% contingency and the VAT rate to the direct lines,
  // so the scope choice moves the price by the same factors.
  const contFactor = 1 + boq.contingency / Math.max(boq.subtotal, 1);
  scopeCost.packageDelta = r2(scopeCost.delta * contFactor * (1 + boq.taxPct), 0);
  scopeCost.packageTotal = { simplified: r2(scopeCost.simplified.total * contFactor * (1 + boq.taxPct), 0), full: r2(scopeCost.full.total * contFactor * (1 + boq.taxPct), 0) };
  const boughtOut = buildBoughtOut({ ...base, quantities, weld, boq });
  const checks = buildChecks(geo, inp, mat, shell, roof, bottom, loads, anchor, fluid, roofSel);

  return { ...base, quantities, weld, boq, boughtOut, checks, materialAdvice, recommendations };
}

export function computeDesign(raw) {
  const core = computeCore(raw);
  const schedule = buildSchedule(core, core.inp);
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
  ];
  const docs = buildDocs({ ...core, schedule, layouts, deliverables });
  const proposal = buildProposal({ ...core, schedule, layouts, deliverables });
  return { ...core, schedule, layouts, docs, deliverables, proposal };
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

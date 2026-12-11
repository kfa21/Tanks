// Ancillary systems: civil foundation, dyke/bund, foam & firefighting, cathodic
// protection, leak detection, rim seals. All quantities feed the BOQ.
import { SOILS, RATES, buildCoating, SEAL_PRIMARY, SEAL_SECONDARY } from '../data/standards.js';
import { r2 } from './core.js';

export function buildCivil(geo, inp, shell, roof, bottom, loads, anchor) {
  const D = geo.D;
  const soil = SOILS.find((s) => s.id === (inp.soil || 'medium')) || SOILS[1];
  const bearing = Number(inp.soilBearing) || soil.bearing;
  const ringW = Math.max(0.45, Math.min(1.0, 0.035 * D + 0.25));       // ringwall width
  const ringH = Math.max(0.6, Math.min(1.2, 0.5 + D * 0.008));         // ringwall depth below top
  const topAboveGrade = 0.15;
  const meanDia = D + ringW;
  const ringVolume = Math.PI * meanDia * ringW * ringH;
  const pccThk = 0.1;
  const pccArea = Math.PI * meanDia * ringW;
  const pccVolume = pccArea * pccThk;
  const sandThk = 0.1;
  const sandVolume = (Math.PI * (D - 2 * 0.6) ** 2) / 4 * sandThk;
  const bitumenThk = 0.075;
  const bitumenVolume = (Math.PI * (D - 2 * 0.6) ** 2) / 4 * bitumenThk;
  const excDepth = ringH + pccThk + 0.25;
  const excArea = (Math.PI * (D + 2 * ringW + 2.5) ** 2) / 4;
  const excavation = excArea * excDepth;
  const backfill = Math.max(0, excavation - ringVolume - pccVolume - sandVolume - bitumenVolume);

  const concKN = ringVolume * 24;                            // kN
  const foundationArea = Math.PI * meanDia * ringW;           // ringwall bearing area
  const contentKN = Number(inp.G) * geo.working * 9.81;
  // The ringwall carries shell + roof + its own weight; product is carried by the
  // bottom plate onto the prepared subgrade inside the ring.
  const ringLoad = loads.shellKN + loads.roofKN + concKN;
  const ringPressure = ringLoad / Math.max(foundationArea, 0.1);
  const soilArea = geo.area;
  const soilPressure = (contentKN + loads.bottomKN) / Math.max(soilArea, 0.1);
  const pressure = Math.max(ringPressure, soilPressure);
  const util = pressure / bearing;
  const tankLoad = loads.deadKN + contentKN;

  // ring wall reinforcement
  const rebarKg = ringVolume * 105;
  const formArea = 2 * Math.PI * meanDia * ringH + 2 * Math.PI * (meanDia + ringW) * ringH;

  // settlement monitoring
  const settlementPoints = D <= 20 ? 8 : D <= 40 ? 12 : 16;
  // Indicative ground improvement only when the soil is marginal. One 600 mm
  // bored pile, 15 m deep, is taken to carry 600 kN; the count is a screening
  // figure for the BOQ, not a pile design.
  const pileCapacity = 600;                                   // kN per pile
  const piles = bearing < 100 ? Math.ceil(tankLoad / pileCapacity) : 0;

  const items = {
    ringW: r2(ringW, 2), ringH: r2(ringH, 2), topAboveGrade,
    ringVolume: r2(ringVolume, 2), pccVolume: r2(pccVolume, 2),
    sandVolume: r2(sandVolume, 2), bitumenVolume: r2(bitumenVolume, 2),
    excavation: r2(excavation, 1), backfill: r2(backfill, 1),
    rebarKg: r2(rebarKg, 0), formArea: r2(formArea, 1),
    concreteM3: r2(ringVolume + pccVolume, 2),
    tankLoad: r2(tankLoad, 0), pressure: r2(pressure, 1), ringPressure: r2(ringPressure, 1),
    soilPressure: r2(soilPressure, 1), bearing: r2(bearing, 1), util: r2(util, 2),
    soil: soil.name, settlementPoints, piles,
    anchorBolts: anchor.n, boltDia: anchor.dia, boltWeight: anchor.weight,
    details: [
      `Ringwall width ${r2(ringW * 1000, 0)} mm, depth ${r2(ringH * 1000, 0)} mm (${topAboveGrade * 1000} mm above finished grade).`,
      `M30 concrete, ${r2(rebarKg, 0)} kg TMT Fe500 reinforcement, ${r2(formArea, 0)} m2 formwork.`,
      `${r2(sandThk * 1000, 0)} mm compacted sand cushion, ${r2(bitumenThk * 1000, 0)} mm hot bituminous sand layer under bottom plates.`,
      `Bottom slope ${bottom.slopePct}% to centre sump; ${settlementPoints} settlement monitoring points on the ringwall.`,
      piles ? `Ground improvement / ${piles} piles of 600 mm dia x 15 m at 600 kN working load indicated: allowable bearing ${bearing} kPa is marginal.` : `Allowable bearing ${bearing} kPa, utilisation ${r2(util * 100, 0)}%.`,
    ],
  };
  return items;
}

export function buildBund(geo, inp) {
  const D = geo.D;
  const capacity = geo.working * 1.1;                 // 110% of largest tank (NFPA 30 / OISD-118)
  const wallH = Math.min(1.8, Math.max(1.0, Number(inp.bundHeight) || 1.2));
  const tankFootprint = (Math.PI * D * D) / 4;
  const clearance = Math.max(2, D * 0.12);
  const netAreaNeeded = capacity / wallH;
  const innerArea = netAreaNeeded + tankFootprint;
  const side = Math.sqrt(innerArea);
  const dikeLength = 4 * side;
  const wallThk = 0.25;
  const wallVolume = dikeLength * wallH * wallThk;
  const liningArea = innerArea + dikeLength * wallH;
  const slope = 0.01;
  return {
    capacity: r2(capacity, 0), wallH: r2(wallH, 2), wallThk,
    innerArea: r2(innerArea, 1), side: r2(side, 1), dikeLength: r2(dikeLength, 1),
    wallVolume: r2(wallVolume, 2), liningArea: r2(liningArea, 1),
    freeboard: r2(wallH - capacity / innerArea, 2), slopePct: 1,
    sumpVolume: r2(capacity * 0.01, 1), clearance: r2(clearance, 1),
    notes: [
      `Bund capacity ${r2(capacity, 0)} m3 = 110% of the largest tank working capacity.`,
      `Wall height ${wallH} m (max 1.8 m per NFPA 30), RCC wall ${wallThk * 1000} mm thick with movement joints at 6 m.`,
      'Impervious lining 1.5 mm HDPE / 2 mm FRP with 1% fall to a trapped drainage sump and normally-closed valve.',
      'Bund clear of tank shell by at least 2 m; access ramp and escape stair provided at two opposite corners.',
    ],
  };
}

export function buildFire(geo, inp, tt, roof, fluid) {
  const D = geo.D;
  const floating = !tt.fixed || roof.type.startsWith('internal-floating');
  // Both single-deck and double-deck external floating roofs are protected on
  // the rim seal, not over the whole deck.
  const isEfr = !tt.fixed && String(tt.roofShape || '').startsWith('efr');
  const area = (Math.PI * D * D) / 4;
  const shellArea = Math.PI * D * geo.H;
  // Non-flammable products (water, acids, caustic, food oils) take no foam.
  // The ring main and hydrants stay for site fire water.
  const needsFoam = !(fluid && fluid.foam === false);
  let foamSolution = 0;     // L/min
  let foamBasis = '';
  let sealArea = 0;
  let pourers = 0;
  let monitors = 0;
  let foamDuration = 20;    // minutes

  if (!needsFoam) {
    foamBasis = 'No foam system for this product. Hydrants and ring main kept for site fire water.';
  } else if (isEfr) {
    const damWidth = 0.6;
    sealArea = Math.PI * D * damWidth;
    foamSolution = sealArea * 12.2;
    foamBasis = `Rim seal protection: ${r2(sealArea, 1)} m2 x 12.2 L/min/m2 (NFPA 11 rim seal application)`;
    pourers = Math.max(2, Math.ceil((Math.PI * D) / 30));
    monitors = Math.max(2, Math.ceil(D / 25));
    foamDuration = 20;
  } else if (floating) {
    // IFR protected by fixed deluge/foam over the deck rim and by the fixed roof system
    sealArea = Math.PI * D * 0.5;
    foamSolution = area * 4.1;
    foamBasis = `Top surface application over IFR deck: ${r2(area, 0)} m2 x 4.1 L/min/m2`;
    pourers = 2;
    monitors = Math.max(2, Math.ceil(D / 25));
  } else {
    foamSolution = area * 4.1;
    foamBasis = `Sub-surface foam application: ${r2(area, 0)} m2 x 4.1 L/min/m2 (fixed roof hydrocarbon)`;
    pourers = area > 500 ? 2 : 1;
    monitors = Math.max(1, Math.ceil(D / 30));
  }

  const concPct = fluid && fluid.polar ? 6 : String(inp.foamType || 'AFFF 3%').includes('3') ? 3 : 6;
  // A water-miscible product needs alcohol-resistant foam whatever the sidebar
  // says: plain AFFF breaks down on ethanol, methanol, glycol and FAME.
  const polar = !!(fluid && fluid.polar);
  const foamName = polar ? 'AR-AFFF' : 'AFFF';
  const foamConcentrate = foamSolution * concPct / 100;
  const foamStock = foamConcentrate * foamDuration;                 // litres for one operation
  const monitorFlow = 1200;                                          // L/min per monitor
  const coolingArea = shellArea * (isEfr ? 1.0 : 1.0);
  const coolingRate = 1.0;                                           // L/min/m2 exposed shell
  // A hot product (100 C and above) keeps shell cooling even when it takes no
  // foam: cooling protects the shell, foam smothers the surface.
  const hotProduct = (Number(fluid && fluid.tempC) || 30) >= 100;
  const coolingNeeded = needsFoam || hotProduct;
  const coolingWater = coolingNeeded ? coolingArea * coolingRate : 0;
  const waterDemand = foamSolution + coolingWater;
  const monitorCount = Math.max(monitors, Math.ceil(waterDemand / monitorFlow));
  const hydrants = Math.max(2, Math.ceil((Math.PI * D * 1.5) / 30));
  const waterStorage = (waterDemand * 60) / 1000;                    // m3 for 60 min
  const pipeLength = Math.PI * (D / 2 + 8) * 2;
  return {
    area: r2(area, 0), foamSolution: r2(foamSolution, 0), foamBasis, foamPct: concPct,
    foamName, polar,
    foamConcentrate: r2(foamConcentrate, 1), foamStock: r2(foamStock, 0), foamDuration,
    pourers, monitors: monitorCount, coolingWater: r2(coolingWater, 0),
    waterDemand: r2(waterDemand, 0), hydrants, waterStorage: r2(waterStorage, 0),
    pipeLength: r2(pipeLength, 0), sealArea: r2(sealArea, 1), needsFoam,
    monitorFlow, delugeNozzles: coolingNeeded ? Math.max(4, Math.ceil(shellArea / 25)) : 0,
    notes: needsFoam
      ? [
        foamBasis,
        `${monitorCount} foam/water monitor(s) at 1200 L/min each, ${hydrants} hydrants on a ${r2(pipeLength, 0)} m ring main.`,
        `Foam concentrate stock ${r2(foamStock, 0)} L of ${concPct}% ${foamName} for ${foamDuration} min operation; ${pourers} foam pourer(s)/chamber(s).${polar ? ' Alcohol-resistant foam is required for this water-miscible product.' : ''}`,
        `Fire water demand ${r2(waterDemand, 0)} L/min, storage ${r2(waterStorage, 0)} m3 for 60 min, 2 x 100% pumps.`,
        'Independent high-high level switch with API 2350 overfill protection; foam system interlocked with tank gauging.',
      ]
      : [
        foamBasis,
        hotProduct
          ? `${hydrants} hydrants on a ${r2(pipeLength, 0)} m ring main, with ${r2(coolingWater, 0)} L/min of shell cooling through ${Math.max(4, Math.ceil(shellArea / 25))} deluge nozzles. No foam: the product takes none.`
          : `${hydrants} hydrants on a ${r2(pipeLength, 0)} m ring main. No foam monitors, no deluge ring and no dedicated fire water storage.`,
        hotProduct
          ? 'Shell cooling keeps the plate temperature down and protects the structure; steam smothering covers the surface.'
          : 'Fire water comes from the site main; confirm the available pressure and flow with the site fire protection engineer.',
      ],
  };
}

export function buildCP(geo, inp, tt, bottom, fluid, mat) {
  const D = geo.D;
  const productArea = (Math.PI * D * D) / 4;
  const externalArea = productArea + Math.PI * D * 0.6;
  const coating = buildCoating(mat, fluid);
  // Internal CP protects bare or coated steel in an electrolyte. It does
  // nothing in a dry hydrocarbon, and a stainless wetted surface needs none.
  // Water service is the case where internal anodes are used: 15 mA/m2 on bare
  // steel, 5 mA/m2 on a coated bottom (coating breakdown allowance).
  const waterService = !!fluid && fluid.group === 'Water';
  const coated = coating.internal !== 'none' && coating.internal !== 'heat';
  const internalCP = waterService && !coating.stainless;
  const internalCD = !internalCP ? 0 : coated ? 5 : 15;        // mA/m2
  const externalCD = 10;                                      // mA/m2 in soil
  const iInt = (productArea * internalCD) / 1000;             // A
  const iExt = (externalArea * externalCD) / 1000;
  const anodeOutput = 2.0;                                    // A per MMO anode
  const safety = 1.25;
  const internalAnodes = iInt > 0 ? Math.ceil((iInt * safety) / anodeOutput) : 0;
  const externalAnodes = Math.ceil((iExt * safety) / anodeOutput);
  const rectifierA = r2(Math.max(iInt, iExt) * safety, 1);
  const groundbedR = r2(3.5 / Math.max(Math.max(internalAnodes, externalAnodes), 1), 2);
  const rectifierV = r2(2 + 8 + rectifierA * groundbedR, 0);
  const anodeLife = 20;
  const full = String(inp.cpScheme || 'simplified') === 'full';
  // Simplified: one test box per quadrant, never more than four, and one shared
  // reference electrode. Full: a test station with its own permanent reference
  // every 15 m of circumference, so the whole shell and bottom can be surveyed
  // without moving an electrode.
  const testPoints = full
    ? Math.max(4, Math.ceil((Math.PI * D) / 15))
    : Math.min(4, Math.max(2, Math.ceil((Math.PI * D) / 60)));
  const referenceElectrodes = full ? testPoints : 1;
  const coatedExternal = true;
  return {
    productArea: r2(productArea, 0), externalArea: r2(externalArea, 0),
    internalCD, externalCD, iInt: r2(iInt, 2), iExt: r2(iExt, 2), internalCP, waterService,
    internalAnodes, externalAnodes, anodeOutput, rectifierA, rectifierV, groundbedR,
    anodeLife, testPoints, coatedExternal, scheme: full ? 'full' : 'simplified',
    schemeName: full ? 'Full survey scheme' : 'Simplified scheme',
    referenceElectrodes,
    access: full
      ? `One CP panel at grade beside the stairway, ${testPoints} test stations on the ringwall with permanent reference electrodes, a groundbed junction box with a shunt, and an anode junction box at the shell manhole. Every test is done from grade.`
      : 'One CP panel at grade beside the stairway, one test box per quadrant on the ringwall, and one anode junction box at the shell manhole. All checks are done from grade.',
    maintenance: full
      ? [
        { system: 'CP', item: 'Rectifier output (V, A) and alarm', interval: 'Monthly', access: 'CP panel at grade, by the stairway' },
        { system: 'CP', item: 'Structure-to-soil potential at every test station', interval: 'Quarterly', access: 'All test stations on the ringwall, from grade' },
        { system: 'CP', item: 'Groundbed resistance, shunt reading and current split', interval: '6 months', access: 'Groundbed junction box at the bund' },
        { system: 'CP', item: 'Cable, bond and earthing shunt continuity', interval: 'Annual', access: 'All test stations, no tank entry' },
        { system: 'CP', item: 'Full potential survey, close-interval, and current review', interval: '5 years', access: 'All test stations, no tank entry' },
      ]
      : [
        { system: 'CP', item: 'Rectifier output (V, A) and alarm', interval: 'Monthly', access: 'CP panel at grade, by the stairway' },
        { system: 'CP', item: 'Structure-to-soil potential', interval: '6 months', access: 'Test boxes on the ringwall, one per quadrant' },
        { system: 'CP', item: 'Anode continuity and current split', interval: 'Annual', access: 'Junction box at the shell manhole' },
        { system: 'CP', item: 'Full potential survey and current review', interval: '5 years', access: 'All test boxes, no tank entry' },
      ],
    notes: [
      internalCP
        ? `One circuit only: a ${rectifierA} A / ${rectifierV} V transformer-rectifier feeds ${internalAnodes} internal and ${externalAnodes} external anodes (${r2(iInt, 2)} A internal, ${r2(iExt, 2)} A external).`
        : `External protection only: a ${rectifierA} A / ${rectifierV} V transformer-rectifier feeds ${externalAnodes} anodes on the soil side of the bottom (${r2(iExt, 2)} A). No internal anodes: ${coating.stainless ? 'the wetted surface is stainless steel' : waterService ? 'the product needs none' : 'the product is not an electrolyte'}.`,
      full
        ? `${testPoints} test stations at grade, each with its own permanent Cu/CuSO4 reference electrode, plus a groundbed junction box and shunt. The full potential survey covers the whole circumference without moving an electrode.`
        : `${testPoints} test boxes at grade (one per quadrant) and one permanent Cu/CuSO4 reference electrode. The 100 mV polarisation criterion is read from the panel.`,
      full
        ? 'The full scheme costs more and adds survey work; it gives a complete record of shell and bottom potential for a warranty or a corrosive site.'
        : 'The simplified scheme keeps the maintenance round short and needs no moving electrode during the quarterly checks.',
      `Anode design life ${anodeLife} years. No underwater or confined-space work is needed to check the system.`,
    ],
  };
}

export function buildLeak(geo, inp, tt, bottom, fluid) {
  const D = geo.D;
  const mode = inp.leakSystem || 'double-bottom';
  const interstitialArea = (Math.PI * D * D) / 4;
  const full = String(inp.leakScheme || 'simplified') === 'full';
  // Leak detection and API 2350 overfill protection are for flammable and
  // combustible liquids. Water, acids and caustic take only level gauging.
  const flammable = !fluid || (fluid.flashC !== null && fluid.flashC !== undefined);
  if (!flammable) {
    return {
      mode, interstitialArea: r2(interstitialArea, 0), sensors: 0, wells: 0, wellDepth: 6, sumps: 0,
      scheme: full ? 'full' : 'simplified', schemeName: 'Not required',
      atg: 1, overfillSwitch: 0, flammable,
      sensitivity: 'Not required: the product is not flammable',
      access: 'One gauge head on the roof. No sump, monitoring well or overfill switch: the product is not flammable.',
      maintenance: [{ system: 'Leak', item: 'ATG reading against manual gauge', interval: 'Monthly', access: 'Gauge head at the roof or stairway' }],
      notes: [
        `${fluid ? fluid.name : 'The product'} is not a flammable or combustible liquid: no interstitial sensors, monitoring wells or API 2350 overfill switch.`,
        'The ATG stays for level control and stock records.',
      ],
    };
  }
  // Simplified: one sump, two wells at 180° and sensors at 25 m spacing.
  // Full: two sumps, four wells at 90° and sensors at 10 m spacing, so a leak
  // shows up in the nearest quadrant without a walk round the whole tank.
  const sensors = mode === 'double-bottom'
    ? (full ? Math.max(4, Math.ceil(D / 10)) : Math.max(2, Math.ceil(D / 25)))
    : (full ? 2 : 1);
  const wells = full ? 4 : 2;
  const sumps = full ? 2 : 1;
  const wellDepth = 6;
  const wellLayout = full ? '90°' : '180°';
  return {
    mode, interstitialArea: r2(interstitialArea, 0), sensors, wells, wellDepth, sumps,
    scheme: full ? 'full' : 'simplified',
    schemeName: full ? 'Full coverage scheme' : 'Simplified scheme',
    atg: 1, overfillSwitch: 1, flammable,
    sensitivity: mode === 'double-bottom' ? '0.4 L/h detectable (interstitial monitoring)' : '1.0 L/h inventory reconciliation',
    access: full
      ? `Two collection sumps at opposite shell manholes, four monitoring wells at 90° with locking caps at grade, and one gauge head on the roof. Routine checks need no tank entry.`
      : 'One collection sump at the shell manhole, two monitoring wells at 180° with locking caps at grade, and one gauge head on the roof. Routine checks need no tank entry.',
    maintenance: full
      ? [
        { system: 'Leak', item: 'ATG reading against manual gauge', interval: 'Monthly', access: 'Gauge head at the roof or stairway' },
        { system: 'Leak', item: 'High-high switch trip test', interval: '6 months', access: 'Switch at the gauge hatch' },
        { system: 'Leak', item: 'Interstitial sensor test in both sumps', interval: '3 months', access: 'Two sumps at opposite manholes' },
        { system: 'Leak', item: 'Monitoring well sample and water level', interval: 'Quarterly', access: 'Four wells at 90°, caps at grade' },
        { system: 'Leak', item: 'Well purge and bailer check', interval: 'Annual', access: 'Four wells at 90°, caps at grade' },
        { system: 'Leak', item: 'Inventory reconciliation and precision test', interval: 'Monthly / annual', access: 'Control room records' },
      ]
      : [
        { system: 'Leak', item: 'ATG reading against manual gauge', interval: 'Monthly', access: 'Gauge head at the roof or stairway' },
        { system: 'Leak', item: 'High-high switch trip test', interval: '6 months', access: 'Switch at the gauge hatch' },
        { system: 'Leak', item: 'Interstitial sump sensor test', interval: '3 months', access: 'One sump at the shell manhole' },
        { system: 'Leak', item: 'Monitoring well sample', interval: '6 months', access: 'Two wells at 180°, caps at grade' },
        { system: 'Leak', item: 'Inventory reconciliation and precision test', interval: 'Monthly / annual', access: 'Control room records' },
      ],
    notes: [
      mode === 'double-bottom'
        ? `${full ? 'Full coverage' : 'Simplified'} method: interstitial monitoring of the ${r2(interstitialArea, 0)} m2 double bottom, with ${sensors} sensors in ${sumps} collection sump${sumps > 1 ? 's' : ''}.`
        : `${full ? 'Full coverage' : 'Simplified'} method: inventory reconciliation plus sump monitoring. No sensors inside the tank.`,
      full
        ? `${wells} monitoring wells at ${wellLayout}, ${wellDepth} m deep, with bentonite seal and locking caps at grade. Each quadrant has its own well, so a sample pinpoints the leaking quadrant.`
        : `${wells} monitoring wells at ${wellLayout}, ${wellDepth} m deep, with bentonite seal and locking caps at grade.`,
      'ATG gauge, one independent high-high switch (API 2350) and a water interface probe share the same gauge hatch.',
      full
        ? 'The full scheme adds two sumps, two wells and more sensors; the monthly round is longer, but a leak is located faster and the well record is denser.'
        : 'Monthly reconciliation and one annual precision test; no routine work inside the tank.',
    ],
  };
}

// Price both CP and leak scopes so the choice shows its impact on the tab.
// Only the BOQ lines that change with the scope are priced: CP test stations,
// leak sensors and monitoring wells. Anodes, rectifier, ATG and the high-high
// switch are the same in both scopes. The extra sump and the groundbed
// junction box have no separate BOQ line.
export function buildScopePrices(geo, inp, tt, bottom, rates, fluid, mat) {
  const price = (cpScheme, leakScheme) => {
    const cp = buildCP(geo, { ...inp, cpScheme }, tt, bottom, fluid, mat);
    const leak = buildLeak(geo, { ...inp, leakScheme }, tt, bottom, fluid);
    const stations = cp.testPoints + (cp.scheme === 'full' ? 0 : cp.referenceElectrodes);
    const cpCost = stations * rates.cpTestPoint;
    const leakCost = leak.sensors * rates.leakSensor + leak.wells * rates.monitoringWell;
    return {
      stations, testPoints: cp.testPoints, referenceElectrodes: cp.referenceElectrodes,
      sensors: leak.sensors, wells: leak.wells, sumps: leak.sumps,
      cpCost: r2(cpCost, 0), leakCost: r2(leakCost, 0), total: r2(cpCost + leakCost, 0),
    };
  };
  const simplified = price('simplified', 'simplified');
  const full = price('full', 'full');
  return {
    simplified, full,
    delta: r2(full.total - simplified.total, 0),
    deltaPct: simplified.total > 0 ? r2(((full.total - simplified.total) / simplified.total) * 100, 1) : 0,
    rates: { cpTestPoint: rates.cpTestPoint, leakSensor: rates.leakSensor, monitoringWell: rates.monitoringWell },
  };
}

// Rim seals. The roof fixes the family (external, steel internal, aluminium
// internal) and the product fixes how tight the seal must be. Every type in the
// catalogue is offered with its own rate, and the engineer can override either
// stage. The BOQ, the Roof tab, the Systems tab and the proposal read this one
// object, so the seal named on the page is the seal that is priced.
export function buildSeals(geo, inp, tt, roof, fluid, rates = {}) {
  const circumference = Math.PI * geo.D;
  const length = r2(circumference, 1);
  const floating = !tt.fixed || String(roof.type || '').startsWith('internal-floating');
  if (!floating) {
    return {
      required: false, primary: 0, secondary: 0, circumference: length, material: '-', gap: 0,
      primaryCode: null, secondaryCode: null, primaryName: '-', secondaryName: '-',
      primaryType: '-', secondaryType: '-', primaryRate: 0, secondaryRate: 0,
      costs: { primary: 0, secondary: 0, total: 0 },
      recommendation: { primaryCode: null, secondaryCode: null, text: 'Fixed roof tank: no rim seal required.' },
      overridden: false, options: { primary: [], secondary: [] },
      notes: ['Fixed roof tank: no rim seal required.'],
    };
  }
  const family = /^efr/.test(String(tt.roofShape || '')) ? 'efr' : tt.roofShape === 'alu' ? 'ifr-alu' : 'ifr-steel';
  const vp = Number(fluid && fluid.vpKPa) || 0;
  const volatile = vp >= 8;
  // A liquid-mounted shoe is the proven primary seal on an open external roof.
  // A steel internal deck takes a mechanical shoe, and an aluminium deck takes
  // the light full-contact wiper that the deck can carry.
  const recommendedPrimary = family === 'efr' ? 'shoe-liquid' : family === 'ifr-alu' ? 'full-contact' : 'shoe-mech';
  // A secondary seal is good practice on every floating roof and mandatory for
  // a volatile product, so it is recommended unless the engineer removes it.
  const recommendedSecondary = 'rim-wiper';
  const chosenPrimary = SEAL_PRIMARY.find((s) => s.id === inp.sealPrimary) || SEAL_PRIMARY.find((s) => s.id === recommendedPrimary);
  const chosenSecondary = SEAL_SECONDARY.find((s) => s.id === inp.sealSecondary) || SEAL_SECONDARY.find((s) => s.id === recommendedSecondary);

  const optionRows = (list, recommendedId, selectedId) => list.map((s) => {
    const fits = s.roofs.includes(family);
    const rate = s.rateKey ? r2(Number(rates[s.rateKey]) || 0, 0) : 0;
    return {
      id: s.id, name: s.name, material: s.material, rate, cost: r2(length * rate, 0),
      fits,
      status: s.id === recommendedId ? 'Recommended' : s.id === selectedId ? 'Selected' : fits ? 'Acceptable' : 'Not suitable',
      reason: s.id === recommendedId
        ? s.note
        : fits
          ? `${s.note}${volatile && s.id === 'none' ? ' A volatile product needs a secondary seal.' : ''}`
          : `${s.note} Not used on this roof family.`,
    };
  });

  const primaryRate = chosenPrimary.rateKey ? r2(Number(rates[chosenPrimary.rateKey]) || RATES[chosenPrimary.rateKey] || 0, 0) : 0;
  const secondaryRate = chosenSecondary.rateKey ? r2(Number(rates[chosenSecondary.rateKey]) || RATES[chosenSecondary.rateKey] || 0, 0) : 0;
  const primaryCost = r2(length * primaryRate, 0);
  const secondaryCost = r2(length * secondaryRate, 0);
  const overridden = chosenPrimary.id !== recommendedPrimary || chosenSecondary.id !== recommendedSecondary;

  return {
    required: true, primary: length, secondary: chosenSecondary.id === 'none' ? 0 : length,
    circumference: length, family,
    primaryCode: chosenPrimary.id, primaryName: chosenPrimary.name,
    secondaryCode: chosenSecondary.id, secondaryName: chosenSecondary.name,
    primaryType: chosenPrimary.name, secondaryType: chosenSecondary.name,
    primaryMaterial: chosenPrimary.material, secondaryMaterial: chosenSecondary.material,
    material: `${chosenPrimary.material} / ${chosenSecondary.material}`,
    primaryRate, secondaryRate, primaryRateKey: chosenPrimary.rateKey, secondaryRateKey: chosenSecondary.rateKey, gap: roof.rimSpace,
    costs: { primary: primaryCost, secondary: secondaryCost, total: r2(primaryCost + secondaryCost, 0) },
    recommendation: {
      primaryCode: recommendedPrimary, secondaryCode: recommendedSecondary,
      primaryName: (SEAL_PRIMARY.find((s) => s.id === recommendedPrimary) || {}).name,
      secondaryName: (SEAL_SECONDARY.find((s) => s.id === recommendedSecondary) || {}).name,
      text: `${floatNote(family)} ${volatile ? `The product is volatile (${vp} kPa), so the secondary seal is mandatory.` : 'The product is not volatile, but a secondary seal still cuts rim-space loss.'}`,
    },
    overridden,
    options: {
      primary: optionRows(SEAL_PRIMARY, recommendedPrimary, chosenPrimary.id),
      secondary: optionRows(SEAL_SECONDARY, recommendedSecondary, chosenSecondary.id),
    },
    notes: [
      `Primary seal length ${r2(length, 0)} m (rim circumference), secondary ${r2(length, 0)} m.`,
      `Rim space ${roof.rimSpace * 1000} mm; seal gap tolerance +100/-0 mm, no gaps above 3 mm over 300 mm.`,
      'Seal material compatible with the stored product; earthing shunts at maximum 3 m spacing.',
      volatile
        ? 'Secondary seal mandatory for this volatile product (API 650 App. C, emission regulations).'
        : 'A secondary seal is recommended on every floating roof; a single seal is acceptable only for a low-vapour-pressure product after review.',
      'A pontoon or double-deck roof is checked for seal friction and guide-pole load when the seal type is changed.',
    ],
  };
}

function floatNote(family) {
  return family === 'efr'
    ? 'An external floating roof needs a liquid-mounted primary shoe seal.'
    : family === 'ifr-alu'
      ? 'An aluminium internal roof needs a light full-contact wiper, not a heavy shoe.'
      : 'A steel internal roof under a fixed cover takes a mechanical shoe seal.';
}

export function buildRates(inp) {
  const f = Number(inp.rateFactor) || 1;
  const out = {};
  for (const k of Object.keys(RATES)) {
    if (typeof RATES[k] === 'number') out[k] = RATES[k] * f;
  }
  if (inp.rates && typeof inp.rates === 'object') Object.assign(out, inp.rates);
  out.currency = inp.currency || RATES.currency;
  out.fx = Number(inp.fx) || 1;
  return out;
}

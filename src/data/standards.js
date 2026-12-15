// Reference data: tank configurations, plate/material standards, unit rates.
// Stress values follow API 650 Table 5.2a for the listed ASTM specifications and
// MUST be verified against the edition of the code invoked in the design basis.

export const TANK_TYPES = [
  {
    id: 'fixed-cone', name: 'Fixed Roof - Cone (supported / self-supporting)', short: 'FR Cone',
    roofShape: 'cone', fixed: true, ratio: 0.50, freeboard: 0.30, minD: 3, maxD: 80,
    desc: 'Cone roof on rafters and centre columns (self-supporting below ~12 m). Lowest cost, suited to low-vapour-pressure products.',
  },
  {
    id: 'fixed-dome', name: 'Fixed Roof - Dome (spherical)', short: 'FR Dome',
    roofShape: 'dome', fixed: true, ratio: 0.45, freeboard: 0.30, minD: 3, maxD: 80,
    desc: 'Self-supporting spherical dome roof (API 650 Appendix G). Best for large diameters and low snow/wind loads.',
  },
  {
    id: 'fixed-flat', name: 'Fixed Roof - Flat (supported)', short: 'FR Flat',
    roofShape: 'flat', fixed: true, ratio: 0.40, freeboard: 0.30, minD: 3, maxD: 60,
    desc: 'Flat roof on structural framing, 1:50 drainage slope. Used for water, chemicals and small tanks.',
  },
  {
    id: 'efr', name: 'External Floating Roof (single deck + pontoon)', short: 'EFR',
    roofShape: 'efr', fixed: false, ratio: 0.36, freeboard: 0.60, minD: 8, maxD: 90,
    desc: 'Open-top tank with a steel pontoon floating roof, primary + secondary rim seals, rolling ladder, roof drains. Minimum vapour loss.',
  },
  {
    id: 'efr-dd', name: 'External Floating Roof (double deck)', short: 'EFR DD',
    roofShape: 'efr-dd', fixed: false, ratio: 0.36, freeboard: 0.60, minD: 8, maxD: 90,
    desc: 'Open-top tank with a double-deck steel floating roof: two full decks on a deep rim with sealed compartments. Stiffer deck, lower rim-space losses and better wind stability than a single-deck pontoon roof; preferred for high-vapour-pressure and Class I products.',
  },
  {
    id: 'ifr-steel', name: 'Internal Floating Roof (steel deck, fixed roof cover)', short: 'IFR Steel',
    roofShape: 'ifr', fixed: true, ratio: 0.50, freeboard: 0.30, minD: 4, maxD: 60,
    desc: 'Steel floating deck inside a fixed cone/dome roof. Retains vapour, protects product from weather, lower capex than EFR.',
  },
  {
    id: 'ifr-alu', name: 'Internal Floating Roof (aluminium, honeycomb / pontoon)', short: 'IFR Alu',
    roofShape: 'alu', fixed: true, ratio: 0.50, freeboard: 0.30, minD: 4, maxD: 60,
    desc: 'Lightweight aluminium internal floating roof with full-contact or pontoon seals. Lowest deck load, ideal for retrofits.',
  },
];

export function findTankType(id) {
  return TANK_TYPES.find((t) => t.id === id) || TANK_TYPES[0];
}

// API 650 14th edition (2025) allowable stresses. Sd = product design stress,
// St = hydrostatic test stress (MPa). Carbon steels are Table 5.2a rows by
// metric grade (A573M/A516M 400, 415, 450, 485) for temperatures up to 93 °C.
// Stainless steels are Annex S Table S.2a: Sd falls with the design metal
// temperature (40, 90, 150, 200 and 260 °C, interpolated as Note 1 allows),
// while St is one ambient value per grade. Sd below is the 40 °C column; the
// engine replaces it at the design metal temperature for stainless.
// group = API 650 Table 4.4b material group. Section 5.5.1 uses it to decide
// whether an annular plate is required. Stainless steels belong to Annex S and
// carry group 'S', outside the carbon steel groups of 5.5.1.
export const MATERIALS = [
  { id: 'A283-C', name: 'ASTM A283 Gr C', Fy: 205, Su: 380, Sd: 137, St: 154, minT: 0, group: 'I', note: 'General service, most common for shell/bottom/roof.' },
  { id: 'A36', name: 'ASTM A36', Fy: 250, Su: 400, Sd: 160, St: 171, minT: 0, group: 'II', note: 'Structural and plate, widely available.' },
  { id: 'A516-60', name: 'ASTM A516 Gr 60', Fy: 220, Su: 415, Sd: 147, St: 165, minT: -29, group: 'III', note: 'Pressure vessel quality plate.' },
  { id: 'A516-65', name: 'ASTM A516 Gr 65', Fy: 240, Su: 450, Sd: 160, St: 180, minT: -29, group: 'IV', note: 'Higher strength, thick shell courses. Group IV as rolled.' },
  { id: 'A516-70', name: 'ASTM A516 Gr 70', Fy: 260, Su: 485, Sd: 173, St: 195, minT: -29, group: 'IV', note: 'Large tanks / high heads. Group IV as rolled.' },
  { id: 'A573-58', name: 'ASTM A573 Gr 58', Fy: 220, Su: 400, Sd: 147, St: 165, minT: 0, group: 'III', note: 'Toughness improved carbon plate.' },
  { id: 'A240-304L', name: 'ASTM A240 Type 304L', Fy: 170, Su: 485, Sd: 145, St: 155, minT: -196, group: 'S', note: 'Stainless: corrosive / food / cryogenic service.' },
  { id: 'A240-316L', name: 'ASTM A240 Type 316L', Fy: 170, Su: 485, Sd: 145, St: 155, minT: -196, group: 'S', note: 'Stainless: chlorides, chemicals.' },
];

export function findMaterial(id) {
  return MATERIALS.find((m) => m.id === id) || MATERIALS[0];
}

// Annex S Table S.2a (SI) design stress Sd in MPa by maximum design metal
// temperature. Note 1 of the table allows interpolation between the columns.
// St is the ambient test stress and does not fall with temperature.
export const STAINLESS_SD = {
  'A240-304L': [[40, 145], [90, 132], [150, 119], [200, 109], [260, 101]],
  'A240-316L': [[40, 145], [90, 131], [150, 117], [200, 107], [260, 99]],
};
export const ANNEX_S_MAX_TEMP = 260;   // Annex S scope limit, °C
export const ANNEX_S_MIN_TEMP = 40;    // first column of Table S.2a, °C

// Sd at a design metal temperature. Below 40 °C the 40 °C column applies, and
// above 260 °C the table is out of scope; the caller clamps and checks that.
export function stainlessDesignStress(matId, tempC) {
  const rows = STAINLESS_SD[matId];
  if (!rows) return null;
  const t = Math.min(ANNEX_S_MAX_TEMP, Math.max(ANNEX_S_MIN_TEMP, Number(tempC) || ANNEX_S_MIN_TEMP));
  if (t <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) {
    const [t1, s1] = rows[i - 1];
    const [t2, s2] = rows[i];
    if (t <= t2) return s1 + ((s2 - s1) * (t - t1)) / (t2 - t1);
  }
  return rows[rows.length - 1][1];
}

// Annex M (tanks above 93 °C, up to 260 °C). Table M.1a gives yield strength
// reduction factors by temperature and by the minimum yield strength band
// (< 310, 310 to < 380, 380 MPa and above); the table note allows linear
// interpolation. M.3.2 then sets the design stress to the lesser of two-thirds
// the minimum yield strength times the factor, and the Table 5.2a Sd. The
// hydrostatic test stress St is not reduced by Annex M.
export const ANNEX_M_MIN_TEMP = 93;
export const ANNEX_M_MAX_TEMP = 260;
export const ANNEX_M_FACTORS = {
  low: [[94, 0.91], [150, 0.88], [200, 0.85], [260, 0.80]],
  mid: [[94, 0.88], [150, 0.81], [200, 0.75], [260, 0.70]],
  high: [[94, 0.92], [150, 0.87], [200, 0.83], [260, 0.79]],
};

// Yield band and factor at a temperature. Below 94 °C the 94 °C factor is held,
// so a temperature just over 93 °C takes the first column.
export function annexMFactor(fy, tempC) {
  const band = fy >= 380 ? 'high' : fy >= 310 ? 'mid' : 'low';
  const rows = ANNEX_M_FACTORS[band];
  const t = Math.min(ANNEX_M_MAX_TEMP, Math.max(rows[0][0], Number(tempC) || rows[0][0]));
  if (t <= rows[0][0]) return { band, factor: rows[0][1] };
  for (let i = 1; i < rows.length; i++) {
    const [t1, f1] = rows[i - 1];
    const [t2, f2] = rows[i];
    if (t <= t2) return { band, factor: f1 + ((f2 - f1) * (t - t1)) / (t2 - t1) };
  }
  return { band, factor: rows[rows.length - 1][1] };
}

// Annex M design stress for a carbon steel at a temperature above 93 °C.
// Returns null when Annex M does not apply (at or below 93 °C, or stainless).
export function annexMDesignStress(mat, tempC) {
  if (!mat || String(mat.group) === 'S') return null;
  const t = Number(tempC) || 0;
  if (t <= ANNEX_M_MIN_TEMP + 1e-9) return null;
  const { band, factor } = annexMFactor(Number(mat.Fy), t);
  const yieldBased = (2 / 3) * Number(mat.Fy) * factor;
  const Sd = Math.min(yieldBased, Number(mat.Sd));
  return {
    Sd: Math.round(Sd * 10) / 10,
    yieldBased: Math.round(yieldBased * 10) / 10,
    factor: Math.round(factor * 1000) / 1000,
    band,
    tableSd: Number(mat.Sd),
    cappedByTable: Number(mat.Sd) <= yieldBased + 1e-9,
  };
}

// Standard plate thicknesses (mm) available from rolling mills.
export const PLATE_THICKNESS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 28, 32, 36, 40, 45, 50, 55, 60];

export function nextThickness(t) {
  for (const s of PLATE_THICKNESS) if (s >= t - 1e-9) return s;
  return PLATE_THICKNESS[PLATE_THICKNESS.length - 1];
}

export const PLATE_WIDTHS = [1800, 2000, 2438, 2500, 3000]; // course heights / plate widths
export const PLATE_LENGTHS = [6000, 8000, 9000, 12000];

// Internal coating systems. "none" means bare steel with the corrosion
// allowance; a stainless tank is never coated on the wetted side.
export const COATING_SYSTEMS = {
  none: { label: 'None — bare steel, corrosion allowance only', rateKey: null },
  heat: { label: 'heat-resistant aluminium paint, 2 coats', rateKey: 'paintInternalHeat' },
  epoxy: { label: 'epoxy lining, 2 coats, 300 µm', rateKey: 'paintInternal' },
  phenolic: { label: 'epoxy phenolic lining, 2 coats, 350 µm', rateKey: 'paintInternalPhenolic' },
  novolac: { label: 'novolac epoxy lining, 2 coats, 400 µm', rateKey: 'paintInternalNovolac' },
  food: { label: 'food-grade epoxy lining, 2 coats, 300 µm', rateKey: 'paintInternalFood' },
  glassflake: { label: 'glass-flake vinyl ester lining, 2 coats, 600 µm', rateKey: 'paintInternalGlassflake' },
  rubber: { label: 'soft rubber lining 4 mm with brick protection', rateKey: 'paintInternalRubber' },
  brick: { label: 'acid-proof brick lining on membrane', rateKey: 'paintInternalBrick' },
};

// Services the client can supply. Ticking one in the sidebar removes its BOQ
// lines from the price, and the proposal lists it as an exclusion.
export const CLIENT_SCOPE = [
  { id: 'civil', label: 'Civil works (foundation, ringwall, dyke / bund)', short: 'Civil works by the client' },
  { id: 'insulation', label: 'Thermal insulation & aluminium cladding', short: 'Insulation by the client' },
  { id: 'instrumentation', label: 'Instrumentation (gauges, switches, ATG)', short: 'Instrumentation by the client' },
  // The package has no power, MCC or lighting lines of its own; its only
  // electrical lines are the CP package. One box avoids a zero-amount tick.
  { id: 'cp', label: 'Cathodic protection & electrical (anodes, rectifier, CP panel, test points)', short: 'CP & electrical by the client' },
  { id: 'testwater', label: 'Test water for the water fill test', short: 'Test water by the client' },
];

// Floating-roof rim seals. A seal is chosen in two stages: a primary seal that
// closes the rim space, and a secondary seal that closes the vapour path above
// it. Every type carries its own installed rate, so the choice is priced.
export const SEAL_PRIMARY = [
  {
    id: 'shoe-liquid', name: 'Liquid-mounted shoe seal', rateKey: 'primarySeal', roofs: ['efr'],
    material: 'Urethane / PTFE shoe on a liquid-mounted foam log',
    note: 'The shoe runs on the product surface. The standard primary seal for an external floating roof.',
  },
  {
    id: 'shoe-mech', name: 'Mechanical hanger shoe seal', rateKey: 'primarySealMech', roofs: ['efr', 'ifr-steel'],
    material: 'Stainless finger plates with a PTFE wiper tip',
    note: 'Spring hangers press the shoe on the shell. Suits a deck with little buoyancy and an internal roof.',
  },
  {
    id: 'foam-log', name: 'Liquid-mounted foam log seal', rateKey: 'primarySealFoam', roofs: ['efr', 'ifr-steel'],
    material: 'Closed-cell foam log with a coated fabric skin',
    note: 'The foam log fills the rim gap and tolerates a wide gap. Good for an out-of-round shell.',
  },
  {
    id: 'vapour-wiper', name: 'Vapour-mounted wiper seal', rateKey: 'primarySealVapour', roofs: ['ifr-steel', 'ifr-alu'],
    material: 'Fluoroelastomer wiper on a stainless band',
    note: 'Light and cheap. It seals vapour, not liquid, so it suits a covered internal roof.',
  },
  {
    id: 'full-contact', name: 'Full-contact wiper seal', rateKey: 'primarySealContact', roofs: ['ifr-alu'],
    material: 'PTFE / fluoroelastomer wiper with a stainless finger plate',
    note: 'The wiper stays in contact with the shell over the full rim travel. The standard seal for an aluminium internal roof.',
  },
];

export const SEAL_SECONDARY = [
  {
    id: 'rim-wiper', name: 'Rim-mounted wiper secondary seal', rateKey: 'secondarySeal', roofs: ['efr', 'ifr-steel', 'ifr-alu'],
    material: 'Fluoroelastomer wiper on a rim-mounted stainless band',
    note: 'Fits above the primary seal and closes the vapour path. Mandatory for a volatile product on an external roof.',
  },
  {
    id: 'shoe-secondary', name: 'Shoe-mounted secondary seal', rateKey: 'secondarySealShoe', roofs: ['efr', 'ifr-steel'],
    material: 'Secondary shoe with a PTFE wiper, carried on the primary shoe',
    note: 'Moves with the primary shoe, so it follows a wide rim gap. Costs more than a rim-mounted wiper.',
  },
  {
    id: 'none', name: 'No secondary seal', rateKey: null, roofs: ['efr', 'ifr-steel', 'ifr-alu'],
    material: '—', note: 'A single seal only. Check the emission rule and the client specification before you remove the secondary seal.',
  },
];

export function findSealPrimary(id) {
  return SEAL_PRIMARY.find((s) => s.id === id) || null;
}

export function findSealSecondary(id) {
  return SEAL_SECONDARY.find((s) => s.id === id) || null;
}

export const EXTERNAL_COATINGS = {
  carbon: { label: 'External paint system (blast Sa 2.5 + epoxy + PU)', rateKey: 'paintExternal' },
  hot: { label: 'External heat-resistant aluminium paint, 2 coats', rateKey: 'paintExternalHot' },
  stainless: { label: 'External — mill finish, no paint', rateKey: null },
};

// Pick the coating from the stored product and the plate material. Products
// whose data sheet lists the lining as optional are quoted bare, as the lower
// cost basis: the lining is then an option, not part of the base price.
export function buildCoating(mat, fluid) {
  const stainless = /^A240/.test(String((mat && mat.id) || ''));
  const text = String((fluid && fluid.lining) || '').toLowerCase();
  let internal = 'epoxy';
  if (/^none/.test(text)) internal = /heat/.test(text) ? 'heat' : 'none';
  else if (/optional/.test(text)) internal = 'none';
  else if (/brick/.test(text)) internal = 'brick';
  else if (/rubber/.test(text)) internal = 'rubber';
  else if (/glass-flake/.test(text)) internal = 'glassflake';
  else if (/novolac/.test(text)) internal = 'novolac';
  else if (/phenolic/.test(text)) internal = 'phenolic';
  else if (/food grade/.test(text)) internal = 'food';
  if (stainless) internal = 'none';
  const external = stainless ? 'stainless' : internal === 'heat' ? 'hot' : 'carbon';
  const internalLabel = COATING_SYSTEMS[internal].label;
  const externalLabel = EXTERNAL_COATINGS[external].label;
  return {
    stainless, internal, external, internalLabel, externalLabel,
    internalRateKey: COATING_SYSTEMS[internal].rateKey,
    externalRateKey: EXTERNAL_COATINGS[external].rateKey,
    text: `${internal === 'none' ? (stainless ? 'No internal lining (stainless wetted surface)' : 'No internal lining (bare steel, corrosion allowance only)') : `Internal ${internalLabel}`}; ${external === 'stainless' ? 'external mill finish, no paint' : externalLabel.charAt(0).toLowerCase() + externalLabel.slice(1)}.`,
  };
}

export const SOILS = [
  { id: 'soft', name: 'Soft clay / silt', bearing: 80, friction: 18 },
  { id: 'medium', name: 'Medium dense sand / stiff clay', bearing: 150, friction: 25 },
  { id: 'dense', name: 'Dense sand / gravel', bearing: 250, friction: 32 },
  { id: 'rock', name: 'Weathered rock', bearing: 450, friction: 38 },
];

export const SITE_CLASSES = [
  { id: 'B', name: 'B - Rock', Fa: [1.0, 1.0, 1.0, 1.0, 1.0], Fv: [1.0, 1.0, 1.0, 1.0, 1.0] },
  { id: 'C', name: 'C - Very dense soil / soft rock', Fa: [1.2, 1.2, 1.1, 1.0, 1.0], Fv: [1.7, 1.6, 1.5, 1.4, 1.3] },
  { id: 'D', name: 'D - Stiff soil', Fa: [1.6, 1.4, 1.2, 1.1, 1.0], Fv: [2.4, 2.0, 1.8, 1.6, 1.5] },
  { id: 'E', name: 'E - Soft soil', Fa: [2.5, 1.7, 1.2, 0.9, 0.9], Fv: [4.2, 3.3, 2.8, 2.4, 2.4] },
];

// The code edition and the date the unit rates were set. Both are stored with
// each project, so an old file keeps the basis it was made on. The clause
// numbers moved between editions, so each edition carries its own set and every
// calculation reads the clause from the project edition.
export const CODE_EDITIONS = [
  {
    id: 'api650-14', label: 'API 650 14th edition (2025)', short: '14th ed. (2025)',
    ed: '5.6.3.2', vdp: '5.6.4', minThk: 'Table 5.6a', windPressure: '5.2.1 k)',
    topGirder: '5.9.5.3', intGirder: '5.9.6.1 / 5.9.6.6', girderEffWidth: '5.9.5.5 / 5.9.6.6.2',
  },
  {
    id: 'api650-13', label: 'API 650 13th edition (2020)', short: '13th ed. (2020)',
    ed: '5.6.3.2', vdp: '5.6.4', minThk: 'Table 5.6a', windPressure: '5.2.1 k)',
    topGirder: '5.9.5.3', intGirder: '5.9.7.1 / 5.9.7.6', girderEffWidth: '5.9.5.5 / 5.9.7.6',
  },
  {
    id: 'api650-12', label: 'API 650 12th edition (2013)', short: '12th ed. (2013)',
    ed: '5.6.3.2', vdp: '5.6.4', minThk: 'Table 5.6a', windPressure: '5.2.1 k)',
    topGirder: '5.9.6.1', intGirder: '5.9.7.1 / 5.9.7.6', girderEffWidth: '5.9.5.5 / 5.9.7.6',
  },
];

export const CODE_EDITION = 'API 650 14th edition (2025)';
export const RATE_SET_DATE = '2026-01-01';

// Accept an edition id or a stored label, so an old saved project keeps its own
// edition and a new one takes the 14th edition by default.
export function findCodeEdition(value) {
  const v = String(value || '').trim();
  const byId = CODE_EDITIONS.find((e) => e.id === v);
  if (byId) return byId;
  const byLabel = CODE_EDITIONS.find((e) => e.label === v);
  if (byLabel) return byLabel;
  const num = (v.match(/1[234]\s*th/i) || [])[0];
  if (num) {
    const id = `api650-${num.slice(0, 2)}`;
    const hit = CODE_EDITIONS.find((e) => e.id === id);
    if (hit) return hit;
  }
  return CODE_EDITIONS[0];
}

// Default unit rates in INR (2026 basis). Editable in the Rates / BOQ tab.
export const RATES = {
  currency: 'BHD', fx: 0.00444,   // rate library is maintained in INR; BHD is the quotation currency
  steelPlate: 118,          // Rs/kg  supply + fabricate + erect carbon steel plates
  steelStruct: 138,         // Rs/kg  supply + fabricate + erect structural steel
  steelPlate516: 132,       // Rs/kg  A516 pressure-vessel plate, supply + fabricate + erect
  ssPlate: 520,             // Rs/kg  stainless plate supply + fabricate
  aluIfr: 6400,             // Rs/m2  aluminium internal floating roof, installed
  excavation: 1350,         // Rs/m3  excavate, load and dispose off site
  pcc: 6800,                // Rs/m3  M10 levelling concrete
  rcc: 17500,               // Rs/m3  M30 concrete supply + place (rebar and formwork separate)
  rebar: 84,                // Rs/kg  TMT reinforcement incl. cutting/bending
  formwork: 520,            // Rs/m2
  sandFill: 3000,           // Rs/m3  selected sand, placed and compacted
  bitumenSand: 5600,        // Rs/m3  hot bituminous sand layer
  backfill: 380,            // Rs/m3
  ringwallWaterproof: 460,  // Rs/m2
  anchorBolt: 420,          // Rs/kg
  bundWall: 17500,          // Rs/m3  RCC dyke wall, concrete supply + place
  bundLining: 620,          // Rs/m2  impervious lining + protection
  foamConcentrate: 640,     // Rs/litre AFFF 3%
  foamPourer: 48000,        // Rs/each
  foamMonitor: 195000,      // Rs/each
  firePipe: 2600,           // Rs/m  6"-8" CS fire water pipe
  hydrant: 44000,           // Rs/each
  delugeNozzle: 8500,       // Rs/each
  waterTank: 45000,         // Rs/m3 fire water storage incl. 2 x 100% pumps
  cpAnode: 8900,            // Rs/each MMO / galvanic anode
  cpRectifier: 295000,      // Rs/each transformer-rectifier
  cpTestPoint: 14500,       // Rs/each
  leakSensor: 68000,        // Rs/each interstitial / sump sensor
  monitoringWell: 92000,    // Rs/each
  atg: 265000,              // Rs/each automatic tank gauge
  overfillSwitch: 98000,    // Rs/each independent high-high
  primarySeal: 14000,       // Rs/m liquid-mounted shoe seal, installed
  primarySealMech: 12000,   // Rs/m mechanical hanger shoe seal, installed
  primarySealFoam: 16500,   // Rs/m liquid-mounted foam log seal, installed
  primarySealVapour: 8500,  // Rs/m vapour-mounted wiper seal, installed
  primarySealContact: 9800, // Rs/m full-contact wiper seal, installed
  secondarySeal: 9000,      // Rs/m rim-mounted wiper seal, installed
  secondarySealShoe: 11500, // Rs/m shoe-mounted secondary seal, installed
  paintInternal: 1600,      // Rs/m2  blast Sa 2.5 + epoxy lining, 2 coats, 300 um
  paintInternalPhenolic: 2200,   // Rs/m2  epoxy phenolic, 350 um (aromatics, naphtha)
  paintInternalNovolac: 2600,    // Rs/m2  novolac epoxy, 400 um (solvents, ethanol, biodiesel)
  paintInternalFood: 2000,       // Rs/m2  food-grade epoxy, 300 um
  paintInternalGlassflake: 3600, // Rs/m2  glass-flake vinyl ester, 600 um (brine, effluent)
  paintInternalRubber: 5500,     // Rs/m2  soft rubber 4 mm with brick protection (HCl)
  paintInternalBrick: 14000,     // Rs/m2  acid-proof brick on membrane (98% H2SO4)
  paintInternalHeat: 900,        // Rs/m2  heat-resistant aluminium paint (bitumen)
  paintExternal: 2200,      // Rs/m2  blast Sa 2.5 + epoxy + PU, 3 coats
  paintExternalHot: 2600,   // Rs/m2  heat-resistant aluminium paint, 2 coats
  insulate: 1850,           // Rs/m2  mineral wool 40 mm + Al cladding, below 60 C
  insulate60: 2300,         // Rs/m2  mineral wool 60 mm, 60 to 100 C
  insulate100: 3100,        // Rs/m2  mineral wool 100 mm, above 100 C
  ndtRT: 760,               // Rs/m
  ndtUT: 560,               // Rs/m
  ndtPT: 330,               // Rs/m
  ndtMT: 380,               // Rs/m
  vacuumBox: 190,           // Rs/m
  hydroWater: 95,           // Rs/m3
  waterDisposal: 55,        // Rs/m3
  dimSurvey: 165000,        // Rs lump sum dimensional survey, plumb, roundness & as-built report
  calibration: 185000,      // Rs lump sum capacity table & gauge calibration by water fill
  settlementReading: 6500,  // Rs per settlement reading (one point, one round)
  scaffold: 260,            // Rs/m2
  engineering: 850000,      // Rs lump sum design + documents + approval support
  mobilisation: 1200000,    // Rs lump sum site establishment
};

// fx = units of currency per 1 INR (rate-library base). BHD is the quotation currency for Bahrain.
export const CURRENCIES = [
  { id: 'BHD', symbol: 'BD', name: 'Bahraini Dinar', fx: 0.00444, decimals: 3 },
  { id: 'USD', symbol: '$', name: 'US Dollar', fx: 0.0118, decimals: 2 },
  { id: 'AED', symbol: 'AED', name: 'UAE Dirham', fx: 0.0433, decimals: 2 },
  { id: 'SAR', symbol: 'SAR', name: 'Saudi Riyal', fx: 0.0442, decimals: 2 },
  { id: 'EUR', symbol: 'EUR', name: 'Euro', fx: 0.0109, decimals: 2 },
  { id: 'OMR', symbol: 'OMR', name: 'Omani Rial', fx: 0.00454, decimals: 3 },
  { id: 'QAR', symbol: 'QAR', name: 'Qatari Riyal', fx: 0.0429, decimals: 2 },
  { id: 'INR', symbol: 'Rs', name: 'Indian Rupee', fx: 1, decimals: 0 },
];

export const BHD_TO_USD = 2.6596;   // pegged

export const COUNTRIES = [
  { id: 'BH', name: 'Bahrain', currency: 'BHD', vat: 0.10, duty: 0.05 },
  { id: 'KSA', name: 'Saudi Arabia', currency: 'SAR', vat: 0.15, duty: 0.05 },
  { id: 'UAE', name: 'United Arab Emirates', currency: 'AED', vat: 0.05, duty: 0.05 },
  { id: 'OM', name: 'Oman', currency: 'OMR', vat: 0.05, duty: 0.05 },
  { id: 'QA', name: 'Qatar', currency: 'QAR', vat: 0.0, duty: 0.05 },
];

export const NDT_DEFAULTS = {
  rtVerticalPct: 10,
  rtHorizontalPct: 5,
  utTjointPct: 100,
  ptRootPct: 100,
  vacuumBottom: true,
};

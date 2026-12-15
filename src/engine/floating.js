// Annex C checks for an external floating roof, C.3 to C.7. Each row is one of:
//   pass              the code gives a closed-form rule and the design meets it
//   fail              the rule is not met
//   check-not-designed  the clause gives no closed-form method or needs vendor
//                     data; the row stays on the page so nothing is skipped
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const G_ACC = 9.81;

export function buildFloatingChecks({ roof, geo, inp, fluid, seals }) {
  if (!roof || roof.type !== 'external-floating') return null;
  const D = geo.D;
  const G = Number(inp.G) || 1;
  const GwMin = Math.min(0.7, G);                      // C.3.4.1 design liquid
  const rows = [];
  const add = (clause, item, required, provided, status, note) => rows.push({
    clause, item, required, provided,
    status: status === true ? 'pass' : status === false ? 'fail' : status, note,
  });

  // C.3.3.2 deck plate minimum.
  add('C.3.3.2', 'Deck plate thickness', '>= 4.8 mm nominal',
    `${roof.deckT} mm`, roof.deckT >= 4.8 - 1e-9,
    'Deck plate minimum is nominal; corrosion allowance on the deck is by purchaser agreement (C.3.1.2).');

  // C.3.4.1 buoyancy, primary drains inoperative.
  const tankArea = (Math.PI / 4) * D * D;
  const rainVol = 0.25 * tankArea;                     // m3, 250 mm over the full tank area
  const rainKN = rainVol * G_ACC;                      // 1 t/m3 water
  const roofKN = (roof.weight * G_ACC) / 1000;
  const needKN = roofKN + rainKN;
  const needVol = needKN / (GwMin * G_ACC);            // m3 displaced at G = min(0.7, G)
  const boxVol = roof.doubleDeck ? roof.deckArea * roof.rimDepth : 0; // watertight box volume, m3
  const boxKN = boxVol * GwMin * G_ACC;
  if (roof.doubleDeck) {
    add('C.3.4.1 a)', 'Buoyancy, 250 mm rain, drains inoperative',
      'float with 250 mm rain on the full tank area, primary drains inoperative',
      `roof ${r2(roofKN, 0)} kN + rain ${r2(rainKN, 0)} kN = ${r2(needKN, 0)} kN; displacement ${r2(needVol, 0)} m3 of ${r2(boxVol, 0)} m3 box (${r2(boxKN, 0)} kN at G ${r2(GwMin, 2)})`,
      boxKN >= needKN, `Double-deck box volume = deck area x rim depth; displacement at G = ${r2(GwMin, 2)}.`);
  } else {
    add('C.3.4.1 a)', 'Buoyancy, 250 mm rain, drains inoperative',
      'float with 250 mm rain on the full tank area, primary drains inoperative',
      `roof ${r2(roofKN, 0)} kN + rain ${r2(rainKN, 0)} kN = ${r2(needKN, 0)} kN; required displacement ${r2(needVol, 0)} m3 at G ${r2(GwMin, 2)}`,
      'check-not-designed', 'The single-deck roof model has no pontoon ring dimensions (width, depth, compartments). The required displacement is shown; the vendor pontoon geometry must prove it.');
  }
  add('C.3.4.1 b)', 'Buoyancy, two adjacent compartments flooded',
    'float with any two adjacent compartments punctured and flooded, no rain or live load',
    roof.doubleDeck ? `${roof.compartments} sealed compartments, ${roof.bulkheads} bulkheads` : 'single deck with pontoon compartments',
    'check-not-designed', 'The flooded volume depends on the vendor compartment layout and is not a closed-form code value.');
  add('C.3.4.2', 'Pontoon strength when flooded', 'no permanent distortion with two compartments flooded',
    'allowable stress set by purchaser and manufacturer', 'check-not-designed',
    'C.3.4.2 leaves the stress limit to agreement between purchaser and manufacturer, or a proof test.');

  // C.3.8 roof drains.
  const drainNPS = /(\d+)\s*"/.exec(roof.drainSize || '');
  const nps = drainNPS ? Number(drainNPS[1]) : 0;
  const minNPS = D > 36 ? 4 : 3;
  add('C.3.8', 'Primary roof drain size', `>= NPS ${minNPS} for D ${D > 36 ? '> 36' : '<= 36'} m`,
    `${roof.drains} x ${roof.drainSize}`, nps >= minNPS, 'Minimum primary drain size: NPS 3 up to 36 m diameter, NPS 4 above 36 m.');
  add('C.3.8', 'Drain fittings and capacity', 'swing check valve at the outlet, valve to stop product on the roof, sized for the design rainfall',
    'articulated drains with swing joints', 'check-not-designed',
    'The hydraulic capacity and the valve details are vendor data; Annex C gives no closed-form drain sizing equation.');

  // C.3.10 roof landing on legs.
  const landLive = 1.2 * roof.deckArea;                // kN, 1.2 kPa uniform live load
  const landTotal = roofKN + landLive;
  const legs = Number(roof.legs) || 0;
  const perLeg = legs > 0 ? landTotal / legs : 0;
  add('C.3.10.2', 'Roof landing load on legs', 'roof weight + 1.2 kPa uniform live load (5.2.1.1)',
    `${r2(roofKN, 0)} + ${r2(landLive, 0)} = ${r2(landTotal, 0)} kN${legs > 0 ? `; ${legs} legs, ${r2(perLeg, 1)} kN per leg` : '; leg layout not in the roof model'}`,
    'check-not-designed', `Leg section and stress check are vendor data (legs Schedule 80 minimum, sleeves Schedule 40 minimum). Design load per leg = ${legs > 0 ? `${r2(perLeg, 1)} kN` : 'total load divided by the vendor leg count'}.`);

  // C.3.1.4 rim space and C.3.13 seal.
  const rim = roof.rimSpace * 1000;
  add('C.3.1.4', 'Rim space', 'clearance for the peripheral seal; 200 mm nominal rim space',
    `${rim} mm`, rim >= 200 - 1e-9, 'The rim space must clear the seal through the full rim tolerance; the seal vendor confirms the width.');
  add('C.3.13', 'Rim seal and seal gap survey', 'primary seal fitted; secondary seal for a volatile product; seal gaps measured after erection',
    `${seals && seals.primaryName ? seals.primaryName : 'primary seal'} + ${seals && seals.secondary ? seals.secondaryName : 'no secondary seal'}; ${seals ? r2(seals.primary, 1) : 0} m`,
    'check-not-designed', `Seal widths for the ${rim} mm rim gap: primary total gap area <= 10 in2 per ft of diameter (${r2(10 * 645.16 / 304.8 * D * 1000, 0)} mm2), no gap over 38 mm; secondary <= 1 in2 per ft (${r2(1 * 645.16 / 304.8 * D * 1000, 0)} mm2), no gap over 13 mm. Measured on site, not from geometry.`);

  const notDesigned = rows.filter((r) => r.status === 'check-not-designed').length;
  const failed = rows.filter((r) => r.status === 'fail').length;
  return {
    applicable: true, rows, notDesigned, failed, pass: failed === 0,
    deckT: roof.deckT, GwMin: r2(GwMin, 2), tankArea: r2(tankArea, 0), rainVol: r2(rainVol, 0),
    rainKN: r2(rainKN, 0), roofKN: r2(roofKN, 0), needKN: r2(needKN, 0), needVol: r2(needVol, 0),
    boxVol: r2(boxVol, 0), boxKN: r2(boxKN, 0), legs, landLive: r2(landLive, 0), landTotal: r2(landTotal, 0), perLeg: r2(perLeg, 1),
    rim, minNPS, nps, drains: roof.drains, drainSize: roof.drainSize,
    basis: [
      'API 650 Annex C, external floating roof. C.3.3.2 deck plate >= 4.8 mm nominal.',
      `C.3.4.1 buoyancy on liquid of G = min(0.7, product G) = ${r2(GwMin, 2)}: (a) 250 mm of rain in 24 h over the full tank area with primary drains inoperative, (b) any two adjacent compartments flooded. Required displacement = (roof weight + rain) / (G x 9.81).`,
      'C.3.8: primary drain NPS 3 minimum up to 36 m diameter, NPS 4 above; check valve and isolation valve required; capacity by the vendor.',
      'C.3.10.2: roof landing legs carry roof weight plus 1.2 kPa uniform live load; leg Schedule 80 minimum, sleeve Schedule 40 minimum; stress check by the vendor.',
      'C.3.1.4: rim space clears the seal; 200 mm nominal. C.3.13: seal gap acceptance measured on site after erection.',
      'Rows marked check-not-designed have no closed-form method in the clause, or need vendor geometry or measurements. They are listed so nothing is skipped.',
    ],
  };
}

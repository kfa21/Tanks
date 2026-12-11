// Inspection and test scope: dimensional checks, tank calibration, settlement
// survey and the water fill (hydrostatic) test. Every figure here is priced by
// the BOQ, and the proposal words come from the same object.
import { r2 } from './core.js';

export function buildInspection(geo, inp, tt, roof, civil, fluid, mat, rates) {
  const D = geo.D;
  const H = geo.H;
  const stainless = /^A240/.test(String((mat && mat.id) || ''));
  const floating = !tt.fixed || String(roof.type || '').startsWith('internal-floating');

  // ------------------------------------------------------------ water fill
  // The test water is the working volume plus 2% for fill line losses and the
  // gauge hatch. Fill is held down to a rate that lets the survey follow the
  // foundation, then held at the design level for 24 h (API 650 7.3.6).
  const waterVolume = r2(geo.working * 1.02, 0);
  const fillRate = D >= 25 ? 300 : D >= 15 ? 200 : 120;      // m3/h
  const fillHours = r2(waterVolume / fillRate, 1);
  const holdHours = 24;
  const drainHours = r2(fillHours * 0.8, 1);
  const durationDays = r2(Math.ceil((fillHours + holdHours + drainHours) / 10), 0);
  // The client-scope tick is the single switch: it also removes the water line
  // from the BOQ and names the exclusion in the proposal.
  const waterBy = (inp.clientScope || {}).testwater ? 'client' : 'contractor';
  const waterCost = r2(waterVolume * Number(rates.hydroWater || 0), 0);
  const disposalCost = r2(waterVolume * Number(rates.waterDisposal || 0), 0);
  const water = {
    volume: waterVolume, fillRate, fillHours, holdHours, drainHours, durationDays,
    by: waterBy, waterCost, disposalCost,
    basis: 'API 650 7.3.6: fill to the design liquid level, hold 24 h, no leak or deformation.',
  };

  // ------------------------------------------------------ dimensional checks
  // Plumb and roundness are read at about 3 m of circumference, at every
  // course. The bottom is levelled on the settlement point grid, plus four
  // readings for height, diameter and squareness.
  const plumbPoints = Math.max(8, Math.ceil((Math.PI * D) / 3));
  const plumbReadings = plumbPoints * geo.nCourses;
  const bottomPoints = Math.max(8, Math.min(16, civil.settlementPoints));
  const dimPoints = plumbPoints + bottomPoints + 4;
  const dimensional = {
    plumbPoints, plumbReadings, bottomPoints, points: dimPoints,
    plumbTolerance: '1/200 of the shell height',
    radiusTolerance: 13,                                    // mm, API 650 7.5.2
    bottomTolerance: 6,                                     // mm over 10 m
    basis: `Plumb and roundness at ${plumbPoints} points per course (${plumbReadings} readings), bottom level at ${bottomPoints} points, plus height, diameter and squareness.`,
  };

  // -------------------------------------------------------------- calibration
  // The capacity table is built from the water fill, so the gauge, the ATG and
  // the dip tape are read against one known volume.
  const steps = Math.ceil(geo.liquidLevel / 0.1);
  const calibration = {
    steps, stepMm: 100, gaugeType: 'Float and tape with dip tape reference',
    atgChecked: true,
    basis: `Capacity table at ${steps} steps of 100 mm to ${r2(geo.liquidLevel, 1)} m; float and tape and the ATG read at each step against the water volume.`,
  };

  // --------------------------------------------------------------- settlement
  // Four rounds: before fill, at 50%, at 100%, and after draining. The limits
  // are the API 653 acceptance values used in the ITP.
  const points = civil.settlementPoints;
  const rounds = 4;
  const readings = points * rounds;
  const settlement = {
    points, rounds, readings,
    differentialLimit: 13,                                  // mm
    totalLimit: 50,                                         // mm
    basis: `Level survey at ${points} points before fill, at 50% and 100% level and after draining (${readings} readings); differential limit 13 mm, total 50 mm.`,
  };

  const dimCost = r2(Number(rates.dimSurvey || 0), 0);
  const calCost = r2(Number(rates.calibration || 0), 0);
  const settleCost = r2(readings * Number(rates.settlementReading || 0), 0);

  // The item list is the only place where an inspection line is written. The
  // BOQ adds these lines and the ITP tab prints them, so a description or a
  // quantity cannot differ between the page and the priced document.
  const items = [
    { code: 'K-01', group: 'Testing & commissioning', desc: 'Water fill test water (supply, fill and drain)', unit: 'm³', qty: waterVolume, rate: r2(rates.hydroWater, 0), amount: waterCost, by: waterBy },
    { code: 'K-02', group: 'Testing & commissioning', desc: 'Test water treatment & disposal', unit: 'm³', qty: waterVolume, rate: r2(rates.waterDisposal, 0), amount: disposalCost, by: 'contractor' },
    { code: 'K-05', group: 'Testing & commissioning', desc: `Dimensional survey & as-built report (${dimensional.points} points)`, unit: 'lot', qty: 1, rate: dimCost, amount: dimCost, by: 'contractor' },
    { code: 'K-06', group: 'Testing & commissioning', desc: `Capacity table & gauge calibration (${steps} steps of 100 mm)`, unit: 'lot', qty: 1, rate: calCost, amount: calCost, by: 'contractor' },
    { code: 'K-07', group: 'Testing & commissioning', desc: 'Settlement readings during the water fill test', unit: 'each', qty: readings, rate: r2(rates.settlementReading, 0), amount: settleCost, by: 'contractor' },
  ];
  // The total follows the lines that stay in the package. A client-supplied
  // water line is out of it.
  const total = r2(items.filter((i) => i.by !== 'client').reduce((a, i) => a + i.amount, 0), 0);

  return {
    water, dimensional, calibration, settlement, items, total, waterBy,
    notes: [
      'The water fill test is the hydrostatic test to the design liquid level. Hold 24 h at the top level and check every weld, the shell-to-bottom corner and the ringwall.',
      waterBy === 'client'
        ? 'The client supplies the test water at the site boundary. The fill, the hold, the survey and the disposal stay in this package.'
        : 'This package supplies, fills and drains the test water. The client confirms the water source, the fill point and the drain point.',
      stainless
        ? 'Use fresh water with chlorides below 50 mg/L for a stainless wetted surface, and drain it within 7 days of the test.'
        : 'Use fresh water. Treat the water before disposal and do not discharge it to a storm drain.',
      floating
        ? 'A floating roof is floated on the test water. Check the rim space, the seal and the roof drains at 50% and 100% level.'
        : 'The fixed roof is not loaded by the test water. Check the roof and the vents after the hold.',
      'Settlement readings are compared with the initial survey. Stop the fill if the differential settlement passes 13 mm.',
      'Dimensional checks and calibration are done after the test, when the tank is at its service condition and the shell has settled.',
    ],
  };
}

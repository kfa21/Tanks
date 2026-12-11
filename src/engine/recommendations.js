// Backend corrections register. Every rule that changes what the tank is charged
// for lives here, and the design shows the result: applied, or left for review.
// The register is the single list the Design tab and the proposal read, so a rule
// cannot be applied in the BOQ and described differently on the page.
import { r2 } from './core.js';

export function buildRecommendations(ctx) {
  const { fluid, inp, tt, roof, appurts, fire, quantities, boq, materialAdvice, seals, inspection } = ctx;
  const rows = [];
  const add = (id, system, correction, now, status, why) => rows.push({ id, system, correction, now, status, why });
  const has = (code) => appurts.some((a) => a.code === code);
  const amount = (code) => {
    const line = boq && boq.items.find((i) => i.code === code);
    return line ? line.amount : 0;
  };
  const efr = !tt.fixed && String(tt.roofShape || '').startsWith('efr');
  const ifr = !tt.fixed && !efr;
  const tempC = Number(fluid && fluid.tempC) || 30;
  const hot = tempC >= 100;
  const flammable = !fluid || (fluid.flashC !== null && fluid.flashC !== undefined);

  // 1. Foam follows the product class. Non-flammable products keep the ring main.
  add('foam', 'Fire & foam',
    'Foam system only where the product can burn.',
    fire.needsFoam ? `Foam quoted at ${r2(fire.foamSolution, 0)} L/min` : 'No foam; ring main and hydrants only',
    'applied',
    fire.needsFoam ? 'Product class needs a foam blanket.' : 'Water, acids, caustic and food oils cannot hold a foam blanket, so they are not charged for one.');

  // 2. Flame arrestors follow the flash point.
  add('arrestor', 'Vent & relief',
    'Flame arrestors only on a flammable vapour space.',
    flammable ? `Arrestor on vent, PVRV and emergency vent` : 'No flame arrestor on the vent',
    'applied',
    flammable ? `Flash point ${fluid.flashC} °C: the vapour space can burn.` : 'The product has no flash point, so a flame arrestor does nothing.');

  // 3. Rim vents and vacuum breakers belong to an internal floating roof only.
  add('vents', 'Vent & relief',
    'Rim vents and vacuum breakers only on an internal floating roof.',
    efr ? 'None: the rim is open' : ifr ? `${Math.max(2, Math.round((Math.PI * ctx.geo.D) / 12))} rim vents + 2 vacuum breakers` : 'None: fixed roof vents through the PVRV',
    'applied',
    efr ? 'An external floating roof is open at the rim, so the vents are not needed.' : ifr ? 'The fixed cover traps vapour over a floating deck, so the deck needs vents.' : 'A fixed roof has no moving deck to protect.');

  // 4. Polar products take alcohol-resistant foam, not plain AFFF.
  add('foam-type', 'Fire & foam',
    'Foam concentrate matched to a water-miscible product.',
    fire.needsFoam ? `${fire.foamPct}% ${fire.foamName}` : 'No foam',
    'applied',
    fire.needsFoam
      ? (fluid && fluid.polar ? 'Alcohol-resistant foam is required; plain AFFF breaks down on a polar product.' : 'AFFF suits a hydrocarbon product.')
      : 'No foam line to match.');

  // 5. Mixers only when the user asks for mixing.
  add('mixing', 'Appurtenances',
    'Mixers only on a tank that will be mixed.',
    inp.mix ? 'Mixing package selected' : 'No side-entry or jet mixer',
    inp.mix ? 'applied' : 'applied',
    inp.mix ? 'You selected mixing, so the mixer nozzle, side-entry unit and jet mixer are quoted.' : 'A storage tank without a mixing duty is not charged for a mixer; tick Mixing in the sidebar to add it.');

  // 6. One level device per duty, not four.
  const gauges = appurts.filter((a) => ['APP-30', 'APP-31', 'APP-32', 'APP-33'].includes(a.code)).map((a) => a.code);
  add('level', 'Instrumentation',
    'Level devices sized to the tank, not four on every tank.',
    gauges.length ? `${gauges.length} level item(s): ${gauges.join(', ')}` : 'No level device',
    'applied',
    'Float and tape with its stilling well is the primary gauge. The sight glass is kept for small tanks and the magnetic gauge only from 10 m diameter.');

  // 7. Shell cooling survives the loss of the foam system.
  add('cooling', 'Fire & foam',
    'Shell cooling on a hot product, with or without foam.',
    fire.coolingWater > 0 ? `${r2(fire.coolingWater, 0)} L/min over ${fire.delugeNozzles} nozzles` : 'No shell cooling',
    'applied',
    hot ? 'A product stored at 100 °C or more needs shell cooling even when it takes no foam.' : 'Ambient-temperature storage is cooled by the fire water only where a foam system is present.');

  // 8. Insulation and heating must agree with each other and with the product.
  const insulated = !!((fluid && fluid.insulate) || inp.insulate);
  const heated = !!((fluid && fluid.heat) || inp.heat);
  add('insulation', 'Surface protection',
    'Insulation and heating only where the product needs them.',
    `${insulated ? 'Insulated' : 'No insulation'}${heated ? ', heated' : ', no heater'}`,
    heated && !insulated ? 'review' : 'applied',
    heated && !insulated
      ? 'A heater without insulation loses most of its heat. Add insulation or remove the heater.'
      : insulated && !heated && tempC < 60
        ? 'Insulation below 60 °C adds little in this climate; check the client specification.'
        : 'Insulation follows the storage temperature and the heater follows the product.');

  // 9. Material grade.
  if (materialAdvice) {
    add('material', 'Plate material',
      'Plate grade chosen for the product and the shell thickness.',
      materialAdvice.ok
        ? `${materialAdvice.currentName} as recommended`
        : `${materialAdvice.currentName}; recommended ${materialAdvice.recommendedName}`,
      materialAdvice.ok ? 'applied' : 'review',
      materialAdvice.shortWhy);
  }

  // 10. Rim seals follow the roof family and the product.
  if (seals) {
    add('seals', 'Rim seals',
      'Seal type chosen for the roof family and the product.',
      seals.required ? `${seals.primaryName} + ${seals.secondaryName}` : 'No rim seal on a fixed roof',
      seals.overridden ? 'review' : 'applied',
      seals.required
        ? `${seals.recommendation.text}${seals.overridden ? ' A manual seal choice differs from the recommendation.' : ''}`
        : 'A fixed roof has no rim to seal.');
  }

  // 11. One party supplies the test water.
  if (inspection) {
    add('testwater', 'Testing',
      'Test water supplied by the contractor or the client, never both.',
      inspection.waterBy === 'client' ? 'Client supplies the water; it is out of the price' : 'Contractor supplies the water',
      'applied',
      inspection.waterBy === 'client'
        ? 'The client fills the tank. The fill, the survey and the disposal stay in this package.'
        : 'The contractor supplies, fills and drains the test water.');
  }

  const applied = rows.filter((r) => r.status === 'applied').length;
  const review = rows.length - applied;
  return {
    rows, applied, review,
    notes: [
      'A correction shown as applied is already inside the BOQ quantities and price on this page.',
      'A correction shown for review needs your decision; change the input or use the recommendation offered.',
      'The register is computed with the design, so it always describes the current tank.',
    ],
  };
}

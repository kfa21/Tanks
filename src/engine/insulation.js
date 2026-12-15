// Thermal insulation scope for the shell and roof.
//
// The plan gives the thickness band, the layers, the cladding, the quantities,
// the work sequence and the cost. The area and the cost are the ones the BOQ
// line I-03 carries, so the page and the price cannot disagree. The product
// temperature picks the wool thickness and the rate, exactly as the BOQ does.
import { r2 } from './core.js';

// Mineral wool density and cladding thickness. These are the values behind the
// three insulation rates in the rate library.
const WOOL_DENSITY = 100;      // kg/m³, mineral wool slab for tanks
const CLAD_T = 0.6;            // mm, aluminium jacket
const FASTENER_PER_M2 = 6;     // self-drilling screws and bands
const WOOL_M2_H = 6;           // m² per fitter-hour, shell and roof
const CLAD_M2_H = 9;           // m² per sheet-metal worker-hour

// One band for each rate in the library: below 60, 60 to 100, above 100 °C.
function bandOf(tempC) {
  if (tempC > 100) return { id: 'hot', label: 'Above 100 °C', mm: 100, rateKey: 'insulate100' };
  if (tempC >= 60) return { id: 'warm', label: '60 to 100 °C', mm: 60, rateKey: 'insulate60' };
  return { id: 'cool', label: 'Below 60 °C', mm: 40, rateKey: 'insulate' };
}

export function buildInsulationPlan(ctx) {
  const { inp, fluid, quantities, boq } = ctx;
  const tempC = Number(fluid && fluid.tempC) || 30;
  const area = Number(quantities.insulArea) || 0;
  const required = area > 0;
  const band = bandOf(tempC);
  const item = boq && boq.items ? boq.items.find((i) => i.code === 'I-03') : null;
  const amount = item ? r2(item.amount, 0) : 0;
  const rate = item ? r2(item.rate, 0) : 0;
  const woolM3 = r2((area * band.mm) / 1000, 1);
  const woolKg = r2(woolM3 * WOOL_DENSITY, 0);
  const cladArea = r2(area * 1.12, 0);           // laps and closures
  const fasteners = Math.ceil(area * FASTENER_PER_M2);
  const shift = Number(inp.hoursPerDay) || 12;
  const woolHours = r2(area / WOOL_M2_H, 0);
  const cladHours = r2(area / CLAD_M2_H, 0);

  const layers = [
    { no: 1, layer: 'Surface preparation', spec: 'Wire brush or light blast; clean and dry, primer coat sound and fully cured.' },
    { no: 2, layer: 'Support rings and studs', spec: 'Galvanised support rings every 1.5 m of shell height, studs at 500 mm centres, spacing per maker.' },
    { no: 3, layer: 'Mineral wool', spec: `100 kg/m³ resin-bonded mineral wool slab, ${band.mm} mm, two layers with staggered joints.` },
    { no: 4, layer: 'Vapour barrier', spec: tempC < 10 ? 'Aluminium foil facing with sealed laps on the cold service.' : 'Foil facing for hot service; no vapour barrier is needed above ambient.' },
    { no: 5, layer: 'Wire mesh and bands', spec: 'Galvanised wire mesh over the wool, stainless bands at 300 mm centres.' },
    { no: 6, layer: 'Cladding', spec: `0.6 mm aluminium sheet, mill finish, 50 mm laps, sealed with neutral silicone and fixed with self-drilling screws.` },
    { no: 7, layer: 'Penetrations', spec: 'Nozzles, manways, ladders, gauge and drain pipes flashed and sealed; removable boxes on inspection openings.' },
  ];

  const checks = [
    { no: 'I-01', check: 'Material certificate', standard: 'ASTM C547 / C592 wool, ASTM B209 cladding', record: 'Mill certificate and density test for each batch' },
    { no: 'I-02', check: 'Thickness and density', standard: `${band.mm} mm, 100 kg/m³`, record: 'One check per 50 m² and at every start-up' },
    { no: 'I-03', check: 'Double-layer joints', standard: 'Staggered, no through joints', record: 'Visual before the cladding closes' },
    { no: 'I-04', check: 'Fastener spacing', standard: 'Bands at 300 mm, screws at 200 mm on laps', record: 'Visual and pull test on one screw per 20 m²' },
    { no: 'I-05', check: 'Cladding laps and sealant', standard: '50 mm laps, sealed, watertight', record: 'Water test on one roof section' },
    { no: 'I-06', check: 'Hot-surface protection', standard: 'Personal protection and warning signs', record: 'Surface temperature check at operating condition' },
  ];

  const warnings = [
    ...(required ? [] : ['This tank has no thermal insulation. Tick "Thermal insulation" in the sidebar, or pick a product that needs it, to add the scope.']),
    ...(tempC > 100 ? ['Hot service above 100 °C: 100 mm wool and a foil facing. Confirm the shell design temperature and the expansion allowance at the nozzles.'] : []),
    ...(tempC < 10 ? ['Cold service: the vapour barrier goes on the outside of the wool and every lap is sealed, or the insulation will wet and lose its value.'] : []),
  ];

  return {
    required,
    area: r2(area, 0),
    temperature: tempC,
    band: { id: band.id, label: band.label, mm: band.mm },
    system: required
      ? `Mineral wool ${band.mm} mm, 100 kg/m³, foil facing, galvanised mesh and bands, 0.6 mm aluminium cladding`
      : 'No insulation',
    wool: { m3: woolM3, kg: woolKg, density: WOOL_DENSITY },
    cladding: { area: cladArea, thickness: CLAD_T, material: 'Aluminium sheet, mill finish' },
    fasteners,
    hours: { wool: woolHours, cladding: cladHours, total: r2(woolHours + cladHours, 0), days: Math.max(1, Math.ceil((woolHours + cladHours) / Math.max(1, 4 * shift))) },
    layers,
    checks,
    warnings,
    cost: { amount, rate, perM2: area > 0 ? r2(amount / area, 0) : 0 },
    basis: [
      `Wool thickness follows the storage temperature: ${band.mm} mm for ${band.label.toLowerCase()}.`,
      'Quantities: wool volume is area × thickness at 100 kg/m³; cladding is 12% over the area for laps and closures.',
      'The cost is the amount the BOQ carries on line I-03 for the same area, so the plan and the price use one figure.',
    ],
  };
}

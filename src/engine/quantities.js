// Bill of materials, appurtenances, BOQ and cost optimisation.
import { r2 } from './core.js';
import { buildCoating, CLIENT_SCOPE } from '../data/standards.js';

// ---------------------------------------------------------------- vent sizing
// API 2000 normal (thermal + displacement) and fire-exposure screening.
export function buildVenting(geo, tt, inp, fluid) {
  const V = geo.capacity;
  const insulated = !!(inp.insulate || (fluid && fluid.insulate));
  const Ri = insulated ? 0.5 : 1.0;
  const vp = Number(fluid && fluid.vpKPa) || 0;
  const C = vp > 3 ? 6.5 : 4.0;     // API 2000 Table 2, latitude < 42 deg
  const Y = 0.32;                    // API 2000 Table 2, latitude < 42 deg
  const thermalIn = C * Math.pow(V, 0.7) * Ri;
  const thermalOut = Y * Math.pow(V, 0.9) * Ri;

  // Pump-in / pump-out displacement through the process nozzle at 2 m/s.
  const dIn = (geo.D >= 20 ? 0.3048 : geo.D <= 8 ? 0.1524 : 0.2032);
  const fillRate = (Math.PI * dIn * dIn / 4) * 2 * 3600;   // m3/h
  const qIn = fillRate + thermalIn;
  const qOut = fillRate * 2 + thermalOut;                  // 2x for vapour displacement on filling

  // Fire exposure: wetted area up to 9.1 m above grade, hexane basis (API 2000 Annex A).
  const wettedArea = Math.min(geo.liquidLevel, 9.1) * Math.PI * geo.D;
  const aFt2 = wettedArea * 10.7639;
  const fireScfh = 1107 * Math.pow(aFt2, 0.82);
  const fireFlow = fireScfh * 0.0283168;                   // Nm3/h of air (approx.)

  const PV = [
    { s: '4"', cap: 1400 }, { s: '6"', cap: 3200 }, { s: '8"', cap: 5800 },
    { s: '10"', cap: 9000 }, { s: '12"', cap: 13000 }, { s: '16"', cap: 21000 },
  ];
  const EV = [
    { s: '10"', cap: 11000 }, { s: '12"', cap: 18000 }, { s: '16"', cap: 30000 },
    { s: '20"', cap: 42000 }, { s: '24"', cap: 60000 }, { s: '2 x 24"', cap: 120000 },
  ];
  const pick = (tbl, need) => tbl.find((t) => t.cap >= need) || tbl[tbl.length - 1];
  const pv = pick(PV, qOut);
  const ev = pick(EV, fireFlow);
  const isFloating = !tt.fixed || tt.roofShape === 'ifr' || tt.roofShape === 'alu';
  // An external floating roof is open at the rim: no PVRV, emergency vent, rim
  // vent or vacuum breaker. Only an internal floating roof needs them.
  const isEfr = !tt.fixed;

  return {
    V: r2(V, 0), insulated, Ri, C, Y,
    thermalIn: r2(thermalIn, 0), thermalOut: r2(thermalOut, 0),
    fillRate: r2(fillRate, 0), qIn: r2(qIn, 0), qOut: r2(qOut, 0),
    wettedArea: r2(wettedArea, 1), fireFlow: r2(fireFlow, 0),
    pvrv: pv.s, pvrvCapacity: pv.cap, emergency: ev.s, emergencyCapacity: ev.cap,
    required: isEfr
      ? 'Open rim space: no PVRV, emergency vent, rim vent or vacuum breaker'
      : isFloating ? 'Rim vents + vacuum breakers' : `${pv.s} PVRV + ${ev.s} emergency vent`,
    ok: pv.cap >= qOut && ev.cap >= fireFlow,
    notes: [
      `Thermal breathing computed at C = ${C}, Y = ${Y}, insulation factor Rᵢ = ${Ri} (API 2000 Table 2, latitude below 42°).`,
      `Displacement assumes ${geo.D >= 20 ? '12"' : geo.D <= 8 ? '6"' : '8"'} process nozzles at 2 m/s; replace with the actual maximum fill and draw-off rates.`,
      `Fire exposure uses ${r2(wettedArea, 1)} m² wetted to ${r2(Math.min(geo.liquidLevel, 9.1), 1)} m and the hexane-basis Annex A curve; for other products apply the latent heat and molecular weight of the stored liquid.`,
      isFloating
        ? 'Floating-roof tanks vent through the rim space and roof vents; the emergency vent size is shown for the fixed-roof fallback only.'
        : 'Final vent capacity must be certified by the device vendor at the set pressure; add inert-gas blanketing or vapour recovery where the specification requires it.',
    ],
  };
}

// ------------------------------------------------- roof selection by product
// Which roof a stored product actually calls for, so the tank type can be
// checked against the product rather than chosen by habit.
const ROOF_OPTIONS = [
  { id: 'fixed-cone', name: 'Fixed cone roof', note: 'Vents through a PVRV; no rim seal or floating deck.' },
  { id: 'fixed-dome', name: 'Fixed dome roof', note: 'Self-supporting; suits large diameters and low-volatility products.' },
  { id: 'ifr-steel', name: 'Internal floating roof (steel)', note: 'Floating deck under a fixed cover; seals and vents required.' },
  { id: 'ifr-alu', name: 'Internal floating roof (aluminium)', note: 'Light deck; lowest roof load and retrofit friendly.' },
  { id: 'efr', name: 'External floating roof — single deck + pontoon', note: 'Open top, 200 mm rim space, primary + secondary seals.' },
  { id: 'efr-dd', name: 'External floating roof — double deck', note: 'Two decks on a deep rim with sealed compartments; stiffest deck, lowest rim-space loss.' },
];

export function buildRoofSelection(tt, fluid, roof, geo) {
  const vp = Number(fluid.vpKPa) || 0;
  const flash = fluid.flashC;
  const classI = flash !== null && flash !== undefined && flash < 23;
  const hydrocarbon = fluid.group === 'Hydrocarbon';
  const corrosive = fluid.corr === 'High';
  let recommended = 'fixed-cone';
  let why = '';

  if (hydrocarbon && (classI || vp >= 30)) {
    recommended = 'efr-dd';
    why = `${fluid.name} is a ${classI ? 'Class I (flash below 23 °C)' : 'high-vapour-pressure'} product: flash point ${flash === null ? 'n/a' : `${flash} °C`}, vapour pressure ${vp} kPa. A double-deck external floating roof gives the stiffest deck and the lowest rim-space loss; single-deck EFR is the lower-cost alternative.`;
  } else if (hydrocarbon && vp >= 8) {
    recommended = 'efr';
    why = `${fluid.name} has a moderate vapour pressure (${vp} kPa) and flash point ${flash} °C. A single-deck pontoon EFR controls losses at lower cost; an IFR is the enclosed alternative.`;
  } else if (hydrocarbon && vp >= 1) {
    recommended = 'ifr-steel';
    why = `${fluid.name} is a low-vapour-pressure product (${vp} kPa). An internal floating roof under a fixed cover holds vapour without the open rim of an EFR.`;
  } else if (hydrocarbon) {
    recommended = 'fixed-cone';
    why = `${fluid.name} is a low-volatility product (${vp} kPa). A fixed cone roof is adequate and the cheapest.`;
  } else if (flash !== null && flash !== undefined && flash < 23) {
    recommended = 'ifr-steel';
    why = `${fluid.name} is a volatile non-hydrocarbon (flash point ${flash} °C). An internal floating roof under a fixed cover, with the specified lining, limits vapour in the tank.`;
  } else if (corrosive) {
    recommended = 'fixed-cone';
    why = `${fluid.name} carries a high corrosion risk. A fixed roof with the specified lining keeps the wetted vapour space simple and inspectable.`;
  } else {
    recommended = 'fixed-cone';
    why = `${fluid.name} is a low-hazard product; a fixed roof is appropriate.`;
  }

  const rows = ROOF_OPTIONS.map((o) => {
    const isRec = o.id === recommended;
    const suitable = isRec || fluid.tankTypes.includes(o.id);
    let reason = o.note;
    if (o.id === 'efr-dd') reason = classI || vp >= 30 ? 'Best loss control and the stiffest deck for this product; costs about 45–60% more than a single-deck roof.' : 'Heavier and costlier than needed for this product; use only where wind or emission limits demand it.';
    if (o.id === 'efr') reason = classI || vp >= 30 ? 'Acceptable and cheaper, but the open rim and single deck lose more vapour.' : 'Open rim is unnecessary for this vapour pressure; the seals are an extra maintenance item.';
    if (o.id === 'ifr-steel' || o.id === 'ifr-alu') reason = classI || vp >= 30 ? 'Works with vapour recovery, but the fixed cover traps vapour and needs blanketing.' : 'Enclosed alternative to an EFR; seals and vents still required.';
    if (o.id.startsWith('fixed')) reason = classI || vp >= 30 ? 'Not suitable: the vapour space would need a large vent and vapour recovery, and losses stay high.' : 'Suitable and cheapest where the vapour pressure stays low.';
    return { id: o.id, name: o.name, status: isRec ? 'Recommended' : suitable ? 'Acceptable' : 'Not suitable', ok: isRec || suitable, reason };
  });
  const ok = recommended === tt.id || fluid.tankTypes.includes(tt.id);
  return {
    recommended,
    recommendedName: (ROOF_OPTIONS.find((o) => o.id === recommended) || {}).name || recommended,
    selected: tt.id, selectedName: tt.name,
    doubleDeck: tt.roofShape === 'efr-dd',
    ok, rows, why,
    basis: `Product group ${fluid.group}; vapour pressure ${vp} kPa; flash point ${flash === null ? 'n/a' : `${flash} °C`}; tank ${geo.D} m dia × ${geo.H} m.`,
    notes: [
      'Roof choice is driven by vapour pressure and flash point first, then by wind/seismic deck loads, emission limits and budget.',
      'A double-deck roof carries two full decks on a deep rim with sealed compartments; a single-deck roof relies on a pontoon ring for flotation.',
      'Confirm the final selection against the applicable emission regulation, the fire code and the client specification.',
    ],
  };
}

// Indicative unit weights (kg per unit) for the attachment register. They feed
// the weight column in the BOQ and the shop-fabricated list; they are planning
// estimates, not checked design values.
const APP_UNIT_KG = {
  'APP-01': 260, 'APP-02': 190, 'APP-03': 175, 'APP-04': 150, 'APP-05': 60, 'APP-06': 40,
  'APP-07': (D) => (D >= 20 ? 115 : D <= 8 ? 45 : 70), 'APP-08': (D) => (D >= 20 ? 115 : D <= 8 ? 45 : 70),
  'APP-09': 60, 'APP-10': 70, 'APP-11': 45, 'APP-12': 35, 'APP-13': 50, 'APP-14': 15,
  'APP-15': 40, 'APP-16': 55, 'APP-17': 40, 'APP-18': 20, 'APP-19': 12, 'APP-20': 15, 'APP-21': 120,
  'APP-22': 80, 'APP-23': 140, 'APP-24': 25, 'APP-25': 18, 'APP-26': 10, 'APP-27': 5, 'APP-28': 8, 'APP-29': 6,
  'APP-30': 45, 'APP-31': 12, 'APP-32': 55, 'APP-33': 55, 'APP-34': 8, 'APP-35': 8, 'APP-36': 4,
  'APP-37': 320, 'APP-38': 55, 'APP-39': 350, 'APP-40': (D, H) => 220 + 8 * H, 'APP-41': (D, H) => 200 + 110 * H,
  'APP-42': (D, H) => 70 + 28 * H, 'APP-43': 250, 'APP-44': 60, 'APP-45': 45, 'APP-46': 24, 'APP-47': 24, 'APP-48': 58,
  'APP-49': 1200, 'APP-50': 40, 'APP-51': 45, 'APP-52': 120, 'APP-53': 180, 'APP-54': 55, 'APP-55': 35,
  'APP-56': 180, 'APP-57': 110, 'APP-58': 45, 'APP-59': 3, 'APP-60': 2, 'APP-61': 2, 'APP-62': 1.2,
};

// ------------------------------------------------------------- appurtenances
export function buildAppurtenances(geo, tt, inp, fluid, vent) {
  const D = geo.D;
  const H = geo.H;
  const big = D >= 30;
  const small = D < 6;
  const isFloating = !tt.fixed || tt.roofShape === 'ifr' || tt.roofShape === 'alu';
  // Both external floating roofs are open top: no fixed-roof items, and the
  // rolling ladder and foam dam belong to the single-deck and double-deck roof
  // alike.
  const efr = !tt.fixed && String(tt.roofShape || '').startsWith('efr');
  // Heat and insulation are separate duties: a product that must be kept hot
  // gets a heater, and a product that must be kept warm gets insulation. The
  // manual insulation switch adds no heater.
  const needHeat = !!((fluid && fluid.heat) || inp.heat);
  // Flammable and combustible liquids need flame arrestors. Water, acids and
  // other non-flammable products do not: their vapour space cannot burn.
  const flammable = !fluid || (fluid.flashC !== null && fluid.flashC !== undefined);
  // Rim vents and vacuum breakers serve an internal floating roof under a fixed
  // cover. An external floating roof is open at the rim and takes neither.
  const ifr = isFloating && !efr;
  const insulated = !!((fluid && fluid.insulate) || inp.insulate);
  const inlet = D >= 20 ? '12"' : D <= 8 ? '6"' : '8"';
  const v = vent || buildVenting(geo, tt, inp, fluid);
  const items = [];
  const add = (group, code, desc, spec, qty, unit, rate) => {
    if (!(qty > 0)) return;
    items.push({ code, group, desc, spec, qty: r2(qty, 0), unit, rate });
  };

  // ------------------------------------------- D-doors, manways & openings
  add('D-doors, manways & access', 'APP-01', 'Shell manway', '24" (600 NB) Class 150 to API 650 Fig. 5-7, hinged cover, gasket, davit and reinforcing pad', small ? 1 : D < 20 ? 2 : 3, 'each', 62000);
  if (!efr) add('D-doors, manways & access', 'APP-02', 'Roof manway', '24" (600 NB) hinged with gasket, davit and safety interlock', 1, 'each', 58000);
  add('D-doors, manways & access', 'APP-03', 'Shell cleanout D-door', '600 x 900 mm D-shaped opening, reinforced, gasketed, hinged and flush with the bottom', 1, 'each', 56000);
  if (!efr && D >= 20) add('D-doors, manways & access', 'APP-04', 'Roof D-door', '600 x 900 mm D-shaped hinged roof door with gasket and hold-open stay', 1, 'each', 54000);
  add('D-doors, manways & access', 'APP-05', 'Gauge / dip hatch', '8" API MPMS with cap, chain, vapour seal and calibration reference', 1, 'each', 48000);
  add('D-doors, manways & access', 'APP-06', 'Sampling hatch', '4" vapour-tight sampling hatch with closure and chain', 1, 'each', 36000);

  // ------------------------------------------------- nozzles & connections
  add('Nozzles & connections', 'APP-07', 'Inlet nozzle', `${inlet} WN RF 150# with reinforcing pad, blind, gasket and stud set`, 1, 'each', 54000);
  add('Nozzles & connections', 'APP-08', 'Outlet / suction nozzle', `${inlet} WN RF 150# with reinforcing pad, vortex breaker and isolation valve`, 1, 'each', 58000);
  add('Nozzles & connections', 'APP-09', 'Drain / water draw-off nozzle', '6" WN RF 150# with internal sump, swing line, isolation valve and blind', 1, 'each', 52000);
  add('Nozzles & connections', 'APP-10', 'Vent nozzle', flammable ? '8" with flame arrestor, weather hood and bird screen' : '8" with weather hood and bird screen', 1, 'each', 92000);
  const foamRequired = !(fluid && fluid.foam === false);
  add('Nozzles & connections', 'APP-11', 'Foam connection nozzle', '4" WN RF 150# with blind, foam chamber and deflector', foamRequired ? 1 : 0, 'each', 52000);
  add('Nozzles & connections', 'APP-12', 'Instrument nozzle (level gauge)', '4" WN RF 150# with reinforcing pad and blind', 1, 'each', 38000);
  add('Nozzles & connections', 'APP-13', 'ATG / radar nozzle', '6" with reinforcing pad, stilling well or bridle and weather cover', 1, 'each', 46000);
  add('Nozzles & connections', 'APP-14', 'Sample connection', '2" with valve, sample cooler and closure', 1, 'each', 30000);
  add('Nozzles & connections', 'APP-15', 'Spare nozzle', '6" WN RF 150# blanked with reinforcing pad and gasket', big ? 2 : 1, 'each', 34000);
  add('Nozzles & connections', 'APP-16', 'Mixer nozzle', '8" WN RF 150# with reinforcing pad and blind', inp.mix && geo.capacity >= 1000 ? 1 : 0, 'each', 46000);
  add('Nozzles & connections', 'APP-17', 'Heater suction / recirculation nozzle', '6" WN RF 150# with reinforcing pad and blind', needHeat ? 1 : 0, 'each', 48000);
  add('Nozzles & connections', 'APP-18', 'Temperature probe nozzle', '3" with thermowell, flange and blind', 1, 'each', 26000);
  add('Nozzles & connections', 'APP-19', 'Pressure gauge connection', '2" with siphon, cock, snubber and blind', 1, 'each', 24000);
  add('Nozzles & connections', 'APP-20', 'Utility / nitrogen connection', '2" with valve, blind and check valve', 1, 'each', 28000);
  add('Nozzles & connections', 'APP-21', 'Overflow nozzle', '12" WN RF 150# with deflector, seal and reinforcing pad', 1, 'each', 68000);

  // ----------------------------------------- relief & pressure protection
  if (!efr) add('Relief & pressure protection', 'APP-22', 'Pressure / vacuum relief valve', `${v.pvrv} weight-loaded breather valve, set to design pressure and vacuum${flammable ? ', with flame arrestor' : ''}`, 1, 'each', 180000);
  if (!efr) add('Relief & pressure protection', 'APP-23', 'Emergency vent', `${v.emergency} emergency vent${flammable ? ' with flame arrestor' : ''} and weather hood`, 1, 'each', 320000);
  add('Relief & pressure protection', 'APP-24', 'Flame arrestor element', 'Removable SS 316L element with housing and test certificate', flammable ? (efr ? 1 : 2) : 0, 'each', 44000);
  if (ifr) add('Relief & pressure protection', 'APP-25', 'Rim vent', '4" rim vent with flame arrestor and weather hood', Math.max(2, Math.round((Math.PI * D) / 12)), 'each', 26000);
  if (ifr) add('Relief & pressure protection', 'APP-26', 'Vacuum breaker', '4" vacuum breaker on roof drain / rim', 2, 'each', 38000);
  add('Relief & pressure protection', 'APP-27', 'Pressure gauge', '150 mm dial, glycerine filled, with siphon, cock, snubber and tag', 2, 'each', 18500);
  if (!efr) add('Relief & pressure protection', 'APP-28', 'Low-pressure alarm / transmitter', 'Pressure transmitter with local indicator and alarm contact', 1, 'each', 86000);
  add('Relief & pressure protection', 'APP-29', 'Thermal relief valve', '3/4" thermal relief on blocked-in drain and foam lines', foamRequired ? 2 : 1, 'each', 22000);

  // ---------------------------------------------- level gauges & instruments
  add('Level & instrumentation', 'APP-30', 'Float & tape level gauge', 'API MPMS guided float, tape, guide, calibrated scale and reading head', 1, 'each', 62000);
  // One primary gauge per duty: the float and tape with its stilling well. The
  // sight glass stays on small tanks where it can be read at eye level, and the
  // magnetic gauge only from 10 m diameter, where the tape is long.
  if (D < 10) add('Level & instrumentation', 'APP-31', 'Reflex sight glass level indicator', '3/4" reflex glass with isolation valves, protectors and drain cock', 1, 'each', 26000);
  if (D >= 20) add('Level & instrumentation', 'APP-32', 'Magnetic level gauge', 'Magnetic float gauge with scale and switch magnets', 1, 'each', 88000);
  add('Level & instrumentation', 'APP-33', 'Stilling well for level gauge', '6" perforated stilling well with brackets and calibration slots', 1, 'each', 42000);
  add('Level & instrumentation', 'APP-34', 'High level alarm switch', 'Independent float / capacitance switch with alarm contact', 1, 'each', 54000);
  add('Level & instrumentation', 'APP-35', 'Low level / pump cut-out switch', 'Independent low-level switch with pump cut-out contact', 1, 'each', 52000);
  add('Level & instrumentation', 'APP-36', 'Temperature gauge with thermowell', 'Dial thermometer in SS thermowell, 0-200 C', 1, 'each', 21000);

  // --------------------------------------------------- roof ladders & access
  if (efr) add('Roof ladders & access', 'APP-37', 'Rolling roof ladder', 'Rail-mounted rolling ladder with counterweight, track and self-levelling steps', 1, 'each', 175000);
  if (!efr) add('Roof ladders & access', 'APP-38', 'Roof crawling ladder', 'Hook-on roof ladder over the roof slope to the gauge hatch and manway, with rubber shoes', 1, 'each', 42000);
  add('Roof ladders & access', 'APP-39', 'Roof walkway & platform', 'Galvanised grating 1.0 m wide with handrail and toe plate', 1, 'lot', 240000);
  if (!efr) add('Roof ladders & access', 'APP-40', 'Internal roof access ladder', 'Caged ladder from the roof hatch to the tank bottom with rest platform', 1, 'each', 58000 + 1800 * H);

  // -------------------------------------------------- shell ladders & stairs
  // About 2 m of inclined run per metre of rise, 50 kg/m of run, plus grating,
  // handrail, toe plate and the roof landing.
  add('Shell ladders & stairways', 'APP-41', 'Spiral / straight stairway to roof', 'Galvanised 30° stair, handrail, toe plate and landing at the roof', 1, 'lot', 120000 + 9500 * H);
  add('Shell ladders & stairways', 'APP-42', 'Caged shell ladder', '450 mm wide galvanised ladder, safety cage above 3 m, rest platform every 9 m', 1, 'each', 145000 + 4200 * H);
  add('Shell ladders & stairways', 'APP-43', 'Stairway / ladder supports & foundation', 'Support brackets, base plates and concrete pads', 1, 'lot', 120000);

  // --------------------------------------------------------- sumps & drains
  add('Sumps & drains', 'APP-44', 'Bottom sump', '600 x 600 x 300 mm with drain connection, grating and sand collar', 1, 'each', 34000);
  if (isFloating) add('Sumps & drains', 'APP-45', 'Roof drain with swing joint', '6" with strainer, swing joint, check valve and sump', efr ? 4 : 2, 'each', 46000);
  else if (tt.roofShape !== 'dome') add('Sumps & drains', 'APP-45', 'Roof drain with sump', '4" with strainer, sump and downpipe connection', 2, 'each', 42000);
  add('Sumps & drains', 'APP-46', 'Roof drain downpipe', '6" CS drain piping from roof to bund with supports and swing joint', H * (efr ? 4 : 2), 'm', 8500);
  add('Sumps & drains', 'APP-47', 'Sump drain pipe', '6" CS drain piping with isolation valve, blind and drain box', H + 4, 'm', 7200);
  add('Sumps & drains', 'APP-48', 'Overflow downpipe', '12" CS overflow piping with deflector, seal and supports', H + 6, 'm', 9800);

  // ---------------------------------------------------------------- heating
  if (needHeat) {
    add('Heating', 'APP-49', 'Steam coil / suction heater', 'Sized for 15 C rise, 10 bar steam, with traps, valves and supports', 1, 'lot', 950000);
    add('Heating', 'APP-50', 'Steam / hot-oil inlet & condensate nozzles', '3" WN RF 150# with reinforcing pads, blinds and gaskets', 2, 'each', 42000);
    add('Heating', 'APP-51', 'Steam trap station', 'Trap, strainer, bypass, check valve and isolation valves', 1, 'lot', 145000);
    add('Heating', 'APP-52', 'Steam tracing & pipe insulation', 'Tracing on outlet, drain and heater lines with mineral wool and Al cladding', 1, 'lot', 380000);
  }

  // --------------------------------------------------------------- internals
  add('Mixing & internals', 'APP-53', 'Side-entry mixer', 'Gear-driven propeller mixer with mechanical seal, motor and support', inp.mix && geo.capacity >= 1000 ? 1 : 0, 'each', 680000);
  add('Mixing & internals', 'APP-54', 'Jet mixer / educator', 'Jet mixer with pump-around connection, nozzle and diffuser', inp.mix && D >= 10 ? 1 : 0, 'each', 185000);
  add('Mixing & internals', 'APP-55', 'Vortex breaker', 'Cross baffle vortex breaker on the outlet nozzle', 1, 'each', 24000);
  if (efr) add('Mixing & internals', 'APP-56', 'Foam dam', 'SS 300 mm high on rim with drain slots and supports', 1, 'lot', 48000);
  if (isFloating) add('Mixing & internals', 'APP-57', 'Guide pole & well', 'With roller, seal, sampling platform and ladder stop', 1, 'each', 78000);
  if (isFloating) add('Mixing & internals', 'APP-58', 'Anti-rotation device', 'Guide-pole anti-rotation with roller assembly and stops', 1, 'each', 42000);

  // ------------------------------------------------ earthing & miscellaneous
  add('Earthing & miscellaneous', 'APP-59', 'Grounding lugs & earthing strip', '4 lugs with 25 x 6 mm Cu strip and exothermic connections', 4, 'each', 6500);
  add('Earthing & miscellaneous', 'APP-60', 'Tank nameplate', 'SS nameplate with design data, capacity table and calibration reference', 1, 'each', 9500);
  if (isFloating) add('Earthing & miscellaneous', 'APP-61', 'Earthing shunts', 'SS braid between roof and shell, with clamps', 8, 'each', 4500);
  if (insulated) add('Earthing & miscellaneous', 'APP-62', 'Insulation support clips & bands', 'Galvanised clips, bands and spacers for shell and roof insulation', Math.PI * D * H + geo.area, 'm2', 320);
  for (const a of items) {
    const k = APP_UNIT_KG[a.code];
    a.kg = typeof k === 'function' ? r2(k(D, H), 1) : (k === undefined ? null : k);
  }
  return items;
}

export function buildQuantities(ctx) {
  const { geo, tt, inp, shell, bottom, roof, appurts, fluid } = ctx;
  const girderKg = (ctx.girder && ctx.girder.weight) || 0;
  const paintIntArea = geo.area + Math.PI * geo.D * geo.liquidLevel + roof.deckArea * (tt.fixed ? 1 : 0.4);
  const paintExtArea = Math.PI * geo.D * geo.H + roof.deckArea;
  const insulArea = (fluid && fluid.insulate) || inp.insulate ? Math.PI * geo.D * geo.H + roof.deckArea : 0;
  const structureKg = (roof.structureWeight || 0) + (appurts.find((a) => a.code === 'APP-05') ? 0 : 0)
    + ((ctx.girder && ctx.girder.weight) || 0);
  const stairsKg = geo.H * 105;
  const handrailKg = Math.PI * geo.D * 16;
  const shellT = shell.shellWeight / 1000;
  const bottomT = bottom.weight / 1000;
  const roofT = roof.weight / 1000;
  const totalSteel = r2(shellT + bottomT + roofT + stairsKg / 1000 + handrailKg / 1000 + girderKg / 1000, 1);
  return {
    shellT: r2(shellT, 2), bottomT: r2(bottomT, 2), roofT: r2(roofT, 2),
    structureT: r2((structureKg + stairsKg + handrailKg) / 1000, 2),
    totalSteel, paintIntArea: r2(paintIntArea, 0), paintExtArea: r2(paintExtArea, 0),
    insulArea: r2(insulArea, 0), stairsKg: r2(stairsKg, 0), handrailKg: r2(handrailKg, 0),
    steelPerM3: r2((totalSteel * 1000) / Math.max(geo.working, 1), 1),
    steelPerM2: r2(totalSteel * 1000 / geo.area, 1),
  };
}

// Share of each BOQ rate that is labour, plant, consumables and temporary
// work. The rate library carries all-in rates (supply + fabricate + erect), so
// this share is taken out of the line and priced from the resource build-up on
// the manpower, plant, consumables, temporary materials and NDT pages. The rest
// of the line stays as material or vendor supply.
const WORKS_SHARE = {
  'Tank steelwork': 0.42,
  Appurtenances: 0.28,
  Seals: 0.22,
  // RCC and lining rates are material-heavy: the concrete, rebar and lining
  // supply stay in the BOQ, and the placing crew is priced from the build-up.
  'Civil & foundation': 0.35,
  'Dyke / bund': 0.35,
  'Fire & foam': 0.30,
  'Cathodic protection': 0.35,
  'Leak detection': 0.35,
  'Surface protection': 0.68,
  'Welding & NDT': 1.00,
  'Testing & commissioning': 0.55,
};
const worksShareOf = (group) => (WORKS_SHARE[group] !== undefined ? WORKS_SHARE[group] : 0.35);

// Part of that removed labour and plant that is shop work and not site work:
// plate rolling, shop welding, factory assembly of vendor items and the shop
// primer. The site build-up cannot price it, so the share check shows it on its
// own line and compares the site crew with the site part only.
const SHOP_SHARE = {
  'Tank steelwork': 0.45,
  Appurtenances: 0.30,
  'Surface protection': 0.10,
};
const shopShareOf = (group) => (SHOP_SHARE[group] !== undefined ? SHOP_SHARE[group] : 0);

// Indicative unit weights (kg per unit) for BOQ lines that are not in kg.
// A missing code gives no weight and the BOQ shows "—" for that service line.
const BOQ_UNIT_KG = {
  'H-01': 4, 'H-02': 4,
  'C-02': 2300, 'C-03': 2400, 'C-06': 1700, 'C-07': 1900,
  'D-01': 2400, 'D-02': 2.5,
  'E-01': 1.05, 'E-02': 25, 'E-03': 65, 'E-04': 35, 'E-05': 85, 'E-06': 2,
  'F-01': 25, 'F-02': 65, 'F-03': 3,
  'G-01': 3, 'G-03': 15, 'G-04': 2,
  'I-03': 4.5,
};

export function buildBoq(ctx) {
  const { geo, inp, tt, fluid, mat, shell, bottom, roof, civil, bund, fire, cp, leak, seals, inspection, appurts, quantities, weld, rates } = ctx;
  const items = [];
  // Discipline of each BOQ line drives the mechanical-only rate per tonne.
  // Instruments are called out individually; there is no electrical scope in
  // the package (power, MCC and lighting are client scope).
  const INSTRUMENT_CODES = new Set([
    'APP-27', 'APP-28', 'APP-30', 'APP-31', 'APP-32', 'APP-33', 'APP-34', 'APP-35', 'APP-36',
    'G-01', 'G-03', 'G-04',
  ]);
  const ELECTRICAL_CODES = new Set(['F-01', 'F-02', 'F-03']);   // cathodic protection package
  const CIVIL_CODES = new Set(['G-02']);                        // monitoring wells
  const discOf = (code, group) => (group === 'Civil & foundation' || group === 'Dyke / bund' || CIVIL_CODES.has(code)
    ? 'civil'
    : ELECTRICAL_CODES.has(code) ? 'electrical'
      : INSTRUMENT_CODES.has(code) ? 'instrument' : 'mechanical');
  // Services the client supplies are removed from the price here, line by line,
  // so the BOQ, the discipline split and the proposal all read one total.
  const scope = CLIENT_SCOPE.reduce((a, s) => ({ ...a, [s.id]: !!((inp.clientScope || {})[s.id]) }), {});
  const excludedBy = {};
  const scopeOf = (code, group) => {
    const d = discOf(code, group);
    if (scope.civil && (group === 'Civil & foundation' || group === 'Dyke / bund')) return 'civil';
    // The client can supply the test water. The fill, the disposal and the
    // survey remain in this package.
    if (scope.testwater && code === 'K-01') return 'testwater';
    if (scope.insulation && (code === 'I-03' || code === 'APP-62')) return 'insulation';
    // The CP package is the only electrical scope in the BOQ, so one box covers
    // both and no tick can sit at zero because another took the same lines.
    if (scope.cp && (group === 'Cathodic protection' || d === 'electrical')) return 'cp';
    if (scope.instrumentation && d === 'instrument') return 'instrumentation';
    return null;
  };
  const add = (code, group, desc, unit, qty, rate, kgEach) => {
    const q = r2(qty, 2);
    if (!(q > 0)) return;
    const kg = kgEach !== undefined ? kgEach : unit === 'kg' ? 1 : (BOQ_UNIT_KG[code] === undefined ? null : BOQ_UNIT_KG[code]);
    const weight = kg == null ? null : r2(q * kg, 0);
    // per-line rate override captured from the BOQ table (stored in base currency)
    const override = rates && Object.prototype.hasOwnProperty.call(rates, code) ? Number(rates[code]) : NaN;
    const r = Number.isFinite(override) && override > 0 ? override : rate;
    const amount = r2(q * r, 0);
    const excluded = scopeOf(code, group);
    if (excluded) {
      const prev = excludedBy[excluded] || { amount: 0, lines: 0 };
      excludedBy[excluded] = { amount: r2(prev.amount + amount, 0), lines: prev.lines + 1 };
      return;
    }
    const share = worksShareOf(group);
    const shopShare = shopShareOf(group);
    const worksAmount = r2(amount * share, 0);
    const shopAmount = r2(worksAmount * shopShare, 0);
    items.push({
      code, group, desc, unit, qty: q, rate: r2(r, 0), amount, discipline: discOf(code, group),
      weight, kg: kg == null ? null : r2(kg, 2),
      worksShare: share, worksAmount, shopShare, shopAmount, siteWorksAmount: r2(worksAmount - shopAmount, 0),
      supplyAmount: r2(amount - worksAmount, 0), supplyRate: r2(r * (1 - share), 0),
    });
  };
  const isSS = mat.id.startsWith('A240');
  // A516 pressure-vessel plate carries a higher mill rate than A283; the
  // stronger grade earns it back through thinner courses.
  const plateRate = isSS ? rates.ssPlate : /^A516/.test(mat.id) ? (rates.steelPlate516 || rates.steelPlate) : rates.steelPlate;
  const aluRoof = tt.id === 'ifr-alu';

  // A - steelwork
  add('A-01', 'Tank steelwork', `Shell plates, ${geo.nCourses} courses (supply + fabricate + erect)`, 'kg', shell.shellWeight, plateRate);
  add('A-02', 'Tank steelwork', 'Bottom plates (excluding annular ring)', 'kg', bottom.weightBottom, plateRate);
  add('A-03', 'Tank steelwork', bottom.annular ? 'Annular plates / sketch plates' : 'Sketch plates at shell junction (no annular ring)', 'kg', bottom.weightAnn, plateRate);
  if (!aluRoof) add('A-04', 'Tank steelwork', `${roof.shape} plates`, 'kg', roof.plateWeight, plateRate);
  add('A-05', 'Tank steelwork', 'Roof structure (rafters, columns, ring beams, wind girder)', 'kg', roof.structureWeight, rates.steelStruct);
  add('A-06', 'Tank steelwork', 'Roof perimeter handrail, toe plate & platform (stairway priced under APP-41)', 'kg', quantities.handrailKg, rates.steelStruct);
  add('A-07', 'Tank steelwork', 'Anchor bolts, chairs & templates', 'kg', ctx.anchor.weight, rates.anchorBolt);
  if (aluRoof) add('A-08', 'Tank steelwork', 'Aluminium internal floating roof (complete with pontoons, legs, fittings)', 'm2', roof.deckArea, rates.aluIfr, roof.weight / Math.max(roof.deckArea, 1));
  // Wind girders are sized by the code method, so their weight is priced on its
  // own lines and counted in the steel tonnage.
  if (ctx.girder && ctx.girder.top) {
    add('A-09', 'Tank steelwork', `Top wind girder — ${ctx.girder.top.section.name}`, 'kg', ctx.girder.top.weight, rates.steelStruct);
  }
  if (ctx.girder && ctx.girder.intermediate.n) {
    // Rings can take different sections, so name each one with its count.
    const counts = new Map();
    for (const r of ctx.girder.intermediate.rings) counts.set(r.section.name, (counts.get(r.section.name) || 0) + 1);
    const txt = [...counts].map(([n, c]) => `${n}${c > 1 ? ` ${c} off` : ''}`).join(' + ');
    add('A-10', 'Tank steelwork', `Intermediate wind girder — ${txt}`, 'kg', ctx.girder.intermediate.weight, rates.steelStruct);
  }

  // B - appurtenances
  for (const a of appurts) add(a.code, 'Appurtenances', `${a.desc} - ${a.spec}`, a.unit, a.qty, a.rate * (rates.steelPlate / 118 || 1), a.kg);
  if (seals.required) {
    add('H-01', 'Seals', `Primary rim seal — ${seals.primaryName}`, 'm', seals.primary, rates[seals.primaryRateKey] || seals.primaryRate);
    add('H-02', 'Seals', `Secondary rim seal — ${seals.secondaryName}`, 'm', seals.secondary, seals.secondaryRateKey ? rates[seals.secondaryRateKey] || seals.secondaryRate : 0);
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
    add('E-01', 'Fire & foam', `Foam concentrate ${fire.foamPct}% ${fire.foamName} stock`, 'litre', fire.foamStock, rates.foamConcentrate);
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
  // In the full scheme each test station carries its own reference electrode,
  // so the station count already includes it.
  add('F-03', 'Cathodic protection', 'Test point / reference electrode station', 'each', cp.testPoints + (cp.scheme === 'full' ? 0 : cp.referenceElectrodes), rates.cpTestPoint);

  // G - leak detection
  add('G-01', 'Leak detection', 'Interstitial / sump hydrocarbon sensor with controller', 'each', leak.sensors, rates.leakSensor);
  add('G-02', 'Leak detection', 'Groundwater monitoring well with bentonite seal', 'each', leak.wells, rates.monitoringWell);
  add('G-03', 'Leak detection', 'Automatic tank gauge (servo / radar) with software licence', 'each', leak.atg, rates.atg);
  add('G-04', 'Leak detection', 'Independent high-high level switch (API 2350)', 'each', leak.overfillSwitch, rates.overfillSwitch);

  // I - painting & insulation. The coating follows the product and the plate
  // material: a stainless tank is not lined or painted, and a product whose
  // data sheet lists the lining as optional is quoted bare.
  const coating = buildCoating(mat, fluid);
  if (coating.internalRateKey) {
    add('I-01', 'Surface protection', `Internal ${coating.internalLabel}`, 'm2', quantities.paintIntArea, rates[coating.internalRateKey] * (ctx.paintFactor ? ctx.paintFactor.internal : 1));
  }
  if (coating.externalRateKey) {
    add('I-02', 'Surface protection', coating.externalLabel, 'm2', quantities.paintExtArea, rates[coating.externalRateKey] * (ctx.paintFactor ? ctx.paintFactor.external : 1));
  }
  if (quantities.insulArea > 0) {
    // Wool thickness follows the storage temperature, so a bitumen tank at
    // 150 C does not pay the same as a palm oil tank at 55 C.
    const tC = Number(fluid && fluid.tempC) || 30;
    const insulKey = tC > 100 ? 'insulate100' : tC >= 60 ? 'insulate60' : 'insulate';
    const insulMm = tC > 100 ? 100 : tC >= 60 ? 60 : 40;
    add('I-03', 'Surface protection', `Thermal insulation, mineral wool ${insulMm} mm with Al cladding (shell + roof)`, 'm2', quantities.insulArea, rates[insulKey]);
  }

  // J - welding & NDT
  add('J-01', 'Welding & NDT', 'Welding consumables & WPS/PQR qualification', 'kg', weld.consumablesKg, 480);
  add('J-02', 'Welding & NDT', 'Radiographic testing of butt welds', 'm', weld.rtLength, rates.ndtRT);
  add('J-03', 'Welding & NDT', 'Ultrasonic testing of T-joints / thick sections', 'm', weld.utLength, rates.ndtUT);
  add('J-04', 'Welding & NDT', 'Penetrant / magnetic particle testing', 'm', weld.ptLength, rates.ndtPT);
  add('J-05', 'Welding & NDT', 'Vacuum box testing of bottom lap welds', 'm', weld.vacuumLength, rates.vacuumBox);

  // K - testing & commissioning. The inspection scope module sets the water
  // volume, the survey points and the calibration steps, so the ITP tab and the
  // BOQ cannot quote different numbers.
  // The inspection lines come from the inspection module, which is also what
  // the ITP tab shows. One description and one quantity, in one place.
  for (const i of inspection.items) add(i.code, i.group, i.desc, i.unit, i.qty, i.rate);
  add('K-03', 'Testing & commissioning', 'Scaffolding, access & temporary works', 'm2', Math.PI * geo.D * geo.H * 0.85, rates.scaffold);
  add('K-04', 'Testing & commissioning', 'Pre-commissioning, drying, inerting & handover', 'lot', 1, 420000 + geo.working * 45);

  const subtotal = r2(items.reduce((a, i) => a + i.amount, 0), 0);
  // The removed share is summed first, then taken from the subtotal, so the two
  // halves add up to the subtotal exactly and no labour or plant is counted twice.
  const worksSubtotal = r2(items.reduce((a, i) => a + i.worksAmount, 0), 0);
  const supplySubtotal = r2(subtotal - worksSubtotal, 0);
  const engineering = r2(rates.engineering, 0);
  const mobilisation = r2(rates.mobilisation, 0);
  const contingency = r2(subtotal * 0.05, 0);
  const taxPct = Number(inp.taxPct);
  const taxable = subtotal + engineering + mobilisation + contingency;
  const tax = r2(taxable * (isNaN(taxPct) ? 0.18 : taxPct), 0);
  const total = r2(taxable + tax, 0);

  const groups = {};
  for (const i of items) groups[i.group] = r2((groups[i.group] || 0) + i.amount, 0);

  // ------------------------------------------------- discipline split & /tonne
  const discipline = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  const lineCount = { mechanical: 0, civil: 0, electrical: 0, instrument: 0 };
  for (const i of items) {
    discipline[i.discipline] += i.amount;
    lineCount[i.discipline] += 1;
  }
  const tonnes = Number(ctx.quantities && ctx.quantities.totalSteel) || 0;
  const mechShare = discipline.mechanical / Math.max(subtotal, 1);
  const indirects = engineering + mobilisation + contingency;
  // Mechanical-only rate carries its proportional share of engineering,
  // mobilisation and contingency, plus tax, so it is comparable with the all-in rate.
  const mechAllocated = discipline.mechanical + indirects * mechShare;
  const taxRate = isNaN(taxPct) ? 0.18 : taxPct;
  const mechAllIn = mechAllocated * (1 + taxRate);
  const disciplineRows = [
    { id: 'mechanical', label: 'Mechanical (tankage, appurtenances, painting, NDT, testing)', amount: r2(discipline.mechanical, 0), lines: lineCount.mechanical },
    { id: 'civil', label: 'Civil (foundation, ringwall, dyke / bund)', amount: r2(discipline.civil, 0), lines: lineCount.civil },
    { id: 'instrument', label: 'Instrumentation (gauges, switches, ATG, leak sensors)', amount: r2(discipline.instrument, 0), lines: lineCount.instrument },
    { id: 'electrical', label: 'Electrical (cathodic protection anodes, rectifier, test points)', amount: r2(discipline.electrical, 0), lines: lineCount.electrical },
  ].map((r) => ({ ...r, share: r2(r.amount / Math.max(subtotal, 1), 3) }));
  const rpt = (v) => (tonnes > 0 ? r2(v / tonnes, 0) : 0);

  // Only a tick that actually removed lines is reported. A service with no
  // lines in this tank (insulation on an uninsulated tank, for example) is not
  // shown as an exclusion of zero.
  const clientScope = CLIENT_SCOPE.filter((s) => scope[s.id] && excludedBy[s.id]).map((s) => ({
    id: s.id, label: s.label,
    amount: excludedBy[s.id].amount, lines: excludedBy[s.id].lines,
  }));
  const excludedTotal = r2(clientScope.reduce((a, s) => a + s.amount, 0), 0);

  // Shop-fabricated BOQ lines that are not brought out: tank steelwork (except
  // the vendor aluminium roof) and the shop-fabricated attachments. The BOQ tab
  // shows them as their own section with their weight.
  const fabricated = items.filter((i) => (i.group === 'Tank steelwork' && i.code !== 'A-08')
    || (i.group === 'Appurtenances' && SHOP_FABRICATED.has(i.code)));
  const fabricatedWeight = r2(fabricated.reduce((a, i) => a + (i.weight || 0), 0), 0);
  const weightTotal = r2(items.reduce((a, i) => a + (i.weight || 0), 0), 0);

  return {
    items, groups, subtotal, supplySubtotal, worksSubtotal, engineering, mobilisation, contingency, tax,
    fabricated, fabricatedWeight, weightTotal,
    taxPct: taxRate, total, coating, clientScope, excludedTotal,
    costPerM3: r2(total / Math.max(geo.working, 1), 0),
    currency: rates.currency, fx: rates.fx,
    discipline: disciplineRows,
    rates: {
      tonnes: r2(tonnes, 2),
      overall: rpt(total),                 // all-in, per tonne of steel
      overallDirect: rpt(subtotal),
      mechanical: rpt(mechAllIn),          // excluding civil, electrical and instruments
      mechanicalDirect: rpt(discipline.mechanical),
      civil: rpt(discipline.civil),
      instrument: rpt(discipline.instrument),
      mechanicalShare: r2(mechShare, 3),
      mechAllocated: r2(mechAllIn, 0),
      perM3: r2(total / Math.max(geo.working, 1), 0),
      basis: 'Per tonne of total steel (shell, bottom, roof, structure, stairs and handrail). Overall includes civil, systems, engineering, contingency and tax; mechanical excludes civil, electrical and instrumentation.',
    },
    steelCost: r2(items.filter((i) => ['Tank steelwork', 'Appurtenances', 'Seals'].includes(i.group)).reduce((a, i) => a + i.amount, 0), 0),
    civilCost: r2(items.filter((i) => i.group === 'Civil & foundation').reduce((a, i) => a + i.amount, 0), 0),
    mepCost: r2(items.filter((i) => ['Fire & foam', 'Cathodic protection', 'Leak detection', 'Welding & NDT', 'Testing & commissioning'].includes(i.group)).reduce((a, i) => a + i.amount, 0), 0),
  };
}

// --------------------------------------------------------- brought-out items
// Vendor-supplied proprietary equipment and assemblies (BOI). Everything else
// in the attachment register is fabricated in our own shop.
const SHOP_FABRICATED = new Set([
  'APP-03', 'APP-07', 'APP-08', 'APP-09', 'APP-11', 'APP-12', 'APP-13', 'APP-14', 'APP-15', 'APP-16',
  'APP-17', 'APP-18', 'APP-19', 'APP-20', 'APP-21', 'APP-33', 'APP-38', 'APP-39', 'APP-40', 'APP-41',
  'APP-42', 'APP-43', 'APP-44', 'APP-45', 'APP-46', 'APP-47', 'APP-48', 'APP-50', 'APP-52', 'APP-55',
  'APP-56', 'APP-58', 'APP-62',
]);

const BOI_FROM_BOQ = {
  'H-01': 'Rim seals', 'H-02': 'Rim seals',
  'E-01': 'Fire & foam equipment', 'E-02': 'Fire & foam equipment', 'E-03': 'Fire & foam equipment',
  'E-05': 'Fire & foam equipment', 'E-06': 'Fire & foam equipment', 'E-07': 'Fire & foam equipment',
  'F-01': 'Cathodic protection', 'F-02': 'Cathodic protection', 'F-03': 'Cathodic protection',
  'G-01': 'Leak detection & gauging', 'G-02': 'Leak detection & gauging',
  'G-03': 'Leak detection & gauging', 'G-04': 'Leak detection & gauging',
};

export function buildBoughtOut(ctx) {
  const { appurts, boq, quantities } = ctx;
  const byCode = new Map(boq.items.map((i) => [i.code, i]));
  const appByCode = new Map(appurts.map((a) => [a.code, a]));
  const items = [];

  for (const [code, group] of Object.entries(BOI_FROM_BOQ)) {
    const line = byCode.get(code);
    if (!line) continue;
    items.push({ category: group, code, desc: line.desc, spec: '', qty: line.qty, unit: line.unit, rate: line.supplyRate ?? line.rate, amount: line.supplyAmount ?? line.amount });
  }
  for (const a of appurts) {
    if (SHOP_FABRICATED.has(a.code)) continue;
    const line = byCode.get(a.code);
    if (!line) continue;
    items.push({ category: a.group, code: a.code, desc: a.desc, spec: a.spec, qty: line.qty, unit: line.unit, rate: line.supplyRate ?? line.rate, amount: line.supplyAmount ?? line.amount });
  }
  items.sort((a, b) => (a.category === b.category ? a.code.localeCompare(b.code) : a.category.localeCompare(b.category)));

  const cats = [...new Set(items.map((i) => i.category))];
  const groups = cats.map((c) => {
    const rows = items.filter((i) => i.category === c);
    return {
      category: c, count: rows.length,
      qty: r2(rows.reduce((a, i) => a + i.qty, 0), 1),
      amount: r2(rows.reduce((a, i) => a + i.amount, 0), 0),
    };
  }).sort((a, b) => b.amount - a.amount);
  const total = r2(items.reduce((a, i) => a + i.amount, 0), 0);
  const tonnes = Number(quantities && quantities.totalSteel) || 0;
  const fabricated = appurts.filter((a) => SHOP_FABRICATED.has(a.code)).map((a) => {
    const line = byCode.get(a.code);
    return { code: a.code, desc: a.desc, qty: line ? line.qty : a.qty, unit: a.unit, amount: line ? line.amount : r2(a.qty * a.rate, 0) };
  });

  return {
    items, groups, total,
    tonnes: r2(tonnes, 2),
    shareOfDirect: r2(total / Math.max(boq.subtotal, 1), 3),
    perTonne: tonnes > 0 ? r2(total / tonnes, 0) : 0,
    fabricated,
    notes: [
      'Brought-out items are proprietary equipment and vendor assemblies quoted against vendor offers; test at the vendor works where the ITP requires it.',
      'Plates, structural steel, nozzles, ladders, stairways, walkways, sumps, drain piping, foam dams and insulation clips are fabricated in our shop and are not in this list.',
      'Values are the budget rates carried in the BOQ. Replace them with firm vendor quotations and delivery dates before contract award.',
    ],
  };
}

export function compareCost(a, b) {
  return b.total - a.total;
}

// Stored-product database.
// G            = relative density (specific gravity) at storage temperature
// tempC        = typical storage temperature (deg C)
// flashC       = flash point (deg C), null when not applicable
// vpKPa        = vapour pressure at storage temperature (kPa abs)
// ca           = recommended corrosion allowance on wetted steel (mm)
// tankTypes    = recommended tank configurations, best first
// lining       = internal protection philosophy; "optional" means the base
//                price quotes bare steel and the lining is an extra
// polar        = water-miscible product: alcohol-resistant (AR-AFFF) foam required
// foam         = foam/fire protection required by product class
// heat         = product must be heated: steam coil or suction heater required
// insulate     = product must be kept warm: shell and roof insulation required
export const FLUIDS = [
  { id: 'crude', name: 'Crude Oil', group: 'Hydrocarbon', G: 0.87, tempC: 45, flashC: -10, vpKPa: 45, ca: 3.0, corr: 'Medium', tankTypes: ['efr-dd', 'efr', 'ifr-steel', 'fixed-cone'], lining: 'Epoxy (internal, optional)', foam: true, insulate: false, note: 'Sour crude: consider H2S service, PWHT and hardfacing of shell nozzles.' },
  { id: 'gasoline', name: 'Gasoline / Motor Spirit', group: 'Hydrocarbon', G: 0.74, tempC: 30, flashC: -43, vpKPa: 65, ca: 1.5, corr: 'Low', tankTypes: ['efr-dd', 'efr', 'ifr-steel', 'ifr-alu'], lining: 'Epoxy phenolic (optional)', foam: true, insulate: false, note: 'High vapour pressure: external floating roof or internal floating roof with vapour recovery.' },
  { id: 'naphtha', name: 'Naphtha', group: 'Hydrocarbon', G: 0.70, tempC: 30, flashC: -20, vpKPa: 55, ca: 1.5, corr: 'Low', tankTypes: ['efr-dd', 'efr', 'ifr-steel'], lining: 'Epoxy phenolic', foam: true, insulate: false, note: 'Very low flash point; inert gas / vapour balancing recommended.' },
  { id: 'jet', name: 'Jet A-1 / ATF', group: 'Hydrocarbon', G: 0.80, tempC: 30, flashC: 38, vpKPa: 8, ca: 1.5, corr: 'Low', tankTypes: ['efr', 'ifr-steel', 'fixed-cone'], lining: 'Epoxy (fuel resistant)', foam: true, insulate: false, note: 'Aviation fuel: stringent cleanliness, floating suction and water draw-off required.' },
  { id: 'kerosene', name: 'Kerosene', group: 'Hydrocarbon', G: 0.81, tempC: 30, flashC: 42, vpKPa: 5, ca: 1.5, corr: 'Low', tankTypes: ['efr', 'ifr-steel', 'fixed-cone'], lining: 'Epoxy (optional)', foam: true, insulate: false, note: '' },
  { id: 'diesel', name: 'Diesel / HSD', group: 'Hydrocarbon', G: 0.84, tempC: 30, flashC: 55, vpKPa: 1.5, ca: 2.0, corr: 'Low', tankTypes: ['fixed-cone', 'ifr-steel'], lining: 'Epoxy (optional)', foam: true, insulate: false, note: '' },
  { id: 'fueloil', name: 'Furnace / Fuel Oil', group: 'Hydrocarbon', G: 0.94, tempC: 60, flashC: 75, vpKPa: 0.4, ca: 2.5, corr: 'Medium', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Epoxy (optional)', foam: true, insulate: true, heat: true, note: 'Heated storage; insulation and steam coil / suction heater recommended.' },
  { id: 'lube', name: 'Lube Oil', group: 'Hydrocarbon', G: 0.89, tempC: 45, flashC: 165, vpKPa: 0.1, ca: 1.5, corr: 'Low', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Epoxy (optional)', foam: true, insulate: false, note: '' },
  { id: 'bitumen', name: 'Bitumen / Asphalt', group: 'Hydrocarbon', G: 1.01, tempC: 150, flashC: 230, vpKPa: 0.05, ca: 2.0, corr: 'Medium', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'None (heat resistant paint)', foam: false, insulate: true, heat: true, note: 'High temperature: thermal expansion, insulation, heating coils; check shell design temperature. No foam: at 150 C a foam blanket breaks down, so use shell cooling and steam smothering.' },
  { id: 'condensate', name: 'Gas Condensate', group: 'Hydrocarbon', G: 0.78, tempC: 30, flashC: -5, vpKPa: 70, ca: 2.0, corr: 'Low', tankTypes: ['efr-dd', 'efr', 'ifr-steel'], lining: 'Epoxy phenolic', foam: true, insulate: false, note: 'High vapour pressure; consider closed-loop vapour recovery.' },
  { id: 'ethanol', name: 'Ethanol', group: 'Chemical', G: 0.79, tempC: 30, flashC: 13, vpKPa: 8, ca: 1.5, corr: 'Low', tankTypes: ['ifr-steel', 'fixed-cone'], lining: 'Novolac epoxy', foam: true, polar: true, insulate: false, note: 'Water-miscible; avoid copper alloys; alcohol-resistant foam (AR-AFFF).' },
  { id: 'methanol', name: 'Methanol', group: 'Chemical', G: 0.79, tempC: 30, flashC: 11, vpKPa: 17, ca: 1.5, corr: 'Low', tankTypes: ['ifr-steel', 'fixed-cone'], lining: 'Novolac epoxy', foam: true, polar: true, insulate: false, note: 'Toxic; alcohol-resistant foam, closed gauging.' },
  { id: 'benzene', name: 'Benzene', group: 'Chemical', G: 0.88, tempC: 30, flashC: -11, vpKPa: 12, ca: 1.5, corr: 'Low', tankTypes: ['ifr-steel', 'fixed-cone'], lining: 'Epoxy phenolic', foam: true, insulate: false, note: 'Carcinogenic: double seal, vapour recovery, emission control mandatory.' },
  { id: 'toluene', name: 'Toluene / Xylene', group: 'Chemical', G: 0.87, tempC: 30, flashC: 4, vpKPa: 4, ca: 1.5, corr: 'Low', tankTypes: ['ifr-steel', 'fixed-cone'], lining: 'Epoxy phenolic', foam: true, insulate: false, note: '' },
  { id: 'palm', name: 'Palm / Vegetable Oil', group: 'Food grade', G: 0.92, tempC: 55, flashC: 250, vpKPa: 0.02, ca: 1.0, corr: 'Low', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Food grade epoxy', foam: false, insulate: true, heat: true, note: 'Heated, food-grade lining, no copper contact.' },
  { id: 'biodiesel', name: 'Biodiesel (FAME)', group: 'Chemical', G: 0.88, tempC: 40, flashC: 130, vpKPa: 0.1, ca: 1.5, corr: 'Low', tankTypes: ['fixed-cone', 'ifr-steel'], lining: 'Novolac epoxy', foam: true, polar: true, insulate: false, note: 'Solvent attack on some elastomers; use FKM seals.' },
  { id: 'water', name: 'Water / Fire Water', group: 'Water', G: 1.0, tempC: 30, flashC: null, vpKPa: 4.2, ca: 2.0, corr: 'Medium', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Epoxy (potable grade if required)', foam: false, insulate: false, note: '' },
  { id: 'effluent', name: 'Effluent / Waste Water', group: 'Water', G: 1.02, tempC: 35, flashC: null, vpKPa: 5.6, ca: 3.0, corr: 'High', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Glass-flake vinyl ester', foam: false, insulate: false, note: 'Aggressive service: heavy lining, CP on wetted bottom, vent scrubber.' },
  { id: 'brine', name: 'Brine / Saline Water', group: 'Water', G: 1.12, tempC: 35, flashC: null, vpKPa: 5.6, ca: 4.0, corr: 'High', tankTypes: ['fixed-cone'], lining: 'Glass-flake vinyl ester', foam: false, insulate: false, note: 'High chloride: duplex or fully lined carbon steel; internal CP recommended.' },
  { id: 'h2so4', name: 'Sulphuric Acid 98%', group: 'Chemical', G: 1.84, tempC: 30, flashC: null, vpKPa: 0.01, ca: 3.0, corr: 'High', tankTypes: ['fixed-cone'], lining: 'Acid-proof brick / PVDF', foam: false, insulate: false, note: 'Carbon steel acceptable for 98% H2SO4 with velocity control; never dilute in tank.' },
  { id: 'hcl', name: 'Hydrochloric Acid 32%', group: 'Chemical', G: 1.16, tempC: 30, flashC: null, vpKPa: 0.05, ca: 4.0, corr: 'High', tankTypes: ['fixed-cone'], lining: 'Rubber lined / FRP', foam: false, insulate: false, note: 'Carbon steel requires rubber lining + brick; vent scrubber essential.' },
  { id: 'naoh', name: 'Caustic Soda 50%', group: 'Chemical', G: 1.52, tempC: 45, flashC: null, vpKPa: 0.1, ca: 2.0, corr: 'High', tankTypes: ['fixed-cone'], lining: 'None (CS) with stress relief', foam: false, insulate: false, note: 'Caustic stress corrosion cracking: PWHT of welds, no copper. No insulation or heater: storage stays above the 12 C crystallisation point, so heat tracing is added only where the site is colder.' },
  { id: 'ammonia', name: 'Ammonia Water 25%', group: 'Chemical', G: 0.91, tempC: 30, flashC: null, vpKPa: 30, ca: 2.0, corr: 'Medium', tankTypes: ['fixed-cone'], lining: 'Epoxy', foam: false, insulate: false, note: '' },
  { id: 'phosphoric', name: 'Phosphoric Acid 75%', group: 'Chemical', G: 1.58, tempC: 35, flashC: null, vpKPa: 0.02, ca: 3.0, corr: 'High', tankTypes: ['fixed-cone'], lining: 'Rubber / FRP', foam: false, insulate: true, note: '' },
  { id: 'meg', name: 'MEG / Glycol', group: 'Chemical', G: 1.11, tempC: 35, flashC: 111, vpKPa: 0.01, ca: 1.5, corr: 'Low', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Epoxy (optional)', foam: true, polar: true, insulate: false, note: '' },
  { id: 'molasses', name: 'Molasses / Syrup', group: 'Food grade', G: 1.40, tempC: 45, flashC: null, vpKPa: 0.01, ca: 2.0, corr: 'Medium', tankTypes: ['fixed-cone'], lining: 'Food grade epoxy', foam: false, insulate: true, heat: true, note: 'Viscous: large suction nozzle, steep bottom slope.' },
  { id: 'def', name: 'Urea Solution (DEF) 32%', group: 'Chemical', G: 1.09, tempC: 30, flashC: null, vpKPa: 3.0, ca: 1.5, corr: 'Medium', tankTypes: ['fixed-cone', 'fixed-dome'], lining: 'Stainless / epoxy', foam: false, insulate: false, note: 'Use 304L or lined CS; temperature control below 40 C.' },
];

export function findFluid(id) {
  return FLUIDS.find((f) => f.id === id) || FLUIDS[0];
}

export function fluidGroups() {
  return [...new Set(FLUIDS.map((f) => f.group))];
}

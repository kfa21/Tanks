// Painting and blasting plan.
//
// The plan turns the selected client coating specification and the stored
// product into the work the site has to do: preparation grade and profile, blast
// media and hours, every coat with its dry film thickness and paint volume, the
// application limits, the inspection records and the cost the BOQ carries for
// the same areas. The external and internal areas are the ones the BOQ prices
// (lines I-01 and I-02), so the plan and the price cannot disagree.
import { buildCoating } from '../data/standards.js';
import { findPaintClient } from '../data/paintSpecs.js';
import { r2 } from './core.js';

// Paint use: litres = area × DFT / (10 × volume solids %), plus overspray loss.
const LOSS = 1.25;          // 25% overspray, pot life and wastage
const VS_PCT = 65;          // volume solids of a high-build epoxy, 65%
const BLAST_KG_M2 = 35;     // copper slag to Sa 2½ with a 50–85 µm profile
const BLAST_M2_H = 25;      // one nozzle, one operator
const SPRAY_M2_H = 40;      // one sprayer on a large flat surface

// Internal systems by resin family. The client specification sets the
// preparation; the product sets the coats.
const INTERNAL_SYSTEMS = {
  epoxy: {
    system: 'High-build epoxy tank lining',
    coats: [
      { product: 'Epoxy primer / stripe coat', dft: 100 },
      { product: 'High-build epoxy lining, light colour', dft: 100 },
      { product: 'High-build epoxy lining, light colour', dft: 100 },
    ],
  },
  phenolic: {
    system: 'Epoxy phenolic tank lining',
    coats: [
      { product: 'Epoxy phenolic primer', dft: 125 },
      { product: 'Epoxy phenolic lining', dft: 125 },
      { product: 'Epoxy phenolic lining', dft: 100 },
    ],
  },
  novolac: {
    system: 'Novolac epoxy tank lining',
    coats: [
      { product: 'Novolac epoxy primer', dft: 150 },
      { product: 'Novolac epoxy lining', dft: 150 },
      { product: 'Novolac epoxy lining', dft: 100 },
    ],
  },
  food: {
    system: 'Food-grade epoxy tank lining',
    coats: [
      { product: 'Food-grade epoxy primer', dft: 100 },
      { product: 'Food-grade epoxy lining', dft: 100 },
      { product: 'Food-grade epoxy lining', dft: 100 },
    ],
  },
  glassflake: {
    system: 'Glass-flake vinyl ester lining',
    coats: [
      { product: 'Vinyl ester primer', dft: 100 },
      { product: 'Glass-flake vinyl ester lining', dft: 300 },
      { product: 'Glass-flake vinyl ester lining', dft: 300 },
    ],
  },
  heat: {
    system: 'Heat-resistant aluminium paint',
    coats: [
      { product: 'Silicone aluminium heat-resistant paint', dft: 25 },
      { product: 'Silicone aluminium heat-resistant paint', dft: 25 },
    ],
  },
};

const SPECIAL = {
  rubber: 'Soft rubber lining, 4 mm, with brick or tile protection. A specialist lining contractor applies it; the plan does not break it into coats.',
  brick: 'Acid-proof brick lining on a membrane. A specialist contractor applies it; the plan does not break it into coats.',
  none: '',
};

const dftOf = (coats) => coats.reduce((a, c) => a + Number(c.dft || 0), 0);

// The BOQ painting rate was set for a 300 µm three-coat system at Sa 2½. A
// client system with a different DFT or a white-metal blast costs more or less,
// so the rate is scaled by the DFT ratio and a Sa 3 surcharge. This keeps the
// picked client specification in the price, not only on the plan page.
export function paintRateFactor(inp, fluid, mat) {
  const coating = buildCoating(mat, fluid);
  const spec = findPaintClient(inp.paintSpec, inp.country, inp.client);
  const hot = coating.external === 'hot';
  const sa3 = String(spec.prep.grade || '').includes('Sa 3');
  const extDft = hot ? 50 : dftOf(spec.external.coats);
  const ext = Math.min(1.8, Math.max(0.7, extDft / (hot ? 50 : 300))) * (sa3 ? 1.12 : 1);
  const intDef = INTERNAL_SYSTEMS[coating.internal];
  const intDft = intDef ? dftOf(intDef.coats) : 0;
  const int = intDef
    ? Math.min(1.8, Math.max(0.7, intDft / (coating.internal === 'heat' ? 50 : 300))) * (sa3 ? 1.12 : 1)
    : 1;
  return { external: r2(ext, 3), internal: r2(int, 3), externalDft: extDft, internalDft: intDft, spec: spec.id };
}
const litresOf = (area, dft) => r2(((Number(area) || 0) * (Number(dft) || 0) * LOSS) / (10 * VS_PCT), 0);

function coatRows(coats, area) {
  let no = 0;
  return coats.map((c) => {
    no += 1;
    return {
      no, product: c.product, dft: c.dft, area: r2(area, 0),
      litres: litresOf(area, c.dft),
      note: no === 1 ? 'Stripe coat on welds, edges, corners and nuts before the full coat' : '',
    };
  });
}

export function buildPaintPlan(ctx) {
  const { inp, geo, fluid, mat, quantities, boq, resources } = ctx;
  const coating = buildCoating(mat, fluid);
  const spec = findPaintClient(inp.paintSpec, inp.country, inp.client);
  const extArea = Number(quantities.paintExtArea) || 0;
  const intArea = Number(quantities.paintIntArea) || 0;
  const hot = coating.external === 'hot';
  const stainless = coating.external === 'stainless';
  const tempC = Number(fluid && fluid.tempC) || 30;

  // The heat-resistant finish replaces the client system on a hot tank: no
  // epoxy or polyurethane holds above about 120 °C.
  const externalCoats = hot
    ? [{ product: 'Silicone aluminium heat-resistant paint', dft: 25 }, { product: 'Silicone aluminium heat-resistant paint', dft: 25 }]
    : spec.external.coats;
  const externalSystem = hot
    ? 'Heat-resistant aluminium, 2 coats (client epoxy system does not apply above 120 °C)'
    : spec.external.system;

  const internalKey = coating.internal;
  const internalDef = INTERNAL_SYSTEMS[internalKey] || null;
  const internalPrepHard = spec.internal && spec.internal.prep ? spec.internal.prep : { grade: 'Sa 2½', profile: '50–75 µm' };
  const internal = stainless || internalKey === 'none' || !internalDef
    ? {
      required: false,
      system: stainless ? 'No lining: stainless wetted surface (mill finish)' : internalKey === 'none' ? 'No internal lining: bare steel with corrosion allowance' : 'Special lining',
      special: SPECIAL[internalKey] || '', coats: [], dft: 0, litres: 0,
      prep: null,
      why: stainless
        ? 'The plate is stainless, so the wetted surface needs no coating. Passivate the welds and keep the surface clean.'
        : internalKey === 'none'
          ? `The product data lists the lining as optional. The base price quotes bare steel; add a lining only where the product or the client asks for it.`
          : `${SPECIAL[internalKey] || 'A specialist lining applies.'}`,
    }
    : {
      required: true,
      system: internalDef.system,
      special: '',
      coats: coatRows(internalDef.coats, intArea),
      dft: dftOf(internalDef.coats),
      litres: r2(internalDef.coats.reduce((a, c) => a + litresOf(intArea, c.dft), 0), 0),
      prep: { grade: internalPrepHard.grade, profile: internalPrepHard.profile },
      why: `${fluid.name}: ${String(fluid.lining || '').toLowerCase()}. ${internalPrepHard.note || ''}`.trim(),
    };

  const externalCoatRows = stainless ? [] : coatRows(externalCoats, extArea);
  const externalDft = stainless ? 0 : dftOf(externalCoats);
  const externalLitres = stainless ? 0 : r2(externalCoats.reduce((a, c) => a + litresOf(extArea, c.dft), 0), 0);

  // ---------------------------------------------------------------- blasting
  const intBlast = internal.required;
  const blastArea = r2((stainless ? extArea : extArea) + (intBlast ? intArea : 0), 0);
  const blastKg = r2(blastArea * BLAST_KG_M2, 0);
  const blastHours = r2(blastArea / (BLAST_M2_H * 2), 0);   // two nozzles
  const paintArea = r2((stainless ? 0 : extArea) + (intBlast ? intArea : 0), 0);
  const paintHours = r2(paintArea / SPRAY_M2_H, 0);
  const shift = Number(inp.hoursPerDay) || 12;
  const blast = {
    grade: spec.prep.grade,
    profile: spec.prep.profile,
    salt: spec.prep.salt,
    media: 'Copper slag or garnet, 30–60 mesh, dry and oil-free',
    consumption: BLAST_KG_M2,
    area: blastArea,
    kg: blastKg,
    tonnes: r2(blastKg / 1000, 1),
    nozzles: 2,
    compressor: '2 × 500 cfm diesel compressors with dryer and receiver',
    production: BLAST_M2_H,
    hours: blastHours,
    days: Math.max(1, Math.ceil(blastHours / (2 * shift))),
    standard: 'SSPC-SP 10 / NACE No. 2 (Sa 2½), profile to ISO 8503 comparator',
    reclaim: 'Spent abrasive and dust removed before the first coat; no grit left in the tank.',
  };

  // ------------------------------------------------------------ cost & rates
  const boqItem = (code) => (boq && boq.items ? boq.items.find((i) => i.code === code) : null);
  const extItem = boqItem('I-02');
  const intItem = internal.required ? boqItem('I-01') : null;
  const amountOf = (item) => (item ? r2(item.amount, 0) : 0);
  const cost = r2(amountOf(extItem) + amountOf(intItem), 0);
  const externalRate = extItem && extArea > 0 ? r2(extItem.amount / extArea, 0) : 0;

  // ------------------------------------------------------------- the records
  const qc = [
    { no: 'P-01', check: 'Pre-blast condition', standard: 'SSPC-SP 1 / SSPC-SP 2', record: 'Photograph, surface temperature and dew point log' },
    { no: 'P-02', check: 'Blast cleanliness', standard: blast.standard, record: 'Visual to ISO 8501-1, one comparator photograph per 50 m²' },
    { no: 'P-03', check: 'Anchor profile', standard: 'ISO 8503-1 / -2, 50–85 µm', record: 'Profile gauge or replica tape, three readings per 10 m²' },
    { no: 'P-04', check: 'Soluble salts', standard: 'ISO 8502-6 / -9, chloride below limit', record: 'Bresle test before the first coat on every start-up area' },
    { no: 'P-05', check: 'Climatic conditions', standard: 'RH ≤ 85%, steel ≥ dew point + 3 °C', record: 'Reading at the start, middle and end of every shift' },
    { no: 'P-06', check: 'Wet and dry film thickness', standard: 'SSPC-PA 2, 80–20 rule', record: 'Five gauge readings per 10 m², per coat, in a dated sheet' },
    { no: 'P-07', check: 'Holiday test (immersed side)', standard: 'High-voltage detector, 1.5 kV/mm of DFT', record: '100% of the wetted surface and every weld' },
    { no: 'P-08', check: 'Adhesion', standard: 'ASTM D3359 method A or D', record: 'One test per 100 m² and on every repair' },
    { no: 'P-09', check: 'Stripe coats', standard: 'Specification requirement', record: 'Weld seams, edges, corners, nuts and ladder contacts' },
    { no: 'P-10', check: 'Cure before service', standard: 'Maker data sheet, full cure', record: 'Solvent rub test; no product before full cure' },
  ];

  const limits = [
    ['Relative humidity', '85% maximum at the surface'],
    ['Steel temperature', '3 °C above the dew point, and 5–50 °C for the products'],
    ['Wind', 'Below 15 km/h for spray; use screens above that'],
    ['Recoat window', 'Within the maker data sheet window; key the surface if it is exceeded'],
    ['Ventilation', 'Confined-space extraction inside the tank, LEL below 10% before entry'],
    ['Surfaces', 'All welds, sharp edges and spatter dressed before blast (SSPC-SP 2)'],
  ];

  const sequence = [
    { no: 1, step: 'Fabrication and weld completion', detail: 'All welds, brackets and appurtenances finished and accepted. No coating before the weld and NDT sign-off.' },
    { no: 2, step: 'Surface preparation', detail: 'Degrease, remove weld spatter and sharp edges, then blast to the grade above. Prime within 4 h in a coastal site.' },
    { no: 3, step: 'Stripe coats', detail: 'Brush a stripe coat on every weld, edge, corner, nut and ladder contact before the full coat.' },
    { no: 4, step: 'External coats', detail: externalSystem },
    { no: 5, step: 'Internal lining', detail: internal.required ? `${internal.system} — ${internal.coats.length} coats, ${internal.dft} µm total` : internal.system },
    { no: 6, step: 'Inspection and release', detail: 'DFT, holiday and adhesion records signed before the tank is closed, insulated or filled.' },
    { no: 7, step: 'Touch-up and handover', detail: 'Every lift, weld and transport mark repaired with the same system before handover.' },
  ];

  return {
    spec: {
      id: spec.id, name: spec.name, short: spec.short, reference: spec.reference,
      source: spec.source, verified: spec.verified, auto: spec.auto, pickedBy: spec.pickedBy || 'engineer',
    },
    product: { name: fluid.name, tempC, lining: String(fluid.lining || ''), internalKey },
    prep: spec.prep,
    external: {
      required: !stainless, system: externalSystem, coats: externalCoatRows,
      dft: externalDft, area: stainless ? 0 : r2(extArea, 0), litres: externalLitres,
      rate: externalRate, amount: amountOf(extItem),
    },
    internal,
    blast,
    paint: { area: paintArea, hours: paintHours, days: Math.max(1, Math.ceil(paintHours / Math.max(1, 2 * shift))) },
    limits,
    qc,
    sequence,
    cost: {
      external: amountOf(extItem), internal: amountOf(intItem), total: cost,
      perM2: paintArea > 0 ? r2(cost / paintArea, 0) : 0,
    },
    resources: resources ? { painters: resources.manpower.filter((r) => /painter|blaster/i.test(r.trade)).map((r) => ({ id: r.id, trade: r.trade, qty: r.qty, days: r.days, amount: r.amount })) } : { painters: [] },
    warnings: [
      ...(spec.verified ? [] : [`The ${spec.short} coating schedule is not verified. This plan uses ISO 12944 C5-M practice. Confirm the client's current specification before order.`]),
      ...(tempC > 120 ? ['The stored product is above 120 °C: the epoxy and polyurethane system does not apply. A heat-resistant aluminium finish is used instead.'] : []),
      ...(stainless ? ['Stainless surface: no blast, no lining and no paint on the wetted side; passivate the welds.'] : []),
      ...(String(spec.prep.grade).includes('Sa 3') ? ['This client asks for Sa 3 (white metal), not Sa 2½: allow more blast media and time per square metre.'] : []),
    ],
    basis: [
      `Surface preparation follows ${spec.reference}.`,
      'Paint volume is area × DFT ÷ (10 × volume solids in percent), plus 25% overspray and wastage, at 65% volume solids.',
      'Blast media is 35 kg per m² of prepared surface; spent grit is removed before the first coat.',
      'The cost is the amount the BOQ carries on lines I-01 (internal) and I-02 (external) for the same areas, so the plan and the price use one figure.',
    ],
  };
}

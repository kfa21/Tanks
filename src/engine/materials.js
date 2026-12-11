// Plate material advice. Two rules only:
//  1. the product decides the grade (stainless wetted surface, low temperature),
//  2. the shell thickness decides between A283 Gr C and A516 Gr 70.
// Every grade is priced on the same shell geometry, so the thickness saving and
// the plate-rate premium of the stronger grade are compared on one line.
import { MATERIALS, buildCoating } from '../data/standards.js';
import { buildShell, r2 } from './core.js';

// Plate rate per kg before any BOQ override.
function plateRate(id, rates) {
  if (String(id).startsWith('A240')) return rates.ssPlate || 520;
  if (/^A516/.test(String(id))) return rates.steelPlate516 || 132;
  return rates.steelPlate || 118;
}

export function buildMaterialAdvice(geo, inp, shell, fluid, mat, rates, paintIntArea) {
  const tempC = Number(fluid && fluid.tempC) || 30;
  const liningArea = Number(paintIntArea) || 0;

  const rows = MATERIALS.map((m) => {
    const s = buildShell(geo, inp, m);
    const tonnes = r2(s.shellWeight / 1000, 2);
    const coating = buildCoating(m, fluid);
    const internalRate = coating.internalRateKey ? Number(rates[coating.internalRateKey]) || 0 : 0;
    const lining = r2(liningArea * internalRate, 0);
    const rate = plateRate(m.id, rates);
    const shellCost = r2(tonnes * rate, 0);
    const cost = r2(shellCost + lining, 0);
    return {
      id: m.id, name: m.name, Sd: m.Sd, St: m.St, minT: m.minT,
      maxT: s.maxT, tonnes, rate, shellCost, lining, cost,
      tempOK: m.minT <= tempC + 0.001,
      stainless: coating.stainless,
      liningLabel: coating.internal === 'none' ? 'none' : coating.internalLabel,
      status: 'Acceptable', delta: 0,
    };
  });

  const byId = (id) => rows.find((r) => r.id === id) || rows[0];
  const base = byId('A283-C');
  const a516 = byId('A516-70');
  const stainlessWanted = /stainless/i.test(String((fluid && fluid.lining) || ''));
  const currentRow = byId(mat.id);

  let recommended = 'A283-C';
  let why = '';
  if (stainlessWanted && stainlessWantedIsSuitable(fluid)) {
    recommended = 'A240-304L';
    why = `${fluid.name} calls for a stainless wetted surface. 304L removes the internal lining and its maintenance; it costs ${money(base.cost - byId('A240-304L').cost, rates)} more on the shell and lining compared with A283 Gr C.`;
  } else if (tempC <= -20) {
    recommended = 'A516-70';
    why = `Storage temperature ${tempC} °C is below the impact limit of A283 Gr C; A516 Gr 70 is impact tested to ${byId('A516-70').minT} °C.`;
  } else if (base.maxT >= 16) {
    recommended = 'A516-70';
    const savedT = r2(base.tonnes - a516.tonnes, 1);
    why = `Bottom course is ${base.maxT} mm in A283 Gr C. A516 Gr 70 has Sd ${a516.Sd} MPa against ${base.Sd} MPa, so the same courses fall to ${a516.maxT} mm and the shell loses ${savedT} t. At the ${a516.rate} Rs/kg plate rate it is ${money(a516.cost - base.cost, rates)} against A283 Gr C.`;
  } else {
    recommended = 'A283-C';
    why = `Bottom course is ${base.maxT} mm in A283 Gr C. Below 16 mm the stronger grade does not pay for its higher plate rate, so A283 Gr C stays the base.`;
  }

  const recRow = byId(recommended);
  rows.forEach((r) => {
    r.delta = r2(r.cost - currentRow.cost, 0);
    r.status = r.id === recommended ? 'Recommended' : r.tempOK ? 'Acceptable' : 'Not suitable';
  });

  return {
    recommended, recommendedName: recRow.name, recommendedRow: recRow,
    current: mat.id, currentName: mat.name,
    overridden: mat.id !== recommended,
    ok: mat.id === recommended,
    why,
    shortWhy: recommended === 'A283-C'
      ? 'A283 Gr C is enough at this thickness and product.'
      : recommended === 'A516-70'
        ? `A516 Gr 70 cuts the ${base.maxT} mm shell to ${a516.maxT} mm.`
        : `${recRow.name} suits this product without a lining.`,
    rows,
    shellSavingT: r2(base.tonnes - recRow.tonnes, 1),
    saving: r2(currentRow.cost - recRow.cost, 0),
    notes: [
      'Every grade is run through the same API 650 one-foot method and the same geometry, so only the stress values and the plate rate change.',
      'Stainless is quoted with no internal lining and no external paint. A516 Gr 70 carries the same coating as A283 Gr C.',
      'Confirm the grade against the design metal temperature, the impact-test requirement and the client specification before order.',
    ],
  };
}

// Stainless is a wetted-surface answer for water, food and DEF service. It is not
// offered for acids and chloride brine, where a lining or duplex plate is the
// correct answer.
function stainlessWantedIsSuitable(fluid) {
  if (!fluid) return false;
  const id = String(fluid.id || '');
  if (['hcl', 'h2so4', 'brine'].includes(id)) return false;
  return id === 'def' || fluid.group === 'Food grade' || fluid.group === 'Water';
}

function money(v, rates) {
  const cur = (rates && rates.currency) || 'INR';
  const fx = Number(rates && rates.fx) || 1;
  const x = Math.abs(Number(v) || 0) * fx;
  if (cur === 'INR') {
    if (x >= 1e5) return `Rs ${(x / 1e5).toFixed(2)} L`;
    return `Rs ${Math.round(x).toLocaleString('en-IN')}`;
  }
  const dec = x < 100 ? 3 : x < 10000 ? 2 : 0;
  return `${cur} ${x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
}

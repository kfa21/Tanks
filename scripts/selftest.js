// Engine self-test: run a few representative designs and print the key numbers.
// Usage: bun scripts/selftest.js
import { computeDesign, optimizeDesign, defaultInput, normalizeInput } from '../src/engine/index.js';
import { annularTableThickness } from '../src/engine/core.js';
import { nozzleReinforcement, neckMin, manholeNeckMin, seamSpacing } from '../src/engine/openings.js';
import { providedZ, findGirder, bandWidth, ringRule } from '../src/data/girders.js';
import { stainlessDesignStress, annexMDesignStress } from '../src/data/standards.js';

const cases = [
  { name: 'Diesel 5000 m3 fixed cone', raw: { fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone' } },
  { name: 'Crude 40000 m3 EFR', raw: { fluidId: 'crude', volume: 40000, tankType: 'efr' } },
  { name: 'Gasoline 10000 m3 IFR alu', raw: { fluidId: 'gasoline', volume: 10000, tankType: 'ifr-alu' } },
  { name: 'Water 500 m3 dome', raw: { fluidId: 'water', volume: 500, tankType: 'fixed-dome' } },
  { name: 'H2SO4 200 m3 override D/H', raw: { fluidId: 'h2so4', volume: 200, tankType: 'fixed-cone', overrideD: 6, overrideH: 9 } },
];

let failed = 0;
for (const c of cases) {
  const d = computeDesign({ ...defaultInput(), ...c.raw });
  const finite = (v) => Number.isFinite(v);
  const sanity = [
    ['D', d.geo.D], ['H', d.geo.H], ['working', d.geo.working], ['shell t', d.shell.maxT],
    ['steel t', d.quantities.totalSteel], ['boq total', d.boq.total], ['weld m', d.weld.totalLength],
    ['project days', d.schedule.projectDur], ['tasks', d.schedule.tasks.length], ['itp', d.docs.itp.length],
    ['plates', d.layouts.summary.shellPlates], ['foam L/min', d.fire.foamSolution],
    ['turnkey', d.proposal.options[2].amount], ['attachments', d.proposal.attachments.length],
    ['sourcing options', d.proposal.sourcing.options.length],
    ['normal vent', d.venting.qOut], ['emergency vent', d.venting.fireFlow], ['wetted area', d.venting.wettedArea],
  ];
  const bad = sanity.filter(([, v]) => !finite(v) || v < 0);
  const courseT = d.shell.courses.map((x) => x.t);
  const monotonic = courseT.every((t, i) => i === 0 || t <= courseT[i - 1] + 0.001);
  const capOK = Math.abs(d.geo.capacity - (Math.PI * d.geo.D ** 2 / 4) * d.geo.H) < 1;
  console.log(`\n=== ${c.name}`);
  console.log(`D=${d.geo.D} m  H=${d.geo.H} m  courses=${d.geo.nCourses}  t=${courseT.join('/')} mm  min governing`);
  console.log(`gross=${d.geo.capacity.toFixed(0)} m3  working=${d.geo.working.toFixed(0)} m3  steel=${d.quantities.totalSteel} t`);
  console.log(`cost=${Math.round(d.boq.total * d.boq.fx).toLocaleString()} ${d.boq.currency}  (${Math.round(d.boq.costPerM3 * d.boq.fx).toLocaleString()}/m3)  items=${d.boq.items.length}  fx=${d.boq.fx}`);
  console.log(`weld=${d.weld.totalLength} m  NDT RT=${d.weld.rtLength} m  consumables=${d.weld.consumablesKg} kg`);
  console.log(`schedule=${d.schedule.projectDur} d  critical=${d.schedule.critical.join(',')}`);
  console.log(`foundation concrete=${d.civil.concreteM3} m3  bearing util=${(d.civil.util * 100).toFixed(0)}%  bund=${d.bund.capacity} m3`);
  console.log(`anchors=${d.anchor.required ? d.anchor.n + 'x' + d.anchor.dia : 'none'}  uplift=${d.anchor.uplift} kN`);
  console.log(`plates: shell=${d.layouts.summary.shellPlates} bottom=${d.layouts.summary.bottomPlates} roof=${d.layouts.summary.roofPlates} heaviest=${d.layouts.summary.heaviestPlate} kg`);
  console.log(`governed by: ${d.shell.courses[0].governedBy}`);
  console.log(`proposal: method=${d.proposal.construction.recommendation.methodId} roof=${d.proposal.construction.roofId} sourcing=${d.proposal.sourcing.bestId}->${d.proposal.sourcing.recommendedId} (${d.proposal.sourcing.savingPct}%) attach=${d.proposal.attachments.length} turnkey=${Math.round(d.proposal.options[2].amount * d.boq.fx).toLocaleString()}`);
  if (bad.length) { console.log('  FAIL non-finite:', bad); failed++; }
  if (!monotonic) { console.log('  FAIL thickness not monotonic'); failed++; }
  if (!capOK) { console.log('  FAIL capacity mismatch'); failed++; }
  if (!(d.boq.total > 0)) { console.log('  FAIL zero cost'); failed++; }
}

// Attachment register coverage
const requiredGroups = ['D-doors, manways & access', 'Nozzles & connections', 'Relief & pressure protection',
  'Level & instrumentation', 'Roof ladders & access', 'Shell ladders & stairways', 'Sumps & drains'];
for (const c of cases) {
  const d = computeDesign({ ...defaultInput(), ...c.raw });
  const groups = new Set(d.appurts.map((a) => a.group));
  const missing = requiredGroups.filter((g) => !groups.has(g));
  const codes = d.appurts.map((a) => a.code);
  const dupes = codes.filter((code, i) => codes.indexOf(code) !== i);
  const totals = d.appurts.reduce((x, a) => x + a.qty * a.rate, 0);
  console.log(`attachments: ${d.appurts.length} lines in ${groups.size} groups, value ${Math.round(totals).toLocaleString()} INR`);
  if (missing.length) { console.log('  FAIL missing attachment groups:', missing); failed++; }
  if (dupes.length) { console.log('  FAIL duplicate attachment codes:', dupes); failed++; }
  if (!(d.appurts.length >= 40)) { console.log('  FAIL too few attachment lines'); failed++; }
  if (!(d.venting.qOut > 0) || !(d.venting.fireFlow > 0)) { console.log('  FAIL venting not computed'); failed++; }
}
// Double-deck floating roof, product linkage, rate per tonne and brought-out items
const dd = computeDesign({ ...defaultInput(), fluidId: 'gasoline', volume: 20000, tankType: 'efr-dd' });
console.log(`\ndouble-deck roof: ${dd.roof.shape} | decks ${dd.roof.decks} | rim ${dd.roof.rimDepth} m | ${dd.roof.compartments} compartments | ${Math.round(dd.roof.weight)} kg`);
console.log(`roof selection (gasoline): recommended ${dd.roofSel.recommended} | selected ${dd.tt.id} | suitable ${dd.roofSel.ok}`);
if (!dd.roof.doubleDeck || dd.roof.decks !== 2 || !(dd.roof.lowerDeckT > 0)) { console.log('  FAIL double-deck roof not modelled'); failed++; }
if (!(dd.roof.compartments >= 12) || !(dd.roof.bulkheads >= 16)) { console.log('  FAIL double-deck compartments missing'); failed++; }
if (dd.roofSel.recommended !== 'efr-dd' || !dd.roofSel.ok) { console.log('  FAIL roof not linked to product usage'); failed++; }
if (!(dd.roofSel.rows.length >= 5)) { console.log('  FAIL roof option evaluation missing'); failed++; }
if (!dd.layouts.roofSchedule.doubleDeck || !(dd.layouts.roofSchedule.rimDepth >= 1000)) { console.log('  FAIL deck layout not double deck'); failed++; }
const deckCheck = dd.checks.find((c) => /roof deck plate/i.test(c.item));
console.log(`deck plate check: ${deckCheck ? `${deckCheck.required} / ${deckCheck.provided} ${deckCheck.ok ? 'PASS' : 'CHECK'}` : 'missing'}`);
if (!deckCheck) { console.log('  FAIL floating roof deck check missing'); failed++; }
else if (!deckCheck.ok) { console.log('  FAIL compliant floating roof deck flagged'); failed++; }

const r = dd.boq.rates;
const discSum = dd.boq.discipline.reduce((a, x) => a + x.amount, 0);
const mechOnly = dd.boq.discipline.find((x) => x.id === 'mechanical').amount;
console.log(`rates/tonne: overall ${Math.round(r.overall * dd.boq.fx * 1000) / 1000} | mechanical ${Math.round(r.mechanical * dd.boq.fx * 1000) / 1000} | direct mech ${Math.round(r.mechanicalDirect * dd.boq.fx * 1000) / 1000} ${dd.boq.currency}/t on ${r.tonnes} t`);
if (!(r.overall > 0) || !(r.mechanical > 0)) { console.log('  FAIL rate per tonne not computed'); failed++; }
if (!(r.mechanical < r.overall)) { console.log('  FAIL mechanical rate should exclude civil and instruments'); failed++; }
if (Math.abs(discSum - dd.boq.direct) > 5) { console.log('  FAIL discipline split does not sum to the direct cost'); failed++; }
// The package is material supply plus the resource build-up. Both halves must
// add up to the direct cost, and the direct cost to the total.
const pbq = dd.boq;
const pbSum = pbq.priceBasis.reduce((a, x) => a + x.amount, 0);
const pbTotal = pbq.direct + pbq.engineering + pbq.mobilisation + pbq.contingency + pbq.tax;
console.log(`price basis: supply ${Math.round(pbq.supplySubtotal)} + resources ${Math.round(pbq.resourcesTotal)} = ${Math.round(pbq.direct)} direct, total ${Math.round(pbq.total)}`);
if (!(pbq.resourcesTotal > 0) || Math.abs(pbSum - pbq.direct) > 5 || Math.abs(pbq.total - pbTotal) > 5) {
  console.log('  FAIL price basis does not add up'); failed++;
}
if (!(mechOnly > 0) || !(r.mechanicalShare > 0 && r.mechanicalShare < 1)) { console.log('  FAIL mechanical share wrong'); failed++; }

const boi = dd.boughtOut;
const boiTies = boi.items.every((i) => { const line = dd.boq.items.find((x) => x.code === i.code); return line && Math.abs(line.supplyAmount - i.amount) < 1; });
console.log(`brought-out items: ${boi.items.length} lines in ${boi.groups.length} categories, ${boi.fabricated.length} shop-fabricated excluded, value ${Math.round(boi.total).toLocaleString()} INR (${Math.round(boi.shareOfDirect * 100)}% of direct)`);
if (!(boi.items.length >= 20)) { console.log('  FAIL brought-out list too short'); failed++; }
if (!(boi.total > 0) || !boiTies) { console.log('  FAIL brought-out values do not tie to the BOQ'); failed++; }
if (!(boi.fabricated.length > 0)) { console.log('  FAIL shop-fabricated exclusions not listed'); failed++; }

// The share each BOQ group gives up as labour and plant, set against the
// resource cost that the build-up gives the same work.
const wc = dd.boq.worksCheck;
console.log('\nlabour & plant share check');
for (const g of wc.groups) {
  console.log(`  ${g.group.padEnd(26)} all-in ${String(Math.round(g.allIn)).padStart(9)}  ${String(Math.round(g.share * 100)).padStart(3)}%  removed ${String(Math.round(g.works)).padStart(9)}  supply ${String(Math.round(g.supply)).padStart(9)}`);
}
for (const r of wc.disciplines) {
  console.log(`  ${r.label.split(' (')[0].padEnd(26)} stripped ${String(Math.round(r.stripped)).padStart(9)}  shop ${String(Math.round(r.shop)).padStart(9)}  site ${String(Math.round(r.site)).padStart(9)}  resource ${String(Math.round(r.resource)).padStart(9)}  ${r.ratio} x`);
}
console.log(`  shop fabrication total ${Math.round(wc.shopTotal)} of ${Math.round(wc.strippedTotal)} removed`);
// A group may give up all of its rate (welding and NDT are wholly labour,
// consumables and testing), so the share can reach 1.
const shareOK = wc.groups.every((g) => Math.abs(g.supply + g.works - g.allIn) < 3 && g.share > 0 && g.share <= 1)
  && Math.abs(wc.groups.reduce((a, g) => a + g.allIn, 0) - dd.boq.subtotal) < 3
  && Math.abs(wc.groups.reduce((a, g) => a + g.supply, 0) - dd.boq.supplySubtotal) < 3
  && Math.abs(wc.strippedTotal - dd.boq.worksSubtotal) < 3
  && Math.abs(wc.strippedTotal + dd.boq.supplySubtotal - dd.boq.subtotal) < 3
  && Math.abs(wc.resourceTotal - dd.resources.total) < 3;
if (!shareOK) { console.log('  FAIL labour and plant share check does not add up'); failed++; }
// The ratios are not tuned to 1. Every row must carry a written reason for its
// gap instead, so a flagged row is never left without an explanation.
const gapOK = wc.disciplines.every((r) => r.note && r.note.length > 20);
if (!gapOK) { console.log('  FAIL a share check row has no reason for its gap'); failed++; }
// Shop fabrication is shown as its own line: shop + site must equal the removed
// amount, and the mechanical ratio must compare the site crew with site work.
const shopOK = wc.disciplines.every((r) => Math.abs(r.shop + r.site - r.stripped) < 3)
  && Math.abs(wc.shopTotal + wc.siteTotal - wc.strippedTotal) < 3 && wc.shopTotal > 0;
const mechRow = wc.disciplines.find((r) => r.id === 'mechanical');
if (!shopOK) { console.log('  FAIL shop fabrication and site work do not add up to the removed amount'); failed++; }
if (mechRow.ratio < 0.6 || mechRow.ratio > 1.6) { console.log('  FAIL mechanical site crew and site work are not close'); failed++; }

// The electrician hours are split by the scope they serve, so the CP lines are
// compared with the CP crew only. The ratio is a result of that split, not a
// target. One row per scope, and each row must name its scope.
const eiRows = dd.resources.manpower.filter((r) => r.discipline === 'Electrical & instrument');
const servesOf = (s) => eiRows.filter((r) => r.serves === s);
const splitOK = servesOf('mechanical').length === 1 && servesOf('electrical').length === 1
  && servesOf('shared').length === 1 && servesOf('instrument').length === 1
  && eiRows.every((r) => r.trade && /Electricians|Instrument/.test(r.trade));
const elecRatio = (wc.disciplines.find((r) => r.id === 'electrical') || {}).ratio || 0;
console.log(`electrician split: fire ${Math.round(servesOf('mechanical')[0].manhours)} mh, CP ${Math.round(servesOf('electrical')[0].manhours)} mh, site power ${Math.round(servesOf('shared')[0].manhours)} mh -> electrical ratio ${elecRatio} x`);
if (!splitOK || elecRatio < 0.6 || elecRatio > 1.6) { console.log('  FAIL electrician hours are not split by scope, or the CP comparison is not like for like'); failed++; }

// Thermal insulation plan: thickness from the temperature, area and cost from
// BOQ line I-03.
const insul = computeDesign({ ...defaultInput(), fluidId: 'bitumen', volume: 2000 });
const ip = insul.insulationPlan;
const i03 = insul.boq.items.find((i) => i.code === 'I-03');
const insulOK = ip.required && ip.band.mm === 100 && i03
  && Math.abs(ip.area - i03.qty) < 1 && Math.abs(ip.cost.amount - i03.amount) < 2
  && ip.wool.kg > 0 && ip.cladding.area > ip.area && ip.layers.length >= 6;
const noInsulPlan = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 }).insulationPlan;
console.log(`\ninsulation plan: bitumen at ${ip.temperature} C -> ${ip.band.mm} mm, ${Math.round(ip.area)} m2, ${ip.wool.kg} kg wool, ${Math.round(ip.cost.amount)} cost`);
console.log(`insulation plan: diesel -> ${noInsulPlan.required ? 'insulated' : 'no insulation'}`);
if (!insulOK || noInsulPlan.required) { console.log('  FAIL insulation plan does not follow the temperature or the BOQ line'); failed++; }

// A resource override must move the package total by its own cost, plus the
// contingency and tax that sit on the direct cost.
const ovrBase = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
const mp = ovrBase.resources.manpower.find((r) => r.id === 'MP-01');
const ovrDesign = computeDesign({
  ...defaultInput(), fluidId: 'diesel', volume: 5000,
  resOvr: { 'MP-01': { rate: mp.rate * 2 } },
});
const extra = mp.qty * mp.days * mp.hours * mp.rate;
const expected = extra * 1.05 * (1 + ovrDesign.boq.taxPct);
const moved = ovrDesign.boq.total - ovrBase.boq.total;
console.log(`\nresource override: MP-01 rate x2 -> package ${Math.round(ovrBase.boq.total)} -> ${Math.round(ovrDesign.boq.total)} (+${Math.round(moved)}; expected +${Math.round(expected)})`);
if (!(moved > 0) || Math.abs(moved - expected) > 20) { console.log('  FAIL a resource override does not move the package total'); failed++; }
if (Math.abs(ovrDesign.boq.supplySubtotal - ovrBase.boq.supplySubtotal) > 2) { console.log('  FAIL a resource override changed the material supply'); failed++; }

// Painting plan: the client system sets the preparation and the DFT, and the
// plan prices the same painted areas as the BOQ lines I-01 / I-02.
const paintIso = computeDesign({ ...defaultInput(), fluidId: 'naphtha', paintSpec: 'iso' });
const paintAramco = computeDesign({ ...defaultInput(), fluidId: 'naphtha', paintSpec: 'aramco' });
const plan = paintAramco.paintPlan;
const i02 = paintAramco.boq.items.find((i) => i.code === 'I-02');
console.log(`\npainting plan: ${plan.spec.name} | external ${plan.external.dft} um | internal ${plan.internal.dft} um (${plan.internal.prep ? plan.internal.prep.grade : 'none'}) | blast ${Math.round(plan.blast.area)} m2, ${plan.blast.tonnes} t media`);
console.log(`painting plan: ISO external ${paintIso.paintPlan.external.dft} um vs Aramco ${plan.external.dft} um`);
const paintOK = plan.spec.id === 'aramco' && plan.prep.grade.includes('Sa 2')
  && plan.external.dft > 0 && plan.external.coats.length >= 2
  && Math.abs(plan.external.area - i02.qty) < 1
  && Math.abs(plan.cost.external - i02.amount) < 2
  && plan.internal.required && String(plan.internal.prep.grade).includes('Sa 3')
  && plan.blast.area > plan.external.area
  && paintIso.paintPlan.spec.id === 'iso' && paintIso.paintPlan.external.dft !== plan.external.dft
  && paintIso.boq.total !== paintAramco.boq.total;
if (!paintOK) { console.log('  FAIL painting plan does not follow the client system or the BOQ areas'); failed++; }
// Paint volume sanity: area x DFT over volume solids, plus wastage.
const expectedLitres = Math.round((plan.external.area * plan.external.dft * 1.25) / (10 * 65));
const litresOK = Math.abs(plan.external.litres - expectedLitres) <= Math.max(2, expectedLitres * 0.02);
console.log(`painting plan: ${plan.external.litres} L external (expected about ${expectedLitres} L); pack price ISO ${Math.round(paintIso.boq.total)} vs Aramco ${Math.round(paintAramco.boq.total)}`);
if (!litresOK) { console.log('  FAIL paint volume is not area x DFT over volume solids'); failed++; }
if (normalizeInput({ paintSpec: 'not-a-client' }).paintSpec !== 'auto') { console.log('  FAIL unknown paint spec is not rejected'); failed++; }

// The client name picks the coating document before the site country does.
const byName = (client, country = 'AE') => computeDesign({
  ...defaultInput(), fluidId: 'naphtha', client, country, paintSpec: 'auto',
}).paintPlan.spec;
const nameCases = [
  ['BAPCO', 'bapco'], ['Saudi Aramco', 'aramco'], ['ADNOC Offshore', 'adnoc'],
  ['Kuwait Oil Company (KOC)', 'koc'], ['KNPC Refinery', 'knpc'], ['QatarEnergy', 'qp'],
  ['SABIC', 'sabic'], ["Ma'aden Aluminium", 'maaden'],
];
const nameRows = nameCases.map(([c, want]) => [c, byName(c).id, want]);
const nameOK = nameRows.every(([, got, want]) => got === want);
const explicit = computeDesign({ ...defaultInput(), fluidId: 'naphtha', client: 'BAPCO', country: 'BH', paintSpec: 'aramco' }).paintPlan.spec;
console.log(`\npaint spec from the client name: ${nameRows.map(([c, got]) => `${c} -> ${got}`).join(' | ')}`);
console.log(`paint spec: BAPCO client in AE -> ${byName('BAPCO').id} (${byName('BAPCO').pickedBy}); engineer pick beats the name -> ${explicit.id} (${explicit.pickedBy}); no client in BH -> ${byName('', 'BH').id}`);
if (!nameOK || explicit.id !== 'aramco' || explicit.pickedBy !== 'engineer'
  || byName('BAPCO').pickedBy !== 'client name' || byName('', 'BH').id !== 'bapco') {
  console.log('  FAIL the client name does not pick the coating specification'); failed++;
}

const hot = computeDesign({ ...defaultInput(), fluidId: 'fueloil', volume: 2000, tankType: 'fixed-cone' });
const heatGroups = hot.appurts.filter((a) => a.group === 'Heating').map((a) => a.code);
console.log(`heating attachments (fuel oil): ${heatGroups.join(', ') || 'none'}`);
if (heatGroups.length < 4) { console.log('  FAIL heating attachments missing'); failed++; }

// Override behaviour
const base = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 1000 });
const ov = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 1000, overrideD: 15, overrideH: 8 });
console.log(`\noverride check: auto D=${base.geo.D} H=${base.geo.H} -> override D=${ov.geo.D} H=${ov.geo.H} courses=${ov.geo.nCourses}`);
if (ov.geo.D !== 15 || Math.abs(ov.geo.H - 8) > 0.001) { console.log('  FAIL override not honoured'); failed++; }

// Optimiser
const t0 = Date.now();
const opt = optimizeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
console.log(`\noptimiser: ${opt.all.length} candidates in ${Date.now() - t0} ms`);
console.log(`best D=${opt.best.D} H=${opt.best.H} ratio=${opt.best.ratio} pw=${opt.best.plateWidth} steel=${opt.best.steel} t cost=${opt.best.cost.toLocaleString()} (${opt.best.costPerM3}/m3)`);
console.log(`savings vs current design: ${opt.savings.toLocaleString()} (${opt.savingsPct}%)`);
if (!opt.best || !(opt.best.cost > 0)) { console.log('  FAIL optimiser returned nothing'); failed++; }

// Proposal price build-up and editable assumption knobs
const pb = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr' });
const pAdj = computeDesign({
  ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr',
  propSupplyShare: 0.5, propThreshold: 0.01, propDuty: 0.1, propUplift: 0.08,
});
const bu = pb.proposal.buildUp;
const priceOf = (p, id) => p.options.find((o) => o.id === id).amount;
const totalsOK = ['A', 'B', 'C'].every((id) => Math.abs(bu.subtotal[id] + bu.uplift[id] - priceOf(pb.proposal, id)) < 2);
const lineSumOK = ['A', 'B', 'C'].every((id) => Math.abs(bu.rows.reduce((a, r) => a + r[id], 0) - bu.subtotal[id]) < 5);
const supplyOnlyDropped = priceOf(pAdj.proposal, 'A') < priceOf(pb.proposal, 'A');
const indiaDutyRaised = pAdj.proposal.sourcing.options.find((s) => s.id === 'ind').dutyCost > pb.proposal.sourcing.options.find((s) => s.id === 'ind').dutyCost;
const basisOK = pAdj.proposal.priceBasis.supplyShare === 50 && pAdj.proposal.priceBasis.duty === 10 && pAdj.proposal.sourcing.options.find((s) => s.id === 'ind').dutyCost > 0;
console.log(`\nproposal knobs: supply-only ${Math.round(priceOf(pb.proposal, 'A') * pb.boq.fx).toLocaleString()} -> ${Math.round(priceOf(pAdj.proposal, 'A') * pAdj.boq.fx).toLocaleString()} ${pb.boq.currency}`);
console.log(`build-up: subtotal+uplift ${totalsOK ? 'OK' : 'FAIL'}  lines sum ${lineSumOK ? 'OK' : 'FAIL'}  knobs applied ${supplyOnlyDropped && indiaDutyRaised && basisOK ? 'OK' : 'FAIL'}`);
if (!totalsOK) { console.log('  FAIL build-up subtotal does not match option price'); failed++; }
if (!lineSumOK) { console.log('  FAIL build-up lines do not sum to subtotal'); failed++; }
if (!(supplyOnlyDropped && indiaDutyRaised && basisOK)) { console.log('  FAIL assumption knobs not applied'); failed++; }

// The Transport tab and the fabrication location study must quote one route model.
const shared = computeDesign({ ...defaultInput(), fabCity: 'mundra', siteCity: 'manama', transportMode: 'sea' });
const indRow = shared.proposal.sourcing.options.find((o) => o.id === 'ind');
const ksaRow = shared.proposal.sourcing.options.find((o) => o.id === 'ksa');
const localRow = shared.proposal.sourcing.options.find((o) => o.id === 'local');
const routeTotal = shared.proposal.logistics.total;
const studyTotal = indRow.freightCost + indRow.handlingCost + indRow.dutyCost;
const sharedOK = Math.abs(routeTotal - studyTotal) < 2
  && indRow.transitDays === shared.proposal.logistics.transitDays
  && indRow.lead === Math.ceil(shared.proposal.logistics.transitDays / 7)
  && Math.abs(localRow.transportTotal) < 1
  && ksaRow.gccFree && ksaRow.dutyCost === 0;
console.log(`shared route model: Transport ${routeTotal} vs location study ${studyTotal} on ${indRow.transitDays} d, local ${localRow.transportTotal}, KSA duty ${ksaRow.dutyCost}`);
if (!sharedOK) { console.log('  FAIL Transport tab and location study disagree'); failed++; }

// Manual shell course schedule, plate thickness overrides and the annular option
const man = computeDesign({
  ...defaultInput(), fluidId: 'diesel', volume: 2000, tankType: 'fixed-cone',
  courseOverride: true, courseCount: 3, courseWidths: [2400, 2000, 1600], courseThk: [12, 10, 8],
  tBottomManual: true, tBottom: 8, tAnnManual: true, tAnn: 10, tRoofManual: true, tRoof: 6,
  annularPlate: true,
});
const widths = man.shell.courses.map((c) => Math.round(c.height * 1000));
const thks = man.shell.courses.map((c) => c.t);
const manOK = widths.join(',') === '2400,2000,1600' && thks.join(',') === '12,10,8'
  && man.geo.nCourses === 3 && Math.abs(man.geo.H - 6) < 0.01
  && man.bottom.tBottom === 8 && man.bottom.tAnn === 10 && man.roof.deckT === 6;
console.log(`\nmanual schedule: ${widths.join('/')} mm widths, ${thks.join('/')} mm thick, H=${man.geo.H} m, bottom ${man.bottom.tBottom} mm, annular ${man.bottom.tAnn} mm, roof ${man.roof.deckT} mm`);
if (!manOK) { console.log('  FAIL manual course / thickness overrides not applied'); failed++; }
if (!man.shell.courses.every((c) => c.manual && c.governedBy === 'manual override')) { console.log('  FAIL manual flag not set on courses'); failed++; }

// Manual plate thickness accepts two decimal places, and the roof override
// works on a floating roof as well as a fixed roof.
const dec = computeDesign({
  ...defaultInput(), fluidId: 'diesel', volume: 2000, tankType: 'fixed-cone',
  tBottomManual: true, tBottom: 8.25, tAnnManual: true, tAnn: 10.75, tRoofManual: true, tRoof: 6.25,
});
const decOK = dec.bottom.tBottom === 8.25 && dec.bottom.tAnn === 10.75 && dec.roof.deckT === 6.25;
console.log(`two-decimal overrides: bottom ${dec.bottom.tBottom} mm, annular ${dec.bottom.tAnn} mm, roof ${dec.roof.deckT} mm`);
if (!decOK) { console.log('  FAIL two-decimal plate thickness overrides not applied'); failed++; }

const efrBase = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 20000, tankType: 'efr' });
const efrOvr = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 20000, tankType: 'efr', tRoofManual: true, tRoof: 6.5 });
const efrOK = efrOvr.roof.deckT === 6.5 && efrOvr.roof.roofManual && efrOvr.roof.weight > efrBase.roof.weight;
console.log(`floating roof override: deck ${efrBase.roof.deckT} -> ${efrOvr.roof.deckT} mm, roof weight ${Math.round(efrBase.roof.weight)} -> ${Math.round(efrOvr.roof.weight)} kg`);
if (!efrOK) { console.log('  FAIL roof plate override not applied to a floating roof'); failed++; }

const thin = computeDesign({
  ...defaultInput(), fluidId: 'diesel', volume: 2000, tankType: 'fixed-cone',
  courseOverride: true, courseCount: 3, courseWidths: [2400, 2000, 1600], courseThk: [4, 4, 4],
});
if (thin.shell.manualOK) { console.log('  FAIL thin manual plates not flagged'); failed++; }

// The release gate: a manual plate below the required thickness, and a course
// above the 60 mm plate stock cap, must hold the package. The 80 m tank needs
// 4.9 x 80 x 43.7 x 1.0 / 137 = 125 mm in its bottom course, far above stock.
const thinRow = thin.checks.find((c) => /Shell release for construction/i.test(c.item));
const capTank = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 200000,
  overrideD: 80, overrideH: 45, overrideLevel: 44, G: 1, gManual: true, ca: 0, caManual: true,
});
const capRow = capTank.checks.find((c) => /Shell release for construction/i.test(c.item));
const released = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
console.log(`\nrelease gate: thin manual ${thin.shell.release.held ? 'HELD' : 'released'} (${thin.shell.release.reasons[0]})`);
console.log(`release gate: D80 L44 needs ${capTank.shell.courses[0].tCheck} mm, plate ${capTank.shell.courses[0].t} mm, ${capTank.shell.release.held ? 'HELD' : 'released'}`);
if (!thin.shell.release.held || !thinRow || thinRow.ok) { console.log('  FAIL a thin manual plate does not hold the package'); failed++; }
if (!capTank.shell.release.held || !capRow || capRow.ok) { console.log('  FAIL a course above the 60 mm cap does not hold the package'); failed++; }
if (!/60 mm plate stock cap/.test(capTank.shell.release.reasons[0]) || capTank.shell.courses[0].t !== 60) {
  console.log('  FAIL the cap reason or the 60 mm plate is wrong'); failed++;
}
if (thin.deliverables.some((x) => x.status !== 'Not for construction')) { console.log('  FAIL held deliverables are not marked not for construction'); failed++; }
if (released.shell.release.held || released.deliverables.some((x) => x.status !== 'Issued')) {
  console.log('  FAIL a compliant design is held'); failed++;
}

const noAnn = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 2000, annularPlate: false });
console.log(`annular off: ring=${noAnn.bottom.annular} w=${noAnn.bottom.wAnn} area=${noAnn.bottom.annArea} sketch=${noAnn.bottom.sketchPlates} bottomPlates=${noAnn.layouts.summary.bottomPlates}`);
if (noAnn.bottom.annular || noAnn.bottom.wAnn !== 0 || noAnn.bottom.annArea !== 0 || noAnn.bottom.weightAnn !== 0) { console.log('  FAIL annular ring still present'); failed++; }
if (noAnn.layouts.summary.bottomPlates !== noAnn.layouts.bottomSchedule.centreCount) { console.log('  FAIL bottom plate count still includes annular segments'); failed++; }
if (!noAnn.weld.joints.some((j) => j.id === 'B-2' && /sketch/i.test(j.desc))) { console.log('  FAIL sketch plate weld line missing'); failed++; }

const small = computeDesign({ ...defaultInput(), fluidId: 'water', volume: 50, tankType: 'fixed-cone' });
console.log(`annular recommendation (small tank D=${small.geo.D} m): ${small.bottom.annularRec.recommended ? 'ring' : 'sketch plates'}`);
if (small.bottom.annularRec.recommended) { console.log('  FAIL annular not released for small tank'); failed++; }
const big = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 20000, tankType: 'efr' });
if (!big.bottom.annularRec.recommended) { console.log('  FAIL annular not recommended for large tank'); failed++; }

// API 650 14th edition, 5.5.1 hand check: the annular plate rule is a material
// group test (Groups IV, IVA, V, VI) with a 160 / 171 MPa stress carve-out, not
// a stress test on its own. A516 Gr 70 is Group IV as rolled, A283 Gr C is Group I.
// Table 5.2a gives A516M 485 Sd 173 / St 195 MPa and A283M C Sd 137 / St 154 MPa.
//   Trigger, D 30 m, design level 20 m, G 0.9, CA 0 mm:
//     hd 19.7 -> t_design = 4.9 x 30 x 19.7 x 0.9 / 173 = 15.06 -> t = 16 mm
//     product 4.9 x 30 x 19.7 x 0.9 / 16 = 162.9 MPa (> 160) and
//     test 4.9 x 30 x 19.7 / 16 = 181.0 MPa (> 171) -> ring required
//   Carve-out, D 30 m, design level 18 m, G 0.9, CA 2 mm:
//     hd 17.7 -> t_design = 13.54 -> t = 16 mm; product 167.3 MPa (> 160) but
//     test 4.9 x 30 x 17.7 / 16 = 162.6 MPa (<= 171) -> no ring required
//   A283-C: t = 20 mm -> product 130.1 MPa and test 130.1 MPa, and the group
//     test is not met, so 5.5.1 does not require a ring
// Table 5.1a (14th edition): rows <=19 / <=25 / <=32 / <=40 / <=45 mm,
// columns <=190 / <=210 / <=220 / <=250 MPa. Hand check of the edges:
//   t 19, 190 -> 6; t 19, 191 -> 6; t 19, 211 -> 7; t 19, 221 -> 9
//   t 39, 190 -> 8 (32 < t <= 40 row); t 41, 190 -> 9 (40 < t <= 45 row)
//   t 25, 250 -> 11; t 45, 250 -> 19
const tblOK = annularTableThickness(19, 190) === 6 && annularTableThickness(19, 191) === 6
  && annularTableThickness(19, 211) === 7 && annularTableThickness(19, 221) === 9
  && annularTableThickness(39, 190) === 8 && annularTableThickness(41, 190) === 9
  && annularTableThickness(25, 250) === 11 && annularTableThickness(45, 250) === 19;
if (!tblOK) { console.log('  FAIL Table 5.1a values do not match the 14th edition'); failed++; }
const bottomAnnAuto = (d) => d.bottom.tAnnAuto;
const annBase = {
  ...defaultInput(), fluidId: 'crude', tankType: 'efr', volume: 20000,
  overrideD: 30, overrideLevel: 18, G: 0.9, gManual: true, ca: 2, caManual: true,
};
const ann516 = computeDesign({ ...annBase, materialId: 'A516-70' });
const ann283 = computeDesign({ ...annBase, materialId: 'A283-C' });
const annTrigger = computeDesign({
  ...defaultInput(), fluidId: 'diesel', tankType: 'fixed-cone', volume: 12000,
  overrideD: 30, overrideH: 20, overrideLevel: 20, G: 0.9, gManual: true,
  ca: 0, caManual: true, materialId: 'A516-70',
});
// A516-70 plate carried by the Table 5.6a minimum: stress stays under both caps.
const annThin = computeDesign({ ...defaultInput(), fluidId: 'diesel', tankType: 'fixed-cone', volume: 500, materialId: 'A516-70' });
const tr516 = ann516.bottom.calc.annular.trigger;
const trTrig = annTrigger.bottom.calc.annular.trigger;
const tr283 = ann283.bottom.calc.annular.trigger;
const trThin = annThin.bottom.calc.annular.trigger;
console.log(`annular 5.5.1 trigger: A516-70 D30/L20 group ${trTrig.group} ${trTrig.productStress}/${trTrig.testStress} MPa -> ${trTrig.requiredByCode ? 'ring required' : 'no ring required'}`);
console.log(`annular 5.5.1 carve-out: A516-70 D30/L18 group ${tr516.group} ${tr516.productStress}/${tr516.testStress} MPa -> ${tr516.requiredByCode ? 'ring required' : 'no ring required'}`);
console.log(`annular 5.5.1: A283-C group ${tr283.group} ${tr283.productStress}/${tr283.testStress} MPa -> ${tr283.requiredByCode ? 'ring required' : 'no ring required'} | thin A516-70 group ${trThin.group} ${trThin.productStress}/${trThin.testStress} MPa -> ${trThin.requiredByCode ? 'ring required' : 'no ring required'}`);
if (trTrig.group !== 'IV' || !trTrig.requiredByCode) { console.log('  FAIL Group IV high stress does not require an annular ring'); failed++; }
if (tr516.group !== 'IV' || tr516.requiredByCode) { console.log('  FAIL 5.5.1 test-stress carve-out not applied to a Group IV tank'); failed++; }
if (tr283.group !== 'I' || tr283.requiredByCode) { console.log('  FAIL Group I stress alone triggers an annular ring'); failed++; }
if (!ann283.bottom.annularRec.recommended) { console.log('  FAIL annular ring no longer recommended by practice for a large Group I tank'); failed++; }
if (trThin.group !== 'IV' || trThin.requiredByCode) { console.log('  FAIL 5.5.1 stress carve-out not applied to a thin Group IV course'); failed++; }
if (Math.abs(trTrig.productStress - 162.9) > 0.1 || Math.abs(trTrig.testStress - 181.0) > 0.1) {
  console.log(`  FAIL 5.5.1 trigger stresses are ${trTrig.productStress}/${trTrig.testStress} MPa, not 162.9/181.0`); failed++;
}
if (Math.abs(tr516.productStress - 167.3) > 0.1 || Math.abs(tr516.testStress - 162.6) > 0.1) {
  console.log(`  FAIL 5.5.1 carve-out stresses are ${tr516.productStress}/${tr516.testStress} MPa, not 167.3/162.6`); failed++;
}
// 5.5.3 hand check on the same tank: product case 6 + CA 2 = 8 mm, test case 6 mm.
const th516 = ann516.bottom.calc.annular.thickness;
console.log(`annular 5.5.3: A516-70 t_b ${bottomAnnAuto(ann516)} mm, product ${th516.cases.productTable} + CA = ${th516.cases.productWithCA} mm, test ${th516.cases.test} mm, governing ${th516.cases.governing}, table ${th516.tableApplies ? 'applies' : 'beyond H x G 23 m'}`);
if (bottomAnnAuto(ann516) !== 8 || th516.cases.productTable !== 6 || th516.cases.test !== 6 || th516.cases.governing !== 'product + CA') { console.log('  FAIL 5.5.3 thickness cases do not match the hand calculation'); failed++; }

// API 650 Annex S, S.3.1.3 hand check (the stainless steel path). A 304L shell
// carries Sd 145 / St 155 MPa (Table S.2a at 40 C).
//   Compliant tank, D 12 m, level 9 m, G 1.0, CA 0 -> hd 8.7 m:
//     t_design = 4.9 x 12 x 8.7 / 145 = 3.53 mm and t_test = 511.6 / 155
//     = 3.30 mm, so the 5 mm Table 5.6a minimum governs (5.6.1.1).
//     product = test = 4.9 x 12 x 8.7 / 5 = 102.3 MPa -> no ring.
//   The same tank with automatic plates, D 20 m, level 12 m, CA 0 -> hd 11.7 m:
//     t = next(max(7.91 design, 7.40 test, 6 minimum)) = 8 mm, and
//     product = 4.9 x 20 x 11.7 / 8 = 143.3 MPa -> still no ring. Annex S sizes
//     the shell to Sd 145 / St 155, so a compliant 304L tank stays under the
//     160 / 172 MPa S.3.1.3 limits. A compliant stainless tank cannot trigger
//     S.3.1.3 at these heads.
//   DEMONSTRATION ONLY, D 20 m, level 12 m, G 1.0, CA 0 with a manual 7 mm
//     first course: product = test = 4.9 x 20 x 11.7 / 7 = 163.8 MPa. This
//     plate is below the 7.91 mm Annex S design thickness and below the 7.40 mm
//     5.6.1.1 test thickness, so the tank is NOT a compliant design. It is here
//     only to prove the S.3.1.3 OR rule: the product stress is above 160 MPa
//     while the test stress is below the 171 MPa carbon-steel carve-out. The
//     model must flag the plate, not just ask for a ring.
//     Ring: Table 5.1a row t <= 19 mm at 164 MPa -> 6 mm product, 6 mm test,
//     6 mm floor -> 6 mm; width 2 x 6 x sqrt(170 / (2 x 0.00981 x 1.0 x 12))
//     = 323 mm, so the 600 mm floor governs.
const ann304 = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 3000,
  overrideD: 12, overrideH: 9, overrideLevel: 9, G: 1.0, gManual: true,
  ca: 0, caManual: true, materialId: 'A240-304L',
});
const ann304Auto = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 3000,
  overrideD: 20, overrideH: 12, overrideLevel: 12, G: 1.0, gManual: true,
  ca: 0, caManual: true, materialId: 'A240-304L',
});
const ann304Cross = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 3000,
  overrideD: 20, overrideLevel: 12, G: 1.0, gManual: true,
  ca: 0, caManual: true, materialId: 'A240-304L', courseOverride: true, courseCount: 6,
  courseWidths: [2000, 2000, 2000, 2000, 2000, 2000], courseThk: [7],
});
const tr304 = ann304.bottom.calc.annular.trigger;
const tr304Auto = ann304Auto.bottom.calc.annular.trigger;
const tr304Cross = ann304Cross.bottom.calc.annular.trigger;
const c304 = ann304Cross.shell.courses[0];
const testCheck304 = ann304Cross.checks.find((c) => /Hydrostatic test thickness/i.test(c.item));
console.log(`annular S.3.1.3: 304L compliant ${tr304.productStress}/${tr304.testStress} MPa -> ${tr304.requiredByCode ? 'ring required' : 'no ring required'} | auto 8 mm ${tr304Auto.productStress}/${tr304Auto.testStress} MPa -> ${tr304Auto.requiredByCode ? 'ring required' : 'no ring required'} | 7 mm manual ${tr304Cross.productStress}/${tr304Cross.testStress} MPa -> ${tr304Cross.requiredByCode ? 'ring required' : 'no ring required'} (t_course ${c304.t} mm, manual ${c304.manualOK ? 'OK' : 'NOT OK'}, test check ${testCheck304.ok ? 'pass' : 'fail'})`);
if (tr304.group !== 'S' || tr304.requiredByCode || Math.abs(tr304.productStress - 102.3) > 0.1) {
  console.log('  FAIL 304L compliant tank does not follow S.3.1.3 at 102.3 MPa'); failed++;
}
if (!/S\.3\.1\.3/.test(tr304.reason)) { console.log('  FAIL stainless trigger does not quote S.3.1.3'); failed++; }
// The automatic Annex S shell is 8 mm and stays below both limits, so the only
// case that crosses them is a plate thinner than the code allows.
const c304Auto = ann304Auto.shell.courses[0];
if (c304Auto.t !== 8 || tr304Auto.requiredByCode || tr304Auto.productStress < 143 || tr304Auto.productStress > 143.6) {
  console.log(`  FAIL the compliant 304L shell should be 8 mm at 143.3 MPa, not ${c304Auto.t} mm at ${tr304Auto.productStress} MPa`); failed++;
}
// The crossing case is a demonstration: it must fail the thickness checks as
// well as call for a ring, so it cannot be read as a compliant design.
if (!tr304Cross.requiredByCode || c304.manualOK || !testCheck304 || testCheck304.ok) {
  console.log('  FAIL the 7 mm crossing case is not flagged as a non-compliant plate'); failed++;
}
if (Math.abs(c304.tDesign - 7.91) > 0.01 || c304.t >= c304.tDesign || c304.t >= c304.tTest) {
  console.log(`  FAIL the crossing case is not below both the design and test thickness (${c304.tDesign}/${c304.tTest} mm)`); failed++;
}
if (Math.abs(tr304Cross.productStress - 163.8) > 0.1 || tr304Cross.productStress <= 160) { console.log('  FAIL S.3.1.3 product stress does not match 163.8 MPa'); failed++; }
if (tr304Cross.testStress > 171) { console.log('  FAIL S.3.1.3 case is not below the carbon 171 MPa carve-out'); failed++; }
const bt304 = ann304Cross.bottom;
if (bt304.tAnnAuto !== 6 || bt304.wAnn !== 600) { console.log(`  FAIL 304L S.3.1.3 ring is ${bt304.wAnn} x ${bt304.tAnnAuto} mm, not 600 x 6`); failed++; }
// 316L uses the same Annex S Table S.2a row: Fy 170, Su 485, Sd 145, St 155 MPa.
// It must give the same stresses, the same trigger answer and the same ring as
// 304L on the compliant and the crossing tank.
const ann316 = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 3000,
  overrideD: 12, overrideH: 9, overrideLevel: 9, G: 1.0, gManual: true,
  ca: 0, caManual: true, materialId: 'A240-316L',
});
const ann316Cross = computeDesign({
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 3000,
  overrideD: 20, overrideLevel: 12, G: 1.0, gManual: true,
  ca: 0, caManual: true, materialId: 'A240-316L', courseOverride: true, courseCount: 6,
  courseWidths: [2000, 2000, 2000, 2000, 2000, 2000], courseThk: [7],
});
const tr316 = ann316.bottom.calc.annular.trigger;
const tr316Cross = ann316Cross.bottom.calc.annular.trigger;
console.log(`annular S.3.1.3: 316L compliant ${tr316.productStress}/${tr316.testStress} MPa -> ${tr316.requiredByCode ? 'ring required' : 'no ring required'} | 7 mm manual ${tr316Cross.productStress}/${tr316Cross.testStress} MPa -> ${tr316Cross.requiredByCode ? 'ring required' : 'no ring required'}`);
const bt316 = ann316Cross.bottom;
if (ann316.mat.id !== 'A240-316L' || ann316Cross.mat.id !== 'A240-316L') { console.log('  FAIL the 316L hand check did not use 316L'); failed++; }
if (tr316.group !== tr304.group || tr316.requiredByCode !== tr304.requiredByCode
  || tr316.productStress !== tr304.productStress || tr316.testStress !== tr304.testStress) {
  console.log('  FAIL 316L does not follow the 304L S.3.1.3 path on the compliant tank'); failed++;
}
if (tr316Cross.group !== tr304Cross.group || tr316Cross.requiredByCode !== tr304Cross.requiredByCode
  || tr316Cross.productStress !== tr304Cross.productStress || tr316Cross.testStress !== tr304Cross.testStress) {
  console.log('  FAIL 316L does not follow the 304L S.3.1.3 path on the crossing tank'); failed++;
}
if (bt316.tAnnAuto !== bt304.tAnnAuto || bt316.wAnn !== bt304.wAnn) { console.log(`  FAIL 316L S.3.1.3 ring is ${bt316.wAnn} x ${bt316.tAnnAuto} mm, not the 304L answer`); failed++; }

// API 650 5.7.2 shell opening reinforcement hand check. A NPS 12 Schedule 40
// nozzle (d 304.8 mm, tn 9.53 mm) in a 10 mm course, with t required 8.00 mm
// and CA 2 mm:
//   A required = 304.8 x 8.00 = 2438 mm2
//   neck wall less CA = 9.53 - 2 = 7.53 mm; length = 10 + 4 x 7.53 = 40.12 mm
//   A2 = 2 x 7.53 x 40.12 = 604 mm2; A1 = (10 - 8) x 304.8 = 610 mm2
//   shortfall = 2438 - 1214 = 1224 mm2
//   pad width each side = 1224 / (2 x 10) = 61.2 -> 75 mm; A3 = 2 x 75 x 10
//   = 1500 mm2, total 2714 mm2 >= 2438 -> pass, pad OD 304.8 + 150 = 455 mm
const noz = nozzleReinforcement({ d: 304.8, tReq: 8, tShell: 10, tn: 9.53, ca: 2, nps: 12 });
console.log(`\n5.7.2 opening check: NPS 12 d ${noz.d} tn ${noz.tn} -> A req ${noz.AReq}, A1 ${noz.A1}, A2 ${noz.A2}, pad ${noz.wPad} x ${noz.padT} mm, A3 ${noz.A3}, ${noz.pass ? 'pass' : 'fail'}`);
const nozOK = Math.abs(noz.AReq - 2438) <= 1 && Math.abs(noz.A1 - 610) <= 1
  && Math.abs(noz.A2 - 604) <= 1 && noz.wPad === 75 && noz.padT === 10
  && Math.abs(noz.A3 - 1500) <= 1 && noz.pass && Math.abs(noz.padOD - 454.8) <= 0.2;
if (!nozOK) { console.log('  FAIL 5.7.2 pad sizing does not match the hand calculation'); failed++; }
const nozSmall = nozzleReinforcement({ d: 52.5, tReq: 8, tShell: 10, tn: 3.91, ca: 2, nps: 2 });
if (!nozSmall.exempt || nozSmall.AReq !== 0 || nozSmall.wPad !== 0) {
  console.log('  FAIL NPS 2 opening is not exempt from 5.7.2.1 reinforcement'); failed++;
}

// 5.7.6.4 neck minimum, Table 5.6a column 3: NPS 2 5.54, 3 7.62, 4 8.56,
// 6 10.97, 8 to 24 12.7 mm. The NPS 12 Sch 40 neck above (9.53) is 3.17 mm
// short; a 12.7 mm neck passes. Table 5.4a: a 600 mm manhole needs 6 mm up to
// a 21 mm shell, a 900 mm manhole 10 mm.
const neckTableOK = neckMin(2) === 5.54 && neckMin(3) === 7.62 && neckMin(4) === 8.56
  && neckMin(6) === 10.97 && neckMin(12) === 12.7 && neckMin(24) === 12.7 && neckMin(26) === 12.7
  && manholeNeckMin(600, 12) === 6 && manholeNeckMin(900, 12) === 10 && manholeNeckMin(900, 24) === 11;
const nozNeck = nozzleReinforcement({ d: 304.8, tReq: 8, tShell: 10, tn: 9.53, ca: 2, nps: 12, tNeckMin: 12.7, Sd: 160 });
const nozNeckOK = !nozNeck.neckOK && Math.abs(nozNeck.neckShort - 3.17) < 0.01
  && nozzleReinforcement({ d: 304.8, tReq: 8, tShell: 10, tn: 12.7, ca: 2, nps: 12, tNeckMin: 12.7, Sd: 160 }).neckOK;
if (!neckTableOK) { console.log('  FAIL 5.7.6.4 / Table 5.6a neck minimum lookup is wrong'); failed++; }
if (!nozNeckOK) { console.log('  FAIL 5.7.6.4 neck check does not flag the 9.53 mm NPS 12 neck'); failed++; }

// 5.7.2.6 pad weld hand check on the same opening: pad OD 454.8 mm, hole
// 304.8 mm, leg 10 mm, Sd 160 MPa. Effective length = 2 x 454.8 x
// acos(304.8 / 454.8) = 760 mm. Capacity = 760 x 0.7071 x 10 x 0.6 x 160
// = 516 kN. Force through the pad = A3 x Sd = 1500 x 160 = 240 kN.
const weldOK = Math.abs(nozNeck.weldLen - 760) <= 1 && Math.abs(nozNeck.weldCap - 516) <= 2
  && nozNeck.weldReq === 240 && nozNeck.weldOK && nozzleReinforcement({ d: 52.5, tReq: 8, tShell: 10, tn: 5.54, ca: 0, nps: 2, tNeckMin: 5.54, Sd: 160 }).weldOK;
console.log(`5.7.2.6 pad weld: effective length ${nozNeck.weldLen} mm, capacity ${nozNeck.weldCap} kN, required ${nozNeck.weldReq} kN, ${nozNeck.weldOK ? 'pass' : 'fail'}`);
if (!weldOK) { console.log('  FAIL 5.7.2.6 pad weld strength does not match the hand calculation'); failed++; }

// 5.7.3 weld spacing. A 10 mm shell keeps 150 mm to a vertical seam and 75 mm
// to a horizontal seam; an opening 1.2 m from the seam with a 227.4 mm toe is
// 972.6 mm clear. A 20 mm shell keeps 8W = 160 mm or 250 mm -> 250 mm.
const seamThin = seamSpacing({ tShell: 10, elevBottom: 0, elevTop: 2.4, elev: 1.2, rToe: 227.4, pitch: 6000 });
const seamThick = seamSpacing({ tShell: 20, elevBottom: 0, elevTop: 2.4, elev: 1.2, rToe: 227.4, pitch: 6000 });
const seamClose = seamSpacing({ tShell: 10, elevBottom: 0, elevTop: 2.4, elev: 0.25, rToe: 227.4, pitch: 6000 });
// 5.7.3.3: a 900 mm D-door 0.4 m up course 1 with a 500 mm pad radius reaches
// the bottom joint, so only the joint at the top of the course is measured.
const seamDoor = seamSpacing({ tShell: 10, elevBottom: 0, elevTop: 2.4, elev: 0.4, rToe: 500, pitch: 6000, isBottomCourse: true });
const seamOK = seamThin.reqVert === 150 && seamThin.reqHoriz === 75 && Math.abs(seamThin.horiz - 973) <= 1
  && seamThin.ok && seamThick.reqVert === 250 && seamThick.reqHoriz === 250 && seamThick.ok
  && !seamClose.ok && seamDoor.bottomAlt && Math.abs(seamDoor.horiz - 1500) <= 1 && seamDoor.ok;
if (!seamOK) { console.log('  FAIL 5.7.3 seam spacing does not match the clause values'); failed++; }
// The design must carry the check to the shell page, the documents and the
// checks list, with one row per shell opening in the register.
const opn = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
const opnRow = opn.checks.find((c) => /Opening reinforcement/i.test(c.item));
const opnOK = opn.openings.rows.length >= 10 && opn.openings.pass
  && opn.openings.checked === opn.openings.rows.length - opn.openings.exempt
  && opn.openings.exempt >= 1 && !!opn.openings.governing
  && !!opnRow && opnRow.ok
  && opn.openings.rows.every((o) => Number.isFinite(o.AReq) && Number.isFinite(o.A1) && Number.isFinite(o.A2))
  && opn.docs && opn.docs.basis.some((s) => /Shell openings and reinforcement/.test(s.h));
console.log(`openings in the design: ${opn.openings.rows.length} rows, ${opn.openings.checked} checked, ${opn.openings.exempt} exempt, ${opn.openings.pads} pads, governing ${opn.openings.governing ? opn.openings.governing.code : 'none'}`);
if (!opnOK) { console.log('  FAIL the 5.7.2 opening check is not carried into the design'); failed++; }
// The 5.7.6.4 neck, 5.7.2.6 pad weld and 5.7.3 seam checks must reach the
// checks list, one row per opening, and a Sch 40 pipe neck must be named.
const det = opn.openings.details;
const detRow = opn.checks.find((c) => /Opening details/i.test(c.item));
const detOK = !!det && !!detRow && detRow.ok === det.pass
  && det.neckFail.length === 0 && det.weldFail.length === 0
  && det.pass === (det.weldFail.length === 0 && det.seamFail.length === 0)
  && opn.openings.rows.every((o) => Number.isFinite(o.seam.horiz) && o.seam.reqHoriz > 0 && Number.isFinite(o.weldCap));
// The default neck schedule meets 5.7.6.4. Schedule 40 is still selectable and
// must then show every pipe nozzle below the table minimum.
const sch40 = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, neckSchedule: 'sch40' });
const sch40Row = sch40.checks.find((c) => /Opening details/i.test(c.item));
const neckOK = opn.openings.rows.every((o) => o.neckOK)
  && sch40.openings.details.neckFail.includes('APP-07') && sch40.openings.details.neckFail.includes('APP-12')
  && !!sch40Row && !sch40Row.ok
  && opn.boq.total === sch40.boq.total;
console.log(`neck schedule: default ${opn.openings.details.neckFail.length} neck(s) short, Sch 40 ${sch40.openings.details.neckFail.length} short; price ${Math.round(opn.boq.total)} in both`);
if (!neckOK) { console.log('  FAIL the neck schedule default or the Schedule 40 failing row is wrong'); failed++; }
console.log(`5.7.6.4 / 5.7.2.6 / 5.7.3 details: ${det.neckFail.length} neck(s) short, ${det.weldFail.length} pad weld(s) short, ${det.seamFail.length} seam(s) close; check ${detRow ? (detRow.ok ? 'OK' : 'failing') : 'missing'}`);
if (!detOK) { console.log('  FAIL the 5.7.6.4 / 5.7.2.6 / 5.7.3 opening details are not carried into the design'); failed++; }

// Annex S Table S.2a at the design metal temperature. 304L Sd: 145 at 40, 132
// at 90, 119 at 150, 109 at 200, 101 at 260 C. 316L: 145, 131, 117, 107, 99.
// Interpolation at 115 C: 132 + (119 - 132) x 25/60 = 126.58 MPa.
const sdOK = stainlessDesignStress('A240-304L', 40) === 145
  && stainlessDesignStress('A240-304L', 150) === 119
  && stainlessDesignStress('A240-316L', 150) === 117
  && Math.abs(stainlessDesignStress('A240-304L', 115) - 126.583) < 0.01
  && stainlessDesignStress('A240-304L', 400) === 101
  && stainlessDesignStress('A240-316L', 0) === 145;
if (!sdOK) { console.log('  FAIL Table S.2a design stress at temperature is wrong'); failed++; }
// Hot stainless shell, D 20 m, level 16 m, G 1.0, CA 0, 304L:
//   hd 15.7 -> design at 40 C = 4.9 x 20 x 15.7 / 145 = 10.61 mm, test 9.93 mm
//   -> 11 mm. At 260 C Sd 101: 15.23 mm design -> 16 mm. 316L at 150 C Sd 117:
//   13.15 mm -> 14 mm. Carbon steel follows Annex M above 93 C.
const hotBase = {
  ...defaultInput(), fluidId: 'water', tankType: 'fixed-cone', volume: 5000,
  overrideD: 20, overrideH: 18, overrideLevel: 16, G: 1, gManual: true, ca: 0, caManual: true,
};
const ss40 = computeDesign({ ...hotBase, materialId: 'A240-304L', metalTemp: 40 });
const ss260 = computeDesign({ ...hotBase, materialId: 'A240-304L', metalTemp: 260 });
const ss316 = computeDesign({ ...hotBase, materialId: 'A240-316L', metalTemp: 150 });
const csHot = computeDesign({ ...hotBase, materialId: 'A283-C', metalTemp: 200 });
const ssRow = ss260.checks.find((c) => /Stainless design temperature/i.test(c.item));
console.log(`\nAnnex S at temperature: 304L 40 C Sd ${ss40.mat.Sd} -> ${ss40.shell.courses[0].t} mm | 260 C Sd ${ss260.mat.Sd} -> ${ss260.shell.courses[0].t} mm | 316L 150 C Sd ${ss316.mat.Sd} -> ${ss316.shell.courses[0].t} mm | A283 200 C Sd ${csHot.mat.Sd}`);
if (ss40.mat.Sd !== 145 || ss40.shell.courses[0].t !== 11) { console.log('  FAIL 304L at 40 C is not the 145 MPa / 11 mm case'); failed++; }
if (ss260.mat.Sd !== 101 || ss260.shell.courses[0].t !== 16) { console.log('  FAIL 304L at 260 C is not the 101 MPa / 16 mm case'); failed++; }
if (ss316.mat.Sd !== 117 || ss316.shell.courses[0].t !== 14) { console.log('  FAIL 316L at 150 C is not the 117 MPa / 14 mm case'); failed++; }
if (csHot.mat.Sd !== 116.2 || csHot.shell.courses[0].t !== 14) { console.log('  FAIL A283 at 200 C is not the Annex M 116.2 MPa / 14 mm case'); failed++; }
if (!ssRow || !ssRow.ok || !/260 °C/.test(ssRow.provided)) { console.log('  FAIL the stainless temperature check is missing or wrong'); failed++; }

// Annex M Table M.1a and M.3.2. A283-C: Fy 205, Table 5.2a Sd 137. The < 310
// MPa band gives 0.91 at 94 C, 0.88 at 150, 0.85 at 200, 0.80 at 260, with
// linear interpolation (0.865 at 175 C). Sd = min(2/3 x 205 x f, 137):
//   94 C  -> 124.4    150 C -> 120.3    175 C -> 118.2
//   200 C -> 116.2    260 C -> 109.3
// A516-70: Fy 260, Sd 173 -> 2/3 x 260 x 0.85 = 147.3 at 200 C.
const am94 = annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 94);
const am175 = annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 175);
const am260 = annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 260);
const am516 = annexMDesignStress({ Fy: 260, Sd: 173, group: 'IV' }, 200);
const amOK = am94.Sd === 124.4 && am94.factor === 0.91
  && annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 150).Sd === 120.3
  && am175.Sd === 118.2 && am175.factor === 0.865
  && annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 200).Sd === 116.2
  && am260.Sd === 109.3 && am516.Sd === 147.3 && am516.cappedByTable === false
  && annexMDesignStress({ Fy: 205, Sd: 137, group: 'I' }, 93) === null
  && annexMDesignStress({ Fy: 170, Sd: 145, group: 'S' }, 200) === null;
console.log(`Annex M: A283 at 94 C f ${am94.factor} -> ${am94.Sd} MPa, at 175 C f ${am175.factor} -> ${am175.Sd} MPa, at 260 C -> ${am260.Sd} MPa; A516-70 at 200 C -> ${am516.Sd} MPa`);
if (!amOK) { console.log('  FAIL Annex M Table M.1a / M.3.2 design stress is wrong'); failed++; }
const amRow = csHot.checks.find((c) => /Carbon steel design temperature/i.test(c.item));
const amDoc = csHot.docs && csHot.docs.basis.some((s) => (s.bullets || []).some((b) => /Ann?ex M/.test(b)) || /Annex M/.test(JSON.stringify(s)));
const amCS40 = computeDesign({ ...hotBase, materialId: 'A283-C', metalTemp: 40 });
const amTooHot = computeDesign({ ...hotBase, materialId: 'A283-C', metalTemp: 280 });
const amRowTooHot = amTooHot.checks.find((c) => /Carbon steel design temperature/i.test(c.item));
if (!amRow || !amRow.ok || !/116\.2 MPa/.test(amRow.provided)) { console.log('  FAIL the Annex M check row is missing, failing or does not show the reduced Sd'); failed++; }
if (!(csHot.shell.courses[0].t > amCS40.shell.courses[0].t)) { console.log('  FAIL the Annex M reduction did not thicken the shell'); failed++; }
if (!amTooHot.shell.release.held || !amRowTooHot || amRowTooHot.ok) { console.log('  FAIL a carbon steel above 260 C is not held'); failed++; }
if (!amDoc) { console.log('  FAIL the design document does not state the Annex M basis'); failed++; }
// Automatic temperature follows the product: water 30 C -> 40 C column,
// bitumen 150 C -> 150 C column.
const autoWater = computeDesign({ ...defaultInput(), fluidId: 'water', volume: 500, materialId: 'A240-316L' });
const autoBit = computeDesign({ ...defaultInput(), fluidId: 'bitumen', volume: 2000, materialId: 'A240-316L' });
if (autoWater.inp.designMetalTemp !== 40 || autoWater.mat.Sd !== 145) { console.log('  FAIL ambient stainless does not stay on the 40 C column'); failed++; }
if (autoBit.inp.designMetalTemp !== 150 || autoBit.mat.Sd !== 117) { console.log('  FAIL hot bitumen does not use the 150 C column'); failed++; }

// Erection recommendation and override
const tall = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 3000, tankType: 'fixed-cone', overrideD: 12, overrideH: 26 });
console.log(`erection (D=${tall.geo.D} m, H=${tall.geo.H} m): ${tall.erection.methodId}${tall.erection.overridden ? ' (override)' : ''}`);
if (tall.erection.methodId !== 'jacking') { console.log('  FAIL jacking not recommended for a tall tank'); failed++; }
const tallMan = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 3000, tankType: 'fixed-cone', overrideD: 12, overrideH: 26, erectionMethod: 'conventional' });
if (tallMan.erection.methodId !== 'conventional' || !tallMan.erection.overridden) { console.log('  FAIL erection override not honoured'); failed++; }
if (tallMan.proposal.construction.recommendation.methodId !== 'conventional' || tallMan.docs.erection.methodId !== 'conventional') { console.log('  FAIL erection override not carried into proposal/method statement'); failed++; }
for (const id of ['conventional', 'jacking']) {
  const row = tallMan.erection.options.find((o) => o.id === id);
  const cat = tallMan.proposal.construction.catalog.find((m) => m.id === id);
  if (!row || !cat || JSON.stringify(cat) !== JSON.stringify(row)) { console.log(`  FAIL ${id} proposal catalogue row differs from the engine recommendation row`); failed++; }
}
if ('method' in tallMan.proposal.construction || 'methodWhy' in tallMan.proposal.construction) { console.log('  FAIL proposal keeps its own copy of method text'); failed++; }
if (tallMan.proposal.construction.recommendation.name !== tallMan.docs.erection.name) { console.log('  FAIL proposal and method statement quote different erection methods'); failed++; }
if (!tallMan.docs.methodology.find((s) => s.title.includes('erection')).bullets.some((b) => b.includes(tallMan.erection.equipment))) { console.log('  FAIL method statement does not use the catalogue equipment text'); failed++; }

// Payment plan, transport plan and automation plan
const plans = computeDesign(defaultInput());
const pp = plans.proposal.paymentPlan;
console.log(`\npayment plan: ${pp.milestones.length} milestones, ${pp.totalPct}% total, material ${pp.materialShare}% of price, material payments ${pp.materialFundedPct}%, before dispatch ${pp.dispatchPct}%`);
if (pp.milestones.length !== 7 || pp.totalPct !== 100) { console.log('  FAIL payment milestones do not total 100% in seven steps'); failed++; }
if (Math.abs(pp.totalAmount - pp.contract) > 2) { console.log('  FAIL milestone amounts do not sum to the contract'); failed++; }
if (pp.retentionPct !== 0 && Math.abs(pp.netContract - (pp.contract - pp.retentionAmount)) > 2) { console.log('  FAIL retention not deducted from the net'); failed++; }
const withHold = computeDesign({ ...defaultInput(), payRetention: 5 }).proposal.paymentPlan;
if (withHold.retentionPct !== 5 || !(withHold.netContract < withHold.contract) || Math.abs(withHold.totalAmount - withHold.contract) > 2) { console.log('  FAIL retention input not applied'); failed++; }

const lgLocal = plans.proposal.logistics;
const lgIntl = computeDesign({ ...defaultInput(), fabCity: 'shanghai', siteCity: 'manama' }).proposal.logistics;
const lgGcc = computeDesign({ ...defaultInput(), fabCity: 'dubai', siteCity: 'manama' }).proposal.logistics;
const lgRoad = computeDesign({ ...defaultInput(), fabCity: 'dammam', siteCity: 'manama', transportMode: 'road' }).proposal.logistics;
console.log(`transport: local ${lgLocal.mode} ${lgLocal.total} | Shanghai->Manama ${lgIntl.mode} ${lgIntl.mainKm} km duty ${lgIntl.dutyRate}% ${lgIntl.total} | Dubai->Manama duty ${lgGcc.dutyRate}% | road ${lgRoad.mode}`);
if (!lgLocal.sameCity || lgLocal.mode !== 'none' || lgLocal.total !== 0) { console.log('  FAIL same-city transport is not zero'); failed++; }
if (!lgIntl.crossBorder || lgIntl.mode !== 'sea' || !(lgIntl.total > 0) || !(lgIntl.dutyRate > 0)) { console.log('  FAIL cross-border sea route not costed with duty'); failed++; }
if (!lgGcc.gccFree || lgGcc.dutyRate !== 0) { console.log('  FAIL GCC route is not duty free'); failed++; }
if (lgRoad.mode !== 'road' || !(lgRoad.total > 0)) { console.log('  FAIL road mode override not honoured'); failed++; }
if (!(lgIntl.transitDays > lgLocal.transitDays)) { console.log('  FAIL transit time does not grow with distance'); failed++; }

const au = plans.proposal.automation;
const auOff = computeDesign({ ...defaultInput(), autoSet: 'none' }).proposal.automation;
console.log(`automation: ${au.adopted.length}/${au.measures.length} selected, ${au.mhSavedPct}% man-hours, ${au.daysSaved} days, spend ${au.cost}, net ${au.net}`);
if (au.measures.length < 8) { console.log('  FAIL automation catalogue too short'); failed++; }
if (!(au.manhoursAfter < au.baselineMH) || !(au.daysSaved > 0) || !(au.cost > 0)) { console.log('  FAIL automation totals not computed'); failed++; }
if (auOff.adopted.length !== 0 || auOff.cost !== 0 || auOff.daysSaved !== 0) { console.log('  FAIL explicit empty automation set not honoured'); failed++; }
if (!au.measures.every((m) => m.selected === false || m.applies)) { console.log('  FAIL a non-applicable measure is selected'); failed++; }

// CP and leak detection are a choice: simplified (default) or full scope.
const sysS = computeDesign({ ...defaultInput(), cpScheme: 'simplified', leakScheme: 'simplified' });
const sysF = computeDesign({ ...defaultInput(), cpScheme: 'full', leakScheme: 'full' });
const cpsQty = (d) => d.boq.items.find((i) => i.code === 'F-03').qty;
const leakQty = (d) => d.boq.items.find((i) => i.code === 'G-02').qty;
console.log(`\nsystem scope: simplified ${sysS.cp.testPoints} test points / ${sysS.leak.sumps} sump / ${sysS.leak.wells} wells / ${sysS.leak.sensors} sensors`);
console.log(`system scope: full       ${sysF.cp.testPoints} test points / ${sysF.leak.sumps} sumps / ${sysF.leak.wells} wells / ${sysF.leak.sensors} sensors`);
console.log(`system scope: BOQ test stations ${cpsQty(sysS)} -> ${cpsQty(sysF)}, wells ${leakQty(sysS)} -> ${leakQty(sysF)}, maintenance rows ${sysS.cp.maintenance.length + sysS.leak.maintenance.length} -> ${sysF.cp.maintenance.length + sysF.leak.maintenance.length}`);
const simpOK = sysS.cp.scheme === 'simplified' && sysS.leak.scheme === 'simplified'
  && sysS.cp.testPoints <= 4 && sysS.cp.referenceElectrodes === 1
  && sysS.leak.wells === 2 && sysS.leak.sumps === 1;
const fullOK = sysF.cp.scheme === 'full' && sysF.leak.scheme === 'full'
  && sysF.cp.testPoints > sysS.cp.testPoints && sysF.cp.referenceElectrodes === sysF.cp.testPoints
  && sysF.leak.wells === 4 && sysF.leak.sumps === 2 && sysF.leak.sensors > sysS.leak.sensors
  && cpsQty(sysF) > cpsQty(sysS) && leakQty(sysF) > leakQty(sysS)
  && sysF.cp.maintenance.length > sysS.cp.maintenance.length
  && sysF.boq.total > sysS.boq.total;
const mixed = computeDesign({ ...defaultInput(), cpScheme: 'full', leakScheme: 'simplified' });
const mixedOK = mixed.cp.scheme === 'full' && mixed.leak.scheme === 'simplified';
if (!simpOK) { console.log('  FAIL simplified CP/leak scope is not the small scheme'); failed++; }
if (!fullOK) { console.log('  FAIL full CP/leak scope does not add stations, wells, sensors and cost'); failed++; }
if (!mixedOK) { console.log('  FAIL CP and leak scopes are not independent'); failed++; }
if (normalizeInput({ cpScheme: 'other' }).cpScheme !== 'simplified') { console.log('  FAIL unknown CP scope is not rejected'); failed++; }

// The scope card must price the same lines the BOQ prices.
const bq = (d, code) => d.boq.items.find((i) => i.code === code).amount;
const sc = sysS.scopeCost;
const lineTotal = (d) => bq(d, 'F-03') + bq(d, 'G-01') + bq(d, 'G-02');
const scopePriceOK = Math.abs(sc.simplified.total - lineTotal(sysS)) < 2
  && sc.simplified.total < sc.full.total
  && Math.abs(sc.delta - (sc.full.total - sc.simplified.total)) < 2
  && Math.abs(sc.packageDelta - sc.delta) > 1
  // The package now moves with the scope lines and with the extra crew the
  // full scheme needs, so the two deltas differ; both must be positive.
  && sc.packageDelta > 0 && (sysF.boq.total - sysS.boq.total) > 0;
console.log(`scope cost: simplified ${sc.simplified.total} -> full ${sc.full.total}, delta ${sc.delta} (${sc.deltaPct}%) direct, ${sc.packageDelta} on the package price`);
console.log(`scope cost: package moves ${sysF.boq.total - sysS.boq.total} between the two designs`);
if (!scopePriceOK) { console.log('  FAIL scope cost does not match the BOQ or the package price'); failed++; }

// Plate material advice: product rule, thickness reduction and the override.
console.log('\nplate material advice');
const bigMat = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 40000, tankType: 'efr' });
const ma = bigMat.materialAdvice;
const mA283 = ma.rows.find((r) => r.id === 'A283-C');
const mA516 = ma.rows.find((r) => r.id === 'A516-70');
console.log(`  advised ${ma.recommended} (${ma.overridden ? 'override' : 'as recommended'}) | A283 max t ${mA283.maxT} mm -> A516 max t ${mA516.maxT} mm | shell ${mA283.tonnes} -> ${mA516.tonnes} t | cost delta ${ma.recommendedRow.cost - mA283.cost}`);
if (ma.recommended !== 'A516-70' || !(mA516.maxT < mA283.maxT)) { console.log('  FAIL A516 not recommended for a thick shell'); failed++; }
if (!(ma.recommendedRow.tonnes < mA283.tonnes)) { console.log('  FAIL A516 does not reduce shell weight'); failed++; }
const matApplied = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 40000, tankType: 'efr', materialId: 'A516-70' });
const rateOf = (d) => d.boq.items.find((i) => i.code === 'A-01').rate;
if (!matApplied.materialAdvice.ok || rateOf(matApplied) <= rateOf(bigMat)) { console.log('  FAIL material override not carried into advice and plate rate'); failed++; }
const defMat = computeDesign({ ...defaultInput(), fluidId: 'def', volume: 500 });
const waterMat = computeDesign({ ...defaultInput(), fluidId: 'water', volume: 50 });
console.log(`  DEF -> ${defMat.materialAdvice.recommended} | water 50 m3 -> ${waterMat.materialAdvice.recommended}`);
if (defMat.materialAdvice.recommended !== 'A240-304L') { console.log('  FAIL stainless not recommended for DEF'); failed++; }
if (waterMat.materialAdvice.recommended !== 'A283-C') { console.log('  FAIL A283 not kept for a thin small tank'); failed++; }

// Mixers, polar foam and hot-product shell cooling.
const noMix = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
const yesMix = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, mix: true });
const hasCode = (d, code) => d.appurts.some((a) => a.code === code);
console.log(`\nmixing: default ${hasCode(noMix, 'APP-53') ? 'mixer' : 'none'} -> ticked ${hasCode(yesMix, 'APP-53') ? 'mixer' : 'none'}`);
if (hasCode(noMix, 'APP-53') || hasCode(noMix, 'APP-54') || hasCode(noMix, 'APP-16')) { console.log('  FAIL mixer charged without a mixing duty'); failed++; }
if (!hasCode(yesMix, 'APP-53') || !hasCode(yesMix, 'APP-16')) { console.log('  FAIL mixing option does not add the mixers'); failed++; }
const eth = computeDesign({ ...defaultInput(), fluidId: 'ethanol', volume: 2000 });
console.log(`  polar foam: ${eth.fire.foamPct}% ${eth.fire.foamName}`);
if (eth.fire.foamName !== 'AR-AFFF' || eth.fire.foamPct !== 6) { console.log('  FAIL polar product not given AR-AFFF 6%'); failed++; }
if (!eth.boq.items.find((i) => i.code === 'E-01').desc.includes('AR-AFFF')) { console.log('  FAIL BOQ foam line does not name AR-AFFF'); failed++; }
const bit = computeDesign({ ...defaultInput(), fluidId: 'bitumen', volume: 2000, tankType: 'fixed-cone' });
console.log(`  bitumen: foam ${bit.fire.needsFoam ? 'on' : 'off'} | cooling ${bit.fire.coolingWater} L/min, ${bit.fire.delugeNozzles} nozzles`);
if (bit.fire.needsFoam || !(bit.fire.coolingWater > 0) || !(bit.fire.delugeNozzles >= 4)) { console.log('  FAIL hot product lost its shell cooling with the foam'); failed++; }

// Level devices are sized to the tank.
const bigLevel = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 20000 });
const smallLevel = computeDesign({ ...defaultInput(), fluidId: 'water', volume: 50 });
const levelCodes = (d) => d.appurts.filter((a) => ['APP-30', 'APP-31', 'APP-32', 'APP-33'].includes(a.code)).map((a) => a.code);
console.log(`  level devices: big D=${bigLevel.geo.D} ${levelCodes(bigLevel).join(',')} | small D=${smallLevel.geo.D} ${levelCodes(smallLevel).join(',')}`);
if (levelCodes(bigLevel).includes('APP-32') && levelCodes(bigLevel).includes('APP-31')) { console.log('  FAIL big tank still carries both sight glass and magnetic gauge'); failed++; }
if (levelCodes(bigLevel).length > 3) { console.log('  FAIL too many level devices on one tank'); failed++; }

// Client scope checkboxes remove the service from the price and name it in the proposal.
const scoped = computeDesign({
  ...defaultInput(), fluidId: 'fueloil', volume: 2000, tankType: 'fixed-cone',
  clientScope: { civil: true, insulation: true, instrumentation: true, cp: true },
});
const fullBoq = computeDesign({ ...defaultInput(), fluidId: 'fueloil', volume: 2000, tankType: 'fixed-cone' });
const scopedCodes = scoped.boq.items.map((i) => i.code);
console.log(`\nclient scope: excluded ${scoped.boq.excludedTotal} in ${scoped.boq.clientScope.length} services, total ${fullBoq.boq.total} -> ${scoped.boq.total}`);
// Every tick must carry lines of its own: a ticked box with no amount is a
// misleading price, and it was the fault of the old split electrical / CP pair.
if (!scoped.boq.clientScope.every((s) => s.amount > 0)) { console.log('  FAIL a ticked client scope has no lines of its own'); failed++; }
console.log(`  excluded services: ${scoped.boq.clientScope.map((s) => `${s.id} ${s.amount}`).join(' | ')}`);
if (scopedCodes.some((c) => /^C-|^D-/.test(c))) { console.log('  FAIL civil lines still in the BOQ'); failed++; }
// G-02 is a monitoring well: it is civil work and stays with the civil scope.
if (['F-01', 'F-02', 'F-03', 'G-01', 'G-03', 'G-04', 'I-03', 'APP-62'].some((c) => scopedCodes.includes(c))) { console.log('  FAIL client-supplied systems still priced'); failed++; }
if (!(scoped.boq.excludedTotal > 0) || !(scoped.boq.total < fullBoq.boq.total)) { console.log('  FAIL client scope does not change the price'); failed++; }
if (!scoped.proposal.exclusions.some((e) => /Client-supplied scope/.test(e))) { console.log('  FAIL proposal does not name the client-supplied scope'); failed++; }
const cpOnly = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, clientScope: { cp: true } });
if (cpOnly.boq.items.some((i) => i.group === 'Cathodic protection')) { console.log('  FAIL CP scope still priced'); failed++; }
if (cpOnly.boq.clientScope.length !== 1 || cpOnly.boq.clientScope[0].id !== 'cp' || !(cpOnly.boq.clientScope[0].amount > 0)) { console.log('  FAIL merged CP & electrical box does not carry the CP lines'); failed++; }
const noInsul = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, clientScope: { insulation: true } });
if (noInsul.boq.clientScope.length !== 0 || noInsul.boq.total !== computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 }).boq.total) { console.log('  FAIL a tick with no lines still reports an exclusion'); failed++; }

// The proposal words must follow the same flags as the price.
const propClient = scoped.proposal;
const turnkey = propClient.options.find((o) => o.id === 'C');
const clientRow = (name) => propClient.matrix.find((r) => r.activity === name);
const inclText = propClient.inclusions.join(' ');
const attachCodes = propClient.attachments.map((a) => a.code);
console.log(`  option C: ${turnkey.name}`);
console.log(`  scope matrix: foundation ${clientRow('Foundation, ringwall & bund').C}, CP ${clientRow('Cathodic protection').C}, leak ${clientRow('Leak detection & gauging').C}, insulation ${clientRow('Thermal insulation & cladding').C}`);
if (/foundation/i.test(turnkey.name) || !/client supplies/i.test(turnkey.note)) { console.log('  FAIL turnkey option still claims client scope'); failed++; }
if (/Ringwall foundation/.test(inclText) || /cathodic protection/.test(inclText)) { console.log('  FAIL inclusions still list client-supplied works'); failed++; }
if (!propClient.inclusions.some((t) => /Fire water|Fire\/foam/.test(t))) { console.log('  FAIL fire scope dropped from inclusions'); failed++; }
if (clientRow('Foundation, ringwall & bund').C !== '○' || clientRow('Cathodic protection').C !== '○' || clientRow('Leak detection & gauging').C !== '○') { console.log('  FAIL scope matrix still shows client work as ours'); failed++; }
if (attachCodes.some((c) => ['APP-30', 'APP-34', 'APP-35'].includes(c))) { console.log('  FAIL client-supplied instruments still in the attachment register'); failed++; }
if (!propClient.commercialScope.some((r) => r.item === 'Client-supplied services')) { console.log('  FAIL commercial terms do not name the client-supplied services'); failed++; }
const kept = computeDesign({ ...defaultInput(), fluidId: 'fueloil', volume: 2000, tankType: 'fixed-cone' }).proposal;
if (kept.options.find((o) => o.id === 'C').name !== 'Turnkey (tank, foundation, bund, systems)') { console.log('  FAIL full-scope turnkey name changed'); failed++; }
if (!kept.inclusions.some((t) => /Ringwall foundation/.test(t))) { console.log('  FAIL civil inclusion missing when the client does not supply it'); failed++; }

// The backend corrections register always describes the current design.
const rec = computeDesign({ ...defaultInput(), fluidId: 'water', volume: 500 });
console.log(`\ncorrections register: ${rec.recommendations.applied} applied, ${rec.recommendations.review} to review`);
if (!rec.recommendations.rows.some((r) => r.id === 'foam' && r.status === 'applied')) { console.log('  FAIL foam correction missing from the register'); failed++; }
if (!rec.recommendations.rows.some((r) => r.id === 'material')) { console.log('  FAIL material correction missing from the register'); failed++; }

// Rim seals: every type is offered, the roof picks the recommendation and the
// override reaches the BOQ rate.
const efrSeal = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr' });
const ifrSeal = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'ifr-steel' });
const aluSeal = computeDesign({ ...defaultInput(), fluidId: 'gasoline', volume: 10000, tankType: 'ifr-alu' });
const fixedSeal = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone' });
console.log(`\nrim seals: EFR ${efrSeal.seals.primaryName} + ${efrSeal.seals.secondaryName}`);
console.log(`rim seals: IFR steel ${ifrSeal.seals.primaryName} | IFR alu ${aluSeal.seals.primaryName} | types ${efrSeal.seals.options.primary.length} primary / ${efrSeal.seals.options.secondary.length} secondary`);
if (!efrSeal.seals.required || efrSeal.seals.primaryCode !== 'shoe-liquid' || efrSeal.seals.secondaryCode !== 'rim-wiper') { console.log('  FAIL EFR seal not recommended'); failed++; }
if (!aluSeal.seals.required || aluSeal.seals.primaryCode !== 'full-contact') { console.log('  FAIL aluminium IFR seal not recommended'); failed++; }
if (ifrSeal.seals.primaryCode !== 'shoe-mech') { console.log('  FAIL steel IFR seal not recommended'); failed++; }
if (efrSeal.seals.options.primary.length < 4 || efrSeal.seals.options.secondary.length < 3) { console.log('  FAIL seal catalogue too short'); failed++; }
if (fixedSeal.seals.required || fixedSeal.boq.items.some((i) => i.group === 'Seals')) { console.log('  FAIL fixed roof still carries rim seals'); failed++; }
const sealOver = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', sealPrimary: 'foam-log', sealSecondary: 'shoe-secondary' });
const sealLine = (d) => d.boq.items.find((i) => i.code === 'H-01');
console.log(`rim seals: override -> ${sealOver.seals.primaryName}, BOQ rate ${sealLine(sealOver).rate} vs ${sealLine(efrSeal).rate}`);
if (!sealOver.seals.overridden || sealOver.seals.primaryCode !== 'foam-log' || sealOver.seals.secondaryCode !== 'shoe-secondary') { console.log('  FAIL seal override not honoured'); failed++; }
if (!/foam log/i.test(sealLine(sealOver).desc) || sealLine(sealOver).rate <= sealLine(efrSeal).rate) { console.log('  FAIL seal override does not reach the BOQ line and rate'); failed++; }
if (!efrSeal.boq.items.find((i) => i.code === 'H-02')) { console.log('  FAIL secondary seal line missing'); failed++; }
const sealReset = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', sealPrimary: 'auto', sealSecondary: 'auto' });
if (sealReset.seals.overridden) { console.log('  FAIL automatic seal choice flagged as an override'); failed++; }

// Inspection scope: dimensional checks, calibration, settlement survey and the
// water fill test, with the water supply option between contractor and client.
const insp = efrSeal.inspection;
const inspLines = (d) => d.boq.items.filter((i) => /^K-0[12567]$/.test(i.code)).map((i) => i.code);
console.log(`\ninspection: water ${insp.water.volume} m3 / ${insp.dimensional.points} dim points / ${insp.calibration.steps} cal steps / ${insp.settlement.readings} settlement readings`);
console.log(`inspection: BOQ lines ${inspLines(efrSeal).join(', ')} | total ${insp.total}`);
if (!(insp.water.volume > 0) || Math.abs(insp.water.volume - efrSeal.geo.working * 1.02) > 1) { console.log('  FAIL test water volume wrong'); failed++; }
if (!(insp.dimensional.points > 0) || !(insp.calibration.steps >= 1) || insp.settlement.readings !== insp.settlement.points * insp.settlement.rounds) { console.log('  FAIL inspection quantities wrong'); failed++; }
if (!['K-01', 'K-05', 'K-06', 'K-07'].every((c) => inspLines(efrSeal).includes(c))) { console.log('  FAIL inspection lines missing from the BOQ'); failed++; }
// The BOQ line must be the inspection item, not a second copy of its text.
const boqInsp = efrSeal.boq.items.filter((i) => /^K-0[12567]$/.test(i.code));
const tieOK = boqInsp.length === insp.items.length && boqInsp.every((line) => {
  const it = insp.items.find((x) => x.code === line.code);
  return it && it.desc === line.desc && it.group === line.group && it.qty === line.qty && Math.abs(it.amount - line.amount) < 2;
});
if (!tieOK) { console.log('  FAIL BOQ inspection line differs from the inspection module'); failed++; }
if ('packageTotal' in insp) { console.log('  FAIL duplicate inspection total still present'); failed++; }
const clientWater = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', clientScope: { testwater: true } });
const waterLine = (d) => d.boq.items.find((i) => i.code === 'K-01');
console.log(`inspection: client water -> K-01 ${waterLine(clientWater) ? 'priced' : 'removed'}, excluded ${clientWater.boq.excludedTotal}, total ${efrSeal.boq.total} -> ${clientWater.boq.total}`);
if (waterLine(clientWater) || clientWater.inspection.waterBy !== 'client') { console.log('  FAIL client test water still priced'); failed++; }
if (!clientWater.boq.clientScope.some((s) => s.id === 'testwater' && s.amount > 0)) { console.log('  FAIL test water not listed as client scope'); failed++; }
if (!(clientWater.boq.total < efrSeal.boq.total)) { console.log('  FAIL client test water does not change the price'); failed++; }
if (!clientWater.boq.items.some((i) => i.code === 'K-02')) { console.log('  FAIL water disposal left the package with the water'); failed++; }
if (!clientWater.proposal.exclusions.some((e) => /Test water/.test(e))) { console.log('  FAIL proposal does not name client-supplied test water'); failed++; }
if (!clientWater.proposal.technicalScope.some((s) => /Test water supplied by the client/.test(s.scope))) { console.log('  FAIL proposal testing scope does not state the water source'); failed++; }
if (clientWater.proposal.matrix.find((r) => r.activity === 'Test water supply').C !== '○') { console.log('  FAIL scope matrix still shows client water as ours'); failed++; }
if (normalizeInput({ clientScope: { testwater: false } }).clientScope.testwater !== false) { console.log('  FAIL test water scope not normalised'); failed++; }
if (!insp.notes.some((n) => /chlorides|fresh water/i.test(n))) { console.log('  FAIL water quality note missing'); failed++; }

/* ------------------------------------------ hand-checked shell method tests */
// Tank A: D 20 m, 6 courses of 2 m, design liquid level 12 m, G 0.85, CA 2 mm,
// A283-C (Table 5.2a: Sd 137, St 154 MPa; min 6 mm for a 20 m tank). Hand
// calculation (design governs on all courses):
//   C1 one-foot: 4.9 x 20 x (12 - 0.3) x 0.85 / 137 + 2 = 9.11 -> 10 mm
//   C1 variable (5.6.4.4): t1d = min(t1 formula 9.48, one-foot 9.11) = 9.11 + CA 2
//   -> 10 mm; t1t = min(7.85, one-foot 7.45) = 7.45; x = 0.3 m (5.6.4.4 limit)
//   C2 variable (5.6.4.5): h1 / sqrt(r t1d) = 2000 / sqrt(10000 x 7.11) = 7.50
//   (> 2.625, so the 5.6.4.6 upper-course iteration sets t2): x = 296.3 mm,
//   7.9 + CA 2 = 9.9 -> 8 mm plate after the minimum. The variable method adds
//   nothing for this small tank: every course is the same as one-foot.
//   C3 to C6: Table 5.6a minimum 6 mm + CA 2 = 8 mm governs in both methods
//   (this app adds CA to the Table 5.6a minimum, as the shell page states)
const tankA = {
  ...defaultInput(), fluidId: 'diesel', tankType: 'fixed-cone', volume: 3000,
  overrideD: 20, overrideLevel: 12, G: 0.85, gManual: true, ca: 2, caManual: true,
  materialId: 'A283-C', courseOverride: true, courseCount: 6,
  courseWidths: [2000, 2000, 2000, 2000, 2000, 2000], courseThk: [],
};
const vdpOn = computeDesign({ ...tankA, shellMethod: 'vdp' });
const oneOn = computeDesign({ ...tankA, shellMethod: 'one-foot' });
const t1 = vdpOn.shell.oneFoot.thickness;
const tv = vdpOn.shell.vdp.thickness;
console.log(`\nshell method hand check: one-foot ${t1.join('/')} | variable ${tv.join('/')} | saving ${vdpOn.shell.savingKg} kg`);
const shellHandOK = t1.join(',') === '10,8,8,8,8,8' && tv.join(',') === '10,8,8,8,8,8'
  && vdpOn.shell.savingKg === 0
  && vdpOn.shell.courses[0].vdp.clause === '5.6.4.4' && vdpOn.shell.courses[0].vdp.x === 300 && vdpOn.shell.courses[0].vdp.iterations === 1
  && vdpOn.shell.courses[1].vdp.clause === '5.6.4.5' && Math.abs(vdpOn.shell.courses[1].vdp.ratio - 7.499) < 0.01
  && Math.abs(vdpOn.shell.courses[1].vdp.x - 296.3) < 0.1
  && vdpOn.shell.courses.every((c) => c.vdp && c.vdp.iterations >= 1 && c.vdp.iterations <= vdpOn.shell.vdp.info.maxIterations && c.vdp.x > 0)
  && Math.abs(vdpOn.shell.vdp.info.L - Math.sqrt(500 * 20 * 7.11)) < 1.5
  && vdpOn.shell.vdp.info.LH < vdpOn.shell.vdp.info.limit && vdpOn.shell.vdp.info.applies51;
if (!shellHandOK) { console.log('  FAIL shell method does not match the hand calculation'); failed++; }
// The chosen method must reach the BOQ, and the choice must survive a save.
// Variable design point saving is visible on a large tank: crude EFR 30,000 m3.
const oneBig = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', shellMethod: 'one-foot' });
const vdpBig = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', shellMethod: 'vdp' });
console.log(`VDP 30,000 m3 EFR: one-foot ${oneBig.shell.oneFoot.thickness.join('/')} (${oneBig.shell.oneFoot.shellWeight} kg) | variable ${vdpBig.shell.vdp.thickness.join('/')} (${vdpBig.shell.vdp.shellWeight} kg) | L/H ${vdpBig.shell.vdp.info.LH} of ${vdpBig.shell.vdp.info.limit} | iterations ${vdpBig.shell.vdp.iterations.join('/')}`);
// Both runs auto-select A36 for the 30,000 m3 crude shell (A283-C exceeds its
// 4.2.2 25 mm limit at 32 mm); A36 one-foot 25/25/20/18/15/13/11/11/11 mm.
const shellBoqOK = oneBig.shell.oneFoot.thickness.join(',') === '25,25,20,18,15,13,11,11,11'
  && vdpBig.shell.vdp.thickness.join(',') === '25,22,20,18,15,12,11,11,11'
  && vdpBig.shell.vdp.iterations.every((n) => n >= 1 && n <= 20) && vdpBig.shell.vdp.iterations[0] === 1
  && vdpBig.shell.vdp.info.applies51
  && vdpBig.shell.vdp.shellWeight < oneBig.shell.oneFoot.shellWeight
  && vdpBig.boq.total < oneBig.boq.total
  && vdpBig.boq.items.find((i) => i.code === 'A-01').qty < oneBig.boq.items.find((i) => i.code === 'A-01').qty;
if (!shellBoqOK) { console.log('  FAIL the chosen shell method does not reach the BOQ'); failed++; }
if (normalizeInput({ shellMethod: 'vdp' }).shellMethod !== 'vdp' || normalizeInput({ shellMethod: 'one-foot' }).shellMethod !== 'one-foot'
  || normalizeInput({ shellMethod: 'auto' }).shellMethod !== 'auto' || normalizeInput({}).shellMethod !== 'auto'
  || normalizeInput({ shellMethod: 'x' }).shellMethod !== 'auto') {
  console.log('  FAIL shell method is not stored with the project'); failed++;
}
// Auto picks the best permitted shell method for the code, product and volume:
// the large crude tank takes the lighter variable design point method, and a
// small diesel tank stays on the one-foot method when it gives the same plate.
const autoBig = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', shellMethod: 'auto' });
const autoSmall = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, shellMethod: 'auto' });
console.log(`auto shell method: crude 30,000 m3 -> ${autoBig.shell.method} (${autoBig.shell.auto.why}) | diesel 5,000 m3 -> ${autoSmall.shell.method} (${autoSmall.shell.auto.why})`);
if (autoBig.shell.method !== 'vdp' || autoBig.shell.auto.chose !== 'vdp' || autoBig.inp.shellMethod !== 'auto'
  || autoBig.shell.shellWeight !== vdpBig.shell.vdp.shellWeight
  || !autoBig.shell.auto.why.includes('saves')
  || autoSmall.shell.method !== 'one-foot' || autoSmall.shell.auto.chose !== 'one-foot' || autoSmall.inp.shellMethod !== 'auto'
  || !autoSmall.shell.auto.why.includes('same plate thicknesses')) {
  console.log('  FAIL auto shell method does not pick the best permitted value'); failed++;
}
// A product with a higher density and corrosion allowance can change the pick:
// the auto choice follows the product and the volume, not a fixed default.
const autoDense = computeDesign({ ...defaultInput(), fluidId: 'brine', volume: 30000, tankType: 'efr', shellMethod: 'auto' });
const autoDieselBig = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 30000, tankType: 'efr', shellMethod: 'auto' });
if (autoDense.shell.method !== autoDense.shell.auto.chose || autoDieselBig.shell.method !== autoDieselBig.shell.auto.chose
  || !autoDense.shell.auto.why || autoDense.inp.shellMethod !== 'auto') {
  console.log('  FAIL auto shell method does not follow product and volume'); failed++;
}
// The hydrostatic test check and the Table 5.6a minimum still apply to the variable method.
if (!vdpOn.shell.courses.every((c) => c.hydroTestOK && c.t >= 8)) { console.log('  FAIL variable method skipped the minimum or the test check'); failed++; }

// API 650 5.6.1.1 hand check: the required shell thickness is the greater of
// the design thickness plus CA, or the hydrostatic test thickness, and not
// less than the Table 5.6a minimum. Tank C: D 34 m, 6 courses of 2 m, design
// liquid level 12 m, G 0.74, CA 0, A283-C (Sd 137, St 154 MPa, min 6 mm).
//   C1 one-foot: hd 11.7 -> design 4.9 x 34 x 11.7 x 0.74 / 137 = 10.53 mm,
//     test 4.9 x 34 x 11.7 / 154 = 12.66 mm -> the test governs, t = 13 mm
//   C2 hd 9.7: design 8.73, test 10.49 -> 11 mm
//   C3 hd 7.7: design 6.93, test 8.33 -> 9 mm
//   C4 hd 5.7: design 5.13, test 6.17 -> 7 mm
//   C5 hd 3.7: test 4.00, so the 6 mm minimum governs; C6 the same -> 6 mm
const tankC = {
  ...defaultInput(), fluidId: 'diesel', tankType: 'fixed-cone', volume: 3000,
  overrideD: 34, overrideH: 12, overrideLevel: 12, G: 0.74, gManual: true,
  ca: 0, caManual: true, materialId: 'A283-C', courseOverride: true, courseCount: 6,
  courseWidths: [2000, 2000, 2000, 2000, 2000, 2000], courseThk: [],
};
const thinC = computeDesign(tankC);
const tC = thinC.shell.courses.map((c) => c.t);
const c1 = thinC.shell.courses[0];
console.log(`\n5.6.1.1 test-governed shell: ${tC.join('/')} mm, course 1 design ${c1.tDesign} test ${c1.tTest} -> ${c1.t} mm (${c1.governedBy})`);
if (tC.join(',') !== '13,11,9,7,6,6') { console.log('  FAIL 5.6.1.1 test thickness not carried into the plate schedule'); failed++; }
if (c1.governedBy !== 'hydrostatic test') { console.log('  FAIL the course that the test governs is not labelled'); failed++; }
if (!thinC.shell.courses.every((c) => c.hydroTestOK && c.t >= c.tTest - 1e-9)) {
  console.log('  FAIL a test-governed course still fails the hydrostatic test check'); failed++;
}
// With CA 2 mm the test is still measured on the nominal plate (13 mm >= 12.66),
// so the check passes even though nominal minus CA is below the test thickness.
const caC = computeDesign({ ...tankC, ca: 2 });
const caC1 = caC.shell.courses[0];
console.log(`  5.6.1.1 with CA 2 mm: course 1 design ${caC1.tReq} test ${caC1.tTest} -> ${caC1.t} mm, nominal - CA = ${caC1.t - 2} mm, check ${caC1.hydroTestOK ? 'OK' : 'FAIL'}`);
if (caC1.t !== 13 || !caC1.hydroTestOK) { console.log('  FAIL CA was deducted from the hydrostatic test thickness'); failed++; }

/* ----------------------------------------- hand-checked wind girder tests */
// Tank B: D 30 m, 6 courses of 3 m, t 12/10/8/8/6/6 mm, CA 2 mm, V 150 km/h.
//   Pwv = 1.48 (150/190)^2 = 0.922 kPa; Pwd = 1.162 kPa; Fy = min(205, 210) = 205 MPa
//   Top: Z = D^2 H / (0.5 Fy) x (Pwd / 1.72) ... using 1.72/Pwd per 5.9.5.2 -> 640.9 cm3
//   Band = max(16 x 6 = 96, 13.4 sqrt(30 x 6) = 179.78) = 179.78 mm (13.4 sqrt(D t))
//   Top ring 600 x 10 + lower band: Z 765.7 cm3 (hand check in the composite block)
//   t = 6 - 2 = 4 mm: H1 = 9.47 x 4 x (4/30)^1.5 x (1.72/1.162) = 2.73 m
//   Transformed: 3 + 3 + 3(4/8)^2.5 x2 ... = 9.01 m -> 3 intermediate rings
//   h1 to the top for each ring (5.9.6.6): 2.25 m -> 80.2 cm3, 4.51 m -> 160.4 cm3,
//   8.09 m -> 288.0 cm3; all three pass with the band included
const tankB = {
  ...defaultInput(), fluidId: 'crude', tankType: 'efr', volume: 12000,
  overrideD: 30, courseOverride: true, courseCount: 6,
  courseWidths: [3000, 3000, 3000, 3000, 3000, 3000], courseThk: [12, 10, 8, 8, 6, 6],
  ca: 2, caManual: true, windSpeed: 150, materialId: 'A283-C', shellMethod: 'one-foot',
};
const wg = computeDesign(tankB).girder;
console.log(`wind girder hand check: Pwv ${wg.Pwv} kPa, Pwd ${wg.Pwd} kPa, Z top ${wg.top.required} -> ${wg.top.section.name} (${wg.top.provided})`);
console.log(`  H1 ${wg.spacing.H1} m, transformed ${wg.spacing.Htr} m, ${wg.intermediate.n} rings at ${wg.intermediate.rings.map((r) => r.elevation).join(', ')} m`);
const girderHandOK = Math.abs(wg.Pwv - 0.922) < 0.002 && Math.abs(wg.Pwd - 1.162) < 0.002
  && wg.Fy === 205 && Math.abs(wg.top.required - 640.9) < 0.3
  && wg.top.section.id === 'ring-600x10' && wg.top.provided > wg.top.required
  && Math.abs(wg.top.provided - 765.7) < 0.3
  && Math.abs(wg.top.band - 13.4 * Math.sqrt(30 * 6)) < 0.5 && wg.top.bandBasis === '13.4 sqrt(D t)'
  && Math.abs(wg.spacing.H1 - 2.73) < 0.02 && Math.abs(wg.spacing.Htr - 9.01) < 0.02
  && wg.spacing.maxGap <= wg.spacing.H1 + 1e-9 && wg.spacing.spacingOK && wg.intermediate.added === 0 && wg.intermediate.base === 3
  && wg.intermediate.n === 3
  && Math.abs(wg.intermediate.rings[0].elevation - 15.75) < 0.02
  && Math.abs(wg.intermediate.rings[0].required - 80.2) < 0.3
  && Math.abs(wg.intermediate.rings[1].h1 - 4.51) < 0.01
  && Math.abs(wg.intermediate.rings[1].required - 160.4) < 0.3
  && Math.abs(wg.intermediate.rings[2].h1 - 8.09) < 0.01
  && Math.abs(wg.intermediate.rings[2].required - 288.0) < 0.3
  && wg.intermediate.rings[0].section.id === 'angle-75'
  && wg.intermediate.rings[2].section.id === 'angle-75'
  && Math.abs(wg.intermediate.rings[0].band - 13.4 * Math.sqrt(30 * 6)) < 0.5 && wg.intermediate.rings[0].bandBasis === '13.4 sqrt(D t)'
  && wg.intermediate.rings.every((r) => r.jointGap >= 150 && r.jointOK && r.band >= 16 * 6)
  && wg.pass;
if (!girderHandOK) { console.log('  FAIL wind girder does not match the hand calculation'); failed++; }
// Composite section modulus hand check (5.9.5.5, 5.9.6.6.2): band = 13.4 sqrt(30 x 6)
// = 179.78 mm x 6 mm. Top ring 600 x 10 (A 6000, y 300, I 1.80e8) with the band
// below only (A 1078.7, y -89.89, I 2.906e6): centroid 240.57 mm, I 3.219e8 mm4,
// c = max(600 - 240.57, 240.57 + 179.78) = 420.35 -> Z 765.7 cm3.
// Intermediate 300 x 8 with a band above and below: centroid stays 150.0 mm,
// I = 1.80e7 + 2 x 2.906e6 + 2 x 1078.7 x 239.89^2 = 1.480e8 mm4, c 329.78
// -> Z 448.7 cm3. Angle 100 x 100 x 10 intermediate: 209.7 cm3.
const zTopC = providedZ(findGirder('ring-600x10'), 6, 30, 'top');
const zIntC = providedZ(findGirder('ring-300x8'), 6, 30, 'intermediate');
const zAngle = providedZ(findGirder('angle-100'), 6, 30, 'intermediate');
console.log(`composite Z: 600x10 top ${zTopC} cm3, 300x8 intermediate ${zIntC} cm3, angle 100 intermediate ${zAngle} cm3`);
if (Math.abs(zTopC - 765.7) > 0.3 || Math.abs(zIntC - 448.7) > 0.3 || Math.abs(zAngle - 209.7) > 0.3) {
  console.log('  FAIL the composite section modulus does not match the hand calculation'); failed++;
}
// Band rule hand check (5.9.6.6.2): 6 mm / 30 m -> 13.4 sqrt(180) = 179.78 mm;
// 30 mm / 10 m -> 16t = 480 mm against 13.4 sqrt(300) = 232 mm, so 16t governs.
const b6 = bandWidth(6, 30); const b30 = bandWidth(30, 10);
if (Math.abs(b6.band - 179.78) > 0.02 || b6.basis !== '13.4 sqrt(D t)' || b30.band !== 480 || b30.basis !== '16t') {
  console.log('  FAIL the acting shell band does not match 5.9.6.6.2'); failed++;
}
// A forced section that is too small must fail, and the ring weight must reach the BOQ.
const weak = computeDesign({ ...tankB, girderTop: 'angle-75' }).girder;
if (weak.top.pass) { console.log('  FAIL a 75 x 75 x 10 top ring passes a 640 cm3 requirement'); failed++; }
const boqGirder = computeDesign(tankB).boq.items.filter((i) => /^A-09|^A-10/.test(i.code));
if (boqGirder.length !== 2 || !(boqGirder.reduce((a, i) => a + i.qty, 0) > 0)) { console.log('  FAIL wind girders are not priced in the BOQ'); failed++; }
// A fixed roof takes no top ring, and a short shell needs no intermediate ring.
const fixedG = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 }).girder;
if (fixedG.openTop || fixedG.top) { console.log('  FAIL fixed roof still designs a top ring'); failed++; }

// Worked example: bottom plate minimum (API 650 5.4.1) and annular ring (5.5.1-5.5.3).
// Pinned to the one-foot method: these are hand checks for that basis. The
// automatic shell method is checked on its own below.
const bEx = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', shellMethod: 'one-foot' });
const bot = bEx.bottom;
console.log(`\nbottom/annular: tBottom ${bot.tBottom} mm (min ${bot.calc.bottom.minThickness}), annular ${bot.annular} ${bot.wAnn}x${bot.tAnn} mm, trigger ${bot.calc.annular.trigger.requiredByCode}`);
// Bottom plate minimum check.
if (!(bot.tBottom >= 6 + (bEx.inp.ca || 0) - 1e-9)) { console.log('  FAIL bottom plate below 6 mm + CA'); failed++; }
// Annular width formula check (Tank A style): L = 2 tb sqrt(Fy/(2*0.00981*G*H)).
const wcc = bot.calc.annular.width;
const Lhand = 2 * wcc.tb * Math.sqrt(wcc.Fy / (2 * 0.00981 * wcc.G * wcc.H));
if (Math.abs(wcc.L - Lhand) > 0.6) { console.log('  FAIL annular width formula does not match hand calc'); failed++; }
if (!(bot.wAnn >= 600)) { console.log('  FAIL annular width below 600 mm floor'); failed++; }
// Roof plate minimum check (5.10.2.2: 5 mm nominal + CA for a fixed roof).
const rf = bEx.roof;
if (rf.type === 'fixed' && !(rf.deckT >= 5 + (bEx.inp.ca || 0) - 1e-9)) { console.log('  FAIL fixed roof plate below 5 mm + CA'); failed++; }
if (rf.type === 'fixed' && Math.abs(rf.calc.roofPlate.minThickness - (5 + (bEx.inp.ca || 0))) > 0.05) { console.log('  FAIL fixed roof minimum does not show 5 mm + CA'); failed++; }
// Fixed-roof plate hand check: 5 mm nominal + 2 mm CA = 7 mm (5.10.2.2).
const frEx = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone' });
const fr = frEx.roof;
console.log(`fixed roof plate: ${fr.deckT} mm used, minimum ${fr.calc.roofPlate.minThickness} mm (5 mm + CA ${frEx.inp.ca})`);
if (fr.type !== 'fixed' || fr.deckT < 7 || Math.abs(fr.calc.roofPlate.minThickness - 7) > 0.05) { console.log('  FAIL fixed roof plate minimum is not 5 mm + CA'); failed++; }
if (rf.type !== 'fixed' && !(rf.deckT >= 4.8 - 1e-9)) { console.log('  FAIL floating roof deck below 4.8 mm'); failed++; }
// Worked example numbers: Tank A annular width (D=20,H=12,G=0.85,tb=6,Fy=205) -> L=384.1, floor 600 governs.
const Lexample = 2 * 6 * Math.sqrt(205 / (2 * 0.00981 * 0.85 * 12));
if (Math.abs(Lexample - 384.1) > 0.2) { console.log('  FAIL worked example L mismatch'); failed++; }
// The edition number moves with the project.
const ed12 = normalizeInput({ codeEdition: 'API 650 12th edition (2013)' });
if (!/12th edition \(2013\)/.test(ed12.codeEdition)) { console.log('  FAIL stored edition label not accepted'); failed++; }
if (normalizeInput({ codeEdition: 'api650-14' }).codeEdition !== 'API 650 14th edition (2025)') { console.log('  FAIL edition id not accepted'); failed++; }

/* ------------------------------------- hand-checked seismic Annex E tests */
// Crude EFR 30,000 m3: D 48 m, H 18 m, liquid level 17.4 m, G 0.84, Ss 0.36,
// S1 0.15, site class C, I 1 (SUG I), self-anchored.
//   Fa 1.2, Fv 1.7 -> SDS = 2/3 x 1.2 x 0.36 = 0.288; SD1 = 2/3 x 1.7 x 0.15 = 0.17
//   Ai = SDS I / Rwi = 0.288 / 3.5 = 0.0823 (> 0.007 minimum)
//   Ks = 0.578 / sqrt(tanh(3.68 x 17.4 / 48)) = 0.6195; Tc = 1.8 x 0.6195 x sqrt(48) = 7.73 s
//   Tc > TL = 4 s -> Ac = K SD1 TL I / (Tc^2 Rwc) = 1.5 x 0.17 x 4 / (7.73^2 x 2) = 0.0085
//   Av = 0.14 x 0.36 = 0.0504; Ge = G (1 - 0.4 Av) = 0.87 x 0.97984 = 0.852
//   wa = 99 ta sqrt(Fy H Ge) = 99 x 6 x sqrt(205 x 17.4 x 0.852) = 36172 N/m; wint = 99 x 6 sqrt(0.852 x 17.4) = 2288 N/m
//   Shell is A36 (auto-selected, 25 mm first course, CA 3 -> ts 22 mm), the
//   roof plate 7 mm: Ws/Wr give wt 24105 N/m; denom = 1.379e8 N m; J = 0.456.
//   G H D^2 / t^2 = 0.852 x 17.4 x 48^2 / 22^2 = 70.6 >= 44 -> Fc = 83 x 22 / 48 = 38.04 MPa; sigma_c 2.70 MPa
const SX = bEx.loads.seismic;
console.log(`\nseismic hand check: SDS ${SX.SDS}, SD1 ${SX.SD1}, Ai ${SX.Ai}, Tc ${SX.Tc} s, Ac ${SX.Ac}, V ${SX.V} kN, Mrw ${SX.Mrw}, Ms ${SX.Ms} kNm, J ${SX.J} (${SX.Jcrit}), sigma_c ${SX.sigmaC} vs Fc ${SX.Fc} MPa`);
// bEx uses the auto-selected A36 shell (25/25/... mm); the steel weights follow it.
const seismoOK = Math.abs(SX.SDS - 0.288) < 1e-9 && Math.abs(SX.SD1 - 0.17) < 1e-9
  && Math.abs(SX.Ai - 0.0823) < 0.0001 && Math.abs(SX.Ks - 0.6195) < 0.001 && Math.abs(SX.Tc - 7.731) < 0.01
  && Math.abs(SX.Ac - (1.5 * 0.17 * 4) / (SX.Tc * SX.Tc * 2)) < 0.0002 && Math.abs(SX.Ac - 0.0085) < 0.0002
  && Math.abs(SX.Av - 0.0504) < 0.0001 && Math.abs(SX.Ge - bEx.inp.G * (1 - 0.4 * SX.Av)) < 0.002
  && Math.abs(SX.wa - 99 * SX.ta * Math.sqrt(SX.Fty * 17.4 * SX.Ge)) < Math.max(2, SX.wa * 0.001)
  && Math.abs(SX.wint - 99 * SX.ta * Math.sqrt(SX.Ge * 17.4)) < 2
  && Math.abs(SX.denom - 48 * 48 * (SX.wt * (1 + 0.4 * SX.Av) + SX.wa - 0.4 * SX.wint)) < 2000
  && Math.abs(SX.J - (SX.Mrw * 1000) / SX.denom) < 0.002 && Math.abs(SX.J - 0.457) < 0.002
  && Math.abs(SX.sigmaC - (SX.wt * (1 + 0.4 * SX.Av) + 1.273 * SX.Mrw * 1000 / (48 * 48)) / (1000 * SX.ts)) < 0.02
  && Math.abs(SX.Fc - (SX.ghd >= 44 ? 83 * SX.ts / 48 : 83 * SX.ts / (2.5 * 48) + 7.5 * Math.sqrt(SX.Ge * 17.4))) < 0.05
  && Math.abs(SX.Fc - 38.04) < 0.05 && SX.ghd >= 44 && SX.shellCompOK && SX.selfAnchored && !SX.anchorRequired
  && Math.abs(SX.V - Math.hypot(SX.Vi, SX.Vc)) < 1
  && Math.abs(SX.Mrw - Math.hypot(SX.momentI, SX.momentC)) < 1
  && Math.abs(SX.Ms - Math.hypot(SX.momentI + SX.Ai * SX.Wi * SX.ds, SX.momentC + SX.Ac * SX.Wc * SX.ds)) < 3
  && Math.abs(SX.ringLine - (SX.wt * (1 + 0.4 * SX.Av) + 1.273 * SX.Mrw * 1000 / (48 * 48)) / 1000) < 0.5
  && ['E.3', 'E.4.6.1', 'E.6.1', 'E.6.2.1.1', 'E.6.2.2'].every((k) => SX.basis.join(' ').includes(k))
  && bEx.checks.filter((c) => /Seismic/.test(c.item)).length >= 3
  && bEx.checks.filter((c) => /Seismic/.test(c.item)).every((c) => c.ok)
  && bEx.checks.some((c) => /Anchorage/i.test(c.item) && c.ok)
  && !bEx.anchor.required;
if (!seismoOK) { console.log('  FAIL seismic Annex E does not match the hand calculation'); failed++; }

/* ------------------------------------ hand-checked Annex C floating tests */
// Crude EFR single deck, D 48 m, deck plate 5 mm, crude density 0.7 t/m3.
//   Deck area = pi x 48^2 / 4 = 1809.6 m2; 250 mm rain = 452.4 m3 x 9.81 = 4438 kN
//   Buoyancy volume = (rain load + roof weight) / (9.81 x 0.7) = 5555 / 6.867 = 809 m3
const FL = bEx.floating;
const flClauses = FL.rows.map((r) => r.clause);
const flStatus = (c) => (FL.rows.find((r) => r.clause === c) || {}).status;
console.log(`Annex C hand check: rows ${FL.rows.length}, pass ${FL.rows.filter((r) => r.status === 'pass').length}, check-not-designed ${FL.notDesigned}, fail ${FL.failed}; rain ${FL.rainVol} m3, needVol ${FL.needVol} m3, needKN ${FL.needKN} kN`);
const floatingOK = FL.rows.length === 9 && FL.notDesigned === 6 && FL.failed === 0 && FL.rows.filter((r) => r.status === 'pass').length === 3 && FL.pass === true
  && ['C.3.3.2', 'C.3.4.1 a)', 'C.3.4.1 b)', 'C.3.4.2', 'C.3.8', 'C.3.10.2', 'C.3.1.4', 'C.3.13'].every((c) => flClauses.includes(c))
  && flStatus('C.3.3.2') === 'pass' && flStatus('C.3.1.4') === 'pass'
  && flStatus('C.3.4.1 a)') === 'check-not-designed' && flStatus('C.3.13') === 'check-not-designed'
  && FL.rows.filter((r) => r.status === 'check-not-designed').every((r) => /vendor|measure|not modelled|no closed form|ladder|site|agreement|proof test/i.test(r.note))
  && Math.abs(FL.tankArea - 1809.6) < 0.5 && Math.abs(FL.rainVol - 452.4) < 1
  && Math.abs(FL.needKN - (FL.rainKN + FL.roofKN)) < 1.5
  && Math.abs(FL.needVol - FL.needKN / (9.81 * 0.7)) < 1.5
  && FL.rim >= 200 && /^4/.test(String(FL.drainSize)) && FL.drains >= 2
  && FL.basis.join(' ').includes('C.3.3.2') && FL.basis.join(' ').includes('C.3.13')
  && bEx.checks.some((c) => /Annex C/.test(c.item) && c.ok);
if (!floatingOK) { console.log('  FAIL floating roof Annex C does not match the hand check'); failed++; }
// A fixed roof has no floating roof block.
const fixedF = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000 });
if (fixedF.floating || fixedF.checks.some((c) => /Annex C/.test(c.item))) { console.log('  FAIL fixed roof shows a floating roof Annex C result'); failed++; }

/* ------------------------------- hand-checked opening seam placement tests */
// 5.7.3: the crude EFR openings that start within the seam clearance of a
// horizontal joint move inside the same course until both seams clear; the
// elevation changes by exactly the recorded move in mm.
const OP = bEx.openings;
const movedOp = OP.rows.filter((r) => r.elevMoved);
console.log(`opening seam placement: moved ${movedOp.map((r) => `${r.code} ${r.elevMoved} mm -> EL ${r.elev}`).join(', ') || 'none'}; failing ${OP.failing}`);
const openOK = movedOp.length === 4
  && movedOp.every((r) => r.elevMoved !== 0 && r.seam && r.seam.ok && /clear a horizontal seam/.test(r.placement || '')
    && Math.abs((r.elev - r.defaultElev) - r.elevMoved / 1000) < 0.006)
  && OP.rows.filter((r) => r.seam && !r.exempt).every((r) => r.seam.ok)
  && OP.failing === 0 && OP.pass
  && bEx.checks.some((c) => /opening|seam/i.test(c.item) && c.ok);
if (!openOK) { console.log('  FAIL opening seam placement does not match 5.7.3'); failed++; }

/* ------------------------------ hand-checked roof 5.10 / Annex F tests */
// Diesel fixed cone 5,000 m3: D 22 m, supported cone roof 1:16, top angle
// 75 x 75 x 10 (D > 18 m, 5.1.5.9(e)), area 10 (2 x 75 - 10) = 1400 mm2.
//   wh = 0.3 sqrt(R2 th) capped at 300 mm; wc = 0.6 sqrt(Rc tc)
//   A_nom = 1400 + 300 x 7 + wc x tTop; DLR = plate weight x 9.81
//   frangible limit = DLR / (2 Fy tan) = DLR / (2 x 205 x 0.0625)
const DF = frEx;
const drc = DF.roofChecks;
const dD = DF.geo.D, dFy = DF.mat.Fy, dTan = 1 / 16, dRc = (dD / 2) * 1000;
const dTop = DF.shell.courses[DF.shell.courses.length - 1];
const dWh = Math.min(0.3 * Math.sqrt((dRc / Math.sin(Math.atan(dTan))) * DF.roof.deckT), 300);
const dWc = 0.6 * Math.sqrt(dRc * dTop.t);
const dA = 10 * (2 * 75 - 10) + dWh * DF.roof.deckT + dWc * dTop.t;
const dDLR = DF.roof.plateWeight * 9.81;
const dLimit = dDLR / (2 * dFy * dTan);
const dB = Math.PI * dD * 1000 / DF.roof.rafters;
const dPMpa = (DF.roof.kgPerM2 * 9.81 / 1000 + 1.0) / 1000;
const dBmax = Math.min(2100, (DF.roof.deckT - DF.inp.ca) * Math.sqrt(1.5 * dFy / dPMpa));
console.log(`roof 5.10 hand check (diesel 5000): A ${drc.A_nom} vs ${dA.toFixed(0)} mm2, limit ${drc.frangible.limit} vs ${dLimit.toFixed(0)}, b ${drc.rafter.b} vs ${dB.toFixed(0)} mm, bmax ${drc.rafter.bMax} vs ${dBmax.toFixed(0)}`);
const roofOK = DF.roofChecks.fixed === true && DF.roofChecks.frangible.path === '5.10.2.6 a)' && DF.roofChecks.frangible.ok
  && Math.abs(drc.A_nom - dA) < 1.5 && Math.abs(drc.frangible.limit - dLimit) < 1
  && Math.abs(drc.DLR - dDLR) < 1 && Math.abs(drc.tan - dTan) < 1e-9
  && Math.abs(drc.rafter.b - dB) < 1.5 && Math.abs(drc.rafter.bMax - dBmax) < 1.5
  && drc.rafter.b <= drc.rafter.bMax && drc.rows.some((r) => r.clause === '5.10.2.6' && r.status === 'pass')
  && drc.rows.some((r) => r.clause === '5.10.4.4' && r.status === 'pass')
  && drc.rows.some((r) => r.clause === '5.8.5' && r.status === 'pass')
  && drc.rows.some((r) => r.clause === '5.10.4.3' && r.status === 'check-not-designed')
  && drc.basis.join(' ').includes('5.10.2.6') && drc.basis.join(' ').includes('5.8.5');
if (!roofOK) { console.log('  FAIL roof 5.10 does not match the hand calculation'); failed++; }
// Floating roof: 5.10 rows collapse to one N/A row, Annex F switches off.
const rcEfr = bEx.roofChecks;
if (!(bEx.pressure === null && rcEfr.fixed === false && rcEfr.rows.length === 1 && rcEfr.frangible === null
  && bEx.hydrotest && bEx.hydrotest.stressOK)) { console.log('  FAIL floating roof did not switch off 5.10 / Annex F'); failed++; }
// Annex F F.4.1, F.5.1, F.6.1, F.2.1 for the diesel tank at Pi 1.0 kPa.
const FP = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', designPressure: 1 });
const pr = FP.pressure;
const pD = FP.geo.D, pAcorr = FP.roofChecks.A_corr, pDlr = FP.roof.plateWeight * 9.81, pTan = 1 / 16, pFy = FP.mat.Fy;
const pPring = (pAcorr * pFy * pTan) / (200 * pD * pD) + (0.00127 * pDlr) / (pD * pD);
const pAreq = Math.max(0, (200 * pD * pD * 1.0 - 0.254 * pDlr) / (pFy * pTan));
const pPf = 1.6 * pPring - (0.000746 * pDlr) / (pD * pD);
const pHead = 1.0 / (9.8 * FP.inp.G);
const prDead = (FP.roof.plateWeight * 9.81 / 1000) / FP.geo.area;
const pDeck = (Math.max(0, 1.0 - prDead) * (pD / 2)) / (Math.cos(Math.atan(pTan)) * FP.mat.Sd * 0.35) + FP.inp.ca;
console.log(`Annex F hand check (diesel 5000, Pi 1.0): P_ring ${pr.P_ring} vs ${pPring.toFixed(3)}, A_req ${pr.A_req} vs ${pAreq.toFixed(0)}, Pf ${pr.Pf} vs ${pPf.toFixed(3)}, H_eff ${pr.H_eff} vs ${(FP.geo.H + pHead).toFixed(3)}, t ${pr.tPress} vs ${pDeck.toFixed(2)}`);
const pressOK = pr && pr.applicable && pr.Pi === 1
  && Math.abs(pr.P_ring - pPring) < 0.002 && Math.abs(pr.A_req - pAreq) < 1.5
  && Math.abs(pr.Pf - pPf) < 0.002 && Math.abs(pr.P_limit - 0.8 * pPf) < 0.002
  && Math.abs(pr.Pmax - Math.min(pPring, pr.P_uplift, 0.8 * pPf)) < 0.002
  && Math.abs(pr.headExtra - pHead) < 0.002 && Math.abs(pr.H_eff - (FP.geo.H + pHead)) < 0.005
  && Math.abs(pr.tPress - pDeck) < 0.02 && pr.E === 0.35
  && pr.rows.some((r) => r.clause === 'F.4.1' && r.status === 'pass')
  && pr.rows.some((r) => r.clause === 'F.5.1' && r.status === 'pass')
  && pr.rows.some((r) => r.clause === 'F.4.4' && r.status === 'check-not-designed')
  && pr.basis.join(' ').includes('F.4.2') && pr.basis.join(' ').includes('F.7')
  && FP.shell.courses[0].Hx > DF.shell.courses[0].Hx;
if (!pressOK) { console.log('  FAIL Annex F does not match the hand calculation'); failed++; }
// Pi above 18 kPa must fail F.1.1.
const Pover = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', designPressure: 20 });
if (!(Pover.pressure.rows.find((r) => r.clause === 'F.1.1').status === 'fail')) { console.log('  FAIL Annex F pressure limit 18 kPa not enforced'); failed++; }

/* ------------------------- hand-checked material / temperature tests */
// Carbon steel above 260 degC: Annex M does not apply (M.1.1) and the
// material is NOT permitted at the chosen design metal temperature.
const MI = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', materialId: 'A283-C', metalTemp: 280 });
const mcI = MI.materialChecks;
const curveI = mcI.maxPlate < 13 ? 0.714 * mcI.maxPlate - 16.286 : 1.417 * mcI.maxPlate - 25.417;
const m11Row = mcI.rows.find((r) => r.clause === 'M.1.1');
const impactRow = mcI.rows.find((r) => r.clause.includes('4.2.10.3'));
console.log(`material hand check: DMT ${mcI.dmt} C, ${MI.mat.name}, maxPlate ${mcI.maxPlate} mm, curve ${curveI.toFixed(2)} C, M.1.1 ${m11Row ? m11Row.status : '-'}, ok ${mcI.ok}`);
if (!(mcI.ok === false && m11Row && m11Row.status === 'fail' && impactRow && impactRow.status === 'pass'
  && Math.abs(mcI.dmtCurve - curveI) < 0.02
  && mcI.basis.join(' ').includes('4.2.10.3') && mcI.basis.join(' ').includes('Table 4.3a'))) { console.log('  FAIL impact / material temperature failure not raised clearly'); failed++; }
// Stainless A240-304L at 200 degC: Annex S Sd interpolates Table S.2a; at 280 degC S.1.2 fails.
const MS = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', materialId: 'A240-304L', metalTemp: 200 });
const MSover = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', materialId: 'A240-304L', metalTemp: 280 });
const sds = stainlessDesignStress('A240-304L', 200);
if (!(MS.materialChecks.stainless && MS.materialChecks.ok && Math.abs(MS.mat.Sd - sds) < 0.1
  && MS.materialChecks.rows.some((r) => r.clause === 'S.1.2' && r.status === 'pass')
  && MS.materialChecks.rows.some((r) => r.clause === 'S.3.2.1.1')
  && MSover.materialChecks.rows.some((r) => r.clause === 'S.1.2' && r.status === 'fail'))) { console.log('  FAIL Annex S checks do not match Table S.2a / S.1.2'); failed++; }
// Annex M at 150 degC, A283-C Group I: Sd = min(2/3 Fy f, table Sd) = annexMDesignStress;
// fixed roof is permitted (M.1.2), D 22 m <= 30 m (M.4.1).
const MM = computeDesign({ ...defaultInput(), fluidId: 'diesel', volume: 5000, tankType: 'fixed-cone', materialId: 'A283-C', metalTemp: 150 });
const amS = annexMDesignStress(DF.mat, 150).Sd;
if (!(MM.mat.annexM && Math.abs(MM.mat.Sd - amS) < 0.05 && MM.materialChecks.ok
  && MM.materialChecks.rows.some((r) => r.clause === 'M.3.2' && r.status === 'pass')
  && MM.materialChecks.rows.some((r) => r.clause === 'M.1.2' && r.status === 'pass')
  && MM.materialChecks.rows.some((r) => r.clause === 'M.4.1' && r.status === 'pass')
  && MM.materialChecks.basis.join(' ').includes('M.3.2'))) { console.log('  FAIL Annex M checks do not match M.3.2 / M.1.2 / M.4.1'); failed++; }
// Annex M floating roof above 93 degC is not permitted (M.1.2).
const MF = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', materialId: 'A36', metalTemp: 120 });
if (!(MF.materialChecks.rows.some((r) => r.clause === 'M.1.2' && r.status === 'fail') && MF.materialChecks.ok === false)) { console.log('  FAIL M.1.2 floating roof at 120 degC not failed'); failed++; }
// A283-C 30,000 crude shell is 32 mm, above the 25 mm 4.2.2 limit: the engine
// must switch to the lowest-cost permitted grade (A36) and say so in the note.
const autoRow = bEx.materialChecks.rows.find((r) => r.item === 'Automatic material selection');
console.log(`material auto-select: ${bEx.mat.id} (was ${bEx.inp.materialId}), note: ${bEx.materialAuto ? bEx.materialAuto.note.slice(0, 90) : '-'}...`);
if (!(bEx.mat.id === 'A36' && bEx.materialAuto && bEx.materialAuto.fromId === 'A283-C' && bEx.materialAuto.clause === '4.2.2'
  && bEx.materialChecks.ok && bEx.checks.every((c) => c.ok)
  && autoRow && autoRow.status === 'pass' && /A36/.test(autoRow.provided) && /4\.2\.2/.test(autoRow.note)
  && /lowest-cost/.test(autoRow.note)
  && bEx.shell.courses.map((c) => c.t).join('/') === '25/25/20/18/15/13/11/11/11'
  && bEx.quantities.totalSteel === 637.5 && bEx.boq.total === 138725392
  && bEx.materialChecks.rows.every((r) => r.status !== 'fail')
  && bEx.materialAdvice.autoSelected && bEx.materialAdvice.ok)) { console.log('  FAIL automatic material selection for the crude tank is missing or wrong'); failed++; }
// An explicit permitted grade is never changed (A516-70 crude, A36 crude).
const a516Crude = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', materialId: 'A516-70', shellMethod: 'one-foot' });
const a36Crude = computeDesign({ ...defaultInput(), fluidId: 'crude', volume: 30000, tankType: 'efr', materialId: 'A36', shellMethod: 'one-foot' });
if (!(a516Crude.mat.id === 'A516-70' && !a516Crude.materialAuto && a516Crude.materialChecks.ok
  && a36Crude.mat.id === 'A36' && !a36Crude.materialAuto && a36Crude.materialChecks.ok
  && a36Crude.boq.total === 138725392 && a516Crude.boq.total === 142591653
  && a516Crude.shell.courses.map((c) => c.t).join('/') === '25/22/20/18/14/12/11/11/11')) { console.log('  FAIL explicit permitted grade was changed or priced wrong'); failed++; }
// When no grade is permitted at the temperature, keep the chosen grade and fail.
if (!(MI.mat.id === 'A283-C' && !MI.materialAuto && MI.materialChecks.ok === false)) { console.log('  FAIL infeasible temperature case did not stay failed'); failed++; }

/* ------------------------------------- hand-checked hydrotest 7.3 tests */
// Diesel 5,000: bottom course t 11 mm, D 22 m, test height = liquid level.
const hD = DF.hydrotest;
const hStress = 4.9 * dD * (hD.level - 0.3) / hD.tLow;
console.log(`hydrotest hand check (diesel 5000): level ${hD.level} m, p ${hD.pBottom} kPa, stress ${hD.stress} vs ${hStress.toFixed(2)} MPa, allow ${hD.allow}`);
const hydOK = Math.abs(hD.level - DF.geo.liquidLevel) < 1e-9
  && Math.abs(hD.pBottom - 9.81 * hD.level) < 0.1
  && Math.abs(hD.volume - DF.geo.area * hD.level) < 1
  && Math.abs(hD.stress - hStress) < 0.02 && hD.stressOK && hD.tLow === 11
  && hD.fillRates.lower === 460 && hD.fillRates.top === 300 && hD.points >= 8
  && hD.steps.length === 10 && hD.steps.some((s) => s.ref.includes('7.3.7.5'))
  && hD.settlement.join(' ').includes('13 mm') && hD.settlement.join(' ').includes('50 mm')
  && hD.basis.join(' ').includes('7.3.6') && hD.basis.join(' ').includes('F.4.4');
if (!hydOK) { console.log('  FAIL hydrotest sheet does not match the hand calculation'); failed++; }
// Crude EFR 30,000: no roof air test; stress 4.9 x 48 x (17.4 - 0.3) / tBottomCourse.
const hE = bEx.hydrotest;
if (!(Math.abs(hE.stress - 4.9 * 48 * (hE.level - 0.3) / hE.tLow) < 0.02
  && hE.stressOK !== false && hE.annexF === false && hE.gasTight === false)) { console.log('  FAIL hydrotest EFR case mismatch'); failed++; }
// 7.3.8 / F.4.4: a fixed Annex F tank at 1.5 kPa lists the F.4.4 pressure test.
if (!(FP.hydrotest.annexF === true && FP.hydrotest.steps.some((s) => /F\.4\.4/.test(s.ref)))) { console.log('  FAIL F.4.4 roof test step missing'); failed++; }

/* ---------------------------------------- girder 5.9.3.1 / 5.9.4 tests */
const r75 = ringRule({ type: 'angle', legA: 75, legB: 75, t: 10 });
const r50 = ringRule({ type: 'angle', legA: 50, legB: 50, t: 5 });
const r100 = ringRule({ type: 'angle', legA: 100, legB: 100, t: 6 });
const rgOK = r75.minSize === true && r75.supportRequired === false && /5\.9\.3\.1/.test(r75.ruleNote) && /5\.9\.4/.test(r75.ruleNote)
  && r50.minSize === false && r100.minSize === true && r100.supportRequired === true
  && bEx.girder.top.minSize === true && bEx.girder.intermediate.rings.every((r) => r.minSize === true && r.ruleNote)
  && bEx.girder.basis.join(' ').includes('5.9.3.1') && bEx.girder.basis.join(' ').includes('5.9.4');
if (!rgOK) { console.log('  FAIL girder minimum size / support rule 5.9.3.1 / 5.9.4 mismatch'); failed++; }

console.log(failed ? `\n${failed} FAILURES` : '\nALL ENGINE CHECKS PASSED');
process.exit(failed ? 1 : 0);

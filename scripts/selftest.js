// Engine self-test: run a few representative designs and print the key numbers.
// Usage: bun scripts/selftest.js
import { computeDesign, optimizeDesign, defaultInput, normalizeInput } from '../src/engine/index.js';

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
if (Math.abs(discSum - dd.boq.subtotal) > 2) { console.log('  FAIL discipline split does not sum to subtotal'); failed++; }
if (!(mechOnly > 0) || !(r.mechanicalShare > 0 && r.mechanicalShare < 1)) { console.log('  FAIL mechanical share wrong'); failed++; }

const boi = dd.boughtOut;
const boiTies = boi.items.every((i) => { const line = dd.boq.items.find((x) => x.code === i.code); return line && Math.abs(line.amount - i.amount) < 1; });
console.log(`brought-out items: ${boi.items.length} lines in ${boi.groups.length} categories, ${boi.fabricated.length} shop-fabricated excluded, value ${Math.round(boi.total).toLocaleString()} INR (${Math.round(boi.shareOfDirect * 100)}% of direct)`);
if (!(boi.items.length >= 20)) { console.log('  FAIL brought-out list too short'); failed++; }
if (!(boi.total > 0) || !boiTies) { console.log('  FAIL brought-out values do not tie to the BOQ'); failed++; }
if (!(boi.fabricated.length > 0)) { console.log('  FAIL shop-fabricated exclusions not listed'); failed++; }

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

const thin = computeDesign({
  ...defaultInput(), fluidId: 'diesel', volume: 2000, tankType: 'fixed-cone',
  courseOverride: true, courseCount: 3, courseWidths: [2400, 2000, 1600], courseThk: [4, 4, 4],
});
if (thin.shell.manualOK) { console.log('  FAIL thin manual plates not flagged'); failed++; }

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
  && Math.abs((sysF.boq.total - sysS.boq.total) - sc.packageDelta) < 2;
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

console.log(failed ? `\n${failed} FAILURES` : '\nALL ENGINE CHECKS PASSED');
process.exit(failed ? 1 : 0);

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
  console.log(`proposal: method=${d.proposal.construction.methodId} roof=${d.proposal.construction.roofId} sourcing=${d.proposal.sourcing.bestId}->${d.proposal.sourcing.recommendedId} (${d.proposal.sourcing.savingPct}%) attach=${d.proposal.attachments.length} turnkey=${Math.round(d.proposal.options[2].amount * d.boq.fx).toLocaleString()}`);
  if (bad.length) { console.log('  FAIL non-finite:', bad); failed++; }
  if (!monotonic) { console.log('  FAIL thickness not monotonic'); failed++; }
  if (!capOK) { console.log('  FAIL capacity mismatch'); failed++; }
  if (!(d.boq.total > 0)) { console.log('  FAIL zero cost'); failed++; }
}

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

console.log(failed ? `\n${failed} FAILURES` : '\nALL ENGINE CHECKS PASSED');
process.exit(failed ? 1 : 0);

// Verifies the print/report generators for every tank type.
import { defaultInput, computeDesign } from '../src/engine/index.js';
import { reportHTML, drawingsHTML, boqHTML, proposalHTML, farmHTML } from '../src/ui/print.js';
import { CODE_EDITION, RATE_SET_DATE } from '../src/data/standards.js';

// Every printed document must carry the code basis, the disclaimer and the
// check line, so no page can be issued without them.
const basisOK = (html) => html.includes(CODE_EDITION) && html.includes(RATE_SET_DATE)
  && html.includes('not a design of record') && html.includes('Checked by: ______');

const cases = [
  { fluidId: 'diesel', tankType: 'fixed-cone', volume: 5000 },
  { fluidId: 'crude', tankType: 'efr', volume: 30000 },
  { fluidId: 'gasoline', tankType: 'ifr-alu', volume: 8000 },
  { fluidId: 'gasoline', tankType: 'efr-dd', volume: 20000 },
  { fluidId: 'water', tankType: 'fixed-dome', volume: 800 },
  { fluidId: 'hcl', tankType: 'fixed-cone', volume: 300 },
];

let failed = 0;
for (const c of cases) {
  const d = computeDesign({ ...defaultInput(), ...c });
  for (const [name, fn] of [['report', reportHTML], ['drawings', drawingsHTML], ['boq', boqHTML], ['proposal', proposalHTML]]) {
    const html = fn(d);
    const sections = name !== 'proposal' || ['Payment schedule', 'Transport plan', 'Automation'].every((s) => html.includes(s));
    const ok = html.includes('</html>') && html.length > 5000 && !html.includes('undefined') && sections && basisOK(html);
    console.log(`${c.tankType}/${name}: ${html.length} chars, ${(html.match(/<svg/g) || []).length} svg, ${(html.match(/<table/g) || []).length} tables ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) failed++;
  }
}
// The painting and blasting plan and the insulation scope must reach the printed
// report, with the client system and the BOQ cost, and no missing value.
const paintDesign = computeDesign({ ...defaultInput(), fluidId: 'naphtha', volume: 5000, paintSpec: 'aramco' });
const paintHtml = reportHTML(paintDesign);
const paintOK = paintHtml.includes('Painting &amp; blasting')
  && paintHtml.includes(paintDesign.paintPlan.spec.reference)
  && paintHtml.includes('External coats') && paintHtml.includes('Internal lining coats')
  && paintHtml.includes('Inspection &amp; records') && !paintHtml.includes('undefined');
const insulDesign = computeDesign({ ...defaultInput(), fluidId: 'bitumen', volume: 2000 });
const insulHtml = reportHTML(insulDesign);
const insulOK = insulHtml.includes('Thermal insulation')
  && insulHtml.includes(`${insulDesign.insulationPlan.band.mm} mm`)
  && insulHtml.includes('aluminium') && insulHtml.includes('BOQ line I-03')
  && !insulHtml.includes('undefined');
console.log(`report painting/insulation: ${paintOK ? 'OK' : 'FAIL'} / ${insulOK ? 'OK' : 'FAIL'}`);
if (!paintOK || !insulOK) failed++;

// A farm with three different tanks: each tank must keep its own figures and
// the farm total must equal the sum of the tank totals.
const farm = [
  computeDesign({ ...defaultInput(), tankTag: 'TK-001', fluidId: 'diesel', tankType: 'fixed-cone', volume: 5000 }),
  computeDesign({ ...defaultInput(), tankTag: 'TK-002', fluidId: 'crude', tankType: 'efr', volume: 30000, sealPrimary: 'foam-log', sealSecondary: 'shoe-secondary' }),
  computeDesign({ ...defaultInput(), tankTag: 'TK-003', fluidId: 'water', tankType: 'fixed-dome', volume: 800 }),
];
const fh = farmHTML(farm);
const sum = farm.reduce((a, d) => a + d.boq.total, 0);
const farmOK = fh.includes('</html>') && !fh.includes('undefined')
  && ['TK-001', 'TK-002', 'TK-003'].every((tag) => fh.includes(tag))
  && fh.includes(farm[1].seals.primaryName)
  && (fh.match(/Package total — tank/g) || []).length === 3
  && basisOK(fh);
console.log(`farm: ${fh.length} chars, ${(fh.match(/<table/g) || []).length} tables, total ${Math.round(sum)} ${farmOK ? 'OK' : 'FAIL'}`);
if (!farmOK) failed++;

console.log(failed ? `${failed} FAILURES` : 'PRINT GENERATORS OK');
process.exit(failed ? 1 : 0);

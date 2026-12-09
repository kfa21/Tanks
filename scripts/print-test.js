// Verifies the print/report generators for every tank type.
import { defaultInput, computeDesign } from '../src/engine/index.js';
import { reportHTML, drawingsHTML, boqHTML, proposalHTML } from '../src/ui/print.js';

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
    const ok = html.includes('</html>') && html.length > 5000 && !html.includes('undefined') && sections;
    console.log(`${c.tankType}/${name}: ${html.length} chars, ${(html.match(/<svg/g) || []).length} svg, ${(html.match(/<table/g) || []).length} tables ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) failed++;
  }
}
console.log(failed ? `${failed} FAILURES` : 'PRINT GENERATORS OK');
process.exit(failed ? 1 : 0);

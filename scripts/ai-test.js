// Headless checks for the document reader: PDF text extraction (plain and
// FlateDecode), field extraction, apply-to-design and document Q&A.
// Run: bun scripts/ai-test.js
import { deflateSync } from 'node:zlib';
import { pdfToText } from '../src/ai/pdf.js';
import { analyseDocument, applyToInput, askDocument } from '../src/ai/extract.js';
import MODEL from '../src/ai/weights.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
};

const datasheet = `
PROJECT INFORMATION SHEET
Project: Ras Laffan Storage Project
Client / Owner: QatarEnergy
Location: Ras Laffan Industrial City, Qatar
Tank Tag No: TK-2101
Document No: 4471-ENG-TK-0001
Rev: 2

DESIGN BASIS
Stored Product: Gasoline (Motor Spirit)
Tank Type: Double Deck External Floating Roof
Nominal Capacity: 20,000 m³
Tank Diameter = 42,000 mm
Shell Height: 16 m
Shell Material: A516 Gr 70
Design Code: API 650
Design Pressure: 2.5 kPa
Design Temperature: 45 °C
Corrosion Allowance: 2 mm
Roof slope 1:16
Design wind speed 45 m/s
Tank is insulated
Foundation: RCC ring wall on compacted sand
Seismic: Ss 0.36, S1 0.15
Page 2 of 14
This document is uncontrolled when printed
`;

const result = analyseDocument(datasheet, MODEL);
const byId = Object.fromEntries(result.fields.map((f) => [f.id, f]));
const val = (id) => (byId[id] ? byId[id].value : undefined);

check('corpus text parses into lines', result.stats.lines > 15, `${result.stats.lines} lines`);
check('project extracted', val('project') === 'Ras Laffan Storage Project', val('project'));
check('client extracted', /QatarEnergy/.test(String(val('client'))), val('client'));
check('location extracted', /Ras Laffan/.test(String(val('location'))), val('location'));
check('tag extracted', val('tag') === 'TK-2101', val('tag'));
check('doc no extracted', val('docno') === '4471-ENG-TK-0001', val('docno'));
check('fluid = gasoline', val('fluid') === 'gasoline', val('fluid'));
check('tank type = efr-dd', val('roof') === 'efr-dd', val('roof'));
check('volume = 20000', val('volume') === 20000, String(val('volume')));
check('diameter = 42 m', val('diameter') === 42, String(val('diameter')));
check('height = 16 m', val('height') === 16, String(val('height')));
check('material = A516-70', val('material') === 'A516-70', val('material'));
check('corrosion = 2 mm', val('corrosion') === 2, String(val('corrosion')));
check('wind = 45 m/s -> 162 km/h', val('wind') === 162, String(val('wind')));
check('insulation = true', val('insulation') === true, String(val('insulation')));
check('roof slope = 16', val('roofSlope') === 16, String(val('roofSlope')));
check('design code = API 650', /API 650/.test(String(val('standard'))), val('standard'));
check('pressure = 2.5 kPa', val('pressure') === 2.5, String(val('pressure')));

const ids = new Set(result.fields.filter((f) => f.field.target).map((f) => f.id));
const { patch, applied } = applyToInput(result.fields, ids);
check('apply sets fluid + overrides', patch.fluidId === 'gasoline' && patch.overrideD === 42 && patch.overrideH === 16, JSON.stringify({ f: patch.fluidId, D: patch.overrideD, H: patch.overrideH }));
check('apply keeps explicit tank type', patch.tankType === 'efr-dd', patch.tankType);
check('apply sets corrosion override', patch.ca === 2 && patch.caManual === true, `${patch.ca}/${patch.caManual}`);
check('apply reports every applied field', applied.length >= 10, `${applied.length} fields`);

const qa = askDocument(datasheet, 'what is the corrosion allowance');
check('Q&A finds the corrosion line', /Corrosion Allowance: 2 mm/i.test(qa.answer), qa.answer);

/* ---------------------------------------------------------------------- PDF */

function makePdf(content, compress) {
  const body = compress ? deflateSync(Buffer.from(content, 'latin1')) : Buffer.from(content, 'latin1');
  const head = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ` +
    `/Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n` +
    `4 0 obj\n<< /Length ${body.length}${compress ? ' /Filter /FlateDecode' : ''} >>\nstream\n`,
    'latin1',
  );
  const tail = Buffer.from(
    `\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  );
  return Buffer.concat([head, body, tail]);
}

const pdfContent = [
  'BT /F1 10 Tf 50 760 Td (Tank Tag No: TK-3102) Tj ET',
  'BT /F1 10 Tf 50 742 Td (Stored Product: Crude Oil) Tj ET',
  'BT /F1 10 Tf 50 724 Td (Diameter: 36 m) Tj ET',
  'BT /F1 10 Tf 50 706 Td (Height: 14 m) Tj ET',
  'BT /F1 10 Tf 50 688 Td [(Corrosion) -150 (allowance: 3 mm)] TJ ET',
].join('\n');

for (const compressed of [false, true]) {
  const out = await pdfToText(makePdf(pdfContent, compressed));
  check(`pdf ${compressed ? 'FlateDecode' : 'plain'} text layer read`, /Tank Tag No: TK-3102/.test(out.text), out.note || `${out.streams} streams`);
  const r = analyseDocument(out.text, MODEL);
  const v = Object.fromEntries(r.fields.map((f) => [f.id, f.value]));
  check(`pdf ${compressed ? 'FlateDecode' : 'plain'} field extraction`, v.tag === 'TK-3102' && v.fluid === 'crude' && v.diameter === 36 && v.height === 14 && v.corrosion === 3, JSON.stringify({ tag: v.tag, fluid: v.fluid, D: v.diameter, H: v.height, ca: v.corrosion }));
}

const notPdf = await pdfToText(Buffer.from('hello'));
check('non-PDF is rejected politely', notPdf.text === '' && /not a PDF/.test(notPdf.note), notPdf.note);

console.log(failures ? `\n${failures} document-reader check(s) failed` : '\nALL DOCUMENT READER CHECKS PASSED');
process.exit(failures ? 1 : 0);

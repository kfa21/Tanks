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

/* --------------------------------------------------- real datasheet formats */

// API 650 purchaser data sheet in US units (barrels, feet, inches, mph).
const apiForm = `
Tank Size: TK-80,000 BBLS
TANK DIAMETER*: 120 ft
SHELL HEIGHT*: 44 ft
CAPACITY: MAXIMUM*: 88,631 bbls
PRODUCTS STORED: Sour Crude Oil
DESIGN METAL TEMP.*: 0 / 120
WIND VELOCITY*: 100 mph
CORROSION ALLOWANCE: 0.25 in
NO. OF FIXED ROOF INSPECTION HATCHES REQUIRED: 2
`;
const us = Object.fromEntries(analyseDocument(apiForm, MODEL).fields.map((f) => [f.id, f.value]));
check('US units: diameter 120 ft -> 36.576 m', us.diameter === 36.576, String(us.diameter));
check('US units: height 44 ft -> 13.411 m', us.height === 13.411, String(us.height));
check('US units: capacity 88,631 bbl -> 14,091 m3', us.volume === 14091.2, String(us.volume));
check('US units: temperature range takes the maximum', us.temp === 120, String(us.temp));
check('US units: wind 100 mph -> 161 km/h', us.wind === 161, String(us.wind));
check('US units: corrosion 0.25 in -> 6.35 mm', us.corrosion === 6.35, String(us.corrosion));
check('roof hatch line is not a tank configuration', us.roof === undefined, String(us.roof));

// ISO tank container specification: label column, value column, litres.
const iso = `
Nominal Capacity (± 0,75%
Tolerance)
26 000 Litres
Shell Corrosion Allowance 0.40 mm
Maximum Allowable Working Pressure 4.0 bar
`;
const isoFields = Object.fromEntries(analyseDocument(iso, MODEL).fields.map((f) => [f.id, f.value]));
check('litres capacity in a table cell', isoFields.volume === 26, String(isoFields.volume));
check('sub-millimetre corrosion allowance', isoFields.corrosion === 0.4, String(isoFields.corrosion));

// Drawing exports place every glyph separately.
const spaced = `
5 0 0 0 0 I/DIAM
1 6 0 0 0 TO TOP CURB
`;
const sp = Object.fromEntries(analyseDocument(spaced, MODEL).fields.map((f) => [f.id, f.value]));
check('character-spaced diameter', sp.diameter === 50, String(sp.diameter));
check('character-spaced height', sp.height === 16, String(sp.height));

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

// A subset font whose real text is only recoverable through its ToUnicode CMap.
function makeCmapPdf(text, twoByte) {
  const codes = [...text].map((ch, i) => (twoByte ? `<${(i + 1).toString(16).padStart(4, '0')}>` : `\\${(i + 1).toString(8).padStart(3, '0')}`));
  const body = twoByte
    ? `BT /F1 12 Tf 50 760 Td [${codes.join('')}] TJ ET`
    : `BT /F1 12 Tf 50 760 Td (${codes.join('')}) Tj ET`;
  const chars = [...text].map((ch, i) => (twoByte
    ? `<${(i + 1).toString(16).padStart(4, '0')}> <${ch.charCodeAt(0).toString(16).padStart(4, '0')}>`
    : `<${(i + 1).toString(16).padStart(2, '0')}> <${ch.charCodeAt(0).toString(16).padStart(4, '0')}>`));
  const cmap = `/CIDInit /ProcSet findresource begin\nbegincmap\n1 begincodespacerange\n${twoByte ? '<0000> <FFFF>' : '<00> <FF>'}\nendcodespacerange\n${chars.length} beginbfchar\n${chars.join('\n')}\nendbfchar\nendcmap\nend`;
  const stream = Buffer.from(body, 'latin1');
  const cmapStream = Buffer.from(cmap, 'latin1');
  const head = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n` +
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n` +
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ` +
    `/Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n` +
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n`,
    'latin1',
  );
  const mid = Buffer.from(
    `\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>\nendobj\n` +
    `6 0 obj\n<< /Length ${cmapStream.length} >>\nstream\n${cmap}\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  );
  return Buffer.concat([head, stream, mid]);
}

for (const twoByte of [false, true]) {
  const out = await pdfToText(makeCmapPdf('Tank Tag No: TK-4100', twoByte));
  check(`ToUnicode CMap (${twoByte ? '2-byte' : '1-byte'}) decodes text`, /Tank Tag No: TK-4100/.test(out.text), out.text.slice(0, 60));
  const r = analyseDocument(out.text, MODEL);
  const tag = r.fields.find((f) => f.id === 'tag');
  check(`ToUnicode CMap (${twoByte ? '2-byte' : '1-byte'}) field extraction`, tag && tag.value === 'TK-4100', tag ? tag.value : 'none');
}

const notPdf = await pdfToText(Buffer.from('hello'));
check('non-PDF is rejected politely', notPdf.text === '' && /not a PDF/.test(notPdf.note), notPdf.note);

console.log(failures ? `\n${failures} document-reader check(s) failed` : '\nALL DOCUMENT READER CHECKS PASSED');
process.exit(failures ? 1 : 0);

// Excel export tests: workbook shape, live formulas, cached values that match
// the engine for the two pilot tanks, and a rate edit that moves the total.
import * as XLSX from '../src/vendor/xlsx.mjs';
import { computeDesign, defaultInput, normalizeInput } from '../src/engine/index.js';
import { excelExport, excelFileName } from '../src/engine/excel.js';
import { buildNozzleSchedule } from '../src/engine/nozzleSchedule.js';

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(`Excel check failed: ${msg}`);
  passed += 1;
}
const near = (a, b, tol = 1e-6) => Math.abs(Number(a) - Number(b)) <= tol * Math.max(1, Math.abs(Number(b)));
const close = (a, b) => near(a, b);
const rowsOf = (ws) => XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });

/* ----------------------------------------------- tiny formula evaluator */
function makeEvaluator(wb, overrides = {}) {
  const memo = new Map();
  const sheetName = (s) => s;
  function cellValue(sheet, ref) {
    const key = `${sheet}!${ref}`;
    if (Object.prototype.hasOwnProperty.call(overrides, key)) return overrides[key];
    const ws = wb.Sheets[sheet];
    const c = ws && ws[ref];
    if (!c) return 0;
    if (c.f) {
      if (memo.has(key)) return memo.get(key);
      const v = evalFormula(sheet, c.f);
      memo.set(key, v);
      return v;
    }
    return c.v == null ? '' : c.v;
  }
  function evalFormula(sheet, formula) {
    let pos = 0;
    const s = String(formula);
    const skip = () => { while (pos < s.length && /\s/.test(s[pos])) pos += 1; };
    const peek = () => { skip(); return s[pos]; };
    function parseRef() {
      let sh = sheet;
      if (s[pos] === "'") {
        let i = pos + 1; let name = '';
        while (i < s.length) {
          if (s[i] === "'") {
            if (s[i + 1] === "'") { name += "'"; i += 2; continue; }
            break;
          }
          name += s[i]; i += 1;
        }
        if (s[i] !== "'" || s[i + 1] !== '!') throw new Error(`Bad sheet ref in ${s}`);
        pos = i + 2; sh = name;
      } else {
        const m = /^([A-Za-z_][A-Za-z0-9_ ]*)!/.exec(s.slice(pos));
        if (m) { sh = m[1]; pos += m[0].length; }
      }
      const m1 = /^\$?([A-Z]{1,3})\$?(\d+)/.exec(s.slice(pos));
      if (!m1) throw new Error(`Bad cell ref at ${pos} in ${s}`);
      pos += m1[0].length;
      const first = { sheet: sh, c: colNum(m1[1]), r: Number(m1[2]) };
      if (s[pos] === ':') {
        pos += 1;
        const m2 = /^\$?([A-Z]{1,3})\$?(\d+)/.exec(s.slice(pos));
        if (!m2) throw new Error(`Bad range end in ${s}`);
        pos += m2[0].length;
        return { range: { sheet: sh, c1: first.c, r1: first.r, c2: colNum(m2[1]), r2: Number(m2[2]) } };
      }
      return { ref: first };
    }
    function colNum(letters) { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
    function colName(n) { let out = ''; while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); } return out; }
    function rangeValues(rg) {
      const out = [];
      for (let r = rg.r1; r <= rg.r2; r++) {
        for (let c = rg.c1; c <= rg.c2; c++) out.push(cellValue(rg.sheet, `${colName(c)}${r}`));
      }
      return out;
    }
    function primary() {
      skip();
      const ch = s[pos];
      if (ch === '(') { pos += 1; const v = expr(); skip(); if (s[pos] !== ')') throw new Error(`Missing ) in ${s}`); pos += 1; return v; }
      if (ch === '-') { pos += 1; return -numVal(primary()); }
      if (ch === '+') { pos += 1; return numVal(primary()); }
      if (ch === '"') {
        let i = pos + 1; let out = '';
        while (i < s.length) {
          if (s[i] === '"') { if (s[i + 1] === '"') { out += '"'; i += 2; continue; } break; }
          out += s[i]; i += 1;
        }
        pos = i + 1; return out;
      }
      const mNum = /^\d+(?:\.\d+)?/.exec(s.slice(pos));
      if (mNum) { pos += mNum[0].length; return Number(mNum[0]); }
      const mFn = /^([A-Za-z]+)\(/.exec(s.slice(pos));
      if (mFn) {
        const fn = mFn[1].toUpperCase();
        pos += mFn[0].length;
        const args = [];
        skip();
        if (s[pos] !== ')') {
          for (;;) {
            skip();
            const save = pos;
            let argDone = false;
            try {
              const parsed = parseRef();
              skip();
              const next = s[pos];
              if (next === ',' || next === ')') {
                args.push(parsed.range ? rangeValues(parsed.range) : cellValue(parsed.ref.sheet, `${colName(parsed.ref.c)}${parsed.ref.r}`));
                argDone = true;
                if (next === ',') { pos += 1; continue; }
                pos += 1; break;
              }
            } catch (e) { /* not a plain ref: parse as an expression */ }
            if (argDone) break;
            pos = save;
            args.push(expr());
            skip();
            if (s[pos] === ',') { pos += 1; continue; }
            if (s[pos] === ')') { pos += 1; break; }
            throw new Error(`Bad function argument in ${s}`);
          }
        } else { pos += 1; }
        return callFn(fn, args, s);
      }
      const parsed = parseRef();
      if (parsed.range) throw new Error(`Range used as a value in ${s}`);
      return cellValue(parsed.ref.sheet, `${colName(parsed.ref.c)}${parsed.ref.r}`);
    }
    function callFn(fn, args, src) {
      const flat = () => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
      if (fn === 'SUM') return flat().reduce((a, x) => a + (typeof x === 'number' ? x : 0), 0);
      if (fn === 'MAX') return Math.max(...flat().map((x) => (typeof x === 'number' ? x : -Infinity)));
      if (fn === 'COUNTA') return flat().filter((x) => x !== '' && x != null).length;
      if (fn === 'COUNTIF') {
        const range = args[0] || [];
        const crit = args[1];
        return (Array.isArray(range) ? range : [range]).filter((x) => String(x) === String(crit)).length;
      }
      if (fn === 'ROUND') {
        const x = numVal(args[0]); const d = Math.trunc(numVal(args[1]));
        const p = 10 ** d;
        return Math.sign(x) * Math.round(Math.abs(x) * p) / p;
      }
      throw new Error(`Unsupported function ${fn} in ${src}`);
    }
    const numVal = (v) => (typeof v === 'number' ? v : Number(v) || 0);
    function term() {
      let v = primary();
      for (;;) {
        skip();
        const op = s[pos];
        if (op !== '*' && op !== '/') break;
        pos += 1;
        const rhs = primary();
        v = op === '*' ? numVal(v) * numVal(rhs) : numVal(v) / numVal(rhs);
      }
      return v;
    }
    function expr() {
      let v = term();
      for (;;) {
        skip();
        const op = s[pos];
        if (op !== '+' && op !== '-') break;
        pos += 1;
        const rhs = term();
        v = op === '+' ? numVal(v) + numVal(rhs) : numVal(v) - numVal(rhs);
      }
      return v;
    }
    const result = expr();
    skip();
    if (pos < s.length) throw new Error(`Formula tail "${s.slice(pos)}" in ${s}`);
    return result;
  }
  return { cellValue, evalFormula };
}

function verifyAllFormulas(wb, label) {
  const ev = makeEvaluator(wb);
  let count = 0;
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn];
    for (const addr of Object.keys(ws)) {
      if (addr[0] === '!') continue;
      const c = ws[addr];
      if (!c.f) continue;
      count += 1;
      if (/undefined|NaN|#REF|#VALUE|#NAME/.test(c.f)) throw new Error(`${label} ${sn}!${addr}: bad formula text ${c.f}`);
      const v = ev.cellValue(sn, addr);
      check(near(v, c.v), `${label} ${sn}!${addr} formula ${c.f} = ${v}, cached ${c.v}`);
    }
    check(!/undefined|NaN/.test(ws['!ref'] || ''), `${label} ${sn} ref`);
  }
  return count;
}

function labelValue(rows, label, col = 1) {
  const hit = rows.find((r) => r[0] === label);
  if (!hit) throw new Error(`Row not found: ${label}`);
  return hit[col];
}

function verifySingleTank(d, label) {
  const out = excelExport([d]);
  const expectedName = `${d.inp.projectName}-${d.inp.tankTag}.xlsx`;
  check(out.filename === expectedName, `${label} filename ${out.filename} vs ${expectedName}`);
  check(excelFileName([d]) === expectedName, `${label} excelFileName`);
  check(JSON.stringify(out.sheetNames) === JSON.stringify(['Summary', 'BOQ', 'MTO', 'Checks', 'Schedule', 'Rate library', 'Nozzle schedule']), `${label} sheet names ${out.sheetNames}`);
  const wb = XLSX.read(out.data, { type: 'array', cellFormula: true });
  check(out.data.length > 20000, `${label} file size`);
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn];
    for (const k of Object.keys(ws)) {
      if (k[0] === '!') continue;
      const c = ws[k];
      check(c.v === '' || c.v == null || (typeof c.v === 'number' ? Number.isFinite(c.v) : typeof c.v === 'string'), `${label} ${sn}!${k} value finite`);
    }
  }
  const formulaCount = verifyAllFormulas(wb, label);
  check(formulaCount > 100, `${label} formula count ${formulaCount}`);

  /* Summary */
  const sum = rowsOf(wb.Sheets.Summary);
  check(labelValue(sum, 'Project') === d.inp.projectName, `${label} summary project`);
  check(labelValue(sum, 'Tank') === d.inp.tankTag, `${label} summary tank`);
  check(labelValue(sum, 'Tank type') === d.tt.name, `${label} summary tank type`);
  check(near(labelValue(sum, 'Working capacity (m³)'), d.geo.working), `${label} summary working capacity`);
  check(near(labelValue(sum, 'Gross capacity (m³)'), d.geo.capacity), `${label} summary gross capacity`);
  check(near(labelValue(sum, 'Steel weight (t)'), d.quantities.totalSteel), `${label} summary steel weight`);
  check(labelValue(sum, 'Quotation currency') === d.boq.currency, `${label} summary currency`);
  check(labelValue(sum, 'Base currency') === 'INR', `${label} summary base currency`);
  check(String(labelValue(sum, 'Code basis')).includes(d.inp.codeEdition), `${label} summary code basis`);
  check(String(labelValue(sum, 'Code basis')).includes('metric'), `${label} summary metric`);
  check(near(labelValue(sum, 'Price, base currency (INR)'), d.boq.total), `${label} summary price base ${labelValue(sum, 'Price, base currency (INR)')} vs ${d.boq.total}`);
  check(close(labelValue(sum, `Price, quotation currency (${d.boq.currency})`), d.boq.total * d.boq.fx), `${label} summary price currency`);
  check(labelValue(sum, 'Cost per m³, base currency (INR)') === d.boq.costPerM3, `${label} summary cost per m3`);
  check(close(labelValue(sum, `Cost per m³, quotation currency (${d.boq.currency})`), d.boq.costPerM3 * d.boq.fx), `${label} summary cost per m3 currency`);
  check(labelValue(sum, 'Tax rate') === d.boq.taxPct, `${label} summary tax rate`);
  const okCount = d.checks.filter((c) => c.ok).length;
  check(labelValue(sum, 'Checks passed') === okCount, `${label} summary passed ${labelValue(sum, 'Checks passed')} vs ${okCount}`);
  check(labelValue(sum, 'Checks failed') === d.checks.length - okCount, `${label} summary failed`);
  check(labelValue(sum, 'Checks total') === d.checks.length, `${label} summary checks total`);
  const wsSum = wb.Sheets.Summary;
  const findRow = (label) => sum.findIndex((r) => r[0] === label) + 1;
  check(wsSum[`B${findRow('Price, base currency (INR)')}`].f.includes('BOQ!'), `${label} summary price is a formula to BOQ`);
  check(/COUNTIF/.test(wsSum[`B${findRow('Checks passed')}`].f || ''), `${label} summary passed is COUNTIF`);
  check(/COUNTIF/.test(wsSum[`B${findRow('Checks failed')}`].f || ''), `${label} summary failed is COUNTIF`);
  check(/^ROUND\(/.test(wsSum[`B${findRow('Cost per m³, base currency (INR)')}`].f || ''), `${label} summary cost formula`);

  /* BOQ */
  const boqWs = wb.Sheets.BOQ;
  const boqRows = rowsOf(boqWs);
  const headerIdx = boqRows.findIndex((r) => r[0] === 'Code' && r[6] === 'Amount (INR)');
  check(headerIdx > 0, `${label} BOQ header`);
  const firstItemRow = headerIdx + 2; // one-based row of the first item
  check(d.boq.items.length > 20, `${label} boq has lines`);
  d.boq.items.forEach((item, idx) => {
    const row = firstItemRow + idx;
    const a = boqWs[`A${row}`]; const c = boqWs[`C${row}`]; const e = boqWs[`E${row}`];
    const f = boqWs[`F${row}`]; const g = boqWs[`G${row}`]; const h = boqWs[`H${row}`];
    check(a && a.v === item.code, `${label} BOQ code row ${row}`);
    check(c && c.v === item.desc, `${label} BOQ desc row ${row}`);
    check(e && e.v === item.qty, `${label} BOQ qty row ${row}`);
    check(f && typeof f.f === 'string' && /'Rate library'!E\d+/.test(f.f) && f.v === item.rate, `${label} BOQ rate link row ${row}: ${f && f.f}`);
    check(g && g.f === `ROUND(E${row}*F${row},0)` && g.v === item.amount, `${label} BOQ amount row ${row}`);
    check(h && /^G\d+\*'Rate library'!B\d+$/.test(h.f) && close(h.v, item.amount * d.boq.fx), `${label} BOQ currency row ${row}`);
  });
  const totalIdx = boqRows.findIndex((r) => r[2] === 'Total price incl. tax');
  const totalRow = totalIdx + 1;
  check(boqRows[totalIdx][6] === d.boq.total, `${label} BOQ total cached ${boqRows[totalIdx][6]} vs ${d.boq.total}`);
  check(boqRows[totalIdx][7] !== '' && close(boqRows[totalIdx][7], d.boq.total * d.boq.fx), `${label} BOQ total currency`);
  check(boqWs[`G${totalRow}`].f && /^G\d+\+G\d+$/.test(boqWs[`G${totalRow}`].f), `${label} BOQ total formula`);
  const subIdx = boqRows.findIndex((r) => r[2] === 'BOQ lines total (all-in rates)');
  check(boqRows[subIdx][6] === d.boq.subtotal, `${label} BOQ subtotal cached`);
  check(/^SUM\(G\d+:G\d+\)$/.test(boqWs[`G${subIdx + 1}`].f || ''), `${label} BOQ subtotal SUM formula`);
  const supplyIdx = boqRows.findIndex((r) => r[2] === 'Materials & vendor supply');
  check(boqRows[supplyIdx][6] === d.boq.supplySubtotal, `${label} BOQ supply cached`);
  const directIdx = boqRows.findIndex((r) => r[2] === 'Direct cost');
  check(boqRows[directIdx][6] === d.boq.direct, `${label} BOQ direct cached`);
  const taxableIdx = boqRows.findIndex((r) => r[2] === 'Taxable total');
  check(boqRows[taxableIdx][6] === d.boq.taxable, `${label} BOQ taxable cached`);
  const taxRowIdx = boqRows.findIndex((r) => /^Tax \(/.test(String(r[2])));
  check(boqRows[taxRowIdx][6] === d.boq.tax, `${label} BOQ tax cached`);
  const contIdx = boqRows.findIndex((r) => r[2] === 'Contingency');
  check(boqRows[contIdx][6] === d.boq.contingency, `${label} BOQ contingency cached`);
  // Negative works row and resources row are hard values with notes.
  const worksIdx = boqRows.findIndex((r) => /^Less labour, plant/.test(String(r[2])));
  check(boqRows[worksIdx][6] === -d.boq.worksSubtotal, `${label} BOQ works cached`);
  check(typeof boqWs[`G${worksIdx + 1}`].f === 'undefined', `${label} works row is a hard value`);
  check(String(boqRows[worksIdx][8]).length > 10, `${label} works row note`);
  check(d.boq.total === d.boq.taxable + d.boq.tax, `${label} engine total is taxable + tax`);

  /* Rate library */
  const rlWs = wb.Sheets['Rate library'];
  const rlRows = rowsOf(rlWs);
  const rateHeader = rlRows.findIndex((r) => r[0] === 'Code' && r[4] === 'Rate (INR)');
  check(rateHeader > 0, `${label} rate library header`);
  d.boq.items.forEach((item, idx) => {
    const row = rateHeader + 2 + idx;
    check(rlWs[`A${row}`].v === item.code, `${label} rate lib code ${row}`);
    check(rlWs[`E${row}`].v === item.rate, `${label} rate lib rate ${row}`);
    check(/^\$?E\$?\d+\*\$?B\$?\d+$/.test(rlWs[`F${row}`].f || ''), `${label} rate lib currency formula ${row}: ${rlWs[`F${row}`].f}`);
    check(close(rlWs[`F${row}`].v, item.rate * d.boq.fx), `${label} rate lib currency cached ${row}`);
  });
  const engIdx = rlRows.findIndex((r) => r[0] === 'Engineering');
  check(rlRows[engIdx][1] === d.boq.engineering, `${label} rate lib engineering`);
  const mobIdx = rlRows.findIndex((r) => r[0] === 'Mobilisation');
  check(rlRows[mobIdx][1] === d.boq.mobilisation, `${label} rate lib mobilisation`);
  const fxIdx = rlRows.findIndex((r) => /^Exchange rate/.test(String(r[0])));
  check(rlRows[fxIdx][1] === d.boq.fx, `${label} rate lib fx`);
  const taxIdx = rlRows.findIndex((r) => r[0] === 'Tax rate');
  check(rlRows[taxIdx][1] === d.boq.taxPct, `${label} rate lib tax`);
  const contRateIdx = rlRows.findIndex((r) => /^Contingency rate/.test(String(r[0])));
  check(rlRows[contRateIdx][1] === 0.05, `${label} rate lib contingency rate`);

  /* Checks */
  const chWs = wb.Sheets.Checks;
  const chRows = rowsOf(chWs);
  const chHeader = chRows.findIndex((r) => r[0] === 'No' && r[1] === 'Clause');
  check(chHeader > 0, `${label} checks header`);
  check(d.checks.length === chRows.filter((r, i) => i > chHeader && typeof r[0] === 'number').length, `${label} check row count`);
  d.checks.forEach((c, idx) => {
    const r = chHeader + 1 + idx;
    const row = chRows[r];
    check(typeof row[1] === 'string' && row[1].length > 0, `${label} check clause row ${r + 1}`);
    check(typeof row[2] === 'string' && row[2].length > 0, `${label} check item row ${r + 1}`);
    check(String(row[3]) === String(c.provided), `${label} check value row ${r + 1}`);
    check(String(row[4]) === String(c.required), `${label} check limit row ${r + 1}`);
    check(row[5] === (c.ok ? 'PASS' : 'FAIL'), `${label} check result row ${r + 1}`);
  });
  // Build 3 clauses must be visible for the relevant tank.
  const allClauses = chRows.map((r) => String(r[1])).join(' | ');
  if (d.pressure) {
    check(allClauses.includes('F.1.1'), `${label} Annex F clause visible`);
    check(allClauses.includes('F.4.2'), `${label} Annex F.4.2 clause visible`);
  }
  if (d.roofChecks && d.roofChecks.rows.some((r) => r.clause === '5.10.2.6')) check(allClauses.includes('5.10.2.6'), `${label} 5.10.2.6 visible`);
  check(allClauses.includes('4.2.2'), `${label} 4.2.2 clause visible`);
  check(allClauses.includes('5.2.3'), `${label} 5.2.3 clause visible`);

  /* Nozzle schedule */
  const nzRows = rowsOf(wb.Sheets['Nozzle schedule']);
  const nzHead = nzRows.findIndex((r) => r[0] === 'Mark' && r[1] === 'Code' && r[14] === 'Reinforcement pad');
  check(nzHead > 0, `${label} nozzle schedule header`);
  const nzEnd = nzRows.findIndex((r, i) => i > nzHead && r[0] === 'Opening reinforcement check — API 650 5.7.2 and 5.7.3');
  const nzMarks = nzRows.slice(nzHead + 1, nzEnd).filter((r) => /^N\d+$/.test(String(r[0])) && r[1] && r[3]);
  check(nzMarks.length === buildNozzleSchedule(d).summary.total, `${label} nozzle schedule row count ${nzMarks.length}`);
  check(nzMarks.every((r, i) => r[0] === `N${i + 1}`), `${label} nozzle marks sequential`);
  check(nzRows.some((r) => r[0] === 'Opening reinforcement check — API 650 5.7.2 and 5.7.3'), `${label} nozzle check header`);
  check(nzRows.some((r) => String(r[0]).includes('NOZZLE SCHEDULE') && String(r[0]).includes(d.inp.tankTag)), `${label} nozzle schedule title`);

  /* MTO */
  const mtoWs = wb.Sheets.MTO;
  const mtoRows = rowsOf(mtoWs);
  const mtoText = mtoRows.map((r) => r.join(' ')).join('\n');
  check(mtoText.includes('Shell plates — by course'), `${label} MTO shell section`);
  check(mtoText.includes('Bottom plates and annular ring'), `${label} MTO bottom section`);
  check(mtoText.includes('Roof plates and structure'), `${label} MTO roof section`);
  check(mtoText.includes('Fittings (appurtenances and attachments)'), `${label} MTO fittings section`);
  check(mtoText.includes('Steel weight summary'), `${label} MTO summary section`);
  check(mtoRows.filter((r) => typeof r[6] === 'number' && typeof r[0] === 'number' && typeof r[4] === 'number').length >= d.shell.courses.length, `${label} MTO shell rows`);
  const kgByLabel = (lab) => {
    const hit = mtoRows.find((r) => r[0] === lab && typeof r[1] === 'number' && typeof r[2] === 'number');
    if (!hit) throw new Error(`${label} MTO label missing: ${lab}`);
    return hit[1];
  };
  check(kgByLabel('Shell plates') === d.shell.shellWeight, `${label} MTO shell weight`);
  check(kgByLabel('Bottom plates and annular ring') === d.bottom.weight, `${label} MTO bottom weight`);
  check(kgByLabel('Roof plates and structure') === d.roof.weight, `${label} MTO roof weight`);
  const totalSteelRow = mtoRows.findIndex((r) => r[0] === 'Total steel weight');
  check(totalSteelRow > 0 && mtoRows[totalSteelRow][2] === d.quantities.totalSteel, `${label} MTO total t ${mtoRows[totalSteelRow] && mtoRows[totalSteelRow][2]} vs ${d.quantities.totalSteel}`);
  check(/^SUM\(B\d+:B\d+\)$/.test(mtoWs[`B${totalSteelRow + 1}`].f || ''), `${label} MTO total kg SUM`);
  check(/^ROUND\(B\d+\/1000,1\)$/.test(mtoWs[`C${totalSteelRow + 1}`].f || ''), `${label} MTO total t formula`);
  const shellRow1 = mtoRows.findIndex((r) => r[0] === 1 && r[6] === d.shell.courses[0].weight);
  check(shellRow1 > 0, `${label} MTO first course row`);
  check(mtoWs[`G${shellRow1 + 1}`].v === d.shell.courses[0].weight, `${label} MTO course weight cached`);
  const fitLabelIdx = mtoRows.findIndex((r) => r[2] === 'Fittings listed');
  check(fitLabelIdx > 0 && mtoRows[fitLabelIdx][3] === d.appurts.length, `${label} MTO fittings count ${mtoRows[fitLabelIdx] && mtoRows[fitLabelIdx][3]} vs ${d.appurts.length}`);
  check(/^COUNTA\(A\d+:A\d+\)$/.test(mtoWs[`D${fitLabelIdx + 1}`].f || ''), `${label} MTO fittings COUNTA formula`);
  if (d.roof.type === 'fixed') {
    check(mtoText.includes('Ring 1') && mtoText.includes(`Ring ${d.layouts.roofSchedule.rings}`), `${label} MTO roof rings`);
  } else {
    check(mtoText.includes('Floating roof') || mtoText.includes('deck plates'), `${label} MTO floating deck`);
  }
  // The bottom total is the sum of its rows (with a rounding adjustment if needed).
  const bTotIdx = mtoRows.findIndex((r) => typeof r[4] === 'number' && /Bottom plates \+ annular ring/.test(String(r[5])));
  check(bTotIdx > 0 && mtoRows[bTotIdx][4] === d.bottom.weight, `${label} MTO bottom total cached`);
  check(/^SUM\(E\d+:E\d+\)$/.test(mtoWs[`E${bTotIdx + 1}`].f || ''), `${label} MTO bottom total SUM`);
  // Girder rings.
  if (d.girder && (d.girder.top || d.girder.intermediate.n)) {
    const gTotIdx = mtoRows.findIndex((r) => r[2] === 'Wind girder total');
    check(gTotIdx > 0 && mtoRows[gTotIdx][3] === d.girder.weight, `${label} MTO girder total`);
    check(/^SUM\(D\d+:D\d+\)$/.test(mtoWs[`D${gTotIdx + 1}`].f || ''), `${label} MTO girder SUM`);
  }

  /* Schedule */
  const schWs = wb.Sheets.Schedule;
  const schRows = rowsOf(schWs);
  const schHeader = schRows.findIndex((r) => r[0] === 'ID' && r[1] === 'Activity');
  check(schHeader > 0, `${label} schedule header`);
  d.schedule.tasks.forEach((t, idx) => {
    const row = schRows[schHeader + 1 + idx];
    check(row[0] === t.id && row[1] === t.name && row[2] === t.trade, `${label} schedule task ${t.id}`);
    check(row[4] === t.dur, `${label} schedule duration ${t.id}`);
    check(row[9] === t.start && row[10] === t.finish, `${label} schedule dates ${t.id}`);
    check(row[7] === t.float && (row[8] === 'Yes') === !!t.critical, `${label} schedule float ${t.id}`);
  });
  const durIdx = schRows.findIndex((r) => r[1] === 'Project duration (working days)');
  check(durIdx > 0 && schRows[durIdx][4] === d.schedule.projectDur, `${label} schedule project duration`);
  check(/^MAX\(G\d+:G\d+\)$/.test(schWs[`E${durIdx + 1}`].f || ''), `${label} schedule duration MAX formula`);
  const manIdx = schRows.findIndex((r) => r[1] === 'Man-hours');
  check(manIdx > 0 && schRows[manIdx][4] === d.schedule.manhours, `${label} schedule manhours`);
  return { wb, out };
}

/* ---------------------------------------------------------------- tests */
// Pinned to the one-foot method: the pilot price below is the hand-checked
// one-foot basis. The automatic shell method has its own checks in selftest.
const crude = computeDesign(normalizeInput({
  ...defaultInput(), fluidId: 'crude', tankType: 'efr', volume: 30000,
  shellMethod: 'one-foot',
  projectName: 'Crude Oil Tank Farm', tankTag: 'TK-101',
}));
const diesel = computeDesign(defaultInput());

check(crude.mat.id === 'A36', 'crude pilot uses automatic A36');
check(crude.boq.total === 138725392, `crude pilot price ${crude.boq.total}`);
check(diesel.boq.total === 46722768, `diesel pilot price ${diesel.boq.total}`);

const c = verifySingleTank(crude, 'crude');
const dRes = verifySingleTank(diesel, 'diesel');

// Live formula test: change one rate in the Rate library and recompute the
// chain by formula; the BOQ total and Summary price must move to the new value.
{
  const d = diesel;
  const wb = dRes.wb;
  const rl = rowsOf(wb.Sheets['Rate library']);
  const rateHeader = rl.findIndex((r) => r[0] === 'Code' && r[4] === 'Rate (INR)');
  const firstRateAddr = `E${rateHeader + 2}`;
  const oldRate = wb.Sheets['Rate library'][firstRateAddr].v;
  const item = d.boq.items[0];
  const newRate = oldRate + 100;
  const newAmt = Math.round(item.qty * newRate);
  const newSubtotal = d.boq.subtotal + (newAmt - item.amount);
  const newSupply = newSubtotal - d.boq.worksSubtotal;
  const newDirect = newSupply + d.boq.resourcesTotal;
  const newCont = Math.round(newDirect * 0.05);
  const newTaxable = newDirect + d.boq.engineering + d.boq.mobilisation + newCont;
  const newTax = Math.round(newTaxable * d.boq.taxPct);
  const newTotal = newTaxable + newTax;
  check(newTotal !== d.boq.total, 'rate edit changes the total');
  const overrides = { [`Rate library!${firstRateAddr}`]: newRate };
  const ev = makeEvaluator(wb, overrides);
  const boqRows = rowsOf(wb.Sheets.BOQ);
  const totalIdx = boqRows.findIndex((r) => r[2] === 'Total price incl. tax');
  const boqTotal = ev.cellValue('BOQ', `G${totalIdx + 1}`);
  check(boqTotal === newTotal, `live BOQ total after rate edit: ${boqTotal} vs ${newTotal}`);
  const sumRows = rowsOf(wb.Sheets.Summary);
  const priceIdx = sumRows.findIndex((r) => r[0] === 'Price, base currency (INR)');
  const sumPrice = ev.cellValue('Summary', `B${priceIdx + 1}`);
  check(sumPrice === newTotal, `live Summary price after rate edit: ${sumPrice} vs ${newTotal}`);
  const costIdx = sumRows.findIndex((r) => r[0] === 'Cost per m³, base currency (INR)');
  const cost = ev.cellValue('Summary', `B${costIdx + 1}`);
  check(cost === Math.round(newTotal / d.geo.working), `live cost per m3 after rate edit: ${cost}`);
}

// Farm workbook: one sheet per tank, same six sections, same totals.
{
  const out = excelExport([crude, diesel]);
  check(out.filename === 'Crude Oil Tank Farm-tank-farm.xlsx', `farm filename ${out.filename}`);
  check(out.sheetNames.length === 3 && out.sheetNames[0] === 'TK-101' && out.sheetNames[1] === 'TK-001' && out.sheetNames[2] === 'Nozzle schedule', `farm sheet names ${out.sheetNames}`);
  check(out.data.length > 40000, 'farm file size');
  const wb = XLSX.read(out.data, { type: 'array', cellFormula: true });
  const formulas = verifyAllFormulas(wb, 'farm');
  check(formulas > 200, `farm formula count ${formulas}`);
  [crude, diesel].forEach((d, i) => {
    const ws = wb.Sheets[out.sheetNames[i]];
    const rows = rowsOf(ws);
    const titles = rows.map((r) => r[0]).filter((x) => typeof x === 'string');
    for (const t of ['SUMMARY —', 'BILL OF QUANTITIES —', 'MATERIAL TAKE-OFF', 'COMPLIANCE CHECKS —', 'PROJECT SCHEDULE —', 'RATE LIBRARY']) {
      check(titles.some((x) => x.startsWith(t)), `farm sheet ${out.sheetNames[i]} has ${t}`);
    }
    const totIdx = rows.findIndex((r) => r[2] === 'Total price incl. tax');
    check(totIdx > 0 && rows[totIdx][6] === d.boq.total, `farm ${out.sheetNames[i]} total ${rows[totIdx] && rows[totIdx][6]} vs ${d.boq.total}`);
    const sumRowIdx = rows.findIndex((r) => r[0] === 'Price, base currency (INR)');
    check(sumRowIdx > 0 && rows[sumRowIdx][1] === d.boq.total, `farm ${out.sheetNames[i]} summary price`);
    const passIdx = rows.findIndex((r) => r[0] === 'Checks passed');
    check(passIdx > 0 && rows[passIdx][1] === d.checks.filter((x) => x.ok).length, `farm ${out.sheetNames[i]} passed count`);
  });
  // The farm Nozzle schedule tab carries both tanks.
  const fw = XLSX.read(out.data, { type: 'array' });
  const fnz = rowsOf(fw.Sheets['Nozzle schedule']);
  check(fnz.some((r) => String(r[0]).includes('TK-101')) && fnz.some((r) => String(r[0]).includes('TK-001')), 'farm nozzle schedule has both tanks');
  // Unique sheet names when two tanks share a tag.
  const dup = excelExport([diesel, { ...diesel, inp: { ...diesel.inp, tankTag: 'TK-001' } }]);
  check(dup.sheetNames.length === 3 && dup.sheetNames[0] !== dup.sheetNames[1] && dup.sheetNames[2] === 'Nozzle schedule', `duplicate tags get unique sheet names ${dup.sheetNames}`);
}

// The page carries the button and the app wires it to the exporter.
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
check(html.includes('id="btnExcel"'), 'index.html has the Excel button');
check(appJs.includes("getElementById('btnExcel')") && appJs.includes('excelExport'), 'app.js wires the Excel button');
check(appJs.includes('spreadsheetml.sheet'), 'app.js downloads the xlsx MIME type');

console.log(`Excel export checks passed: ${passed}`);
console.log('ALL EXCEL CHECKS PASSED');

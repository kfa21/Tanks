// Nozzle schedule for fabrication: every shell opening and every roof/deck
// fitting in the model, with the API 650 5.7.2 / 5.7.3 reinforcement result
// for each shell opening. Values that the engine does not hold stay as a dash.
import { attachmentLayout } from '../render/attachments.js';

const DASH = '—';
const FITTING_KINDS = new Set(['manway', 'door', 'hatch', 'vent', 'rimvent', 'instrument', 'gauge', 'drain', 'pole']);

const fmtInt = (v) => {
  const x = Math.round(Number(v) || 0);
  return (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};
const fmt1 = (v) => {
  const x = Math.round((Number(v) || 0) * 10) / 10;
  return Number.isInteger(x) ? String(x) : x.toFixed(1);
};
const fmt2 = (v) => {
  const x = Math.round((Number(v) || 0) * 100) / 100;
  return String(x);
};
const degOf = (rad) => {
  const d = (rad * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
};
const degTxt = (deg) => `${fmt1(deg)}°`;
function clockOf(deg) {
  // 12:00 at +Y (90°), clockwise. Minutes are rounded to the nearest minute.
  const from12 = (((90 - deg) % 360) + 360) % 360;
  const total = Math.round((from12 / 360) * 720) % 720;
  let h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function firstNps(spec) {
  const m = String(spec || '').match(/(\d+(?:\.\d+)?)\s*"/);
  return m ? Number(m[1]) : null;
}

function flangeOf(spec) {
  const s = String(spec || '');
  let rating = DASH;
  const cm = s.match(/\bClass\s*(\d+)\b/i);
  const hm = s.match(/\b(\d+)#/);
  if (cm) rating = `Class ${cm[1]}`;
  else if (hm) rating = `Class ${hm[1]}`;
  const facing = /\bRF\b|raised face/i.test(s) ? 'Raised face (RF)'
    : /\bFF\b|flat face/i.test(s) ? 'Flat face (FF)' : DASH;
  const sm = s.match(/API\s*650\s*Fig\.?\s*5-7/i);
  const standard = sm ? 'API 650 Fig. 5-7' : DASH;
  return { rating, facing, standard };
}

function padMaterial() { return DASH; }

export function buildNozzleSchedule(d) {
  const layout = attachmentLayout(d);
  const codes = new Map((d.appurts || []).map((a) => [a.code, a]));
  const opByBase = new Map(((d.openings && d.openings.rows) || []).map((r) => [r.code, r]));
  const layoutShell = layout.filter((it) => it.side === 'shell'
    && ['nozzle', 'manway', 'door', 'mixer'].includes(it.kind));
  const layoutRoof = layout.filter((it) => ['roof', 'deck', 'rim'].includes(it.side) && FITTING_KINDS.has(it.kind));

  const copyCount = new Map();
  for (const it of [...layoutShell, ...layoutRoof]) copyCount.set(it.baseCode, (copyCount.get(it.baseCode) || 0) + 1);

  const rows = [];
  const checks = [];
  let n = 0;

  const reliefOf = (baseCode) => {
    const has = (c) => codes.has(c) && Number(codes.get(c).qty) > 0;
    if ((baseCode === 'APP-09' || baseCode === 'APP-11') && has('APP-29')) return 'Thermal relief (APP-29)';
    if (baseCode === 'APP-26' && has('APP-26')) return 'Vacuum breaker (APP-26)';
    return DASH;
  };

  const qtyNote = (baseCode, a, copies) => {
    const q = a ? Number(a.qty) || 0 : 0;
    if (q > 1 && copies < q) return `Register qty ${q}; ${copies} position in the model.`;
    return '';
  };

  const addShell = (it, op) => {
    n += 1;
    const mark = `N${n}`;
    const code = it.code;
    const baseCode = it.baseCode || it.code;
    const a = codes.get(baseCode);
    const spec = a ? a.spec : '';
    const kind = op ? op.kind : it.kind;
    const nps = op ? op.nps : (it.sizeIn || null);
    let sizeNps = DASH;
    let sizeMm = DASH;
    if (kind === 'door') {
      sizeMm = '600 x 900';
    } else if (kind === 'manway') {
      sizeNps = nps ? `${nps}"` : DASH;
      sizeMm = op ? `${Math.round(op.d)} NB` : (nps ? `${fmt1(nps * 25.4)}` : DASH);
    } else if (nps) {
      sizeNps = `${nps}"`;
      sizeMm = fmt1(nps * 25.4);
    }
    let wall = DASH;
    if (op) wall = String(op.neck).startsWith('Sch') ? `${op.neck} (${fmt2(op.tn)} mm)` : `${op.neck} mm`;
    const flange = flangeOf(spec);
    const angle = Number.isFinite(it.angle) ? degOf(it.angle) : null;
    const height = Math.round((op ? op.elev : it.elev) * 1000);
    let pad = DASH;
    let padRequired = false;
    if (op) {
      if (op.exempt) pad = 'None required: NPS 2 or smaller (5.7.2.1)';
      else if (op.wPad > 0) {
        padRequired = true;
        pad = `Pad ${op.wPad} mm wide x ${op.padT} mm thick each side (OD ${fmt1(op.padOD)} mm); material ${padMaterial()}`;
      } else pad = 'None required: area is in the shell and neck';
    }
    const notes = [];
    const qn = qtyNote(baseCode, a, copyCount.get(baseCode) || 1);
    if (qn) notes.push(qn);
    if (op) {
      if (op.placement && op.placement !== 'as designed') notes.push(`Height: ${op.placement}.`);
      const regNps = firstNps(spec);
      if (regNps && nps && Math.abs(regNps - nps) > 1e-9) notes.push(`Register spec ${regNps}"; opening data ${nps}".`);
    }
    let check;
    if (op) {
      const avail = (Number(op.AGiven) || 0) + (Number(op.A3) || 0);
      const seamOK = !!(op.seam && op.seam.ok);
      const ok = !!op.pass && seamOK;
      const exempt = !!op.exempt;
      const result = ok ? (exempt ? 'PASS (exempt)' : 'PASS') : 'FAIL';
      check = {
        mark, code, baseCode, location: 'Shell', clause: '5.7.2.1 / 5.7.3',
        exempt, checked: true,
        AReq: exempt ? 0 : op.AReq, AAvail: avail,
        A1: op.A1, A2: op.A2, A3: op.A3,
        areaOK: !!op.pass, seamOK, neckOK: !!op.neckOK, weldOK: !!op.weldOK,
        seam: op.seam, tn: op.tn, tNeckMin: op.tNeckMin, weldCap: op.weldCap, weldReq: op.weldReq,
        result, ok,
        padReason: op.note,
        note: [
          op.note,
          op.placement && op.placement !== 'as designed' ? op.placement : '',
          !seamOK && op.seam ? `5.7.3 seam spacing: clear ${fmtInt(op.seam.horiz)} mm vs required ${fmtInt(op.seam.reqHoriz)} mm${op.seam.vertFits ? '' : '; no room for a vertical seam'}.` : '',
          !op.neckOK ? `5.7.6.4 neck wall ${fmt1(op.tn)} mm is below the ${fmt1(op.tNeckMin)} mm minimum.` : '',
          !op.weldOK ? `5.7.2.6 pad weld ${fmtInt(op.weldCap)} kN is below the ${fmtInt(op.weldReq)} kN required.` : '',
        ].filter(Boolean).join(' '),
      };
    } else {
      notes.push('No 5.7.2 calculation row for this opening in the engine.');
      check = {
        mark, code, baseCode, location: 'Shell', clause: '5.7.2 / 5.7.3', exempt: false, checked: false,
        AReq: null, AAvail: null, result: DASH, ok: null,
        note: 'Not checked: the engine has no opening reinforcement calculation for this item.',
      };
    }
    rows.push({
      mark, code, baseCode, location: 'Shell', service: op ? op.desc : (a ? a.desc : it.desc),
      qty: (copyCount.get(baseCode) || 1) > 1 ? 1 : (a ? Math.max(1, Number(a.qty) || 1) : 1),
      sizeNps, sizeMm, wall,
      flangeRating: flange.rating, flangeFacing: flange.facing, flangeStandard: flange.standard,
      projection: DASH,
      angleDeg: angle, clock: angle == null ? DASH : clockOf(angle),
      orientation: angle == null ? DASH : `${clockOf(angle)} / ${degTxt(angle)}`,
      heightMm: height,
      pad, padRequired,
      relief: reliefOf(baseCode),
      notes,
      remarks: notes.join(' '),
    });
    checks.push(check);
  };

  const addRoof = (it) => {
    n += 1;
    const mark = `N${n}`;
    const code = it.code;
    const baseCode = it.baseCode || it.code;
    const a = codes.get(baseCode);
    const spec = a ? a.spec : '';
    const kind = it.kind;
    const reg = firstNps(spec);
    const layoutSize = Number(it.sizeIn) > 0 ? Number(it.sizeIn) : null;
    const nps = kind === 'door' ? null : (reg != null ? reg : layoutSize);
    let sizeNps = DASH;
    let sizeMm = DASH;
    if (kind === 'door') {
      sizeMm = '600 x 900';
    } else if (kind === 'manway') {
      sizeNps = nps ? `${nps}"` : DASH;
      sizeMm = nps === 24 ? '600 NB' : (nps ? fmt1(nps * 25.4) : DASH);
    } else if (nps != null) {
      sizeNps = `${nps}"`;
      sizeMm = fmt1(nps * 25.4);
    }
    const flange = flangeOf(spec);
    const angle = Number.isFinite(it.angle) ? degOf(it.angle) : null;
    const height = Math.round((Number(it.elev) || 0) * 1000);
    const notes = [];
    const qn = qtyNote(baseCode, a, copyCount.get(baseCode) || 1);
    if (qn) notes.push(qn);
    if (reg != null && layoutSize != null && Math.abs(reg - layoutSize) > 1e-9) {
      notes.push(`Register spec ${reg}"; layout symbol ${layoutSize}".`);
    }
    const padMention = /reinforc/i.test(spec);
    const pad = padMention
      ? `Called for in register spec; size, thickness and material ${DASH} (not in engine model)`
      : `${DASH} (not checked)`;
    notes.push('Reinforcement check not run: roof/deck opening inputs are not in the engine.');
    const location = it.side === 'deck' ? 'Deck' : it.side === 'rim' ? 'Rim' : 'Roof';
    rows.push({
      mark, code, baseCode, location, service: it.desc,
      qty: (copyCount.get(baseCode) || 1) > 1 ? 1 : (a ? Math.max(1, Number(a.qty) || 1) : 1),
      sizeNps, sizeMm, wall: DASH,
      flangeRating: flange.rating, flangeFacing: flange.facing, flangeStandard: flange.standard,
      projection: DASH,
      angleDeg: angle, clock: angle == null ? DASH : clockOf(angle),
      orientation: angle == null ? DASH : `${clockOf(angle)} / ${degTxt(angle)}`,
      heightMm: height,
      pad, padRequired: false,
      relief: reliefOf(baseCode),
      notes,
      remarks: notes.join(' '),
    });
    checks.push({
      mark, code, baseCode, location, clause: '5.7.2 / 5.7.3', exempt: false, checked: false,
      AReq: null, AAvail: null, result: DASH, ok: null,
      note: 'Not checked: the engine has no roof/deck opening reinforcement inputs (required roof thickness at the opening, neck wall and pad data are not modelled).',
    });
  };

  for (const it of layoutShell) {
    const op = opByBase.get(it.baseCode) || null;
    addShell(it, op);
  }
  // Any shell opening row with no layout position is still listed once.
  const seenShell = new Set(layoutShell.map((it) => it.baseCode));
  for (const op of (d.openings && d.openings.rows) || []) {
    if (seenShell.has(op.code)) continue;
    addShell({ code: op.code, baseCode: op.code, kind: op.kind, desc: op.desc, side: 'shell', elev: op.elev, sizeIn: op.nps, dia: 0, angle: NaN }, op);
  }
  for (const it of layoutRoof) addRoof(it);

  const shellChecks = checks.filter((c) => c.checked);
  const summary = {
    total: rows.length,
    shell: rows.filter((r) => r.location === 'Shell').length,
    roofDeck: rows.filter((r) => r.location !== 'Shell').length,
    pads: rows.filter((r) => r.padRequired).length,
    checked: shellChecks.length,
    exempt: shellChecks.filter((c) => c.exempt).length,
    pass: checks.filter((c) => c.ok === true).length,
    fail: checks.filter((c) => c.ok === false).length,
    notChecked: checks.filter((c) => c.ok === null).length,
  };

  const basis = [
    `Code basis: ${d.inp.codeEdition}. Reinforcement of shell openings follows API 650 5.7.2 (area replacement) and 5.7.3 (weld spacing to shell seams).`,
    'One mark is given to each modelled position: every shell opening (manway copies, D-door, nozzles) and every roof, deck or rim fitting. Register quantity is shown in Qty; if the register quantity is larger than the modelled positions, the remark says so.',
    'Orientation comes from the layout azimuth: degrees counter-clockwise from +X, seen from above, with 12:00 at +Y (90°) and clock time running clockwise.',
    'Height is from the bottom plate to the opening centre line. Shell heights use the engine opening elevation after the 5.7.3 seam clearance placement; roof and deck heights are the roof surface or deck level at the fitting radius.',
    'Size and flange data come from the attachment register specification; where the layout symbol diameter differs from the register size, the register size is shown and the remark names the conflict.',
    `Projection from the shell outside surface is not held by the engine: every projection cell is "${DASH}".`,
    `Flange standard is not held by the engine: shown "${DASH}" except where the register names API 650 Fig. 5-7.`,
    `Reinforcing pad material is not held by the engine: shown "${DASH}". Pad width, thickness and OD come from the 5.7.2 calculation.`,
    'Roof and deck fittings are not checked for 5.7.2 / 5.7.3: the engine holds no roof-opening required thickness, neck wall or pad data, so the check row says so.',
    `Thermal relief is linked only where the register says the APP-29 valve serves the blocked-in drain and foam lines (APP-09 and APP-11); a vacuum breaker is shown only on the APP-26 item. Other rows show "${DASH}".`,
    'Qty is the register quantity for that mark. Where one code has several modelled positions, each position is its own mark with Qty 1. Non-opening items (foam dam, roof walkway, rolling ladder, stair, ladder, sump and pipework) are not part of the nozzle schedule.',
  ];

  return { rows, checks, summary, basis };
}

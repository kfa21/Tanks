// Shell opening reinforcement, API 650 14th edition 5.7.2 (area replacement),
// with the 5.7.2.6 pad weld strength, the 5.7.3 weld spacing to shell seams and
// the 5.7.6.4 / Table 5.6a minimum neck thickness.
// 5.7.2.1: an opening larger than NPS 2 needs reinforcement. The required area
// is the vertical hole diameter times the shell plate thickness required for
// the design and hydrostatic test conditions (5.6.1.1). The available area is
// the excess shell plate, the nozzle neck and, where needed, a reinforcing pad.
// The pad is checked only inside the reinforcement limits of 5.7.2.3: a band d
// above and below the opening centreline, and a neck length of 4tn measured
// from each face of the shell.
//
// The weld that attaches a pad to the shell is checked in 5.7.2.6: its strength
// must carry the force that passes through the pad, at the fillet shear value of
// 5.7.2.8. Only the weld outside the vertical tangents to the hole counts
// (5.7.2.7), and the leg is the thinner plate joined, 40 mm maximum.
//
// The spacing check uses 5.7.3.1 (shell over 13 mm, as welded: 8W or 250 mm)
// and 5.7.3.2 (shell 13 mm or less: 150 mm to a vertical seam, 75 mm or 2.5t to
// a horizontal seam). The plate layout is set on the shell layout drawing, so
// only the distance to the horizontal seams is checked directly; for vertical
// seams the check confirms that the plate length leaves room for a compliant
// seam position.
//
// External piping loads (Annex P) are still outside this check.
import { SHELL_OPENINGS } from '../data/openings.js';
import { r2 } from './core.js';

const NPS_EXEMPT = 2;        // 5.7.2.1: NPS 2 and smaller need no reinforcement
const PAD_STEP = 25;         // pad width rounded up to a practical 25 mm
const SHELL_SEAM_T = 13;     // 5.7.3.1 / 5.7.3.2 split, mm

// Table 5.6a column 3: minimum nominal wall of a flanged nozzle neck tn, mm.
// 5.7.6.4 makes this the minimum neck thickness. A size between table rows
// takes the next larger row. NPS 26 and larger follow Table 5.7a column 2,
// which starts at 12.7 mm for a shell up to 25 mm thick.
const NECK_MIN = [[2, 5.54], [3, 7.62], [4, 8.56], [6, 10.97], [8, 12.7], [10, 12.7],
  [12, 12.7], [14, 12.7], [16, 12.7], [18, 12.7], [20, 12.7], [22, 12.7], [24, 12.7]];

export function neckMin(nps) {
  if (!nps) return 0;
  for (const [size, tn] of NECK_MIN) if (nps <= size) return tn;
  return 12.7;
}

// Table 5.4a minimum neck thickness for a 600 mm and a 900 mm manhole, mm, by
// the shell and reinforcing plate thickness t. 12 mm necks clear every normal
// course; a thick course lifts the minimum.
const MANHOLE_NECK = [[7, 6, 6], [9, 6, 8], [22, 6, 10], [23, 8, 10], [28, 11, 11],
  [29, 13, 13], [32, 14, 14], [36, 16, 16], [40, 20, 20], [41, 21, 21], [45, 22, 22]];

export function manholeNeckMin(d, tShell) {
  const col = d <= 600 ? 1 : 2;
  const row = MANHOLE_NECK.find((r) => tShell <= r[0] + 1e-9);
  return row ? row[col] : 22;
}

// One opening. All lengths in mm, all areas in mm2.
//   d        finished hole size, vertical
//   tReq     shell thickness required at the opening (design + CA or test,
//            whichever is greater, from 5.6.1.1)
//   tShell   nominal plate thickness of the course
//   tn       nominal neck wall
//   ca       corrosion allowance (the neck corrodes like the shell)
//   tNeckMin minimum nominal neck wall from Table 5.6a or Table 5.4a
//   Sd       design allowable stress of the shell plate, MPa
export function nozzleReinforcement({ d, tReq, tShell, tn, ca = 0, nps = 0, tNeckMin = 0, Sd = 0 }) {
  const exempt = nps > 0 && nps <= NPS_EXEMPT;
  const tN = Math.max(tn - ca, 0.1);             // corroded neck wall
  const AReq = exempt ? 0 : d * tReq;
  // Shell excess is taken over one hole diameter only, half of the ±d band.
  // This is conservative and is stated on the page and in the document.
  const A1 = Math.max(tShell - tReq, 0) * d;
  // Neck metal: the wall through the shell plus 4tn outward on each face.
  const neckLen = tShell + 4 * tN;
  const A2 = 2 * tN * neckLen;
  const AGiven = A1 + A2;
  const padT = tShell;                           // Table 5.7a: pad thickness = shell
  const deficit = Math.max(AReq - AGiven, 0);
  const wExact = deficit > 0 ? deficit / (2 * padT) : 0;
  const wPad = deficit > 0 ? Math.ceil(wExact / PAD_STEP) * PAD_STEP : 0;
  const padFits = wPad <= d + 1e-9;              // 5.7.2.3 band limit
  const A3 = wPad > 0 ? 2 * wPad * padT : 0;
  const padOD = wPad > 0 ? d + 2 * wPad : 0;
  const pass = exempt || (AGiven + A3 >= AReq - 1e-6 && padFits);

  // 5.7.6.4: the nominal neck wall shall not be below the table value.
  const neckOK = !tNeckMin || tn >= tNeckMin - 1e-9;

  // 5.7.2.6 to 5.7.2.8: the pad weld carries the force through the pad. Only
  // the arc outside the vertical tangents to the hole counts, and the leg is
  // the thinner plate joined, capped at 40 mm (Table 5.7a column 4).
  const weldLeg = wPad > 0 ? Math.min(tShell, padT, 40) : 0;
  const ratio = wPad > 0 ? Math.min(1, d / padOD) : 0;
  const weldLen = wPad > 0 ? 2 * padOD * Math.acos(ratio) : 0;
  const weldCap = weldLen * 0.7071 * weldLeg * 0.6 * Sd;   // N, throat 0.707 leg
  const weldReq = A3 * Sd;                                 // N, force through the pad
  const weldOK = wPad === 0 || (Sd > 0 && weldCap >= weldReq - 1e-6);

  return {
    d: r2(d, 1), tReq: r2(tReq, 2), tShell: r2(tShell, 2), tn: r2(tn, 2), tN: r2(tN, 2),
    AReq: r2(AReq, 0), A1: r2(A1, 0), A2: r2(A2, 0), AGiven: r2(AGiven, 0),
    A3: r2(A3, 0), deficit: r2(deficit, 0), padT: r2(padT, 1), wPad, padOD: r2(padOD, 1),
    tNeckMin: r2(tNeckMin, 2), neckOK, neckShort: r2(Math.max(tNeckMin - tn, 0), 2),
    weldLeg: r2(weldLeg, 1), weldLen: r2(weldLen, 0),
    weldCap: r2(weldCap / 1000, 0), weldReq: r2(weldReq / 1000, 0), weldOK,
    exempt, padFits, pass,
    note: exempt
      ? 'NPS 2 or smaller: 5.7.2.1 needs no reinforcement.'
      : pass
        ? wPad > 0
          ? `Pad ${wPad} mm wide x ${padT} mm thick each side (OD ${padOD} mm).`
          : 'Reinforcement is in the shell excess and the neck; no pad needed.'
        : `Shortfall ${r2(deficit - A3, 0)} mm2 inside the ±d band: use a heavier neck or a thickened insert plate.`,
  };
}

// Weld spacing to the shell seams, 5.7.3. t is the nominal plate thickness of
// the course. The largest weld around the opening gives dimension W.
export function seamSpacing({ tShell, elevBottom, elevTop, elev, rToe, pitch, isBottomCourse = false }) {
  const W = Math.min(tShell, 40);
  const over = tShell > SHELL_SEAM_T + 1e-9;
  // 5.7.3.1a for a shell over 13 mm, as welded. 5.7.3.2 for 13 mm or less.
  const reqVert = over ? Math.max(8 * W, 250) : 150;
  const reqHoriz = over ? Math.max(8 * W, 250) : Math.max(75, 2.5 * tShell);
  // 5.7.3.3: a plate that extends to the shell-to-bottom joint and meets it at
  // about 90 degrees need not keep the horizontal spacing at that joint.
  const bottomAlt = isBottomCourse && (elev - elevBottom) * 1000 - rToe <= 0;
  const down = bottomAlt ? Infinity : elev - elevBottom;
  const horiz = Math.min(down, elevTop - elev) * 1000 - rToe;
  // Plate length leaves room for a seam position that clears the opening on
  // both sides; the actual seam azimuths are set on the shell layout drawing.
  const vertFits = pitch >= 2 * (reqVert + rToe);
  return {
    W: r2(W, 0), reqVert: r2(reqVert, 0), reqHoriz: r2(reqHoriz, 0),
    horiz: r2(horiz, 0), pitch: r2(pitch, 0), vertFits, bottomAlt,
    ok: horiz >= reqHoriz - 1e-6 && vertFits,
    postWeldHeat: false,
  };
}

// All shell openings for a design. Each opening is checked in the course that
// holds it, with that course's 5.6.1.1 required thickness.
export function buildOpenings(geo, inp, mat, shell, appurts) {
  const ca = Number(inp.ca) || 0;
  const Sd = Number(mat && mat.Sd) || 0;
  // The pipe neck wall follows the selected schedule. The code schedule is the
  // default; Schedule 40 stays selectable and then fails 5.7.6.4.
  const sch40 = inp.neckSchedule === 'sch40';
  const codes = new Map((appurts || []).map((a) => [a.code, a]));
  const rows = [];
  for (const o of SHELL_OPENINGS) {
    const a = codes.get(o.code);
    if (!a) continue;
    const defaultElev = o.kind === 'door' ? (o.elev || 0.4)
      : Math.max(o.minY || 0.25, (o.frac || 0.3) * geo.liquidLevel);
    let elev = defaultElev;
    const course = shell.courses.find((c) => elev <= c.elevTop + 1e-9)
      || shell.courses[shell.courses.length - 1];
    const tReq = Math.max(course.tReq, course.tTest);
    const tNeckMin = o.kind === 'manway' || o.kind === 'door'
      ? manholeNeckMin(o.d, course.t)
      : neckMin(o.nps);
    const isManhole = o.kind === 'manway' || o.kind === 'door';
    // A manhole neck is a plate neck, so it takes the Table 5.4a minimum for the
    // course it sits in. Schedule 40 applies to pipe nozzles only.
    const tn = isManhole ? Math.max(o.tn, tNeckMin) : sch40 ? o.tn40 : o.tn;
    const calc = nozzleReinforcement({
      d: o.d, tReq, tShell: course.t, tn, ca, nps: o.nps, tNeckMin, Sd,
    });
    const qty = o.kind === 'manway' ? Math.min(3, a.qty) : a.qty;
    // Weld toe to the seam: pad edge where there is a pad, else the neck.
    const rToe = (calc.padOD > 0 ? calc.padOD : o.d + 2 * tn) / 2;
    const pitch = (Math.PI * geo.D * 1000) / Math.max(1, course.nPlates);
    // 5.7.3: the weld toe keeps the required clear distance to the horizontal
    // seams of the course. The default elevation follows the liquid level, so
    // when that lands the toe too near a seam the opening is moved inside the
    // same course to the nearest position that clears both seams. A D-door that
    // reaches the shell-to-bottom joint is exempt from the lower seam (5.7.3.3).
    const W = Math.min(course.t, 40);
    const reqH0 = course.t > SHELL_SEAM_T + 1e-9 ? Math.max(8 * W, 250) : Math.max(75, 2.5 * course.t);
    const bottomExempt = o.kind === 'door' && course.no === 1;
    const need = (rToe + reqH0) / 1000;
    const loPos = bottomExempt ? course.elevBottom : course.elevBottom + need;
    const hiPos = course.elevTop - need;
    let placement = 'as designed';
    if (loPos <= hiPos + 1e-9) {
      const placed = Math.min(hiPos, Math.max(loPos, defaultElev));
      if (Math.abs(placed - defaultElev) > 1e-6) placement = `moved ${r2((placed - defaultElev) * 1000, 0)} mm to clear a horizontal seam (5.7.3)`;
      elev = placed;
    } else {
      placement = 'no position in the course clears both horizontal seams';
    }
    const seam = seamSpacing({
      tShell: course.t, elevBottom: course.elevBottom, elevTop: course.elevTop,
      elev, rToe, pitch, isBottomCourse: course.no === 1,
    });
    rows.push({
      code: o.code, desc: a.desc, kind: o.kind, nps: o.nps, qty,
      neck: isManhole ? `Plate ${tn}` : sch40 ? 'Sch 40' : o.neck,
      schedule: sch40 ? 'sch40' : 'code',
      elev: r2(elev, 2), defaultElev: r2(defaultElev, 2), elevMoved: r2((elev - defaultElev) * 1000, 0), placement, course: course.no,
      tDesign: course.tDesign, tTest: course.tTest, ...calc, seam,
    });
  }
  const checked = rows.filter((r) => !r.exempt);
  const padded = rows.filter((r) => r.wPad > 0);
  const failing = rows.filter((r) => !r.pass);
  const governing = checked.slice().sort((x, y) => y.AReq - x.AReq)[0] || null;
  const neckFail = rows.filter((r) => !r.neckOK);
  const weldFail = rows.filter((r) => !r.weldOK);
  const seamFail = rows.filter((r) => !r.seam.ok);
  return {
    rows, checked: checked.length, exempt: rows.length - checked.length,
    pads: padded.length, failing: failing.length,
    pass: failing.length === 0,
    governing,
    maxPad: padded.reduce((m, r) => Math.max(m, r.wPad), 0),
    details: {
      neckFail: neckFail.map((r) => r.code), weldFail: weldFail.map((r) => r.code),
      seamFail: seamFail.map((r) => r.code),
      pass: neckFail.length === 0 && weldFail.length === 0 && seamFail.length === 0,
    },
    basis: [
      'API 650 5.7.2.1: an opening larger than NPS 2 needs reinforcement; A required = d x t, with t the greater of the design and hydrostatic test thickness of the course at the opening (5.6.1.1).',
      'Available area: shell plate in excess of t over one hole diameter (a conservative half of the ±d band of 5.7.2.3), plus the neck wall for the shell thickness and 4tn each side, plus a pad inside the band.',
      'The neck corrodes with the product: the corrosion allowance is taken off the neck wall before its area is counted, but the nominal neck wall must still meet the table minimum (5.3.2.3).',
      'Neck minimum: Table 5.6a column 3 for pipe nozzles, made the minimum by 5.7.6.4 (NPS 2 5.54, NPS 3 7.62, NPS 4 8.56, NPS 6 10.97, NPS 8 to 24 12.7 mm). A 600 mm and a 900 mm manhole neck use Table 5.4a.',
      'Neck schedule: Schedule 80 up to NPS 8 meets the table exactly; above NPS 8 a 12.7 mm plate neck meets the table minimum and is lighter than Schedule 80. Schedule 40 is selectable and is below the 5.7.6.4 minimum for every pipe nozzle, so that choice shows the failing row.',
      'Pad weld (5.7.2.6 to 5.7.2.8): the leg is the thinner plate joined (40 mm cap), only the pad arc outside the vertical tangents to the hole counts, and the shear strength is 0.60 Sd on the throat. It must carry the force through the pad, A3 x Sd.',
      'Weld spacing (5.7.3): a shell over 13 mm, as welded, keeps 8W or 250 mm from the centreline of a butt-welded shell joint; a shell of 13 mm or less keeps 150 mm to a vertical seam and 75 mm or 2.5t to a horizontal seam. The distance to the horizontal seams is checked; for vertical seams the plate length must leave room for a compliant layout, because the seam azimuths are set on the shell layout drawing. Post-weld heat treatment is not modelled, so the as-welded spacing applies.',
      'Pad thickness equals the shell plate thickness (Table 5.7a) and the width is rounded up to 25 mm. External loads (Annex P) are outside this check.',
    ],
  };
}

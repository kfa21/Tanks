// Core structural design: sizing, API 650 shell course thickness, roof, bottom,
// annular plate, wind and seismic screening, anchoring.
import { findMaterial, nextThickness, findTankType, PLATE_THICKNESS } from '../data/standards.js';
import { GIRDER_SECTIONS, pickGirder } from '../data/girders.js';
import { buildSeismic } from './seismic.js';
import { topAngleFor } from './roofchecks.js';

export const STEEL_DENSITY = 7.85; // kg/m2 per mm of thickness

export const STD_DIA = [3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 11, 12,
  13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44,
  45, 46, 48, 50, 52, 55, 56, 58, 60, 62, 65, 68, 70, 72, 75, 78, 80];

export const r2 = (v, n = 2) => {
  const f = 10 ** n;
  return Math.round(v * f) / f;
};

export function pickDiameter(d0, minD = 3, maxD = 80) {
  const list = STD_DIA.filter((d) => d >= d0 - 1e-6 && d >= minD && d <= maxD);
  if (list.length) return list[0];
  return Math.min(maxD, Math.round(d0 * 2) / 2);
}

// API 650 Table 5.6a nominal minimum shell thickness (mm) exclusive of corrosion allowance.
export function minShellThickness(D) {
  if (D < 15) return 5;
  if (D < 36) return 6;
  if (D < 60) return 8;
  return 10;
}

// autoRatio is the H/D the design found for itself (0 = none). It is passed in
// rather than written back, so the stored input keeps 0 = automatic.
export function computeGeometry(inp, tt, fluid, autoRatio = 0) {
  const V = Math.max(1, Number(inp.volume) || 1);
  const ratio = Number(autoRatio) > 0 ? Number(autoRatio)
    : Number(inp.ratio) > 0 ? Number(inp.ratio) : tt.ratio;
  const pwMm = Number(inp.plateWidth) || 2000;
  const pw = pwMm / 1000; // course height in metres
  let dComputed = Math.cbrt((4 * V) / (Math.PI * ratio));
  let D = Number(inp.overrideD) > 0 ? Number(inp.overrideD) : pickDiameter(dComputed, tt.minD, tt.maxD);
  D = r2(D, 2);

  // Manual course schedule: the engineer fixes the number of courses and the width
  // of each course, and the shell height becomes the sum of those widths. The
  // capacity check then reports any shortfall against the required volume.
  const widthsIn = Array.isArray(inp.courseWidths) ? inp.courseWidths : [];
  const courseOverride = !!inp.courseOverride;
  const nManual = courseOverride
    ? Math.min(40, Math.max(1, Math.round(Number(inp.courseCount) || widthsIn.length || 1)))
    : 0;
  let heights = [];
  let H = 0;
  if (courseOverride) {
    heights = Array.from({ length: nManual }, (_, i) => {
      const w = Number(widthsIn[i]);
      return (Number.isFinite(w) && w > 0 ? Math.min(4000, Math.max(300, w)) : pwMm) / 1000;
    });
    H = r2(heights.reduce((a, b) => a + b, 0), 3);
  } else if (Number(inp.overrideH) > 0) {
    H = Number(inp.overrideH);
    const n = Math.max(1, Math.ceil(H / pw - 1e-6));
    heights = new Array(n).fill(pw);
    heights[n - 1] = Math.max(0.4, r2(H - pw * (n - 1), 3));
  } else {
    const needH = (4 * V) / (Math.PI * D * D) + (Number(inp.freeboard) || tt.freeboard);
    const n = Math.max(1, Math.ceil(needH / pw - 1e-6));
    heights = new Array(n).fill(pw);
  }
  H = r2(heights.reduce((a, b) => a + b, 0), 3);

  let liquidLevel = Number(inp.overrideLevel) > 0
    ? Math.min(Number(inp.overrideLevel), H)
    : Math.max(0.5, H - (Number(inp.freeboard) || tt.freeboard));
  liquidLevel = r2(liquidLevel, 3);

  const area = (Math.PI * D * D) / 4;
  const capacity = area * H;
  const working = area * liquidLevel;

  return {
    D, H, area, capacity, working, liquidLevel, heights, plateWidth: pwMm, plateWidthM: pw,
    ratioActual: r2(H / D, 3), dComputed: r2(dComputed, 2),
    ratioAuto: Number(autoRatio) > 0, ratioBest: r2(Number(autoRatio) || 0, 2), ratioSet: Number(inp.ratio) || 0,
    nCourses: heights.length,
    courseOverride,
    courseWidthNote: courseOverride ? 'manual schedule' : `${pwMm} mm plate width`,
    freeboard: r2(H - liquidLevel, 3),
    volume: V,
    circumference: r2(Math.PI * D, 3),
    slopeHeight: r2((Math.PI * D * H), 2),
  };
}

// One shell method. The one-foot method puts the design point 0.3 m above the
// bottom of every course. The variable design point method puts it at the
// greater of the course mid-height and 0.3 m above the bottom (see the note on
// buildShell). Everything else - minimum thickness and hydrostatic test - is
// the same in both, so the comparison is like for like.
function shellCourses(geo, inp, mat, method) {
  const ca = Number(inp.ca);
  const G = Number(inp.G);
  const plateLength = Number(inp.plateLength) || 6000;
  const minTab = minShellThickness(geo.D);
  const thkIn = Array.isArray(inp.courseThk) ? inp.courseThk : [];
  const vdp = method === 'vdp';
  let elev = 0;
  const courses = [];

  geo.heights.forEach((h, i) => {
    const Hx = Math.max(geo.liquidLevel - elev, 0);         // height to design liquid level
    // Design point above the bottom of the course: 0.3 m for the one-foot
    // method, the greater of mid-height and 0.3 m for the variable method.
    const x = vdp ? Math.max(h / 2, 0.3) : 0.3;
    const hd = Math.max(Hx - x, 0);                          // height from design point to liquid level
    const tDesign = (4.9 * geo.D * hd * G) / mat.Sd;         // mm
    const tTest = (4.9 * geo.D * hd) / mat.St;               // hydrostatic test
    const tReq = tDesign + ca;
    // Table 5.6a is a nominal minimum, so the code already counts the CA in the
    // plate as ordered. This build adds CA to it as well, which is stricter
    // than the code; the shell page and the check say so.
    const tMin = minTab + ca;
    // 5.6.1.1: the required shell thickness is the greater of the design
    // thickness plus CA, or the hydrostatic test thickness, and not less than
    // the Table 5.6a minimum. The test thickness carries no CA, and it is
    // compared with the nominal plate. The Table 5.6a floor is at least 5 mm,
    // so no separate 4 mm floor is needed.
    const tAuto = nextThickness(Math.max(tReq, tTest, tMin));
    const tManual = geo.courseOverride ? Number(thkIn[i]) : 0;
    const manual = Number.isFinite(tManual) && tManual > 0;
    const tProv = manual ? tManual : tAuto;
    const tCheck = Math.max(tReq, tTest, tMin);
    const cap = PLATE_THICKNESS[PLATE_THICKNESS.length - 1];
    // A plate above the mill stock cap cannot be ordered as computed.
    const overCap = tCheck > cap + 1e-9;
    const tMid = geo.D + tProv / 1000;
    const nPlates = Math.max(1, Math.ceil((Math.PI * tMid * 1000) / plateLength));   // circumference (mm) / plate length (mm)
    const plateDevLength = r2((Math.PI * tMid) / nPlates, 1);
    const area = Math.PI * tMid * h;
    const weight = area * tProv * STEEL_DENSITY * 1.05;      // +5% laps & wastage
    courses.push({
      no: i + 1,
      height: r2(h, 3),
      elevBottom: r2(elev, 3),
      elevTop: r2(elev + h, 3),
      Hx: r2(Hx, 3),
      designPoint: r2(x, 2),
      hd: r2(hd, 3),
      tDesign: r2(tDesign, 2),
      tTest: r2(tTest, 2),
      tReq: r2(tReq, 2),
      tMin: r2(tMin, 2),
      t: tProv,
      tAuto,
      tCheck: r2(tCheck, 2),
      overCap,
      manual,
      manualOK: !manual || tProv >= tCheck - 1e-6,
      governedBy: manual ? 'manual override'
        : tTest > Math.max(tReq, tMin) + 1e-9 ? 'hydrostatic test'
          : tReq > tMin + 1e-9 ? 'design + CA' : 'Table 5.6a minimum + CA',
      nPlates,
      plateDevLength,
      plateWidth: r2(h * 1.02, 0),
      area: r2(area, 1),
      weight: r2(weight, 0),
      hydroTestOK: tProv >= tTest - 1e-9,   // 5.6.1.1 compares the nominal plate
    });
    elev += h;
  });

  const shellWeight = courses.reduce((a, c) => a + c.weight, 0);
  return {
    courses, shellWeight: r2(shellWeight, 0), maxT: Math.max(...courses.map((c) => c.t)),
  };
}

// Release gate. A shell may only go to the BOQ and the documents as Issued when
// every course meets 5.6.1.1 and the plate can be ordered. A manual plate below
// the required thickness, or a course that needs more than the 60 mm mill stock
// cap, holds the whole package as NOT FOR CONSTRUCTION.
const PLATE_CAP_MM = PLATE_THICKNESS[PLATE_THICKNESS.length - 1];
function shellRelease(courses) {
  const reasons = [];
  const held = [];
  for (const c of courses) {
    if (c.overCap || c.t > PLATE_CAP_MM + 1e-9) {
      reasons.push(`Course ${c.no}: ${c.tCheck} mm is required, above the ${PLATE_CAP_MM} mm plate stock cap; the ${c.t} mm plate cannot carry it.`);
      held.push(c.no);
    } else if (!c.manualOK) {
      reasons.push(`Course ${c.no}: a manual ${c.t} mm plate is below the ${c.tCheck} mm required by API 650 5.6.1.1.`);
      held.push(c.no);
    }
  }
  return { held: reasons.length > 0, reasons, courses: held, cap: PLATE_CAP_MM, title: 'NOT FOR CONSTRUCTION' };
}

// API 650 5.6.4 variable-design-point method, full iteration to convergence.
// 5.6.4.4 bottom course: t1 = [1.06 - (0.0696 D/H) sqrt(H/S)] x (4.9 H D G / S) + CA,
// capped at the one-foot thickness (5.6.3.2). 5.6.4.5 second course by the ratio
// h1 / sqrt(r t1). 5.6.4.6 to 5.6.4.8 upper courses: iterate the design point
//   K = tL/tu; C = K^0.5 (K-1)/(1 + K^1.5); x = min(0.61 sqrt(r tu) + 320 C H,
//   1000 C H, 1.22 sqrt(r tu))
// with H measured from the bottom of the course to the design liquid level, and
// t = 4.9 D (H - x/1000) G / Sd + CA (design) or / St (test). The design and the
// hydrostatic test conditions are iterated separately, and the course takes the
// greater of the two and the Table 5.6a minimum (5.6.1.1).
function vdpCourses(geo, inp, mat) {
  const ca = Number(inp.ca);
  const G = Number(inp.G);
  const plateLength = Number(inp.plateLength) || 6000;
  const minTab = minShellThickness(geo.D);
  const tMin = minTab + ca;
  const thkIn = Array.isArray(inp.courseThk) ? inp.courseThk : [];
  const D = geo.D;
  const r = (D * 1000) / 2;                     // radius, mm
  const cap = PLATE_THICKNESS[PLATE_THICKNESS.length - 1];
  const Htot = geo.liquidLevel;
  const heights = geo.heights;
  const designT = (hx, x, S) => (4.9 * D * Math.max(hx - x / 1000, 0) * G) / S + ca;
  const testT = (hx, x, S) => (4.9 * D * Math.max(hx - x / 1000, 0)) / S;
  // Iterate one upper course for one load case. Returns thickness incl. CA for
  // design (test has no CA), the converged x and the iteration table.
  const iterate = (hx, tL, isTest) => {
    const S = isTest ? mat.St : mat.Sd;
    const tFn = (x) => (isTest ? testT(hx, x, S) : designT(hx, x, S));
    let tu = Math.max(isTest ? testT(hx, 300, S) : designT(hx, 300, S) - ca, 0.5); // one-foot corroded value
    const hist = [];
    let x = 300;
    let tx = tFn(x);
    for (let i = 1; i <= 20; i++) {
      const K = tL / Math.max(tu, 0.1);
      const C = (Math.sqrt(K) * (K - 1)) / (1 + Math.pow(K, 1.5));
      const x1 = 0.61 * Math.sqrt(r * tu) + 320 * C * hx;
      const x2 = 1000 * C * hx;
      const x3 = 1.22 * Math.sqrt(r * tu);
      x = Math.max(0, Math.min(x1, x2, x3));
      tx = tFn(x);
      const tuNew = Math.max(isTest ? tx : tx - ca, 0.1);
      hist.push({ it: i, tu: r2(tu, 3), K: r2(K, 3), C: r2(C, 4), x1: r2(x1, 1), x2: r2(x2, 1), x3: r2(x3, 1), x: r2(x, 1), t: r2(tx, 2) });
      const done = Math.abs(tuNew - tu) < 0.002;
      tu = tuNew;
      if (done) break;
    }
    return { t: tx, x, iterations: hist.length, hist, tu };
  };

  const out = [];
  let elev = 0;
  let t1d = 0;      // bottom course design thickness incl. CA
  let t1t = 0;      // bottom course test thickness
  let t1dCorr = 0;  // bottom course design thickness less CA
  let lowerDesignCorr = 0; // lower course design thickness less CA for the next course
  let lowerTest = 0;

  const finish = (i, h, tDesignReq, tTestReq, tX, extra) => {
    const tReq = tDesignReq + ca;
    const tCheck = Math.max(tReq, tTestReq, tMin);
    const tAuto = nextThickness(tCheck);
    const tManual = geo.courseOverride ? Number(thkIn[i]) : 0;
    const manual = Number.isFinite(tManual) && tManual > 0;
    const tProv = manual ? tManual : tAuto;
    const tMid = D + tProv / 1000;
    const nPlates = Math.max(1, Math.ceil((Math.PI * tMid * 1000) / plateLength));
    const plateDevLength = r2((Math.PI * tMid) / nPlates, 1);
    const area = Math.PI * tMid * h;
    const weight = area * tProv * STEEL_DENSITY * 1.05;
    out.push({
      no: i + 1, height: r2(h, 3), elevBottom: r2(elev, 3), elevTop: r2(elev + h, 3),
      Hx: r2(Math.max(Htot - elev, 0), 3), designPoint: r2(tX / 1000, 3), hd: r2(Math.max(Htot - elev - tX / 1000, 0), 3),
      tDesign: r2(tDesignReq, 2), tTest: r2(tTestReq, 2), tReq: r2(tReq, 2), tMin: r2(tMin, 2),
      t: tProv, tAuto, tCheck: r2(tCheck, 2), overCap: tCheck > cap + 1e-9, manual,
      manualOK: !manual || tProv >= tCheck - 1e-6,
      governedBy: manual ? 'manual override' : tTestReq > Math.max(tReq, tMin) + 1e-9 ? 'hydrostatic test' : tReq > tMin + 1e-9 ? 'design + CA' : 'Table 5.6a minimum + CA',
      nPlates, plateDevLength, plateWidth: r2(h * 1.02, 0), area: r2(area, 1), weight: r2(weight, 0),
      hydroTestOK: tProv >= tTestReq - 1e-9,
      vdp: extra,
    });
    elev += h;
  };

  heights.forEach((h, i) => {
    const hx = Math.max(Htot - elev, 0);        // height from the course bottom to the design liquid level
    if (i === 0) {
      // 5.6.4.4 with the note: t1 need not be greater than the one-foot value
      // tpd / tpt of 5.6.3.2 (which uses H - 0.3).
      const tpdCorr = (4.9 * D * Math.max(Htot - 0.3, 0) * G) / mat.Sd;
      const tpt = (4.9 * D * Math.max(Htot - 0.3, 0)) / mat.St;
      const fD = 1.06 - (0.0696 * D / hx) * Math.sqrt(hx / mat.Sd);
      const fT = 1.06 - (0.0696 * D / hx) * Math.sqrt(hx / mat.St);
      const t1dCalc = fD * (4.9 * hx * D * G / mat.Sd);
      const t1tCalc = fT * (4.9 * hx * D / mat.St);
      t1dCorr = Math.min(t1dCalc, tpdCorr);
      t1t = Math.min(t1tCalc, tpt);
      t1d = t1dCorr + ca;
      const extra = {
        clause: '5.6.4.4', x: 300, iterations: 1,
        note: `t1d = min(${r2(t1dCalc + ca, 2)}, one-foot ${r2(tpdCorr + ca, 2)}) = ${r2(t1d, 2)} mm; t1t = min(${r2(t1tCalc, 2)}, one-foot ${r2(tpt, 2)}) = ${r2(t1t, 2)} mm`,
      };
      finish(i, h, t1dCorr, t1t, 300, extra);
      lowerDesignCorr = t1dCorr;
      lowerTest = t1t;
      return;
    }
    // Design case: upper-course iteration, then the 5.6.4.5 second-course rule.
    const des = iterate(hx, lowerDesignCorr, false);
    const tst = iterate(hx, lowerTest, true);
    let tDesCorr = des.t - ca;
    let tTst = tst.t;
    let extra = { clause: i === 1 ? '5.6.4.5' : '5.6.4.6', x: r2(des.x, 1), iterations: des.iterations, hist: des.hist, xTest: r2(tst.x, 1), itTest: tst.iterations };
    if (i === 1) {
      const ratioD = ((heights[0] * 1000) / Math.sqrt(r * Math.max(t1dCorr, 0.1)));
      const ratioT = ((heights[0] * 1000) / Math.sqrt(r * Math.max(t1t, 0.1)));
      const t2Rule = (ratio, t2a, t1) => ratio <= 1.375 ? t1 : ratio >= 2.625 ? t2a : t2a + (t1 - t2a) * (2.625 - ratio) / 1.25;
      const t2dRule = t2Rule(ratioD, des.t - ca, t1dCorr);
      const t2tRule = t2Rule(ratioT, tst.t, t1t);
      extra = {
        ...extra, clause: '5.6.4.5', ratio: r2(ratioD, 3), ratioTest: r2(ratioT, 3),
        t2a: r2(des.t, 2), t2aTest: r2(tst.t, 2), t2Rule: r2(t2dRule, 2),
        note: `Second course: h1/sqrt(r t1) = ${r2(ratioD, 3)} (design), ${r2(ratioT, 3)} (test); t2a = ${r2(des.t, 2)} mm design, ${r2(tst.t, 2)} mm test; t2 after the 5.6.4.5 rule = ${r2(t2dRule, 2)} mm design, ${r2(t2tRule, 2)} mm test`,
      };
      tDesCorr = t2dRule;
      tTst = t2tRule;
    }
    finish(i, h, tDesCorr, tTst, des.x, extra);
    lowerDesignCorr = tDesCorr;
    lowerTest = tTst;
  });

  const shellWeight = out.reduce((a, c) => a + c.weight, 0);
  const L = Math.sqrt(500 * D * Math.max(t1dCorr, 0.1));
  return {
    courses: out, shellWeight: r2(shellWeight, 0), maxT: Math.max(...out.map((c) => c.t)),
    vdpInfo: {
      tBottomCorroded: r2(t1dCorr, 2), L: r2(L, 0), LH: r2(L / Math.max(Htot, 0.1), 1), limit: r2(1000 / 6, 1),
      applies51: L / Math.max(Htot, 0.1) <= 1000 / 6 + 1e-9,
      maxIterations: Math.max(...out.map((c) => (c.vdp ? c.vdp.iterations : 1))),
    },
  };
}

// Shell design. Both methods are always computed, so the shell page can show
// them side by side. The chosen method (inp.shellMethod) drives the plate
// thicknesses that go to the BOQ, the layouts, the drawings and the documents.
export function buildShell(geo, inp, mat) {
  // Annex F F.2.1: for a fixed roof tank with an internal design pressure of
  // 1 kPa or more, H is increased by P/(9.8 G) in the shell thickness.
  const P = Number(inp.designPressure) || 0;
  const fixedTop = ['fixed-cone', 'fixed-flat', 'fixed-dome'].includes(inp.tankType);
  const headExtra = fixedTop && P >= 1 ? P / (9.8 * Number(inp.G || 1)) : 0;
  const geoEff = headExtra > 0 ? { ...geo, liquidLevel: geo.liquidLevel + headExtra } : geo;
  const one = shellCourses(geoEff, inp, mat, 'one-foot');
  const vdp = vdpCourses(geoEff, inp, mat);
  // Auto: pick the shell method that gives the best value for the selected
  // code edition, product and volume. The variable design point method is used
  // when 5.6.4.1 permits it and it gives a lighter shell than the one-foot
  // method, or when the one-foot method is not allowed above 61 m diameter
  // (5.6.3.1). Otherwise the one-foot method is used. A saved project keeps
  // the method it was made with; only 'auto' is resolved here.
  const auto = inp.shellMethod === 'auto';
  const vdpOK = vdp.vdpInfo.applies51;
  const overOneFoot = geo.D > 61 + 1e-9;
  const vdpChosen = inp.shellMethod === 'vdp' || (auto && vdpOK && (overOneFoot || vdp.shellWeight < one.shellWeight - 1e-9));
  const method = vdpChosen ? 'vdp' : 'one-foot';
  const chosen = method === 'vdp' ? vdp : one;
  const autoSavingKg = r2(one.shellWeight - vdp.shellWeight, 0);
  const autoSavingPct = r2((autoSavingKg / Math.max(one.shellWeight, 1)) * 100, 1);
  const autoWhy = method === 'vdp'
    ? (overOneFoot && !(vdpOK && autoSavingKg > 0)
      ? `Auto: variable design point method (§5.6.4). The one-foot method is not permitted above 61 m diameter (5.6.3.1).`
      : `Auto: variable design point method (§5.6.4). It is permitted for this tank (L/H ${vdp.vdpInfo.LH} <= ${vdp.vdpInfo.limit}) and saves ${autoSavingKg} kg of shell steel (${autoSavingPct}% of the shell).`)
    : !vdpOK
      ? `Auto: one-foot method (§5.6.3.2). The variable design point method is not permitted here because L/H ${vdp.vdpInfo.LH} is above the 5.6.4.1 limit of ${vdp.vdpInfo.limit}.`
      : `Auto: one-foot method (§5.6.3.2). The variable design point method is permitted but gives the same plate thicknesses for this product and volume.`;
  const plateLength = Number(inp.plateLength) || 6000;
  const courses = chosen.courses.map((c, i) => {
    const o = one.courses[i];
    const v = vdp.courses[i];
    return {
      ...c,
      tOneFoot: o.t,
      tVdp: v.t,
      weightOneFoot: o.weight,
      weightVdp: v.weight,
      provenOneFoot: o.tReq,
      provenVdp: v.tReq,
      // Which method asks for the thicker plate in this course.
      governs: o.t > v.t ? 'one-foot' : v.t > o.t ? 'variable point' : 'equal',
      savingKg: r2(o.weight - v.weight, 0),
      designPointOneFoot: o.designPoint,
      vdp: v.vdp || null,
    };
  });
  const manualCourses = courses.filter((c) => c.manual);
  const savingKg = r2(one.shellWeight - vdp.shellWeight, 0);
  const release = shellRelease(courses);
  if (mat.group === 'S' && Number(inp.designMetalTemp) > 260 + 1e-9) {
    release.held = true;
    release.reasons.unshift(`Stainless design metal temperature ${inp.designMetalTemp} °C is above the 260 °C limit of Annex S, so Table S.2a does not apply.`);
  } else if (mat.group !== 'S' && Number(inp.designMetalTemp) > 260 + 1e-9) {
    release.held = true;
    release.reasons.unshift(`Carbon steel design metal temperature ${inp.designMetalTemp} °C is above the 260 °C limit of Annex M, so Table M.1a does not apply.`);
  }
  return {
    courses, shellWeight: chosen.shellWeight, maxT: chosen.maxT,
    shellArea: r2(Math.PI * geo.D * geo.H, 1), plateLength,
    method, methodLabel: method === 'vdp' ? 'Variable design point' : 'One-foot',
    auto: auto ? { active: true, chose: method, permitted: vdpOK, savingKg: autoSavingKg, savingPct: autoSavingPct, why: autoWhy } : null,
    oneFoot: { shellWeight: one.shellWeight, maxT: one.maxT, thickness: one.courses.map((c) => c.t) },
    vdp: { shellWeight: vdp.shellWeight, maxT: vdp.maxT, thickness: vdp.courses.map((c) => c.t), info: vdp.vdpInfo, iterations: vdp.courses.map((c) => (c.vdp ? c.vdp.iterations : 1)), xs: vdp.courses.map((c) => (c.vdp ? c.vdp.x : 300)) },
    savingKg,
    savingPct: r2((savingKg / Math.max(one.shellWeight, 1)) * 100, 1),
    thinnerCourses: courses.filter((c) => c.tVdp < c.tOneFoot).length,
    courseOverride: !!geo.courseOverride,
    manualCourses: manualCourses.length,
    manualOK: manualCourses.every((c) => c.manualOK),
    release,
    heightTotal: r2(courses.reduce((a, c) => a + c.height, 0), 3),
  };
}

// Wind girder design, API 650 14th edition 5.9.5.3 (top) and 5.9.6.1/5.9.6.6
// (intermediate). The wind pressure follows the code: Pwv = 1.48 (V/190)^2 kPa
// and Pwd = Pwv + 0.24 kPa. The required section modulus of a ring is
//   Z = 6 H D^2 / (0.5 Fy) x (Pwd / 1.72)   [cm3]
// with H the shell height H2 for the top ring, or h1 = the height from the
// intermediate ring to the top angle / top ring for an intermediate ring
// (5.9.6.6). Fy is the lesser of the shell yield at the design metal temperature
// and 210 MPa.
// The maximum unstiffened height, 5.9.6.1, keeps the 14th edition wind term:
//   H1 = 9.47 t (t/D)^1.5 (1.72 / Pwd)   [m]
// and each course is transformed by (t_uniform / t_actual)^2.5 (5.9.6.2) to find
// how many intermediate rings the shell needs. The thickness is nominal less the
// corrosion allowance, which is the "check buckling in corroded condition"
// option of the Data Sheet (5.9.6.1 Note 1). That is more conservative than the
// default nominal check.
export function buildWindGirder(geo, inp, mat, shell, tt) {
  const V = Number(inp.windSpeed) || 150;
  const Pwv = 1.48 * (V / 190) ** 2;          // kPa, 5.2.1 k) / 5.9.1
  const Pwd = Pwv + 0.24;                     // kPa, incl. inward drag
  // At operating temperature the yield falls: Annex M gives the factor for a
  // carbon steel above 93 °C. The ring is structural steel of at least the
  // shell grade, so the shell yield is the lesser of the two.
  const fyTemp = Number(mat.Fy) * (mat.annexM ? mat.annexM.factor : 1);
  const Fy = Math.min(fyTemp || 210, 210);
  const ca = Number(inp.ca) || 0;
  const D = geo.D;
  const Dcap = Math.min(D, 61);                // 5.9.5.3 cap for the top ring
  const openTop = !tt.fixed;

  const zFor = (H, dia) => (6 * H * dia * dia) / (0.5 * Fy) * (Pwd / 1.72);
  const zTop = openTop ? zFor(geo.H, Dcap) : 0;
  const tTop = shell.courses[shell.courses.length - 1].t;
  const topPick = openTop ? pickGirder(zTop, inp.girderTop, { tShell: tTop, D, mode: 'top' }) : null;

  // Thinnest course, nominal less corrosion allowance, as the code allows.
  const tThin = Math.max(0.5, Math.min(...shell.courses.map((c) => c.t)) - ca);
  const H1 = 9.47 * tThin * (tThin / D) ** 1.5 * (1.72 / Pwd);

  // Transformed shell, measured from the top course down.
  const fromTop = [...shell.courses].reverse().map((c) => {
    const tc = Math.max(0.5, c.t - ca);
    const transposed = c.height * (tThin / tc) ** 2.5;
    return { no: c.no, height: c.height, t: c.t, tc, transposed };
  });
  const Htr = fromTop.reduce((a, c) => a + c.transposed, 0);
  let nInt = openTop && Htr > H1 + 1e-6 ? Math.max(0, Math.ceil(Htr / H1) - 1) : 0;

  // Each ring sits at an equal share of the transformed height, transposed back
  // to the actual shell. The height to the top wind girder, h1, sets its
  // section modulus (5.9.6.6), and 5.9.6.5 keeps it 150 mm clear of a joint.
  // If the 150 mm move would push a gap above H1, another ring is added and the
  // rings are placed again; the check fails only when more rings cannot meet H1.
  const joints = shell.courses.map((c) => c.elevTop).filter((e) => e < geo.H - 1e-9);
  const fromTopT = [...shell.courses].reverse().map((c) => ({
    elevTop: c.elevTop, elevBottom: c.elevBottom, height: c.height, t: c.t,
    transposed: c.height * (tThin / Math.max(0.5, c.t - ca)) ** 2.5,
  }));
  const transFromTop = (elev) => {
    let acc = 0;
    for (const c of fromTopT) {
      if (elev >= c.elevBottom - 1e-9) return acc + ((c.elevTop - elev) / c.height) * c.transposed;
      acc += c.transposed;
    }
    return Htr;
  };
  const placeRings = (count) => {
    const list = [];
    for (let k = 1; k <= count; k++) {
      const target = (Htr * k) / (count + 1);
      let accT = 0;
      let accH = 0;
      let ringElev = geo.H;
      let tAtRing = tThin + ca;
      for (const c of fromTop) {
        if (accT + c.transposed >= target - 1e-9) {
          const into = (target - accT) / Math.max(c.transposed, 1e-9);
          ringElev = geo.H - accH - into * c.height;
          tAtRing = c.t;
          break;
        }
        accT += c.transposed;
        accH += c.height;
      }
      // 5.9.6.5: an intermediate ring shall not sit within 150 mm of a horizontal
      // shell joint. When the preliminary position is close to a joint, the code
      // puts the ring 150 mm below it.
      const near = joints.find((j) => Math.abs(j - ringElev) < 0.15);
      const jointMoved = near !== undefined;
      if (near !== undefined) ringElev = near - 0.15;
      ringElev = Math.min(geo.H - 0.3, Math.max(0.3, ringElev));
      list.push({ no: k, ringElev, tAtRing, jointMoved });
    }
    return list;
  };
  let rings = [];
  let ringsAdded = 0;
  let spacingOK = false;
  let maxGap = Htr;
  const nBase = nInt;
  for (let n = nBase; n <= nBase + 40; n++) {
    const placed = placeRings(n);
    const trans = placed.map((p) => transFromTop(p.ringElev));
    const gaps = [];
    for (let i = 0; i < trans.length; i++) gaps.push(i === 0 ? trans[0] : trans[i] - trans[i - 1]);
    gaps.push(Htr - (trans.length ? trans[trans.length - 1] : 0));
    maxGap = Math.max(...gaps);
    spacingOK = maxGap <= H1 + 1e-6;
    if (spacingOK || n >= nBase + 40) {
      ringsAdded = n - nBase;
      rings = placed.map((p, idx) => {
        const elevFromTop = Math.max(0.3, geo.H - p.ringElev);
        const jointGap = Math.min(...joints.map((j) => Math.abs(j - p.ringElev)), Infinity);
        const zReq = zFor(elevFromTop, D);
        // The shell band in the composite section is the nominal thickness at
        // the ring (5.9.6.6.2). The corrosion allowance belongs to the H1
        // stability check, not to the section properties.
        const pick = pickGirder(zReq, inp.girderInt, { tShell: Math.max(0.5, p.tAtRing), D, mode: 'intermediate' });
        return {
          no: idx + 1, elevation: r2(p.ringElev, 2), fromTop: r2(elevFromTop, 2), h1: r2(elevFromTop, 2),
          spacing: r2(trans[idx] - (idx === 0 ? 0 : trans[idx - 1]), 2), gapAbove: r2(gaps[idx], 2), gapBelow: r2(gaps[idx + 1], 2),
          transFromTop: r2(trans[idx], 2), jointGap: r2(jointGap * 1000, 0), jointMoved: p.jointMoved,
          jointOK: !Number.isFinite(jointGap) || jointGap >= 0.15 - 1e-9,
          tShell: p.tAtRing, required: r2(zReq, 1), section: pick.section, provided: pick.provided,
          band: pick.band, bandBasis: pick.bandBasis,
          minSize: pick.minSize, supportRequired: pick.supportRequired, ruleNote: pick.ruleNote,
          pass: pick.pass, forced: pick.forced, weight: r2(pick.section.kgPerM * Math.PI * D, 0),
        };
      });
      break;
    }
  }
  nInt = rings.length;

  const topWeight = openTop ? r2(topPick.section.kgPerM * Math.PI * D, 0) : 0;
  const intWeight = r2(rings.reduce((a, r) => a + r.weight, 0), 0);
  return {
    openTop, V, Pwv: r2(Pwv, 3), Pwd: r2(Pwd, 3), Fy, D, Dcap, ca,
    top: openTop ? {
      required: r2(zTop, 1), section: topPick.section, provided: topPick.provided, pass: topPick.pass,
      forced: topPick.forced, weight: topWeight, tShell: tTop,
      band: topPick.band, bandBasis: topPick.bandBasis,
      minSize: topPick.minSize, supportRequired: topPick.supportRequired, ruleNote: topPick.ruleNote,
      cover: r2(geo.H, 2), kgPerM: topPick.section.kgPerM, elevation: r2(geo.H, 2),
    } : null,
    spacing: {
      tThin: r2(tThin, 2), H1: r2(H1, 2), Htr: r2(Htr, 2), needed: nInt > 0 || Htr > H1 + 1e-6,
      maxGap: r2(maxGap, 2), spacingOK, ringsBase: nBase, ringsAdded,
      courses: fromTop.map((c) => ({ ...c, transposed: r2(c.transposed, 3) })),
    },
    intermediate: { n: nInt, rings, weight: intWeight, added: ringsAdded, base: nBase },
    weight: r2(topWeight + intWeight, 0),
    total: { required: r2((zTop || 0) + rings.reduce((a, r) => a + r.required, 0), 1), provided: r2(((topPick ? topPick.provided : 0) + rings.reduce((a, r) => a + r.provided, 0)), 1) },
    pass: (topPick ? topPick.pass : true) && spacingOK && rings.every((r) => r.pass && r.jointOK),
    catalogue: GIRDER_SECTIONS,
    basis: [
      `Design wind speed ${V} km/h (3-second gust), API 650 5.2.1 k).`,
      `Pwv = 1.48 x (${V}/190)^2 = ${r2(Pwv, 3)} kPa; Pwd = Pwv + 0.24 = ${r2(Pwd, 3)} kPa (includes inward drag).`,
      `Z = 6 H D^2 / (0.5 Fy) x (Pwd / 1.72), H = H2 for the top ring and h1 to the top for an intermediate ring, Fy = min(${r2(fyTemp, 0)}, 210) = ${Fy} MPa, D capped at 61 m for the top ring.`,
      `H1 = 9.47 t (t/D)^1.5 (1.72/Pwd) with t = ${r2(tThin, 2)} mm (thinnest course less CA, the corroded-condition option of 5.9.6.1 Note 1) gives ${r2(H1, 2)} m; transformed shell height ${r2(Htr, 2)} m.`,
      'Intermediate rings sit at equal shares of the transformed height. Each ring is designed for h1, the height from that ring to the top wind girder (5.9.6.6).',
      'Section modulus is a composite section: the ring plus the shell band that acts with it. The band is the larger of 16t and 13.4 sqrt(D t) each side for an intermediate ring (5.9.6.6.2), and on the lower side only for a ring at the top edge (5.9.5.5). Band and ring are combined about the common centroid and divided by the distance to the extreme fibre.',
      'Each intermediate ring keeps at least 150 mm clear of a horizontal shell joint (5.9.6.5). If that move would make a transformed gap larger than H1, another ring is added; the check fails only when more rings cannot meet H1.',
      'Every selected ring and angle meets the 5.9.3.1 minimum angle 65 × 65 × 6 mm and the 6 mm minimum plate thickness. Where the horizontal leg or web exceeds 16 times its thickness, 5.9.4 requires supports; the ring note says which rings need them.',
    ],
  };
}

// Annular bottom-plate thickness, API 650 14th edition (2025) Table 5.1a (SI),
// page 5-16. Rows: plate thickness of the first shell course (mm). Columns:
// maximum stress in the first shell course (MPa). Values are nominal mm.
// Checked against the 14th edition: rows <= 19 / <= 25 / <= 32 / <= 40 / <= 45,
// columns <= 190 / <= 210 / <= 220 / <= 250.
const ANNULAR_TABLE_SI = [
  [19, [6, 6, 7, 9]],
  [25, [6, 7, 10, 11]],
  [32, [6, 9, 12, 14]],
  [40, [8, 11, 14, 17]],
  [45, [9, 13, 16, 19]],
];
const ANNULAR_TABLE_STRESS = [190, 210, 220, 250];
const ANNULAR_TABLE_MAX_T = 45;
export function annularTableThickness(tFirst, stress) {
  const row = ANNULAR_TABLE_SI.find((r) => tFirst <= r[0] + 1e-9) || ANNULAR_TABLE_SI[ANNULAR_TABLE_SI.length - 1];
  const col = ANNULAR_TABLE_STRESS.findIndex((s) => stress <= s + 1e-9);
  return row[1][col < 0 ? row[1].length - 1 : col];
}

// API 650 5.5.1 is a material-group test with a stress carve-out: a bottom
// shell course in Group IV, IVA, V or VI needs butt-welded annular plates,
// unless the first-course product stress is <= 160 MPa or the hydrostatic test
// stress is <= 171 MPa.
export const ANNULAR_GROUPS = ['IV', 'IVA', 'V', 'VI'];
export const ANNULAR_PRODUCT_MAX = 160; // MPa
export const ANNULAR_TEST_MAX = 171;    // MPa

// Annular plate sizing: trigger, thickness (Table 5.1a) and width (5.5.2).
// Returns the suggestion used by buildBottom and recommendAnnular.
export function annularSuggestion(geo, inp, mat, shell) {
  const ca = Number(inp.ca) || 0;
  const first = shell.courses[0] || null;
  const tFirst = first ? first.t : 0;
  const Gproduct = Number(inp.G) || 1;
  const hdFirst = first ? first.hd : 0;
  // Table 5.1a note b: the product stress acts on the corroded thickness and the
  // hydrostatic test stress on the nominal thickness (5.6.2.1 / 5.6.2.2), MPa.
  const tCorroded = Math.max(tFirst - ca, 0.1);
  const tNominal = Math.max(tFirst, 0.1);
  const productStress = (4.9 * geo.D * hdFirst * Gproduct) / tCorroded;
  const testStress = (4.9 * geo.D * hdFirst) / tNominal;
  const group = String((mat && mat.group) || '').toUpperCase();
  const highGroup = ANNULAR_GROUPS.includes(group);
  const stainless = group === 'S';
  // 5.5.1: carbon Groups IV, IVA, V, VI need an annular plate unless either stress
  // stays under the carve-out. S.3.1.3 applies its own 160 / 172 MPa test to
  // stainless steel tanks and has no carve-out.
  const requiredByCode = highGroup
    ? productStress > ANNULAR_PRODUCT_MAX && testStress > ANNULAR_TEST_MAX
    : stainless
      ? productStress > ANNULAR_PRODUCT_MAX || testStress > 172
      : false;
  // 5.5.3: take the greater of the product case (plus CA) and the test case.
  const tbProdTable = annularTableThickness(tCorroded, productStress);
  const tbTestTable = annularTableThickness(tNominal, testStress);
  const tbProd = tbProdTable + ca;
  const tb = nextThickness(Math.max(tbProd, tbTestTable, 6 + ca));
  // 5.5.3: Table 5.1a covers H x G up to 23 m, a first course up to 45 mm and a
  // stress up to 250 MPa. Outside that range an elastic analysis is required.
  const hgLimit = geo.liquidLevel * Gproduct;
  const maxStress = Math.max(productStress, testStress);
  const outside = [];
  if (hgLimit > 23 + 1e-9) outside.push(`H × G ${r2(hgLimit, 2)} m is above 23 m`);
  if (tNominal > ANNULAR_TABLE_MAX_T + 1e-9) outside.push(`the first course is ${r2(tNominal, 1)} mm, above 45 mm`);
  if (maxStress > 250 + 1e-9) outside.push(`the stress is ${r2(maxStress, 0)} MPa, above 250 MPa`);
  const tableApplies = outside.length === 0;
  const tableNote = tableApplies
    ? `H × G ${r2(hgLimit, 2)} m, first course ${r2(tNominal, 1)} mm and ${r2(maxStress, 0)} MPa are inside the table, so Table 5.1a applies.`
    : `${outside.join('; ')}: Table 5.1a does not apply, so an elastic analysis is required.`;
  // 5.5.2 width formula, floor 600 mm, G taken as not greater than 1.0.
  const Gw = Math.min(Gproduct, 1.0);
  const Hl = geo.liquidLevel;
  const Fy = Number(mat.Fy) || 205;
  const Lcalc = 2 * tb * Math.sqrt(Fy / (2 * 0.00981 * Gw * Math.max(Hl, 0.1)));
  const wAnn = Math.max(600, Math.ceil(Lcalc));
  const stressText = `product stress ${productStress.toFixed(0)} MPa, hydrostatic test stress ${testStress.toFixed(0)} MPa`;
  const triggerReason = highGroup
    ? requiredByCode
      ? `Bottom course is material Group ${group}: first-course ${stressText}, both above the 160 / 171 MPa limits, so 5.5.1 requires butt-welded annular plates.`
      : `Bottom course is material Group ${group}, but the ${productStress <= ANNULAR_PRODUCT_MAX ? `product stress ${productStress.toFixed(0)} MPa is <= 160 MPa` : `hydrostatic test stress ${testStress.toFixed(0)} MPa is <= 171 MPa`}, so 5.5.1 allows lap-welded bottom plates instead of an annular ring.`
    : stainless
      ? `Bottom course is stainless steel (Group S): ${stressText}. S.3.1.3 ${requiredByCode ? 'requires butt-welded annular plates above 160 MPa product or 172 MPa test stress' : 'is not triggered, since both stresses are within its 160 / 172 MPa limits'}.`
      : `Bottom course is material Group ${group || 'not set'}. 5.5.1 applies its annular plate rule only to Groups IV, IVA, V and VI, and S.3.1.3 covers stainless steel, so no annular plate is required by the code for this group. First-course ${stressText}.`;
  return {
    wAnn, tAnn: tb, requiredByCode, triggerReason,
    group, highGroup, stainless,
    productMax: ANNULAR_PRODUCT_MAX, testMax: stainless ? 172 : ANNULAR_TEST_MAX,
    productStress: r2(productStress, 1), testStress: r2(testStress, 1),
    thicknessCases: {
      productRow: r2(tCorroded, 1), testRow: r2(tNominal, 1),
      productTable: tbProdTable, testTable: tbTestTable,
      productWithCA: r2(tbProd, 1), test: r2(tbTestTable, 1), floor: r2(6 + ca, 1),
      governing: tbProd >= tbTestTable && tbProd >= 6 + ca ? 'product + CA' : tbTestTable >= 6 + ca ? 'hydrostatic test' : '6 mm + CA floor',
    },
    tableApplies, tableNote, hgLimit: r2(hgLimit, 2),
    widthCalc: { L: r2(Lcalc, 1), floor: 600, governing: Lcalc > 600 ? 'formula' : '600 mm floor', Fy, G: Gw, H: r2(Hl, 3), tb },
  };
}

// Whether the tank needs a full annular ring or can use sketch plates at the
// shell-to-bottom junction. Small-diameter, thin-shell tanks are routinely built
// without a ring; the ring is what the code practice expects once the bottom
// course, diameter or hydrostatic corner load grows.
export function recommendAnnular(geo, inp, shell, mat, code) {
  const ca = Number(inp.ca) || 0;
  const tFirst = shell.courses[0] ? shell.courses[0].t : 0;
  const tNet = r2(Math.max(tFirst - ca, 0), 1);
  const G = Number(inp.G) || 1;
  const hd = geo.H / Math.max(geo.D, 0.1);
  const sug = code || annularSuggestion(geo, inp, mat || { Fy: 205 }, shell);
  const reasons = [];
  if (sug.requiredByCode) reasons.push(sug.triggerReason);
  if (tNet > 6) reasons.push(`Bottom course is ${tFirst} mm (${tNet} mm net of CA) - above the 6 mm shell thickness at which API 650 5.5 practice calls for an annular ring.`);
  if (geo.D >= 10) reasons.push(`Diameter ${geo.D} m: the ring stiffens the shell-to-bottom junction and gives a level seat for the bottom course.`);
  if (G > 1.05) reasons.push(`Product specific gravity ${G} raises the hydrostatic load at the corner weld above the water case.`);
  if (hd > 1.2) reasons.push(`H/D ${r2(hd, 2)} is slender, so the bottom course carries the highest hoop stress.`);
  const recommended = sug.requiredByCode || reasons.length > 0;
  return {
    recommended,
    title: recommended ? 'Annular ring recommended' : 'Sketch plates sufficient - no annular ring',
    reasons: recommended ? (reasons.length ? reasons : [sug.triggerReason]) : [
      `Small diameter (${geo.D} m) with a ${tNet} mm net bottom course and G = ${G}: a flat bottom with sketch plates at the shell junction is normal practice.`,
      'The shell lands on the bottom plate and the corner weld is reinforced with sketch plates; add a ring only where the foundation or the client specification requires it.',
    ],
    basis: 'API 650 14th edition (2025) 5.5.1 (trigger), 5.5.3 (thickness, Table 5.1a) and 5.5.2 (width), with S.3.1.3 for stainless steel tanks. Confirm against the governing code edition and the project specification.',
    wAnn: sug.wAnn,
    tAnn: sug.tAnn,
    code: sug,
  };
}

export function buildBottom(geo, inp, mat, shell) {
  const ca = Number(inp.ca);
  const tBottomAuto = nextThickness(6 + ca);
  const tBottom = inp.tBottomManual && Number(inp.tBottom) > 0 ? Number(inp.tBottom) : tBottomAuto;
  const sug = annularSuggestion(geo, inp, mat, shell);
  const annularRec = recommendAnnular(geo, inp, shell, mat, sug);
  const annularOn = inp.annularPlate !== false;
  const wAnn = annularOn ? sug.wAnn : 0;
  const tAnnAuto = sug.tAnn;
  const tAnn = annularOn ? (inp.tAnnManual && Number(inp.tAnn) > 0 ? Number(inp.tAnn) : tAnnAuto) : 0;
  const rIn = geo.D / 2 - wAnn / 1000;
  const rOut = geo.D / 2 + 0.05;                    // 50 mm projection outside shell
  const innerArea = Math.PI * Math.max(rIn, 0.1) ** 2;
  const annArea = annularOn ? Math.PI * (rOut ** 2 - Math.max(rIn, 0.1) ** 2) : 0;
  const weightBottom = innerArea * tBottom * STEEL_DENSITY * 1.08;
  const weightAnn = annularOn ? annArea * tAnn * STEEL_DENSITY * 1.10 : 0;
  const slope = 1 / (Number(inp.bottomSlope) > 0 ? Number(inp.bottomSlope) : 120);
  const bottomCalc = {
    clause: 'API 650 5.4.1',
    minThickness: r2(6 + ca, 1),
    projection: 50,
    slope: `1:${Number(inp.bottomSlope) > 0 ? Number(inp.bottomSlope) : 120}`,
    tBottom, tBottomAuto,
  };
  const annularCalc = {
    trigger: {
      requiredByCode: sug.requiredByCode,
      group: sug.group,
      highGroup: sug.highGroup,
      stainless: sug.stainless,
      productMax: sug.productMax,
      testMax: sug.testMax,
      productStress: sug.productStress,
      testStress: sug.testStress,
      reason: sug.triggerReason,
      clause: sug.stainless ? 'API 650 S.3.1.3 (stainless steel)' : 'API 650 5.5.1 (Table 4.4b material group)',
    },
    thickness: {
      productStress: sug.productStress,
      testStress: sug.testStress,
      cases: sug.thicknessCases,
      tableApplies: sug.tableApplies,
      tableNote: sug.tableNote,
      clause: 'API 650 5.5.3 (Table 5.1a SI, 14th edition)',
    },
    width: { ...sug.widthCalc, clause: 'API 650 5.5.2' },
  };
  return {
    tBottom, tBottomAuto, tBottomManual: !!(inp.tBottomManual && Number(inp.tBottom) > 0),
    tBottomMinOK: tBottom >= 6 + ca - 1e-9,
    tAnn, tAnnAuto, tAnnManual: !!(annularOn && inp.tAnnManual && Number(inp.tAnn) > 0),
    tAnnMinOK: !annularOn || tAnn >= tAnnAuto - 1e-9,
    annular: annularOn, annularRec, wAnn,
    annArea: r2(annArea, 1), innerArea: r2(innerArea, 1),
    weight: r2(weightBottom + weightAnn, 0), weightBottom: r2(weightBottom, 0), weightAnn: r2(weightAnn, 0),
    slope, slopePct: r2(slope * 100, 2),
    centerRise: r2((geo.D / 2) * slope, 3),
    annularSegments: annularOn
      ? Math.max(6, Math.ceil((Math.PI * (geo.D + wAnn / 1000)) / (Number(inp.plateLength) || 6000)))
      : 0,
    sketchPlates: annularOn ? 8 : Math.max(6, Math.ceil((Math.PI * geo.D) / 1.8)),
    calc: { bottom: bottomCalc, annular: annularCalc },
    annularCode: sug,
  };
}

export function buildRoof(tt, geo, inp, mat, shell) {
  const ca = Number(inp.ca);
  const D = geo.D;
  const shape = tt.roofShape;
  let roof = {};

  if (shape === 'efr' || shape === 'efr-dd') {
    const doubleDeck = shape === 'efr-dd';
    const rimGap = 0.2;
    const deckDia = r2(D - 2 * rimGap, 2);
    const deckArea = (Math.PI * deckDia * deckDia) / 4;
    // Double deck: two full decks on a deep rim with sealed compartments (API 650 App. C).
    const kgPerM2 = doubleDeck ? 112 : 64;
    const deckTAuto = 5;
    const roofManual = !!(inp.tRoofManual && Number(inp.tRoof) > 0);
    const deckT = roofManual ? Number(inp.tRoof) : deckTAuto;
    const lowerDeckT = doubleDeck ? deckT : 0;
    const pontoonT = 6;
    const rimDepth = doubleDeck ? 1.2 : 0.6;
    const bulkheads = doubleDeck ? Math.max(16, Math.ceil((Math.PI * deckDia) / 3.6)) : 0;
    const compartments = bulkheads;   // one sealed bay between each pair of bulkheads
    // Keep the structure weight of the base roof model, so a deck thickness
    // override moves only the deck plate weight.
    const basePlateWeight = deckArea * (deckTAuto + (doubleDeck ? deckTAuto : 0) + (doubleDeck ? 0.6 : 1.0)) * STEEL_DENSITY;
    const structureWeight = deckArea * kgPerM2 - basePlateWeight;
    const plateWeight = deckArea * (deckT + lowerDeckT + (doubleDeck ? 0.6 : 1.0)) * STEEL_DENSITY;
    const weight = plateWeight + structureWeight;
    roof = {
      type: 'external-floating',
      shape: doubleDeck ? 'Floating roof (double deck + pontoon)' : 'Floating roof (single deck + pontoon)',
      doubleDeck, decks: doubleDeck ? 2 : 1,
      deckDia, deckArea: r2(deckArea, 1), deckT, lowerDeckT, pontoonT, rimGap, rimSpace: 0.2,
      tRoofAuto: deckTAuto, roofManual, tRoofMinOK: deckT >= 4.8 - 1e-9,
      rimDepth: r2(rimDepth, 2), bulkheads, compartments,
      plateArea: r2(deckArea * (doubleDeck ? 1.24 : 1.12), 1), plateWeight: r2(plateWeight, 0),
      structureWeight: r2(structureWeight, 0), weight: r2(weight, 0),
      rise: 0, slope: doubleDeck ? 0.9 : 0, slopeRatio: doubleDeck ? 64 : 0,
      drains: doubleDeck ? 4 : 2, drainSize: '4" (100 NB)', vents: 2, legs: 0,
      columns: 0, rafters: 0, supported: false, kgPerM2,
      description: doubleDeck
        ? `Double-deck steel floating roof: ${deckT} mm top deck over ${lowerDeckT} mm bottom deck on a ${Math.round(rimDepth * 1000)} mm deep rim, ${bulkheads} radial bulkheads forming ${compartments} sealed compartments, 200 mm rim space, double rim seal, 4 x 100 NB roof drains with swing joints, 2 automatic bleeder vents, rolling ladder and guide poles.`
        : 'Steel pontoon floating roof, 200 mm rim space, double rim seal, 2 x 100 NB roof drains with swing joints, 2 automatic bleeder vents, rolling ladder and guide poles.',
    };
  } else if (shape === 'ifr' || shape === 'alu') {
    const alu = shape === 'alu';
    const deckDia = r2(D - 2 * 0.25, 2);
    const deckArea = (Math.PI * deckDia * deckDia) / 4;
    const kgPerM2 = alu ? 18 : 42;
    const deckTAuto = alu ? 1.2 : 5;
    const roofManual = !!(inp.tRoofManual && Number(inp.tRoof) > 0);
    const deckT = roofManual ? Number(inp.tRoof) : deckTAuto;
    const weight = deckArea * kgPerM2;
    const basePlateWeight = alu ? 0 : deckArea * deckTAuto * STEEL_DENSITY;
    const plateWeight = alu ? 0 : deckArea * deckT * STEEL_DENSITY;
    const structureWeight = weight - basePlateWeight;
    roof = {
      type: alu ? 'internal-floating-alu' : 'internal-floating-steel',
      shape: alu ? 'Aluminium internal floating roof' : 'Steel internal floating roof',
      deckDia, deckArea: r2(deckArea, 1), deckT, rimGap: 0.25, rimSpace: 0.25,
      tRoofAuto: deckTAuto, roofManual, tRoofMinOK: deckT >= 4.8 - 1e-9,
      plateArea: r2(deckArea * 1.1, 1), plateWeight: alu ? 0 : r2(plateWeight, 0),
      structureWeight: r2(structureWeight, 0),
      weight: r2(alu ? weight : plateWeight + structureWeight, 0), rise: 0, slope: 0, drains: 2, drainSize: '3" (80 NB)',
      vents: 2, legs: Math.max(6, Math.ceil(deckArea / 12)), columns: 0, rafters: 0,
      supported: false, kgPerM2,
      description: alu
        ? 'Aluminium full-contact / pontoon internal floating roof with 250 mm rim space, primary and secondary seals, adjustable legs, vacuum vents and 2 x 80 NB drains.'
        : 'Steel single-deck internal floating roof with 250 mm rim space, primary and secondary seals, adjustable legs, vacuum vents and 2 x 80 NB drains.',
    };
  } else {
    const slopeRatio = Number(inp.roofSlope) || 16;
    let rise = 0;
    let area = 0;
    let slopeDeg = 0;
    if (shape === 'cone') {
      slopeDeg = Math.atan(1 / slopeRatio) * (180 / Math.PI);
      rise = (D / 2) / slopeRatio;
      area = ((Math.PI * D * D) / 4) / Math.cos(slopeDeg * (Math.PI / 180));
    } else if (shape === 'dome') {
      const R = D * 1.0;                                    // sphere radius = D
      rise = R - Math.sqrt(Math.max(R * R - (D / 2) ** 2, 0.01));
      area = 2 * Math.PI * R * rise;
      slopeDeg = Math.atan((rise) / (D / 2)) * (180 / Math.PI);
    } else {
      slopeDeg = Math.atan(1 / 50) * (180 / Math.PI);
      rise = (D / 2) / 50;
      area = (Math.PI * D * D) / 4;
    }
    const supported = shape === 'flat' || (shape === 'cone' && D > 12);
    // API 650 5.10.2.2: fixed roof plates are 5 mm nominal plus CA (4.8 mm only
    // with purchaser approval under 5.3.5).
    const tRoofAuto = nextThickness(5 + ca);
    const tRoof = inp.tRoofManual && Number(inp.tRoof) > 0 ? Number(inp.tRoof) : tRoofAuto;
    const roofManual = !!(inp.tRoofManual && Number(inp.tRoof) > 0);
    const structKg = shape === 'dome' ? 20 : supported ? 27 : 17;
    const nCol = supported ? (D <= 15 ? 1 : D <= 25 ? 5 : D <= 35 ? 9 : 13) : 0;
    const rafters = supported ? Math.max(8, Math.ceil((Math.PI * D) / 1.5)) : 0;
    const plateWeight = area * tRoof * STEEL_DENSITY * 1.08;
    const structureWeight = area * structKg;
    roof = {
      type: 'fixed', shape: shape === 'cone' ? 'Supported cone roof' : shape === 'dome' ? 'Self-supporting dome roof' : 'Flat roof on framing',
      deckDia: D, deckArea: r2(area, 1), deckT: tRoof, rimGap: 0, rimSpace: 0,
      plateArea: r2(area, 1), plateWeight: r2(plateWeight, 0), structureWeight: r2(structureWeight, 0),
      weight: r2(plateWeight + structureWeight, 0), rise: r2(rise, 3), slope: r2(slopeDeg, 2),
      slopeRatio, supported, columns: nCol, rafters, legs: 0,
      drains: 2, drainSize: '4" (100 NB)', vents: D > 20 ? 3 : 2, kgPerM2: r2(tRoof * STEEL_DENSITY + structKg, 1),
      tRoofAuto, roofManual, tRoofMinOK: tRoof >= 5 + ca - 1e-9,
      topAngle: topAngleFor(D),
      description: `${shape === 'dome' ? 'Spherical dome' : shape === 'cone' ? 'Cone' : 'Flat'} roof with ${supported ? `${nCol} centre column(s), ${rafters} rafters and ring beams` : 'self-supporting plates'}, ${tRoof} mm roof plates, 2 x 100 NB roof drains.`,
    };
  }
  // Design calculation summary, shown on the roof/bottom page.
  const roofCalc = {
    roofPlate: {
      minThickness: roof.type === 'fixed' ? r2(5 + ca, 1) : 4.8,
      ca, tRoof: roof.deckT,
      clause: roof.type === 'fixed'
        ? 'API 650 5.10.2.2 (5 mm nominal + CA)'
        : 'API 650 App. C.3.3.2 (4.8 mm nominal, CA by purchaser agreement)',
      manual: !!roof.roofManual,
    },
    fixedRoof: roof.type === 'fixed' ? {
      shape: roof.shape, supported: roof.supported,
      columns: roof.columns, rafters: roof.rafters,
      rise: roof.rise, slope: roof.slope,
      clause: 'API 650 5.10.4 (supported) / 5.10.5 (self-supporting cone) / 5.10.6 (dome)',
    } : null,
    floatingRoof: roof.type !== 'fixed' ? {
      type: roof.type, deckT: roof.deckT, rimDepth: roof.rimDepth,
      bulkheads: roof.bulkheads, compartments: roof.compartments,
      clause: 'API 650 App. C (floating roofs)',
    } : null,
  };
  roof.calc = roofCalc;
  return roof;
}

function siteFactor(arr, val) {
  const br = [0.25, 0.5, 0.75, 1.0, 1.25];
  if (val <= br[0]) return arr[0];
  for (let i = 0; i < br.length - 1; i++) {
    if (val <= br[i + 1]) {
      const t = (val - br[i]) / (br[i + 1] - br[i]);
      return arr[i] + t * (arr[i + 1] - arr[i]);
    }
  }
  return arr[arr.length - 1];
}

export function buildLoads(geo, inp, mat, shell, roof, bottom, fluid, girder) {
  const g = 9.81;
  const contentKN = geo.area * geo.liquidLevel * Number(inp.G) * 1.0 * g; // m3 * t/m3 -> t * g = kN
  const shellKN = (shell.shellWeight * g) / 1000;
  const roofKN = (roof.weight * g) / 1000;
  const bottomKN = (bottom.weight * g) / 1000;
  const deadKN = shellKN + roofKN + bottomKN;

  // ---------- wind ----------
  const vKmh = Number(inp.windSpeed) || 150;
  const v = vKmh / 3.6;
  const q = 0.613 * v * v;                              // Pa
  const Cf = 0.7;
  const Fw = (q * Cf * geo.D * geo.H) / 1000;           // kN
  const Mw = Fw * (geo.H / 2) + (q * 0.8 * geo.area) / 1000 * geo.H; // shell + roof uplift moment
  const resistArm = geo.D / 2 * 0.9;
  const Mresist = deadKN * resistArm;
  const windUplift = Math.max(0, Mw / resistArm - deadKN);
  // The girder requirement now comes from the code method, not a rule of thumb.
  // The fields are kept for the pages that read them.
  const girderNeeded = !!(girder && girder.spacing.needed);
  const girderSection = girdersText(girder);

  // ---------- seismic, API 650 Annex E (E.3 to E.6.2) ----------
  const seis = buildSeismic({ geo, inp, mat, shell, roof, bottom });

  return {
    contentKN: r2(contentKN, 0), shellKN: r2(shellKN, 1), roofKN: r2(roofKN, 1), bottomKN: r2(bottomKN, 1),
    deadKN: r2(deadKN, 1),
    wind: {
      vKmh, q: r2(q, 1), Cf, F: r2(Fw, 1), M: r2(Mw, 0), uplift: r2(windUplift, 1),
      girderNeeded, girderSection, stabilityOK: windUplift <= 0,
      girder: girder || null,
    },
    seismic: seis,
    designPressure: r2((Number(inp.G) * 1000 * g * geo.H) / 1000, 1), // kPa at base
  };
}

export function buildAnchor(geo, loads, shell, roof, bottom, inp) {
  const uplift = Math.max(loads.wind.uplift, loads.seismic.uplift);
  const seismicAnchor = !!(loads.seismic && loads.seismic.anchorRequired);
  const n = geo.D <= 15 ? 8 : geo.D <= 30 ? 12 : geo.D <= 45 ? 16 : 20;
  const boltTable = [
    { dia: 'M24', cap: 120, kgPerM: 3.55 },
    { dia: 'M30', cap: 190, kgPerM: 5.55 },
    { dia: 'M36', cap: 275, kgPerM: 7.99 },
    { dia: 'M42', cap: 375, kgPerM: 10.9 },
    { dia: 'M48', cap: 490, kgPerM: 14.2 },
  ];
  const perBolt = uplift / Math.max(n / 2, 1);
  let bolt = boltTable.find((b) => b.cap >= perBolt) || boltTable[boltTable.length - 1];
  const length = geo.D <= 30 ? 0.9 : 1.2;
  // Bolt shank plus the anchor chair, template, two nuts and washer.
  const chairKg = geo.D <= 15 ? 12 : 16;
  const weight = n * (length * bolt.kgPerM + chairKg);
  return {
    required: uplift > 1 || seismicAnchor,
    reason: seismicAnchor || (loads.seismic && loads.seismic.J > 0.785) ? `Annex E E.6.2.1.1: J = ${loads.seismic.J} (${loads.seismic.Jcrit})`
      : uplift > 1 ? 'Wind or seismic uplift exceeds the dead weight' : 'No uplift',
    n, dia: bolt.dia, capacity: bolt.cap, perBolt: r2(perBolt, 1), uplift: r2(uplift, 1),
    length, boltCircle: r2(geo.D - 0.3, 2), weight: r2(weight, 0),
    type: geo.D <= 15 ? 'Anchor chair with 2 nuts + washer' : 'Anchor chair with template, 2 nuts + washer',
  };
}

function girdersText(girder) {
  if (!girder) return 'top wind girder only';
  const top = girder.top ? `${girder.top.section.name} top ring, Z ${girder.top.provided} cm3` : 'no top ring (fixed roof)';
  const int = girder.intermediate.n
    ? `${girder.intermediate.n} intermediate ring(s), ${girder.intermediate.rings[0].section.name}`
    : 'no intermediate ring';
  return `${top}; ${int}`;
}

export function buildChecks(geo, inp, mat, shell, roof, bottom, loads, anchor, fluid, roofSel, girder, openings, floating, extra) {
  const checks = [];
  const add = (item, required, provided, ok, note) => checks.push({ item, required, provided, ok, note });
  if (mat.group === 'S') {
    const tMetal = (inp && inp.designMetalTemp) || mat.designTemp || 40;
    add('Stainless design temperature (Annex S, S.1.2)', 'maximum design metal temperature <= 260 °C',
      `${tMetal} °C (${inp && inp.metalTempBasis ? inp.metalTempBasis : 'engineer input'}), Sd ${mat.Sd} MPa${mat.ambientSd && mat.ambientSd !== mat.Sd ? `, down from ${mat.ambientSd} MPa at 40 °C` : ''}`,
      Number(tMetal) <= 260 + 1e-9,
      'Table S.2a Sd is interpolated between 40, 90, 150, 200 and 260 °C. Annex S stops at 260 °C; above that, a different design basis is needed.');
  } else if (Number(inp && inp.designMetalTemp) > 93) {
    const tM = Number(inp.designMetalTemp);
    const am = mat.annexM;
    const inside = tM <= 260 + 1e-9;
    add('Carbon steel design temperature (Annex M, M.1.1 / M.3.2)', 'Table 5.2a up to 93 °C, Annex M above that to 260 °C',
      am
        ? `${tM} °C, Sd ${mat.Sd} MPa, down from ${mat.ambientSd} MPa at 93 °C (factor ${am.factor}, ${am.band} yield band)`
        : `${tM} °C, Sd ${mat.Sd} MPa`,
      inside && !!am,
      am
        ? `Annex M M.3.2: Sd = min(2/3 x Fy x f, Table 5.2a Sd) = min(${am.yieldBased}, ${am.tableSd}) MPa, with Fy ${mat.Fy} MPa and f from Table M.1a (${am.factor}). The hydrostatic test stress St stays at the Table 5.2a value. ${inside ? 'Inside the Annex M temperature limit of 260 °C.' : 'Above 260 °C Annex M does not apply, so the package is held.'}`
        : 'Above 93 °C Annex M M.3.2 applies. No Annex M stress was resolved for this material, so the shell uses the ambient Table 5.2a value and is held.');
  }
  add('Shell release for construction', 'all courses meet 5.6.1.1 and the plate stock limit',
    shell.release.held ? `NOT FOR CONSTRUCTION: ${shell.release.reasons[0]}` : 'released',
    !shell.release.held,
    'A manual plate below the required thickness, or a course above the 60 mm plate stock cap, holds every output as not for construction.');
  add('Sizing basis', `${inp.volume} m3 working volume`, `${r2(geo.working, 0)} m3 working / ${r2(geo.capacity, 0)} m3 gross`,
    geo.working >= inp.volume * 0.985, 'Working capacity measured at HHLL with freeboard deducted.');
  add('Height / diameter ratio', '0.25 - 0.75 typical', `${geo.ratioActual}`, geo.ratioActual >= 0.25 && geo.ratioActual <= 0.9,
    'Slender tanks need wind girders; broad tanks need more foundation area.');
  const minT = minShellThickness(geo.D);
  // Which shell method was used, and why the plate thicknesses came out as they did.
  const thin = shell.courses.filter((c) => c.governs === 'variable point').length;
  // 5.6.3.1: the one-foot method shall not be used above 61 m diameter.
  const overOneFoot = shell.method === 'one-foot' && geo.D > 61 + 1e-9;
  add('Shell design method', overOneFoot ? 'one-foot method only up to 61 m diameter (5.6.3.1)' : 'one method for the whole shell',
    `${shell.methodLabel} method${shell.method === 'vdp' ? ` (${thin} of ${shell.courses.length} courses thinner than the one-foot result, ${(shell.savingKg / 1000).toFixed(1)} t saved)` : ''}${overOneFoot ? `; D ${geo.D} m is above the 61 m one-foot limit` : ''}`,
    shell.courses.every((c) => c.manual || c.t >= Math.max(c.tReq, c.tMin, c.tTest) - 1e-6) && !overOneFoot, `${shell.auto ? `${shell.auto.why} ` : ''}${shell.method === 'vdp'
      ? 'Variable design point: the design point is the greater of the course mid-height and 0.3 m above the bottom. The one-foot thickness is shown beside it for comparison, and the Table 5.6a minimum and the test check still apply to every course.'
      : `One-foot method: the design point is 0.3 m above the bottom of each course. The variable design point thickness is shown beside it for comparison.${overOneFoot ? ' 5.6.3.1 does not allow the one-foot method above 61 m diameter; choose the variable design point method.' : ''}`}`);
  add('Shell minimum thickness (Table 5.6a)', `${minT} mm + CA ${inp.ca} mm`, `governing ${shell.maxT} mm`,
    shell.courses.every((c) => c.t >= minT + Number(inp.ca)), 'Table 5.6a is a nominal minimum. This build adds the corrosion allowance to it, which is stricter than the code.');
  add('Hydrostatic test thickness (5.6.1.1)', 't_prov >= t_test', shell.courses.every((c) => c.hydroTestOK) ? 'all courses OK' : 'increase plate thickness',
    shell.courses.every((c) => c.hydroTestOK), 'API 650 5.6.1.1: the required shell thickness is the greater of design + CA and the hydrostatic test thickness. The test thickness is on the nominal plate, with G = 1.0.');
  if (openings) {
    const gov = openings.governing;
    add('Opening reinforcement (5.7.2)',
      `A1 + A2 + A3 >= d x t at every shell opening (${openings.checked} checked, ${openings.exempt} exempt at NPS 2)`,
      openings.pass
        ? `all pass, ${openings.pads} pad(s)${gov ? `; largest A required ${gov.AReq} mm2 at ${gov.code} ${gov.nps}"` : ''}`
        : `${openings.failing} opening(s) short of area`,
      openings.pass,
      'Area replacement per 5.7.2.1 to 5.7.2.4 on the thickness required at each opening. External loads (Annex P) are not covered by this check.');
    const dt = openings.details;
    const short = [];
    if (dt.neckFail.length) short.push(`${dt.neckFail.length} neck(s) below the Table 5.6a / 5.4a minimum`);
    if (dt.weldFail.length) short.push(`${dt.weldFail.length} pad weld(s) short of strength`);
    if (dt.seamFail.length) short.push(`${dt.seamFail.length} opening(s) too close to a shell seam`);
    add('Opening details (5.7.6.4, 5.7.2.6, 5.7.3)',
      'neck wall >= Table 5.6a / 5.4a, pad weld carries the pad force, weld spacing to the shell seams of 5.7.3',
      dt.pass ? `all ${openings.rows.length} openings pass` : short.join('; '),
      dt.pass,
      'Neck minimum from Table 5.6a column 3 (pipe nozzles) and Table 5.4a (600 mm and 900 mm manholes). Pad weld at 0.60 Sd on the throat, leg = thinner plate joined, only the pad arc outside the hole tangents counted (5.7.2.6 to 5.7.2.8). Seam spacing: 8W or 250 mm for a shell over 13 mm as welded, 150 mm to a vertical seam and 75 mm or 2.5t to a horizontal seam for 13 mm or less. Horizontal seams are checked directly; for vertical seams the plate length must leave room for a compliant layout.');
    // One check row per shell opening type, for the nozzle schedule and the Checks tab.
    for (const o of openings.rows) {
      const avail = o.AGiven + o.A3;
      const seamTxt = o.seam ? `seam clear ${o.seam.horiz} mm vs ${o.seam.reqHoriz} mm required${o.seam.vertFits ? '' : ', no vertical seam room'}` : 'seam spacing not calculated';
      add(`Nozzle ${o.code} opening reinforcement (5.7.2.1 / 5.7.3)`,
        o.exempt ? 'NPS 2 or smaller: no reinforcement required (5.7.2.1); seam clearance 5.7.3' : `A required ${o.AReq} mm2 or more, and 5.7.3 seam clearance`,
        `A available ${avail} mm2 (A1 ${o.A1} + A2 ${o.A2} + A3 ${o.A3}); ${seamTxt}; ${o.exempt ? 'NPS 2 exempt' : o.wPad > 0 ? `pad ${o.wPad} x ${o.padT} mm` : 'no pad needed'}${o.neckOK && o.weldOK ? '' : '; neck or pad weld short'}`,
        o.pass && o.seam && o.seam.ok && o.neckOK && o.weldOK,
        `API 650 5.7.2.1 area replacement with t = ${o.tReq} mm at course ${o.course}; 5.7.3.1 / 5.7.3.2 weld spacing; 5.7.6.4 neck minimum ${o.tNeckMin} mm; 5.7.2.6 pad weld ${o.weldCap} / ${o.weldReq} kN. ${o.note}${o.placement && o.placement !== 'as designed' ? ` ${o.placement}.` : ''}`);
    }
  }
  if (bottom.annular) {
    add('Annular plate', `trigger ${bottom.calc.annular.trigger.requiredByCode ? (bottom.calc.annular.trigger.stainless ? 'required (S.3.1.3, stainless)' : 'required (5.5.1, Group IV-VI)') : 'not required by 5.5.1'}, t_b >= ${bottom.tAnnAuto} mm (Table 5.1a), L >= ${bottom.wAnn} mm (5.5.2)`,
      `${bottom.wAnn} mm x ${bottom.tAnn} mm`, bottom.tAnn >= bottom.tAnnAuto - 1e-9 && bottom.wAnn >= 600,
      `API 650 5.5.1 trigger, 5.5.3 thickness (Table 5.1a) and 5.5.2 width (L = ${bottom.calc.annular.width.L} mm, ${bottom.calc.annular.width.governing}).`);
  } else {
    add('Annular plate', bottom.annularRec.recommended ? 'annular ring required by API 650 5.5 practice' : 'not required for this tank',
      'sketch plates at the shell junction (no annular ring)', !bottom.annularRec.recommended,
      bottom.annularRec.recommended ? bottom.annularRec.reasons[0] : 'Small-diameter, thin-shell tank: sketch plates are acceptable, but confirm with the client specification.');
  }
  if (roof.type === 'fixed') {
    add('Roof plate thickness', '>= 5 mm + CA', `${roof.deckT} mm`, roof.deckT >= 5 + Number(inp.ca) - 1e-9,
      'API 650 5.10.2.2 roof plate thickness (5 mm nominal) plus the corrosion allowance.');
  } else {
    // App. C.3.3.2 sets the deck plate minimum as a nominal thickness, and C.3.1.2
    // leaves any corrosion allowance on the deck to purchaser agreement, so CA is
    // not added to the 4.8 mm nominal minimum here.
    add('Roof deck plate thickness', '>= 4.8 mm nominal (App. C.3.3.2)', `${roof.deckT} mm`, roof.deckT >= 4.8 - 1e-9,
      'Floating-roof deck corrosion allowance applies only when the purchaser specifies it (API 650 C.3.1.2).');
  }
  const manualCourses = shell.courses.filter((c) => c.manual);
  if (manualCourses.length) {
    const below = manualCourses.filter((c) => !c.manualOK).map((c) => c.no);
    add('Manual shell thickness', 't >= max(t design + CA, t test, t min) for every course', `${manualCourses.length} course(s) overridden`,
      shell.manualOK, below.length ? `Course(s) ${below.join(', ')} below the required thickness.` : 'Manual thicknesses satisfy the one-foot method and Table 5.6a minimum.');
  }
  if (bottom.tBottomManual) {
    add('Bottom plate override', '>= 6 mm + CA', `${bottom.tBottom} mm`, bottom.tBottomMinOK,
      bottom.tBottomMinOK ? 'Manual bottom thickness is at or above the minimum.' : 'Bottom plate is below 6 mm + CA.');
  }
  if (bottom.annular && bottom.tAnnManual) {
    add('Annular plate override', `>= ${bottom.tAnnAuto} mm`, `${bottom.tAnn} mm`, bottom.tAnnMinOK,
      bottom.tAnnMinOK ? 'Manual annular thickness meets the Table 5.4 sizing.' : 'Annular plate is thinner than Table 5.4 practice.');
  }
  if (roof.roofManual) {
    add('Roof plate override', '>= 4.8 mm + CA', `${roof.deckT} mm`, roof.tRoofMinOK !== false,
      roof.tRoofMinOK !== false ? 'Manual roof thickness is at or above the minimum.' : 'Roof plate is below 4.8 mm + CA.');
  }
  add('Wind overturning', 'dead weight moment >= wind moment', `M_wind ${loads.wind.M} kNm vs M_resist ${r2(loads.deadKN * geo.D / 2 * 0.9, 0)} kNm`,
    loads.wind.uplift <= 0, 'Anchors or increased shell thickness where uplift occurs.');
  if (girder && girder.openTop) {
    add('Top wind girder', `Z >= ${girder.top.required} cm3`, `${girder.top.section.name}, Z ${girder.top.provided} cm3`,
      girder.top.pass, `API 650 5.9.5.3 with Pwd = ${girder.Pwd} kPa at ${girder.V} km/h. Z is the composite of the ring and the shell band on the lower side only, 5.9.5.5: the larger of 16t and 13.4 sqrt(D t) = ${girder.top.band} mm (${girder.top.bandBasis} governed).${girder.top.ruleNote ? ` Ring note: ${girder.top.ruleNote}.` : ''}`);
    add('Intermediate wind girders', `gap between stiffeners <= ${girder.spacing.H1} m (H1), transformed`, girder.intermediate.n
      ? `${girder.intermediate.n} ring(s) at ${girder.intermediate.rings.map((r) => `EL +${r.elevation} m, Z ${r.provided} of ${r.required} cm3 (${r.band} mm band, ${r.bandBasis})${r.ruleNote ? `; ${r.ruleNote}` : ''}`).join('; ')}`
      : `no ring needed, transformed shell ${girder.spacing.Htr} m`,
      girder.intermediate.rings.every((r) => r.pass && r.jointOK) && girder.spacing.spacingOK,
      `API 650 5.9.6: H1 = 9.47 t (t/D)^1.5 (1.72/Pwd) with t = ${girder.spacing.tThin} mm (nominal less CA, the conservative corroded condition of 5.9.6.1 Note 1), transformed width W (${girder.spacing.tThin}/t)^2.5. Each ring is checked for h1 to the top wind girder (5.9.6.6), its composite Z (5.9.6.6.2) and 150 mm clear of a horizontal joint (5.9.6.5); closest joint ${Math.min(...girder.intermediate.rings.map((r) => r.jointGap), 0)} mm. Largest transformed gap between stiffeners ${girder.spacing.maxGap} m of H1 ${girder.spacing.H1} m.${girder.intermediate.added > 0 ? ` ${girder.intermediate.added} ring(s) were added because the 5.9.6.5 joint clearance would otherwise break H1 (${girder.intermediate.base} ring(s) were needed for H1 alone).` : ''}`);
  }
  // Seismic, API 650 Annex E E.3 to E.6.2.
  {
    const s = loads.seismic;
    add('Seismic spectral parameters (E.3, E.4)', 'Fa, Fv from Tables E.1/E.2; SDS = 2/3 Fa Ss, SD1 = 2/3 Fv S1',
      `Ss ${s.Ss}, S1 ${s.S1}, site ${s.siteClass}: Fa ${s.Fa}, Fv ${s.Fv}, SDS ${s.SDS}, SD1 ${s.SD1}`, s.SDS > 0 && s.SD1 > 0,
      `Ai = SDS I / Rwi = ${s.AiRaw} -> ${s.Ai} (minimum 0.007); Ks ${s.Ks}, Tc = 1.8 Ks sqrt(D) = ${s.Tc} s, TL = ${s.TL} s; Ac = K SD1 I / (Tc Rwc) = ${s.Ac} with K = ${s.K}, I = ${s.I} (SUG ${s.SUG}), Rwi = ${s.Rwi}, Rwc = ${s.Rwc} (Table E.4, self-anchored). Av = 0.14 Ss = ${s.Av}.`);
    add('Seismic base shear and overturning (E.6.1)', 'V = sqrt(Vi^2 + Vc^2); Mrw = sqrt([Ai(Wi Xi + Ws Xs + Wr Xr)]^2 + [Ac Wc Xc]^2)',
      `V = ${s.V} kN, Mrw = ${s.Mrw} kNm, Ms = ${s.Ms} kNm`,
      s.V > 0 && s.Mrw > 0 && s.shellCompOK && s.selfAnchored,
      `Wp ${s.Wp} kN; Wi/Wp ${s.WiRatio}, Wc/Wp ${s.WcRatio}; Wi ${s.Wi} kN at Xi ${s.Xi} m, Wc ${s.Wc} kN at Xc ${s.Xc} m; Ws ${s.Ws} kN at Xs ${s.Xs} m, Wr ${s.Wr} kN. Vi ${s.Vi} kN, Vc ${s.Vc} kN; impulsive moment ${s.momentI} kNm, convective moment ${s.momentC} kNm. Slab moment Ms uses a ${s.ds} m slab depth; ringwall line load ${s.ringLine} kN/m at the compressed toe (E.6.2.3).`);
    add('Seismic anchorage and shell compression (E.6.2)', 'J <= 1.54 self-anchored; sigma_c <= Fc (E.6.2.2.3)',
      `J = ${s.J} (${s.Jcrit}); sigma_c ${s.sigmaC} MPa vs Fc ${s.Fc} MPa`,
      s.selfAnchored && s.shellCompOK,
      `wt = ${s.wt} N/m, ta = ${s.ta} mm (annular plate less CA), wa = ${s.wa} N/m (99 ta sqrt(Fy H Ge), cap ${s.waCap}), wint = ${s.wint} N/m; J = Mrw / [D^2 (wt (1 + 0.4 Av) + wa - 0.4 wint)] = ${s.J}. Annulus width provided ${s.annulusProvided} m against the 0.035 D = ${s.Lmax} m limit (E.6.2.1.1.2). ts = ${s.ts} mm (bottom course less CA); G H D^2 / t^2 = ${s.ghd}; Fc = ${s.Fc} MPa (${s.FcCase}). ${s.anchorRequired ? 'Mechanical anchorage is required by E.6.2.1.1.' : 'Self-anchored: no mechanical anchorage is required by E.6.2.1.1.'}`);
  }
  add('Anchor bolts', anchor.required ? 'required' : 'not required by screening',
    anchor.required ? `${anchor.n} x ${anchor.dia}` : 'none required', anchor.required ? anchor.capacity >= anchor.perBolt : true,
    `${anchor.reason || 'Combined wind + seismic uplift.'}${anchor.required ? ` Uplift ${anchor.uplift} kN, ${anchor.perBolt} kN per bolt.` : ''}`);
  // Annex C, external floating roof C.3 to C.7.
  if (floating) {
    const failed = floating.rows.filter((r) => r.status === 'fail');
    add('Floating roof Annex C (C.3 to C.7)', 'deck, buoyancy, drains, landing, rim space and seal per Annex C',
      `${floating.rows.filter((r) => r.status === 'pass').length} pass, ${failed.length} fail, ${floating.notDesigned} check-not-designed`,
      failed.length === 0,
      `${floating.basis.join(' ')}${failed.length ? ` Failing: ${failed.map((r) => `${r.clause} ${r.item}`).join('; ')}.` : ''} Check-not-designed: ${floating.rows.filter((r) => r.status === 'check-not-designed').map((r) => `${r.clause} ${r.item}`).join('; ')}.`);
  }
  if (roofSel) add('Roof selection vs product', `${roofSel.recommendedName} recommended`,
    `${roofSel.selectedName}${roofSel.doubleDeck ? ' (double deck)' : ''}`, roofSel.ok,
    roofSel.ok ? `Vapour pressure ${fluid.vpKPa} kPa and flash point ${fluid.flashC === null ? 'n/a' : `${fluid.flashC} °C`} suit this roof.` : roofSel.why);
  if (roof.doubleDeck) add('Double-deck roof compartments', 'sealed compartments tested for buoyancy',
    `${roof.compartments} compartments, ${roof.bulkheads} bulkheads, ${roof.rimDepth} m rim`, true,
    'Each compartment is leak tested before the decks are closed; confirm the deck can float with two adjacent compartments flooded.');
  if (fluid.ca >= 3) add('Corrosion allowance', 'aggressive service', `CA = ${inp.ca} mm + lining`, true, 'Verify with corrosion study / coupon monitoring.');
  // Build 3 checks: roof and junction (5.10), internal pressure (Annex F, fixed
  // roof only) and materials and temperature (5.2, Annex M, Annex S). Rows
  // flagged check-not-designed are listed in their own sections and in the basis.
  if (extra) {
    for (const list of [extra.roofChecks, extra.pressure, extra.materialChecks]) {
      if (!list || !Array.isArray(list.rows)) continue;
      for (const r of list.rows) {
        if (r.checks === false) continue;
        if (r.status === 'pass' || r.status === 'fail') add(`${r.item} (${r.clause})`, r.required, r.provided, r.status === 'pass', r.note);
      }
    }
  }
  return checks;
}

// Shell erection methods. This catalogue is the single source of truth for the
// method names, applicability, cost and programme text: the proposal, the method
// statement and the Methodology tab all read these rows through
// recommendErection(), so the documents cannot drift apart.
export const ERECTION_METHODS = [
  {
    id: 'prefab', name: 'Shop fabrication & transport (complete unit)',
    bestFor: 'D below 3 m — the complete tank fits the road transport envelope',
    cost: 'Lowest', schedule: '4–6 weeks',
    risk: 'Road permit and site lifting; size limited by the transport envelope.',
    when: 'The complete tank is built, tested and painted in the workshop and shipped as one unit.',
    equipment: 'a mobile crane with spreader beam to lift the shop-built unit onto the foundation',
  },
  {
    id: 'prefab-sections', name: 'Shop fabrication in sections, site assembly',
    bestFor: 'D 3–8 m with H up to 10 m',
    cost: 'Low', schedule: '6–9 weeks',
    risk: 'Additional site welds; ovality control during assembly.',
    when: 'The shell is rolled and trial-assembled in the shop and shipped as 2–4 sections.',
    equipment: 'a mobile crane with spreader beam and temporary bracing between the shop-built sections',
  },
  {
    id: 'conventional', name: 'Plate-by-plate (bottom-to-top) erection',
    bestFor: 'D above 8 m, H up to about 20 m, H/D 1.3 or less, open site with crane access',
    cost: 'Baseline', schedule: 'Baseline',
    risk: 'Work at height and scaffolding; the crane is tied up for the whole shell; wind limits on plate lifts.',
    when: 'Each course is erected on the one below with a mobile or crawler crane, and the roof is erected last.',
    equipment: 'a crane with spreader beam, temporary braces and wind guys',
  },
  {
    id: 'jacking', name: 'Jacking (top-to-bottom) erection',
    bestFor: 'H above 20 m, or H/D above 1.3 with D below 18 m, or a congested site where cranes cannot reach',
    cost: '+6–10%', schedule: '+1–2 weeks',
    risk: 'Jacking system design, load monitoring and synchronisation; wind window for the lift; jacking brackets and guide rails.',
    when: 'The roof and top courses are built at grade, jacked up, and each lower course is added underneath.',
    equipment: 'hydraulic jacks with jacking brackets and guide rails',
  },
];

// The recommendation is deliberately simple and traceable: transport envelope,
// shell height, slenderness and diameter (crane reach at height). The engineer can
// override it in the Methodology tab.
export function recommendErection(geo, inp) {
  const D = geo.D;
  const H = geo.H;
  const hd = r2(H / Math.max(D, 0.1), 2);

  let recommended = 'conventional';
  let why = [];
  if (D < 3) {
    recommended = 'prefab';
    why = [
      `Diameter ${D} m is inside the road transport envelope, so the complete tank can be shop-built.`,
      'Shop testing and painting give the best quality control and the shortest site programme.',
    ];
  } else if (D <= 8 && H <= 10) {
    recommended = 'prefab-sections';
    why = [
      `Diameter ${D} m and height ${H} m allow the shell to be shipped in 2-4 rolled sections.`,
      'Fewer site welds than plate-by-plate erection, and no site rolling machine is needed.',
    ];
  } else if (H > 20) {
    recommended = 'jacking';
    why = [
      `Height ${H} m: plate-by-plate erection puts every course above 20 m, with heavy scaffolding and a crane committed for the whole shell.`,
      'Jacking builds the roof and top courses at grade, so most welding, NDT and coating is done at low level.',
    ];
  } else if (D < 18 && hd > 1.3) {
    recommended = 'jacking';
    why = [
      `H/D ${hd} at ${D} m diameter: the shell is slender for its diameter, so plate-by-plate work at height is slow and wind-sensitive.`,
      'Jacking keeps the work at grade and needs only a small crane or side-boom for plates.',
    ];
  } else {
    recommended = 'conventional';
    why = [
      `Diameter ${D} m and height ${H} m (H/D ${hd}) suit plate-by-plate erection with a crane; the roof is light enough for the same crane.`,
      'This is the lowest-cost, best-understood method in this size range on a site with crane access.',
    ];
  }

  const override = inp.erectionMethod;
  const chosen = override === 'conventional' || override === 'jacking' ? override : recommended;
  const { id: methodId, ...fields } = ERECTION_METHODS.find((m) => m.id === chosen) || ERECTION_METHODS[0];
  return {
    ...fields,
    recommended,
    methodId,
    jacking: chosen === 'jacking',
    overridden: chosen !== recommended,
    why: chosen === recommended ? why : [
      `Manual selection: ${fields.name}.`,
      ...why,
      chosen === 'jacking'
        ? 'Confirm jack load, jacking bracket design and the wind limit before mobilising.'
        : 'Confirm crane capacity, working radius and wind limits before mobilising.',
    ],
    options: ERECTION_METHODS,
    basis: 'Selection considers shell height, H/D, diameter (transport and crane reach) and site access; cost impact is relative to plate-by-plate erection.',
  };
}

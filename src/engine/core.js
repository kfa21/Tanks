// Core structural design: sizing, API 650 shell course thickness, roof, bottom,
// annular plate, wind and seismic screening, anchoring.
import { findMaterial, nextThickness, findTankType } from '../data/standards.js';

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

export function computeGeometry(inp, tt, fluid) {
  const V = Math.max(1, Number(inp.volume) || 1);
  const ratio = Number(inp.ratio) > 0 ? Number(inp.ratio) : tt.ratio;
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
    nCourses: heights.length,
    courseOverride,
    courseWidthNote: courseOverride ? 'manual schedule' : `${pwMm} mm plate width`,
    freeboard: r2(H - liquidLevel, 3),
    volume: V,
    circumference: r2(Math.PI * D, 3),
    slopeHeight: r2((Math.PI * D * H), 2),
  };
}

// API 650 5.6.3.2 one-foot method.
export function buildShell(geo, inp, mat) {
  const ca = Number(inp.ca);
  const G = Number(inp.G);
  const plateLength = Number(inp.plateLength) || 6000;
  const minTab = minShellThickness(geo.D);
  const thkIn = Array.isArray(inp.courseThk) ? inp.courseThk : [];
  let elev = 0;
  const courses = [];

  geo.heights.forEach((h, i) => {
    const Hx = Math.max(geo.liquidLevel - elev, 0);         // height to design liquid level
    const hd = Math.max(Hx - 0.3, 0);                        // design point 0.3 m above course bottom
    const tDesign = (4.9 * geo.D * hd * G) / mat.Sd;         // mm
    const tTest = (4.9 * geo.D * hd) / mat.St;               // hydrostatic test
    const tReq = tDesign + ca;
    const tMin = minTab + ca;
    const tAuto = nextThickness(Math.max(tReq, tMin, 4));
    const tManual = geo.courseOverride ? Number(thkIn[i]) : 0;
    const manual = Number.isFinite(tManual) && tManual > 0;
    const tProv = manual ? tManual : tAuto;
    const tCheck = Math.max(tReq, tMin);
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
      hd: r2(hd, 3),
      tDesign: r2(tDesign, 2),
      tTest: r2(tTest, 2),
      tReq: r2(tReq, 2),
      tMin: r2(tMin, 2),
      t: tProv,
      tAuto,
      manual,
      manualOK: !manual || tProv >= tCheck - 1e-6,
      governedBy: manual ? 'manual override' : tReq >= tMin ? 'hoop stress' : 'minimum (Table 5.6a)',
      nPlates,
      plateDevLength,
      plateWidth: r2(h * 1.02, 0),
      area: r2(area, 1),
      weight: r2(weight, 0),
      hydroTestOK: tProv - ca >= tTest - 1e-9,
    });
    elev += h;
  });

  const shellWeight = courses.reduce((a, c) => a + c.weight, 0);
  const maxT = Math.max(...courses.map((c) => c.t));
  const shellArea = Math.PI * geo.D * geo.H;
  const manualCourses = courses.filter((c) => c.manual);
  return {
    courses, shellWeight: r2(shellWeight, 0), maxT, shellArea: r2(shellArea, 1), plateLength,
    courseOverride: !!geo.courseOverride,
    manualCourses: manualCourses.length,
    manualOK: manualCourses.every((c) => c.manualOK),
    heightTotal: r2(courses.reduce((a, c) => a + c.height, 0), 3),
  };
}

// API 650 Table 5.4 annular plate width (practical stepped values, verify to code edition).
export function annularSuggestion(tFirst, ca, D) {
  let wAnn = 600;
  if (tFirst > 12) wAnn = 750;
  if (tFirst > 20) wAnn = 900;
  if (tFirst > 30) wAnn = 1050;
  if (D > 45) wAnn = Math.max(wAnn, 1000);
  return { wAnn, tAnn: nextThickness(Math.max(tFirst, 6 + ca)) };
}

// Whether the tank needs a full annular ring or can use sketch plates at the
// shell-to-bottom junction. Small-diameter, thin-shell tanks are routinely built
// without a ring; the ring is what the code practice expects once the bottom
// course, diameter or hydrostatic corner load grows.
export function recommendAnnular(geo, inp, shell) {
  const ca = Number(inp.ca) || 0;
  const tFirst = shell.courses[0] ? shell.courses[0].t : 0;
  const tNet = r2(Math.max(tFirst - ca, 0), 1);
  const G = Number(inp.G) || 1;
  const hd = geo.H / Math.max(geo.D, 0.1);
  const reasons = [];
  if (tNet > 6) reasons.push(`Bottom course is ${tFirst} mm (${tNet} mm net of CA) - above the 6 mm shell thickness at which API 650 5.5 practice calls for an annular ring.`);
  if (geo.D >= 10) reasons.push(`Diameter ${geo.D} m: the ring stiffens the shell-to-bottom junction and gives a level seat for the bottom course.`);
  if (G > 1.05) reasons.push(`Product specific gravity ${G} raises the hydrostatic load at the corner weld above the water case.`);
  if (hd > 1.2) reasons.push(`H/D ${r2(hd, 2)} is slender, so the bottom course carries the highest hoop stress.`);
  const recommended = reasons.length > 0;
  const sug = annularSuggestion(tFirst, ca, geo.D);
  return {
    recommended,
    title: recommended ? 'Annular ring recommended' : 'Sketch plates sufficient - no annular ring',
    reasons: recommended ? reasons : [
      `Small diameter (${geo.D} m) with a ${tNet} mm net bottom course and G = ${G}: a flat bottom with sketch plates at the shell junction is normal practice.`,
      'The shell lands on the bottom plate and the corner weld is reinforced with sketch plates; add a ring only where the foundation or the client specification requires it.',
    ],
    basis: 'API 650 5.5 / Table 5.4 practice. Confirm against the governing code edition and the project specification.',
    wAnn: sug.wAnn,
    tAnn: sug.tAnn,
  };
}

export function buildBottom(geo, inp, mat, shell) {
  const ca = Number(inp.ca);
  const tBottomAuto = nextThickness(Math.max(6 + ca, 6));
  const tBottom = inp.tBottomManual && Number(inp.tBottom) > 0 ? Number(inp.tBottom) : tBottomAuto;
  const tFirst = shell.courses[0].t;
  const sug = annularSuggestion(tFirst, ca, geo.D);
  const annularRec = recommendAnnular(geo, inp, shell);
  const annularOn = inp.annularPlate !== false;
  const wAnn = annularOn ? sug.wAnn : 0;
  const tAnn = annularOn ? (inp.tAnnManual && Number(inp.tAnn) > 0 ? Number(inp.tAnn) : sug.tAnn) : 0;
  const rIn = geo.D / 2 - wAnn / 1000;
  const rOut = geo.D / 2 + 0.05;                    // 50 mm projection outside shell
  const innerArea = Math.PI * Math.max(rIn, 0.1) ** 2;
  const annArea = annularOn ? Math.PI * (rOut ** 2 - Math.max(rIn, 0.1) ** 2) : 0;
  const weightBottom = innerArea * tBottom * STEEL_DENSITY * 1.08;
  const weightAnn = annularOn ? annArea * tAnn * STEEL_DENSITY * 1.10 : 0;
  const slope = 1 / (Number(inp.bottomSlope) > 0 ? Number(inp.bottomSlope) : 120);
  return {
    tBottom, tBottomAuto, tBottomManual: !!(inp.tBottomManual && Number(inp.tBottom) > 0),
    tBottomMinOK: tBottom >= 6 + ca - 1e-9,
    tAnn, tAnnAuto: sug.tAnn, tAnnManual: !!(annularOn && inp.tAnnManual && Number(inp.tAnn) > 0),
    tAnnMinOK: !annularOn || tAnn >= Math.max(sug.tAnn, 6 + ca) - 1e-9,
    annular: annularOn, annularRec, wAnn,
    annArea: r2(annArea, 1), innerArea: r2(innerArea, 1),
    weight: r2(weightBottom + weightAnn, 0), weightBottom: r2(weightBottom, 0), weightAnn: r2(weightAnn, 0),
    slope, slopePct: r2(slope * 100, 2),
    centerRise: r2((geo.D / 2) * slope, 3),
    annularSegments: annularOn
      ? Math.max(6, Math.ceil((Math.PI * (geo.D + wAnn / 1000)) / (Number(inp.plateLength) || 6000)))
      : 0,
    sketchPlates: annularOn ? 8 : Math.max(6, Math.ceil((Math.PI * geo.D) / 1.8)),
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
    const deckT = 5;
    const lowerDeckT = doubleDeck ? 5 : 0;
    const pontoonT = 6;
    const rimDepth = doubleDeck ? 1.2 : 0.6;
    const bulkheads = doubleDeck ? Math.max(16, Math.ceil((Math.PI * deckDia) / 3.6)) : 0;
    const compartments = bulkheads;   // one sealed bay between each pair of bulkheads
    const weight = deckArea * kgPerM2;
    const plateWeight = deckArea * (deckT + lowerDeckT + (doubleDeck ? 0.6 : 1.0)) * STEEL_DENSITY;
    roof = {
      type: 'external-floating',
      shape: doubleDeck ? 'Floating roof (double deck + pontoon)' : 'Floating roof (single deck + pontoon)',
      doubleDeck, decks: doubleDeck ? 2 : 1,
      deckDia, deckArea: r2(deckArea, 1), deckT, lowerDeckT, pontoonT, rimGap, rimSpace: 0.2,
      rimDepth: r2(rimDepth, 2), bulkheads, compartments,
      plateArea: r2(deckArea * (doubleDeck ? 1.24 : 1.12), 1), plateWeight: r2(plateWeight, 0),
      structureWeight: r2(weight - plateWeight, 0), weight: r2(weight, 0),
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
    const deckT = alu ? 1.2 : 5;
    const weight = deckArea * kgPerM2;
    roof = {
      type: alu ? 'internal-floating-alu' : 'internal-floating-steel',
      shape: alu ? 'Aluminium internal floating roof' : 'Steel internal floating roof',
      deckDia, deckArea: r2(deckArea, 1), deckT, rimGap: 0.25, rimSpace: 0.25,
      plateArea: r2(deckArea * 1.1, 1), plateWeight: alu ? 0 : r2(deckArea * deckT * STEEL_DENSITY, 0),
      structureWeight: r2(weight - (alu ? 0 : deckArea * deckT * STEEL_DENSITY), 0),
      weight: r2(weight, 0), rise: 0, slope: 0, drains: 2, drainSize: '3" (80 NB)',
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
    const tRoofAuto = nextThickness(Math.max(4.8 + ca, 5));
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
      tRoofAuto, roofManual, tRoofMinOK: tRoof >= 4.8 + ca - 1e-9,
      description: `${shape === 'dome' ? 'Spherical dome' : shape === 'cone' ? 'Cone' : 'Flat'} roof with ${supported ? `${nCol} centre column(s), ${rafters} rafters and ring beams` : 'self-supporting plates'}, ${tRoof} mm roof plates, 2 x 100 NB roof drains.`,
    };
  }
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

export function buildLoads(geo, inp, mat, shell, roof, bottom, fluid) {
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
  const girderNeeded = geo.H / geo.D > 1.2 || vKmh > 160;
  const girderSection = girderNeeded ? 'Intermediate wind girder 500 x 8 mm plate ring (or 100 x 75 x 8 angle)' : 'Top wind girder / top angle only';

  // ---------- seismic (API 650 App. E screening) ----------
  const Ss = Number(inp.ss) || 0.36;
  const S1 = Number(inp.s1) || 0.15;
  const sc = String(inp.siteClass || 'C');
  const FAtab = { B: [1, 1, 1, 1, 1], C: [1.2, 1.2, 1.1, 1.0, 1.0], D: [1.6, 1.4, 1.2, 1.1, 1.0], E: [2.5, 1.7, 1.2, 0.9, 0.9] }[sc] || [1.2, 1.2, 1.1, 1, 1];
  const FVtab = { B: [1, 1, 1, 1, 1], C: [1.7, 1.6, 1.5, 1.4, 1.3], D: [2.4, 2.0, 1.8, 1.6, 1.5], E: [4.2, 3.3, 2.8, 2.4, 2.4] }[sc] || [1.7, 1.6, 1.5, 1.4, 1.3];
  const Fa = siteFactor(FAtab, Ss);
  const Fv = siteFactor(FVtab, S1);
  const SDS = (2 / 3) * Fa * Ss;
  const SD1 = (2 / 3) * Fv * S1;
  const I = Number(inp.importance) || 1.0;
  const Rwi = 3.5;
  const Rwc = 3.0;
  const Ti = Math.min(2.0, Math.max(0.1, 0.02 * geo.H));
  const Tc = Math.min(10, Math.max(0.6, 0.9 * Math.sqrt(geo.D)));
  const Ai = (SDS * I) / Rwi;
  const Ac = Math.min((1.5 * SD1 * I) / (Tc * Rwc), 0.45 * SDS);
  const Wi = deadKN + 0.5 * contentKN;
  const Wc = 0.7 * contentKN;
  const Vseis = Ai * Wi + Ac * Wc;
  const Mseis = Vseis * 0.45 * geo.H;
  const seisUplift = Math.max(0, Mseis / resistArm - deadKN);

  return {
    contentKN: r2(contentKN, 0), shellKN: r2(shellKN, 1), roofKN: r2(roofKN, 1), bottomKN: r2(bottomKN, 1),
    deadKN: r2(deadKN, 1),
    wind: {
      vKmh, q: r2(q, 1), Cf, F: r2(Fw, 1), M: r2(Mw, 0), uplift: r2(windUplift, 1),
      girderNeeded, girderSection, stabilityOK: windUplift <= 0,
    },
    seismic: {
      Ss, S1, siteClass: sc, Fa: r2(Fa, 2), Fv: r2(Fv, 2), SDS: r2(SDS, 3), SD1: r2(SD1, 3),
      I, Rwi, Rwc, Ti: r2(Ti, 2), Tc: r2(Tc, 2), Ai: r2(Ai, 3), Ac: r2(Ac, 3),
      V: r2(Vseis, 1), M: r2(Mseis, 0), uplift: r2(seisUplift, 1), Wi: r2(Wi, 0), Wc: r2(Wc, 0),
    },
    designPressure: r2((Number(inp.G) * 1000 * g * geo.H) / 1000, 1), // kPa at base
  };
}

export function buildAnchor(geo, loads, shell, roof, bottom, inp) {
  const uplift = Math.max(loads.wind.uplift, loads.seismic.uplift);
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
    required: uplift > 1,
    n, dia: bolt.dia, capacity: bolt.cap, perBolt: r2(perBolt, 1), uplift: r2(uplift, 1),
    length, boltCircle: r2(geo.D - 0.3, 2), weight: r2(weight, 0),
    type: geo.D <= 15 ? 'Anchor chair with 2 nuts + washer' : 'Anchor chair with template, 2 nuts + washer',
  };
}

export function buildChecks(geo, inp, mat, shell, roof, bottom, loads, anchor, fluid, roofSel) {
  const checks = [];
  const add = (item, required, provided, ok, note) => checks.push({ item, required, provided, ok, note });
  add('Sizing basis', `${inp.volume} m3 working volume`, `${r2(geo.working, 0)} m3 working / ${r2(geo.capacity, 0)} m3 gross`,
    geo.working >= inp.volume * 0.985, 'Working capacity measured at HHLL with freeboard deducted.');
  add('Height / diameter ratio', '0.25 - 0.75 typical', `${geo.ratioActual}`, geo.ratioActual >= 0.25 && geo.ratioActual <= 0.9,
    'Slender tanks need wind girders; broad tanks need more foundation area.');
  const minT = minShellThickness(geo.D);
  add('Shell minimum thickness (Table 5.6a)', `${minT} mm + CA ${inp.ca} mm`, `governing ${shell.maxT} mm`,
    shell.courses.every((c) => c.t >= minT + Number(inp.ca)), 'Nominal plate thickness selected from mill stock.');
  add('Hydrostatic test stress check', 't_prov - CA >= t_test', shell.courses.every((c) => c.hydroTestOK) ? 'all courses OK' : 'increase plate thickness',
    shell.courses.every((c) => c.hydroTestOK), 'API 650 7.3.6 hydrostatic test at design liquid level.');
  if (bottom.annular) {
    add('Annular plate', `>= ${bottom.wAnn} mm wide, t >= ${bottom.tAnn} mm`, `${bottom.wAnn} mm x ${bottom.tAnn} mm`,
      bottom.tAnn >= shell.courses[0].t, 'API 650 5.5.2 / Table 5.4.');
  } else {
    add('Annular plate', bottom.annularRec.recommended ? 'annular ring required by API 650 5.5 practice' : 'not required for this tank',
      'sketch plates at the shell junction (no annular ring)', !bottom.annularRec.recommended,
      bottom.annularRec.recommended ? bottom.annularRec.reasons[0] : 'Small-diameter, thin-shell tank: sketch plates are acceptable, but confirm with the client specification.');
  }
  if (roof.type === 'fixed') {
    add('Roof plate thickness', '>= 4.8 mm + CA', `${roof.deckT} mm`, roof.deckT >= 4.8 + Number(inp.ca) - 1e-9,
      'API 650 5.10.5 (supported roofs) / Appendix G (dome).');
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
    add('Manual shell thickness', 't >= max(t req, t min) for every course', `${manualCourses.length} course(s) overridden`,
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
  add('Seismic base shear (screening)', 'App. E detailed analysis for final design', `V = ${loads.seismic.V} kN, Ai ${loads.seismic.Ai}`,
    loads.seismic.V > 0, 'Screening values only: confirm with API 650 App. E / site-specific spectra.');
  add('Anchor bolts', anchor.required ? 'required' : 'not required by screening',
    anchor.required ? `${anchor.n} x ${anchor.dia}` : 'none required', anchor.required ? anchor.capacity >= anchor.perBolt : true,
    'Combined wind + seismic uplift.');
  if (roofSel) add('Roof selection vs product', `${roofSel.recommendedName} recommended`,
    `${roofSel.selectedName}${roofSel.doubleDeck ? ' (double deck)' : ''}`, roofSel.ok,
    roofSel.ok ? `Vapour pressure ${fluid.vpKPa} kPa and flash point ${fluid.flashC === null ? 'n/a' : `${fluid.flashC} °C`} suit this roof.` : roofSel.why);
  if (roof.doubleDeck) add('Double-deck roof compartments', 'sealed compartments tested for buoyancy',
    `${roof.compartments} compartments, ${roof.bulkheads} bulkheads, ${roof.rimDepth} m rim`, true,
    'Each compartment is leak tested before the decks are closed; confirm the deck can float with two adjacent compartments flooded.');
  if (fluid.ca >= 3) add('Corrosion allowance', 'aggressive service', `CA = ${inp.ca} mm + lining`, true, 'Verify with corrosion study / coupon monitoring.');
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

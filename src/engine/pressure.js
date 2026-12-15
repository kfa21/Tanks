// Annex F, design of tanks for small internal pressures, F.1 to F.7.5.
// Fixed roofs only; returns null for a floating roof tank so the section
// switches off. Each row carries its clause number.
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const r3 = (v) => r2(v, 3);
const G_ACC = 9.81;
const BETA = 8 / (Math.PI * 1000);     // F.4.2 SI conversion factor

export function buildPressure({ roof, geo, inp, mat, shell, bottom, loads, roofChecks }) {
  if (!roof || roof.type !== 'fixed') return null;
  const D = geo.D;
  const H = geo.H;
  const Pi = Math.max(0, Number(inp.designPressure) || 0);       // kPa
  const ca = Number(inp.ca) || 0;
  const G = Number(inp.G) || 1;
  const Fy = Number(mat.Fy) || 205;
  const Fp = 0.4;                                                 // 5.2.2 minimum pressure factor
  const rows = [];
  const add = (clause, item, required, provided, status, note) => rows.push({
    clause, item, required, provided,
    status: status === true ? 'pass' : status === false ? 'fail' : status, note,
  });

  const rc = roofChecks || {};
  const A_corr = Number(rc.A_corr) || 0;
  const tanT = Number(rc.tan) || 0.0625;
  const theta = Math.atan(tanT);
  const cosT = Math.cos(theta);
  const DLR = (Number(roof.plateWeight) || 0) * G_ACC;            // N, roof plate (+ attached members)
  const DLS = ((Number(shell.shellWeight) || 0) + (roof.supported ? (Number(roof.structureWeight) || 0) : 0)) * G_ACC; // N

  // F.4.1 maximum design pressure from the compression area (A corroded).
  const P_ring = (A_corr * Fy * tanT) / (200 * D * D) + (0.00127 * DLR) / (D * D);
  // F.4.2 uplift at the shell base, unanchored tank.
  const MDL = DLS * (D / 2);
  const MDLR = DLR * (D / 2);
  const Mws = (Number(loads.wind.F) || 0) * 1000 * (H / 2);      // N m, horizontal wind only
  const Mw = (Number(loads.wind.M) || 0) * 1000;                 // N m, horizontal + vertical wind
  const tb = Math.max((Number(bottom.tBottom) || 0) - ca, 0);
  const wL = Math.min(70.4 * H * D, 59 * tb * Math.sqrt(Fy * H)); // N/m per 5.11.2.3
  const MF = wL * (Math.PI * D) * (D / 2);                        // N m liquid hold-down moment
  const c1 = (BETA * (MDL / 1.5 + MDLR - 0.6 * Mw)) / (Fp * D ** 3);
  const c2 = (BETA * ((MDL + MF) / 2 + MDLR - Mw)) / (Fp * D ** 3);
  const c3 = (BETA * (MDL / 1.5 + MDLR - Mws)) / (Fp * D ** 3);
  const supportedCone = roof.supported && /cone/i.test(roof.shape || '');
  const P_uplift = supportedCone ? c3 : Math.min(c1, c2, c3);
  // F.7 calculated failure pressure and F.4.3 suggested limit.
  const Pf = 1.6 * P_ring - (0.000746 * DLR) / (D * D);
  const P_limit = 0.8 * Pf;
  const Pmax = Math.min(P_ring, P_uplift, P_limit);

  // F.1.2 / F.1.3 pressure force on the closed top.
  const area = geo.area;
  const FpForce = Pi * 1000 * area;                               // N, kPa x m2 x 1000
  const roofUplift = FpForce / area / 1000;                      // kPa on the roof
  const lightRoof = FpForce <= DLR + 1e-9;                       // pressure below the roof weight
  const selfWeighted = FpForce <= DLS + DLR + 1e-9;              // F.1.2: no anchors for pressure
  const shellUplift = Math.max(0, FpForce - (DLS + DLR)) / 1000; // kN net uplift on the shell

  // F.5.1 required compression area at the design pressure (inverse of F.4.1).
  const A_req = Math.max(0, (200 * D * D * Pi - 0.254 * DLR) / (Fy * tanT));

  // F.2.1 effective head for shell thickness: H increased by P/(9.8 G) when P >= 1 kPa.
  const headExtra = Pi >= 1 ? Pi / (9.8 * G) : 0;
  const H_eff = H + headExtra;
  const shellHeadOK = headExtra === 0 || (shell.courses.every((c) => c.t >= Math.max(c.tReq, c.tMin, c.tTest) - 1e-6));

  // F.6.1 / F.6.2 roof plate under internal pressure.
  const roofDeadP = ((Number(roof.plateWeight) || 0) * G_ACC / 1000) / Math.max(roof.plateArea || area, 1); // kPa
  const pEff = Math.max(0, Pi - roofDeadP);
  const E = 0.35;                                                 // F.6.1: full fillet lap weld from the top side only
  const Sd = Number(mat.Sd) || 137;
  const isDome = /dome/i.test(roof.shape || '');
  const tPress = isDome
    ? (0.5 * pEff * (D) ) / (Sd * E) + ca                      // F.6.2, psi = 0.5, RR = D
    : (pEff * (D / 2)) / (Math.max(cosT, 1e-6) * Sd * E) + ca; // F.6.1
  const tPressReq = Math.max(tPress, 5 + ca, 4.8 + ca);
  const roofPlateOK = Number(roof.deckT) >= tPressReq - 1e-6;

  add('F.1.1', 'Annex F scope and pressure limit', 'design pressure Pi <= 18 kPa gauge; non-refrigerated liquid',
    `Pi = ${r3(Pi)} kPa, roof = ${roof.shape}`, Pi <= 18 + 1e-9,
    'F.1.1 sets the maximum internal pressure at 18 kPa (2.5 psi) gauge. Above that, API 620 applies. Annex F is used with Annex M for design temperatures above 93 °C (M.1.4).');

  add('F.1.2 / F.1.3', 'Uplift from internal pressure on roof and shell',
    'F.1.2 when Pi × area <= weight of shell + roof + framing; else F.1.3 and F.8 anchors',
    `Pi × area = ${r2(FpForce / 1000, 1)} kN; roof plate weight ${r2(DLR / 1000, 1)} kN; shell + roof ${r2((DLS + DLR) / 1000, 1)} kN`,
    selfWeighted ? true : 'check-not-designed',
    `Pressure force = ${r3(Pi)} kPa × ${r2(area, 1)} m2 = ${r2(FpForce / 1000, 1)} kN. Roof uplift pressure ${r3(roofUplift)} kPa${lightRoof ? ' is below the roof plate weight' : ' exceeds the roof plate weight, so the roof-to-shell junction and anchors carry the difference'}. ${selfWeighted
      ? 'F.1.2 met: the pressure force does not exceed the combined shell and roof weight, so anchors for pressure alone are not required; F.2 to F.7 apply.'
      : `F.1.3: the pressure force exceeds the shell and roof weight by ${r2(shellUplift, 1)} kN, so the tank needs anchorage to F.8 (anchors and counterweight designed to 5.12; F.8.2). The anchor design is not sized in this model.`}`);

  add('F.2.1', 'Shell thickness head from internal pressure',
    Pi >= 1 ? 'H increased by Pi/(9.8 G) for Pi >= 1 kPa' : 'Pi < 1 kPa: no head increase',
    `H = ${H} m -> H_eff = ${r2(H_eff, 3)} m (increase ${r2(headExtra, 3)} m)`,
    shellHeadOK,
    'F.2.1: in the shell thickness calculation and the shell manhole tables, H is increased by P/(9.8 G). The shell courses in this model use the increased head when Pi >= 1 kPa.');

  add('F.4.1', 'Maximum design pressure from the compression ring',
    `Pi <= P = A Fy tanθ / (200 D²) + 0.00127 DLR / D² = ${r3(P_ring)} kPa`,
    `Pi = ${r3(Pi)} kPa; A corroded ${r2(A_corr, 0)} mm2, Fy ${Fy} MPa, tanθ ${r2(tanT, 4)}, DLR ${r2(DLR, 0)} N`,
    Pi <= P_ring + 1e-9,
    `F.4.1 with A based on the corroded thickness (Figure F.2 detail a: angle + roof band + shell band). P = ${r3(P_ring)} kPa.`);

  add('F.4.2', 'Maximum design pressure limited by uplift at the shell base',
    `Pi <= Pmax = ${supportedCone ? 'F.4.2 supported cone roof case' : 'minimum of cases (1), (2), (3)'} = ${r3(P_uplift)} kPa`,
    `Pi = ${r3(Pi)} kPa; cases ${r3(c1)} / ${r3(c2)} / ${r3(c3)} kPa (Fp ${Fp})`,
    Pi <= P_uplift + 1e-9,
    `F.4.2: β = 8/(π × 1000) = ${BETA.toFixed(6)}; MDL = ${r2(MDL, 0)} N m, MDLR = ${r2(MDLR, 0)} N m, MF = ${r2(MF, 0)} N m (wL = ${r2(wL, 0)} N/m, 5.11.2.3), Mws = ${r2(Mws, 0)} N m, Mw = ${r2(Mw, 0)} N m. ${supportedCone ? 'Supported cone roof: Pmax = β [MDL/1.5 + MDLR - Mws] / (Fp D³).' : 'Unanchored fixed roof other than supported cone: minimum of (1) β [MDL/1.5 + MDLR - 0.6 Mw] / (Fp D³), (2) β [(MDL + MF)/2 + MDLR - Mw] / (Fp D³), (3) β [MDL/1.5 + MDLR - Mws] / (Fp D³).'}`);

  add('F.4.3', 'Frangible joint pressure margin', 'Pi <= 0.8 Pf (suggested limit for a weak roof-to-shell joint)',
    `0.8 Pf = ${r3(P_limit)} kPa (Pf = ${r3(Pf)} kPa)`, Pi <= P_limit + 1e-9,
    `F.7: Pf = 1.6 P - 0.000746 DLR / D² = 1.6 × ${r3(P_ring)} - ${r3((0.000746 * DLR) / (D * D))} = ${r3(Pf)} kPa. F.4.3 suggests Pmax <= 0.8 Pf so a margin remains between the operating pressure and the failure pressure of the roof-to-shell joint.`);

  add('F.5.1', 'Required compression area at the roof-to-shell joint',
    `A required <= A provided (corroded)`,
    `A required ${r2(A_req, 0)} mm2; A provided ${r2(A_corr, 0)} mm2 (nominal ${r2(Number(rc.A_nom) || 0, 0)} mm2)`,
    A_req <= A_corr + 1e-6,
    `F.5.1: A = [200 D² Pi - 0.254 DLR] / (Fy tanθ), the inverse of F.4.1, on the nominal thickness less CA. The area is detail a of Figure F.2: top angle ${Number(rc.angleArea) || 0} mm2 nominal + roof band ${Number(rc.wh) || 0} mm + shell band ${Number(rc.wc) || 0} mm.`);

  add(Pi <= 0.4 ? 'F.6.1 / F.6.2' : 'F.6.1 / F.6.2', 'Roof plate thickness under internal pressure',
    `t required >= P Rt / (cosα Sd E) + CA (cone) or 0.5 P RR / (Sd E) + CA (dome), and >= 5 mm + CA`,
    `t required ${r2(tPressReq, 2)} mm against ${roof.deckT} mm roof plate`,
    roofPlateOK,
    `F.6.1 cone: P = Pi less the roof dead load = ${r3(pEff)} kPa, Rt = ${r2(D / 2, 2)} m, α = ${r2(theta * 180 / Math.PI, 2)}°, Sd = ${Sd} MPa, joint efficiency E = ${E} (full fillet lap weld from the top side only). ${isDome ? 'F.6.2 dome: ψ = 0.5, roof radius RR = D.' : ''} F.6.3 allows an alternative analysis with purchaser approval.`);

  add('F.7', 'Calculated failure pressure of the roof-to-shell joint', 'Pf >= Pi; Pf = 1.6 P - 0.000746 DLR / D²',
    `Pf = ${r3(Pf)} kPa against Pi = ${r3(Pi)} kPa`, Pf >= Pi - 1e-9,
    'F.7 gives the approximate pressure at which the compression ring yields, using the design pressure P from F.4.1. Working pressure stays at or below 0.8 Pf (F.4.3).');

  add('F.4.4', 'Internal pressure test', 'Annex F tank: fill to the top angle or design liquid level, apply Pi for 15 minutes, reduce to Pi/2 and check all joints above the water level with soap film, then test vents',
    Pi >= 1 ? 'apply at the hydrotest sheet' : 'not applicable: Pi < 1 kPa',
    'check-not-designed',
    'F.4.4 test is a field operation. It is listed on the hydrotest sheet: hold the design air pressure for 15 minutes, reduce to half and leak-check all welds above the water level; test the vents during or after.');

  if (!selfWeighted) {
    add('F.8', 'Anchorage for design pressure up to 18 kPa', 'anchors and counterweight to F.8.2 and 5.12',
      `net uplift ${r2(shellUplift, 1)} kN`, 'check-not-designed',
      'F.8.1: anchorage design is by agreement between manufacturer and purchaser and meets 5.12. F.8.2: counterweight for 1.5 × Pi plus design wind, or 1.25 × test pressure. F.8.3: leak test at 1.25 × Pi in water. Not sized in this model.');
  }

  return {
    applicable: true, active: Pi >= 1, Pi: r3(Pi), P_ring: r3(P_ring), P_uplift: r3(P_uplift),
    Pf: r3(Pf), P_limit: r3(P_limit), Pmax: r3(Pmax), A_req: r2(A_req, 0), A_corr: r2(A_corr, 0),
    A_nom: r2(Number(rc.A_nom) || 0, 0), DLR: r2(DLR, 0), DLS: r2(DLS, 0),
    FpForce: r2(FpForce / 1000, 1), roofUplift: r3(roofUplift), shellUplift: r2(shellUplift, 1),
    lightRoof, selfWeighted, headExtra: r3(headExtra), H_eff: r2(H_eff, 3), tPress: r2(tPress, 2), tPressReq: r2(tPressReq, 2),
    pEff: r3(pEff), E, Sd, rows, pass: rows.every((r) => r.status !== 'fail'),
    basis: [
      'Annex F applies to closed-top (fixed roof) tanks only. Pi <= 18 kPa (F.1.1); above that API 620 applies.',
      'F.1.2: when Pi × area does not exceed the nominal weight of the shell, roof plate and framing, F.2 to F.7 apply without anchors for pressure alone. F.1.3: above that, F.8 anchors apply.',
      'F.2.1: H increased by Pi/(9.8 G) for shell thickness when Pi >= 1 kPa. F.4.1: P = A Fy tanθ/(200 D²) + 0.00127 DLR/D², A corroded (Figure F.2). F.4.2: uplift-limited Pmax with β = 8/(π × 1000). F.4.3: Pmax <= 0.8 Pf. F.5.1: required compression area. F.6.1/F.6.2: roof plate under pressure with E = 0.35 for lap weld from the top side only. F.7: Pf = 1.6 P - 0.000746 DLR/D².',
      'Compression ring detail a of Figure F.2: top angle per 5.1.5.9(e); roof band wh = 0.3 sqrt(R2 th) <= 300 mm; shell band wc = 0.6 sqrt(Rc tc). Full-penetration butt welds join the compression ring sections (F.2.2).',
      'The pressure test (F.4.4) and the anchorage case (F.8) are field operations and vendor designs; they are listed on the hydrotest sheet and flagged check-not-designed.',
    ],
  };
}

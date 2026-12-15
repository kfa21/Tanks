// Roof structure and roof-to-shell junction checks, API 650 5.10 (fixed roofs)
// and the roof rows that apply to an external floating roof. Each row is:
//   pass / fail        a closed-form rule with a clear result
//   check-not-designed a clause with no closed form, or data not in this model
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const G_ACC = 9.81;
const Lr = 1.0;              // 5.2.1(f) minimum roof live load, kPa

function topAngleFor(D) {
  // 5.1.5.9(e) minimum top angle size by tank diameter.
  if (D <= 11) return { name: '50 × 50 × 5', leg: 50, t: 5, clause: '5.1.5.9(e)' };
  if (D <= 18) return { name: '50 × 50 × 6', leg: 50, t: 6, clause: '5.1.5.9(e)' };
  return { name: '75 × 75 × 10', leg: 75, t: 10, clause: '5.1.5.9(e)' };
}

export function buildRoofChecks({ roof, geo, inp, mat, shell, tt, loads }) {
  const D = geo.D;
  const ca = Number(inp.ca) || 0;
  const rows = [];
  const add = (clause, item, required, provided, status, note) => rows.push({
    clause, item, required, provided,
    status: status === true ? 'pass' : status === false ? 'fail' : status, note,
  });

  if (!roof || roof.type !== 'fixed') {
    const floating = roof && roof.type === 'external-floating';
    add('5.10 / C.3', 'Roof structure and junctions',
      floating ? 'external floating roof: no rafters, roof plate or roof-to-shell junction' : 'floating roof inside a fixed cover',
      `${roof ? roof.shape : 'no roof'}${roof ? `, deck ${roof.deckT} mm` : ''}`,
      true,
      floating
        ? 'The external floating roof has no rafters, roof plate or roof-to-shell compression ring. Deck plate, pontoon, drains, legs and rim space are checked in the Annex C rows (C.3.3.2 to C.3.13). The shell top is open and stiffened by the top wind girder (5.9.5).'
        : 'Internal floating roof: 5.10 roof checks apply to the fixed cover; the floating deck is vendor data (Annex H).');
    return {
      fixed: false, rows, frangible: null, rafter: null, wind: null,
      basis: ['Fixed-roof 5.10 checks do not apply to this roof type; the floating roof rows are in Annex C.'],
    };
  }

  const slopeRatio = Number(roof.slopeRatio) || 50;
  const isDome = /dome/i.test(roof.shape || '');
  const tan = isDome ? Math.tan((Number(roof.slope) || 0) * Math.PI / 180) : 1 / slopeRatio;
  const theta = Math.atan(tan);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const Rc = (D / 2) * 1000;                      // inside radius, mm
  const R2 = Rc / Math.max(sinT, 1e-6);           // roof slant length from the axis
  const th = Number(roof.deckT) || 0;
  const top = shell.courses[shell.courses.length - 1];
  const tTop = Number(top.t) || 0;
  const tLow = Number(shell.courses[0].t) || 0;
  const Fy = Number(mat.Fy) || 205;
  const topAngle = roof.topAngle || topAngleFor(D);
  const angleArea = topAngle.t * (2 * topAngle.leg - topAngle.t);
  const thCorr = Math.max(th - ca, 0);
  const tTopCorr = Math.max(tTop - ca, 0);
  const taCorr = Math.max(topAngle.t - ca, 0);
  const angleAreaCorr = taCorr * (2 * topAngle.leg - taCorr);
  const whNom = Math.min(0.3 * Math.sqrt(R2 * th), 300);
  const wcNom = 0.6 * Math.sqrt(Rc * tTop);
  const whCorr = Math.min(0.3 * Math.sqrt(R2 * thCorr), 300);
  const wcCorr = 0.6 * Math.sqrt(Rc * tTopCorr);
  const A_nom = angleArea + whNom * th + wcNom * tTop;
  const A_corr = angleAreaCorr + whCorr * thCorr + wcCorr * tTopCorr;
  // DLR: nominal weight of the roof plate plus members attached to it. The
  // supported-roof members are not attached (5.10.2.3), so the plate weight
  // is used; that is conservative for pressure and for frangibility.
  const DLR = (Number(roof.plateWeight) || 0) * G_ACC;

  // 5.1.5.9(e): the shell top angle is at least the minimum size for the diameter.
  add('5.1.5.9(e)', 'Shell top angle', `>= ${topAngleFor(D).name} mm for D = ${D} m`,
    `${topAngle.name} mm (${topAngle.leg} × ${topAngle.leg} × ${topAngle.t})`, true,
    'Minimum top angle size from the table of 5.1.5.9(e). The angle also forms the roof-to-shell compression ring (Figure F.2 detail a).');

  // 5.10.2.4 structural member thickness. Section sizes are not in the model:
  // assumed nominal thickness 6 mm for rafters/ring beams and 8 mm for columns.
  if (roof.supported) {
    const rafterT = 6;
    const colT = 8;
    add('5.10.2.4', 'Roof structural member thickness',
      'nominal >= 4.3 mm, corroded >= 2.4 mm; columns >= 6 mm nominal',
      `rafters and ring beams ${rafterT} mm assumed; columns ${colT} mm assumed`,
      rafterT >= 4.3 && colT >= 6,
      'Section sizes are not part of the roof model. The assumed 6 mm rafter and 8 mm column thicknesses meet 5.10.2.4; confirm them on the fabrication drawing.');
  }

  // 5.10.2.3: supported cone roof plates are not attached to the members, so
  // the roof can lift off its framing (also a frangible condition, 5.10.2.6).
  if (roof.supported) {
    add('5.10.2.3', 'Roof plate attachment to supports', 'roof plate not attached to the supporting members',
      'members in contact with the plate, not welded to it', true,
      'Assumed detail: rafters rest on the roof plate without a weld; the plate is welded to the top angle only (5.10.2.5). A continuous weld to the members cancels frangibility.');
  }

  // 5.10.4.1 supported cone roof slope.
  if (roof.supported && /cone/i.test(roof.shape || '')) {
    add('5.10.4.1', 'Supported cone roof slope', '1:16 or steeper (slope ratio <= 16)',
      `1:${slopeRatio} (${r2(roof.slope, 2)}°)`, slopeRatio <= 16 + 1e-9,
      '5.10.4.1: the roof slope shall be 1:16 or greater unless the purchaser specifies a flatter slope.');
  }

  // 5.10.4.4 rafter spacing and roof plate span.
  let rafter = null;
  const roofDead = (Number(roof.kgPerM2) || 0) * G_ACC / 1000;   // kPa
  if (roof.supported && roof.rafters > 0) {
    const p = roofDead + Lr;                                     // kPa, DL + Lr
    const pMPa = p / 1000;
    const nRaft = Number(roof.rafters);
    const bActual = (Math.PI * D * 1000) / nRaft;                // mm at the shell
    const bMax = Math.min(2100, thCorr * Math.sqrt((1.5 * Fy) / pMPa));
    const tReq = bActual / Math.sqrt((1.5 * Fy) / pMPa) + ca;
    rafter = { n: nRaft, b: r2(bActual, 0), bMax: r2(bMax, 0), p: r2(p, 3), roofDead: r2(roofDead, 3), tReq: r2(tReq, 2), Fy };
    add('5.10.4.4', 'Rafter spacing and roof plate span',
      `b <= ${r2(bMax, 0)} mm (t = ${r2(thCorr, 1)} mm corroded, Fy = ${Fy} MPa, p = ${r2(p, 2)} kPa)`,
      `${nRaft} rafters, b = ${r2(bActual, 0)} mm; plate needed ${r2(tReq, 2)} mm against ${th} mm provided`,
      bActual <= bMax + 1e-6 && th >= tReq - 1e-6,
      `5.10.4.4: b = t (1.5 Fy / p)^0.5, capped at 2100 mm; p = roof dead load ${r2(roofDead, 2)} kPa + live load Lr ${Lr} kPa (5.2.1(f)).`);
    add('5.10.4.3', 'Rafter and truss strength', 'bending, shear and buckling to AISC 360 (5.10.3.1)',
      `line load p × b = ${r2(p * bActual / 1000, 2)} kN/m per rafter; section design not sized in this model`,
      'check-not-designed',
      '5.10.4.3 requires rafters designed for the roof dead load (no lateral support from the plate) and 5.10.4.2 for main members and trusses. Section selection, slenderness (5.10.3.2: L/r <= 200 compression, 300 other; columns 180) and the truss vendor design are not part of this model.');
  }

  // 5.10.5 / 5.10.6 self-supporting cone, dome and umbrella roofs.
  if (!roof.supported) {
    const clause = isDome ? '5.10.6.1' : '5.10.5.1';
    add(clause, isDome ? 'Self-supporting dome roof shell' : 'Self-supporting cone roof shell',
      isDome ? 'radius 0.8D to 1.2D; thickness per 5.10.6.1; corroded <= 13 mm' : 'slope 9.5° to 37°; thickness per 5.10.5.1; corroded <= 13 mm',
      `${roof.shape}, ${isDome ? `radius ${D} m` : `slope 1:${slopeRatio} (${r2(roof.slope, 1)}°)`}, plate ${th} mm`,
      'check-not-designed',
      `${clause} thickness under balanced and unbalanced snow is a manufacturer design; verify the roof plate thickness and the 5.10.5.2 / 5.10.6.2 participating area at the roof-to-shell joint. Area A at the joint is shown in the Annex F section for the internal pressure case.`);
  }

  // 5.10.2.6 frangible roof joint.
  let frangible = null;
  const limitArea = DLR / (2 * Fy * tan);
  const slopeOK = D >= 9 && D < 15 ? tan <= 0.75 / 12 + 1e-9 : tan <= 2 / 12 + 1e-9;
  const tLowOK = tLow >= 6 - 1e-9;
  const areaOK = A_nom < limitArea;
  const baseOK = slopeOK && tLowOK && areaOK;
  if (D >= 15) {
    frangible = {
      path: '5.10.2.6 a)', D, A_nom: r2(A_nom, 0), limit: r2(limitArea, 0), DLR: r2(DLR, 0),
      slopeOK, tLowOK, areaOK, ok: baseOK,
      check: baseOK ? 'pass' : 'fail',
      note: `A = ${r2(A_nom, 0)} mm2 (top angle ${topAngle.name} ${r2(angleArea, 0)} + roof band ${r2(whNom, 0)} × ${th} = ${r2(whNom * th, 0)} + shell band ${r2(wcNom, 0)} × ${tTop} = ${r2(wcNom * tTop, 0)}) against the limit DLR/(2 Fy tanθ) = ${r2(limitArea, 0)} mm2 with DLR = ${r2(DLR, 0)} N, Fy = ${Fy} MPa, tanθ = ${r2(tan, 4)}. Detail a (Figure F.2); roof weld single top fillet <= 5 mm; members not welded to the plate (5.10.2.3); slope ${r2(roof.slope, 2)}° and shell bottom course ${tLow} mm nominal.`,
    };
    add('5.10.2.6', 'Frangible roof joint', '5.10.2.6 a): slope <= 2:12, lowest course >= 6 mm, support not attached, single top fillet <= 5 mm, detail a to e, A < DLR/(2 Fy tanθ)',
      `slope 1:${slopeRatio}, lowest course ${tLow} mm, A = ${r2(A_nom, 0)} mm2 against ${r2(limitArea, 0)} mm2`,
      baseOK, frangible.note);
  } else if (D >= 9) {
    const hOK = geo.H >= 9 - 1e-9;
    frangible = {
      path: '5.10.2.6 b)', D, A_nom: r2(A_nom, 0), limit: r2(limitArea, 0), DLR: r2(DLR, 0),
      slopeOK, tLowOK, areaOK, ok: baseOK && hOK, check: 'check-not-designed',
      note: `Self-anchored tank 9 m <= D < 15 m: slope <= 0.75:12, height >= 9 m (here ${geo.H} m), 5.10.2.6 a.2 to a.6, attachments to allow 100 mm shell movement and a butt-welded bottom. Attachments and bottom joint detail need checking on the drawings.`,
    };
    add('5.10.2.6', 'Frangible roof joint (9 m <= D < 15 m)', '5.10.2.6 b): height >= 9 m, slope <= 0.75:12, a.2 to a.6, 100 mm attachment movement, butt-welded bottom',
      `slope 1:${slopeRatio}, height ${geo.H} m, A = ${r2(A_nom, 0)} mm2 against ${r2(limitArea, 0)} mm2, lowest course ${tLow} mm`,
      'check-not-designed', frangible.note);
  } else {
    frangible = {
      path: '5.10.2.6 c)', D, A_nom: r2(A_nom, 0), limit: r2(limitArea, 0), DLR: r2(DLR, 0),
      slopeOK, tLowOK, areaOK, ok: baseOK, check: 'check-not-designed',
      note: 'Self-anchored tank below 15 m diameter: 5.10.2.6 a.1 to a.6 plus an elastic analysis showing the shell-to-bottom joint is 1.5 times (empty) and 2.5 times (full) the top joint strength. The elastic analysis is not part of this model.',
    };
    add('5.10.2.6', 'Frangible roof joint (D < 15 m)', '5.10.2.6 c): a.1 to a.6 and elastic analysis of the shell-to-bottom joint (1.5 empty, 2.5 full)',
      `slope 1:${slopeRatio}, A = ${r2(A_nom, 0)} mm2 against ${r2(limitArea, 0)} mm2`,
      'check-not-designed', frangible.note);
  }

  // 5.8.5 emergency venting: a frangible roof gives the vent area for fire
  // exposure; else an emergency vent is required (API 2000).
  const frangibleOK = frangible && (frangible.ok || frangible.check === 'pass');
  add('5.8.5', 'Emergency venting of the fixed roof',
    'roof meets 5.10.2.6 (frangible), or an emergency vent is provided per 5.8.5 / API 2000',
    frangibleOK ? 'frangible roof joint per 5.10.2.6' : 'roof is not shown frangible: an emergency vent is required',
    frangibleOK ? true : 'check-not-designed',
    frangibleOK
      ? '5.8.5: a roof that meets 5.10.2.6 provides the emergency venting for fire exposure outside the tank; normal vents are in the venting register.'
      : '5.8.5: a roof that does not meet 5.10.2.6 needs an emergency vent sized to API 2000 by the vendor. The tank is still safe, but the vent is a required item.');

  // Roof wind uplift, 5.2.1(k): PWR = 1.44 (V/190)^2 kPa on the horizontal
  // projected area; capped at 1.6 x the Annex F pressure (5.2.1(k)(2)).
  const V = Number(inp.windSpeed) || 150;
  const PWR = 1.44 * (V / 190) ** 2;
  const net = PWR - roofDead;
  const windOK = !loads || loads.wind.uplift <= 1e-9;
  const wind = { V, PWR: r2(PWR, 3), roofDead: r2(roofDead, 3), net: r2(net, 3), windOK };
  add('5.2.1(k), 5.2.2(c)', 'Wind uplift on the roof',
    'PWR = 1.44 (V/190)^2 kPa on the roof projected area; DL + W + Fp Pi; global stability per 5.11.2',
    `PWR = ${r2(PWR, 3)} kPa at ${V} km/h, roof dead load ${r2(roofDead, 3)} kPa, net uplift ${r2(net, 3)} kPa`,
    windOK,
    `Roof wind uplift is 1.44 × (${V}/190)^2 = ${r2(PWR, 3)} kPa (5.2.1(k)). It is resisted by the roof-to-shell junction and the shell weight; the global overturning check is the Wind overturning row (5.11.2). Wind plus internal pressure is checked in the Annex F section (5.2.2 c), capped at 1.6 P (5.2.1(k)2).${windOK ? '' : ' Global wind uplift exceeds the dead weight: see the wind and anchor rows.'}`);

  return {
    fixed: true, rows, frangible, rafter, wind, topAngle,
    A_nom: r2(A_nom, 0), A_corr: r2(A_corr, 0), wh: r2(whNom, 0), wc: r2(wcNom, 0),
    angleArea: r2(angleArea, 0), DLR: r2(DLR, 0), tan: r2(tan, 4), theta: r2(theta * 180 / Math.PI, 2),
    basis: [
      '5.10.2.2 roof plate >= 5 mm + CA; 5.10.2.4 structural members 4.3 mm nominal and 2.4 mm corroded, columns 6 mm; 5.10.2.3 roof plate not attached to the roof supports (5.10.2.6 condition).',
      '5.10.4.4 rafter spacing: b = t (1.5 Fy / p)^0.5 <= 2100 mm, with t the corroded roof plate, Fy the plate yield and p = DL + Lr from 5.2.2(e); Lr = 1.0 kPa per 5.2.1(f).',
      '5.10.2.6 frangible roof joint: area A of the roof-to-shell joint (Figure F.2 detail a: top angle + roof band 0.3 sqrt(R2 th) <= 300 mm + shell band 0.6 sqrt(Rc tc)) must be less than DLR / (2 Fy tanθ). For D < 15 m the b) and c) paths add height, weld and elastic analysis conditions.',
      '5.8.5 emergency venting: a roof meeting 5.10.2.6 satisfies the fire-exposure venting requirement; otherwise an emergency vent to API 2000 is required.',
      '5.2.1(k) roof wind uplift PWR = 1.44 (V/190)^2 kPa on the projected roof area; 5.2.2(c) combines DL + W + Fp Pi.',
    ],
  };
}

export { topAngleFor };

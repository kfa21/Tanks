// Seismic design, API 650 14th edition (2025) Annex E, E.3 to E.6.2, for a
// ground-supported, flat-bottom tank. Metric units only.
//
//   E.3 / E.4  site class, Fa, Fv, SMS, SM1, SDS, SD1, Ai, Ac, Ks, Tc
//   E.6.1.1    effective impulsive and convective weights Wi, Wc (E.24 - E.26)
//   E.6.1.2    centres of action Xi, Xc (E.27 - E.29)
//   E.6.1.5    base shear Vi, Vc, V (E.6.1-1 to -3), ringwall moment Mrw
//              (E.6.1.5-1), slab moment Ms (E.6.1.5-2)
//   E.6.2.1.1  anchorage ratio J for a self-anchored tank (E.50, E.51), wa and
//              wint, and the annular ring width L
//   E.6.2.2    maximum longitudinal shell compression stress sigma_c
//              (E.54, E.56) against the allowable Fc (E.6.2.2.3)
//
// The impulsive period Ti is not calculated in this build: Ai is taken on the
// short-period plateau, SDS I / Rwi (E.4.6.1-1), which is the value the code
// uses when Ti is below the transition period and is conservative otherwise.
// Av, the vertical acceleration coefficient, is taken as 0.14 Ss. TL is 4 s,
// the value E.4.6.1 gives for sites outside the USA where the ASCE 7 map is
// not used.
const G_ACC = 9.81;
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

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

// Site coefficients, ASCE 7 Tables 11.4-1 and 11.4-2 as adopted by API 650
// Table E.1 and Table E.2. Site classes E and F are not used here.
export const FA_TABLE = { B: [1, 1, 1, 1, 1], C: [1.2, 1.2, 1.1, 1.0, 1.0], D: [1.6, 1.4, 1.2, 1.1, 1.0], E: [2.5, 1.7, 1.2, 0.9, 0.9] };
export const FV_TABLE = { B: [1, 1, 1, 1, 1], C: [1.7, 1.6, 1.5, 1.4, 1.3], D: [2.4, 2.0, 1.8, 1.6, 1.5], E: [4.2, 3.3, 2.8, 2.4, 2.4] };

export function buildSeismic({ geo, inp, mat, shell, roof, bottom }) {
  const D = geo.D;
  const H = geo.liquidLevel;              // E.2: H = maximum design product level
  const G = Number(inp.G) || 1;

  // ---- E.3 / E.4 spectral inputs ----
  const Ss = Number(inp.ss) || 0;
  const S1 = Number(inp.s1) || 0;
  const siteClass = String(inp.siteClass || 'C');
  const Fa = siteFactor(FA_TABLE[siteClass] || FA_TABLE.C, Ss);
  const Fv = siteFactor(FV_TABLE[siteClass] || FV_TABLE.C, S1);
  const SMS = Fa * Ss;
  const SM1 = Fv * S1;
  const SDS = (2 / 3) * SMS;
  const SD1 = (2 / 3) * SM1;
  const TL = 4.0;

  // ---- E.5 / E.4.6.1 acceleration parameters ----
  const I = Number(inp.importance) || 1.0;
  const SUG = I >= 1.5 ? 'III' : I > 1.0 ? 'II' : 'I';
  // Table E.4: self-anchored tanks, which this design assumes until J says otherwise.
  const Rwi = 3.5;
  const Rwc = 2.0;
  const AiRaw = SDS * (I / Rwi);
  const Ai = Math.max(0.007, AiRaw);
  const Ks = 0.578 / Math.sqrt(Math.tanh((3.68 * H) / D));
  const Tc = 1.8 * Ks * Math.sqrt(D);
  const K = 1.5;
  const Ac = Tc <= TL
    ? (K * SD1 * I) / (Tc * Rwc)
    : (K * SD1 * TL * I) / (Tc * Tc * Rwc);
  // Vertical acceleration coefficient used in Ge and in the anchorage ratio.
  const Av = 0.14 * Ss;
  const Ge = G * (1 - 0.4 * Av);

  // ---- E.6.1.1 effective weights, E.6.1.2 centres of action ----
  const DH = D / H;
  const WiRatio = DH >= 1.3333
    ? Math.tanh(0.866 * DH) / (0.866 * DH)
    : 1.0 - 0.218 * DH;
  const WcRatio = 0.230 * DH * Math.tanh((3.67 * H) / D);
  const XiRatio = DH >= 1.3333 ? 0.375 : 0.5 - 0.094 * DH;
  const XcRatio = 1.0 - (Math.cosh((3.67 * H) / D) - 1) / (((3.67 * H) / D) * Math.sinh((3.67 * H) / D));

  const Wp = (Math.PI / 4) * D * D * H * G * G_ACC;      // kN
  const Wi = WiRatio * Wp;
  const Wc = WcRatio * Wp;
  const Xi = XiRatio * H;
  const Xc = XcRatio * H;

  // ---- E.6.1.3 shell, roof and framing weights on the shell ----
  const Ws = (shell.shellWeight * G_ACC) / 1000;         // kN
  const Xs = shell.courses.reduce((s, c) => s + c.weight * (c.elevBottom + c.height / 2), 0) / Math.max(shell.shellWeight, 1);
  const fixedRoof = roof.type === 'fixed';
  // A floating roof is carried by the product, so it adds no Wr to the shell.
  const Wr = fixedRoof ? (roof.weight * G_ACC) / 1000 : 0;
  const Xr = fixedRoof ? H + (Number(roof.rise) || 0) / 2 : 0;
  const Wf = 0;

  // ---- E.6.1 base shear and overturning moments ----
  const Vi = Ai * (Ws + Wr + Wf + Wi);
  const Vc = Ac * Wc;
  const V = Math.sqrt(Vi * Vi + Vc * Vc);
  const momentI = Ai * (Wi * Xi + Ws * Xs + Wr * Xr);
  const momentC = Ac * Wc * Xc;
  const Mrw = Math.sqrt(momentI * momentI + momentC * momentC);
  // Slab moment: the same forces acting at the bottom of the foundation slab.
  // The slab depth is not known before the civil design, so 0.20 m is used.
  const ds = 0.20;
  const Xis = Xi + ds;
  const Xcs = Xc + ds;
  const Ms = Math.sqrt((Ai * (Wi * Xis + Ws * Xs + Wr * (Xr + ds))) ** 2 + (Ac * Wc * Xcs) ** 2);

  // ---- E.6.2.1.1 self-anchored tank: anchorage ratio J ----
  const ca = Number(inp.ca) || 0;
  const firstT = shell.courses[0] ? shell.courses[0].t : 0;
  const ts = Math.max(firstT - ca, 1);                   // corroded bottom course, mm
  const Fty = Number(mat.Fy) || 205;                     // bottom plate yield taken as the shell grade
  // Annular plate under the shell, corroded, not thicker than the first course.
  const tAnnRaw = bottom.annular ? bottom.tAnn : bottom.tBottom;
  const ta = Math.max(Math.min(tAnnRaw - ca, ts), 0.1);
  const wt = ((Ws + Wr) * 1000) / (Math.PI * D);         // N/m, shell + roof on shell
  const waRaw = 99 * ta * Math.sqrt(Fty * H * Ge);       // N/m, E.6.2.1.1-1 (SI)
  const waCap = 201.1 * H * D * Ge;                      // N/m
  const wa = Math.min(waRaw, waCap);
  const wint = 99 * ta * Math.sqrt(Ge * H);              // N/m, E.6.2.1.1-2 (SI)
  // E.6.2.1.1.2: the annulus that resists uplift shall not be wider than 0.035 D.
  // The annular ring width provided is compared with that limit.
  const annulusProvided = bottom.annular ? bottom.wAnn / 1000 : 0;
  const Lmax = 0.035 * D;
  const denom = D * D * (wt * (1 + 0.4 * Av) + wa - 0.4 * wint);
  const J = denom > 0 ? (Mrw * 1000) / denom : 99;
  const Jcrit = J <= 0.785 ? 'no calculated uplift (J <= 0.785)' : J <= 1.54 ? 'uplift occurs, tank stable (0.785 < J <= 1.54)' : 'not stable, mechanical anchorage required (J > 1.54)';

  // ---- E.6.2.2 shell compression ----
  const sigmaC = J <= 0.785
    ? (wt * (1 + 0.4 * Av) + (1.273 * Mrw * 1000) / (D * D)) / (1000 * ts)
    : (wt * (1 + 0.4 * Av) + wa) / (0.607 - 0.18667 * Math.pow(J, 2.3)) / (1000 * ts);
  const ghd = (Ge * H * D * D) / (ts * ts);
  const FcHigh = 83 * ts / D;
  const FcLow = Math.min(83 * ts / (2.5 * D) + 7.5 * Math.sqrt(Ge * H), 0.5 * Fty);
  const Fc = ghd >= 44 ? FcHigh : FcLow;
  const FcCase = ghd >= 44 ? 'G H D^2 / t^2 >= 44: 83 t / D' : 'G H D^2 / t^2 < 44: 83 t / (2.5 D) + 7.5 sqrt(G H), capped at 0.5 Fy';
  const shellCompOK = sigmaC <= Fc;

  // ---- E.6.2.3 load to the ringwall and slab ----
  const ringLine = (wt * (1 + 0.4 * Av) + (1.273 * Mrw * 1000) / (D * D)) / 1000; // kN/m at the compressed toe
  const Pf = sigmaC * ts;                                  // N/mm, longitudinal compression force

  const selfAnchored = J <= 1.54 && shellCompOK;
  const anchorRequired = !selfAnchored;
  const uplift = anchorRequired ? Math.max(0, Mrw / (D / 2) - (Ws + Wr)) : 0;

  const basis = [
    `E.3/E.4: Ss = ${Ss}, S1 = ${S1}, site class ${siteClass}. Fa = ${r2(Fa, 2)}, Fv = ${r2(Fv, 2)}; SMS = Fa Ss = ${r2(SMS, 3)}, SM1 = Fv S1 = ${r2(SM1, 3)}; SDS = 2/3 SMS = ${r2(SDS, 3)}, SD1 = 2/3 SM1 = ${r2(SD1, 3)}. TL = ${TL} s.`,
    `E.4.6.1: I = ${I} (SUG ${SUG}), Rwi = ${Rwi}, Rwc = ${Rwc} (Table E.4, self-anchored); Ai = SDS I / Rwi = ${r2(AiRaw, 4)} -> ${r2(Ai, 4)} (minimum 0.007). Ks = 0.578 / sqrt(tanh(3.68 H/D)) = ${r2(Ks, 3)}; Tc = 1.8 Ks sqrt(D) = ${r2(Tc, 2)} s; K = 1.5; Ac = K SD1 I / (Tc Rwc) = ${r2(Ac, 4)} g.`,
    `E.6.1.1: Wp = ${r2(Wp, 0)} kN. D/H = ${r2(DH, 3)}; Wi/Wp = ${r2(WiRatio, 3)}, Wc/Wp = ${r2(WcRatio, 3)}; Wi = ${r2(Wi, 0)} kN, Wc = ${r2(Wc, 0)} kN.`,
    `E.6.1.2: Xi/H = ${r2(XiRatio, 3)}, Xc/H = ${r2(XcRatio, 3)}; Xi = ${r2(Xi, 2)} m, Xc = ${r2(Xc, 2)} m. Shell weight Ws = ${r2(Ws, 0)} kN at Xs = ${r2(Xs, 2)} m; roof weight on shell Wr = ${r2(Wr, 0)} kN.`,
    `E.6.1: Vi = Ai (Ws + Wr + Wf + Wi) = ${r2(Vi, 0)} kN; Vc = Ac Wc = ${r2(Vc, 0)} kN; V = sqrt(Vi^2 + Vc^2) = ${r2(V, 0)} kN.`,
    `E.6.1.5: Ai (Wi Xi + Ws Xs + Wr Xr) = ${r2(momentI, 0)} kNm; Ac Wc Xc = ${r2(momentC, 0)} kNm; Mrw = ${r2(Mrw, 0)} kNm. Slab moment Ms = ${r2(Ms, 0)} kNm (slab depth ${ds} m assumed).`,
    `E.6.2.1.1: wt = ${r2(wt, 0)} N/m; ta = ${r2(ta, 1)} mm; wa = 99 ta sqrt(Fy H Ge) = ${r2(waRaw, 0)} N/m (cap 201.1 H D Ge = ${r2(waCap, 0)} N/m); wint = 99 ta sqrt(Ge H) = ${r2(wint, 0)} N/m; Av = 0.14 Ss = ${r2(Av, 4)}. Denom = D^2 (wt (1 + 0.4 Av) + wa - 0.4 wint) = ${r2(denom, 0)} N m; J = Mrw / denom = ${r2(J, 3)}. ${Jcrit}.`,
    `E.6.2.1.1.2: annular ring provided ${r2(annulusProvided, 2)} m wide against the 0.035 D = ${r2(Lmax, 2)} m limit on the annulus that resists uplift.`,
    `E.6.2.2: ts = ${r2(ts, 2)} mm (first course less CA). sigma_c = ${r2(sigmaC, 2)} MPa. G H D^2 / t^2 = ${r2(ghd, 1)}; Fc = ${r2(Fc, 2)} MPa (${FcCase}). ${shellCompOK ? 'sigma_c <= Fc.' : 'sigma_c is above Fc.'}`,
    selfAnchored
      ? 'Self-anchored: no mechanical anchorage required by E.6.2.1.1.'
      : 'Mechanical anchorage is required: E.6.2.1.1 or E.6.2.2 is not met.',
  ];

  return {
    Ss, S1, siteClass, Fa: r2(Fa, 3), Fv: r2(Fv, 3), SMS: r2(SMS, 4), SM1: r2(SM1, 4),
    SDS: r2(SDS, 3), SD1: r2(SD1, 3), TL, I, SUG, Rwi, Rwc,
    AiRaw: r2(AiRaw, 4), Ai: r2(Ai, 4), K, Ks: r2(Ks, 3), Tc: r2(Tc, 2), Ac: r2(Ac, 4),
    Av: r2(Av, 4), Ge: r2(Ge, 3), DH: r2(DH, 3),
    WiRatio: r2(WiRatio, 3), WcRatio: r2(WcRatio, 3), XiRatio: r2(XiRatio, 3), XcRatio: r2(XcRatio, 3),
    Wp: r2(Wp, 0), Wi: r2(Wi, 0), Wc: r2(Wc, 0), Xi: r2(Xi, 2), Xc: r2(Xc, 2),
    Ws: r2(Ws, 0), Wr: r2(Wr, 0), Wf, Xs: r2(Xs, 2), Xr: r2(Xr, 2),
    Vi: r2(Vi, 0), Vc: r2(Vc, 0), V: r2(V, 0), momentI: r2(momentI, 0), momentC: r2(momentC, 0),
    Mrw: r2(Mrw, 0), Ms: r2(Ms, 0), ds,
    M: r2(Mrw, 0),            // kept for pages that read the governing seismic moment
    wt: r2(wt, 0), ta: r2(ta, 1), Fty, waRaw: r2(waRaw, 0), waCap: r2(waCap, 0), wa: r2(wa, 0), wint: r2(wint, 0),
    annulusProvided: r2(annulusProvided, 2), Lmax: r2(Lmax, 2), denom: r2(denom, 0), J: r2(J, 3), Jcrit,
    ts: r2(ts, 2), sigmaC: r2(sigmaC, 2), ghd: r2(ghd, 1), Fc: r2(Fc, 2), FcCase,
    shellCompOK, selfAnchored, anchorRequired, uplift: r2(uplift, 1),
    ringLine: r2(ringLine, 1), Pf: r2(Pf, 1),
    basis,
  };
}

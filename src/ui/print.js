// Print-ready report and drawing set generator (opens the browser print dialog).
import * as DW from '../render/drawings.js';
import { fmtMoney } from './views.js';
import { findCodeEdition } from '../data/standards.js';
import { buildNozzleSchedule } from '../engine/nozzleSchedule.js';

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
const n1 = (v) => (Number(v) || 0).toFixed(1);
const n2 = (v) => (Number(v) || 0).toFixed(2);
const n3 = (v) => (Number(v) || 0).toFixed(3);
const n4 = (v) => (Number(v) || 0).toFixed(4);

const CSS = `
@page { size: A4; margin: 20mm 12mm 22mm; }
@media screen { body { padding: 22px 26px; max-width: 940px; margin: 0 auto; } }
@page land { size: A4 landscape; margin: 16mm 9mm 16mm; }
@page land3 { size: A3 landscape; margin: 16mm 9mm 16mm; }
.land { page: land; }
.land3 { page: land3; }
@media print {
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  h2, h3 { page-break-after: avoid; }
  .cover { page-break-inside: avoid; }
  .land .draw svg { max-height: 150mm; }
  .land3 .draw svg { max-height: 245mm; }
}
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; font-size: 10px; color: #111827; line-height: 1.45; margin: 0; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 14px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #0f172a; }
h3 { font-size: 11.5px; margin: 12px 0 4px; }
p { margin: 4px 0; }
ul, ol { margin: 4px 0 4px 16px; padding: 0; }
li { margin: 2px 0; }
table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-size: 8.6px; }
th, td { border: 0.6px solid #94a3b8; padding: 2.6px 4px; text-align: left; vertical-align: top; }
th { background: #e2e8f0; font-weight: 600; }
td.num, td.n { text-align: right; }
.cover { border: 2px solid #0f172a; padding: 18px; margin-bottom: 12px; }
.cover .sub { font-size: 12px; color: #334155; }
.meta { display: flex; gap: 18px; flex-wrap: wrap; font-size: 9px; margin-top: 10px; color: #334155; }
.kpis { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
.kpi { border: 0.6px solid #94a3b8; padding: 6px 8px; min-width: 110px; }
.kpi b { display: block; font-size: 13px; }
.pb { page-break-before: always; }
.draw { width: 100%; page-break-inside: avoid; margin-bottom: 8px; }
.draw svg { width: 100%; height: auto; }
.avoid { page-break-inside: avoid; }
.tot td { font-weight: 700; }
.note { font-size: 8px; color: #475569; }
.sign { display: flex; gap: 30px; margin-top: 40px; }
.sign div { flex: 1; border-top: 0.8px solid #0f172a; padding-top: 4px; font-size: 9px; }
`;

const DISCLAIMER = 'This is an estimating and proposal tool, not a design of record. All values must be checked by a qualified engineer against the API 650 edition in force.';

const cssText = (s) => String(s).replace(/"/g, '\\"').replace(/\n/g, ' ');

// A held shell must be visible on every printed and exported output.
function holdBox(d) {
  const r = d.shell && d.shell.release;
  if (!r || !r.held) return '';
  return `<div style="border:2px solid #b91c1c;background:#fef2f2;color:#7f1d1d;padding:8px 10px;margin:10px 0;page-break-inside:avoid">
    <b>${esc(r.title)}</b><br>${r.reasons.map(esc).join('<br>')}<br>
    <span style="font-size:8px">The package is shown for study only. Correct the shell schedule, or approve a plate above the ${r.cap} mm stock cap, before any output is used for fabrication.</span></div>`;
}

// The code basis, the disclaimer and the check line sit in the page margins,
// so they repeat on every printed page of every document. The basis is read
// from the project, so an old file shows the edition and rates it was made on.
function printBasisCSS(d) {
  const head = cssText(`TankForge · ${d.inp.codeEdition || 'API 650'} · Rates set ${d.inp.rateDate || '—'}`);
  const foot = cssText(`${DISCLAIMER}\\A Checked by: ______, qualified engineer, date ______.`);
  const margins = `
  @top-left { content: "${head}"; font-size: 7.2pt; color: #475569; }
  @bottom-left { content: "${foot}"; font-size: 6.8pt; line-height: 1.35; color: #475569; white-space: pre; }`;
  return `
@page {${margins} }
@page land {${margins} }
@page land3 {${margins} }`;
}

// Rim seals, written once for the report and the proposal. The seal names,
// materials, lengths and tolerances come from the seal object that the Roof tab
// shows; the rate and the amount come from the priced BOQ lines H-01 and H-02.
function sealBlock(d) {
  const s = d.seals;
  if (!s || !s.required) return '';
  const boq = d.boq;
  const h1 = boq.items.find((i) => i.code === 'H-01');
  const h2 = boq.items.find((i) => i.code === 'H-02');
  const total = (h1 ? h1.amount : 0) + (h2 ? h2.amount : 0);
  const rows = [
    ['Primary', esc(s.primaryName), esc(s.primaryMaterial), `${n1(s.primary)} m`, h1 ? fmtMoney(h1.rate, boq) : '—', h1 ? fmtMoney(h1.amount, boq) : '—'],
    ['Secondary', h2 ? esc(s.secondaryName) : 'None selected', h2 ? esc(s.secondaryMaterial) : '—', h2 ? `${n1(s.secondary)} m` : '—', h2 ? fmtMoney(h2.rate, boq) : '—', h2 ? fmtMoney(h2.amount, boq) : '—'],
    ['<b>Total</b>', '', '', `${n1(s.primary + s.secondary)} m`, '', `<b>${fmtMoney(total, boq)}</b>`],
  ];
  const note = `Rim gap ${s.gap * 1000} mm; gap tolerance +100/-0 mm, no gaps above 3 mm over 300 mm. ${s.overridden ? 'Manual seal choice, not the recommendation.' : 'Matches the recommended seal for this roof and product.'}`;
  return `<div class="avoid"><h3>Rim seals</h3>${ptbl(['Stage', 'Seal', 'Material', 'Length', 'Rate', 'Amount'], rows)}<p class="note">${esc(note)}</p></div>`;
}

function ptbl(head, rows) {
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function reportHTML(d) {
  const { geo, shell, boq, civil, schedule, weld, fire, cp, leak } = d;
  const cover = `
  <div class="cover">
    <h1>${esc(d.inp.projectName || 'Tank Package')}</h1>
    <div class="sub">Storage tank design, estimation & construction package</div>
    <h2 style="border:none;margin:10px 0 2px">${esc(d.tt.name)} — ${n2(geo.D)} m dia × ${n2(geo.H)} m high</h2>
    <div class="sub">${esc(d.fluid.name)} · ${n0(geo.capacity)} m³ gross · ${n0(geo.working)} m³ working</div>
    <div class="meta">
      <span>Client: ${esc(d.inp.client || '-')}</span>
      <span>Location: ${esc(d.inp.location || '-')}</span>
      <span>Tank: ${esc(d.inp.tankTag)}</span>
      <span>Doc: ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)}</span>
      <span>Date: ${esc(d.inp.startDate)}</span>
    </div>
    <div class="kpis">
      <div class="kpi">Total steel<b>${n1(d.quantities.totalSteel)} t</b></div>
      <div class="kpi">Package cost<b>${fmtMoney(boq.total, boq)}</b></div>
      <div class="kpi">Cost / m³<b>${fmtMoney(boq.costPerM3, boq)}</b></div>
      <div class="kpi">Rate / tonne<b>${fmtMoney(boq.rates.overall, boq)}</b></div>
      <div class="kpi">Mechanical / tonne<b>${fmtMoney(boq.rates.mechanical, boq)}</b></div>
      <div class="kpi">Programme<b>${schedule.projectDur} days</b></div>
    </div>
    ${holdBox(d)}
  </div>`;

  const designBasis = d.docs.basis.map((s) => `
    <h2>${esc(s.h)}</h2>
    ${(s.p || []).map((p) => `<p>${esc(p)}</p>`).join('')}
    ${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    ${s.table ? ptbl(s.table.head, s.table.rows.map((r) => r.map((c) => esc(c)))) : ''}`).join('');

  const checks = `<h2>Compliance & screening checks</h2>${ptbl(['Check', 'Required', 'Provided', 'Status', 'Note'],
    d.checks.map((c) => [esc(c.item), esc(c.required), esc(c.provided), c.ok ? 'PASS' : 'CHECK', `<span class="note">${esc(c.note)}</span>`]))}`;

  const shellEd = findCodeEdition(d.inp.codeEdition);
  const shellTable = `<h2>Shell course schedule</h2>
  <p><b>Method in use:</b> ${esc(shell.methodLabel)} method, API 650 §${shell.method === 'vdp' ? esc(shellEd.vdp) : esc(shellEd.ed)}. Both methods are shown for comparison. D and H in metres, stress in MPa, thickness in mm, corrosion allowance added.</p>
  ${ptbl(
    ['Course', 'Elev.', 'Design point', 'Height', 'H', 't design', 't test', 't design + CA', 'Table 5.6a min + CA', 't provided', 'Governed by', 'Plates', 'Weight kg'],
    shell.courses.map((c) => [c.no, n2(c.elevBottom), n2(c.designPoint), n2(c.height), n2(c.Hx), n2(c.tDesign), n2(c.tTest), n2(c.tReq), n2(c.tMin), `<b>${c.t}</b>`, esc(c.governedBy), c.nPlates, n0(c.weight)]),
  )}
  <h3>Both shell methods</h3>${ptbl(['Course', 't one-foot (mm)', 't variable point (mm)', 'Governing method', 'Weight one-foot (kg)', 'Weight variable (kg)'],
    shell.courses.map((c) => [c.no, c.tOneFoot, c.tVdp, esc(c.governs), n0(c.weightOneFoot), n0(c.weightVdp)]))}
  <h3>Variable design point iteration (5.6.4)</h3>${ptbl(['Course', 'Clause', 'x (mm)', 'Iterations', 't one-foot (mm)', 't variable (mm)', 'Detail'],
    shell.courses.map((c) => [c.no, c.vdp ? c.vdp.clause : '-', c.vdp ? n1(c.vdp.x) : '-', c.vdp ? c.vdp.iterations : '-', c.tOneFoot, c.tVdp,
      `<span class="note">${esc(c.vdp && c.vdp.note ? c.vdp.note : 'x iterated per 5.6.4.6 to 5.6.4.8')}</span>`]))}
  <p class="note">Shell steel: ${n0(shell.oneFoot.shellWeight)} kg by the one-foot method, ${n0(shell.vdp.shellWeight)} kg by the variable design point method (${n0(shell.savingKg)} kg difference). The variable method is the full 5.6.4 procedure iterated to convergence: 5.6.4.4 bottom course capped at the one-foot value, 5.6.4.5 second course ratio, 5.6.4.6 to 5.6.4.8 upper courses (K = tL/tu, C = K^0.5 (K-1)/(1+K^1.5), x = min(0.61 sqrt(r tu) + 320 C H, 1000 C H, 1.22 sqrt(r tu))). Applicability 5.6.4.1: L = sqrt(500 D t) = ${n0(shell.vdp.info.L)} mm, L/H = ${n1(shell.vdp.info.LH)} against the limit ${n1(shell.vdp.info.limit)} - ${shell.vdp.info.applies51 ? 'permitted' : 'not permitted'}.</p>`;

  const G = d.girder;
  const girderTxt = G && G.openTop ? `<h2>Wind girders</h2>
  <p>API 650 §${esc(shellEd.topGirder)} (top ring) and §${esc(shellEd.intGirder)} (intermediate rings). Design wind speed ${G.V} km/h (3-second gust, §${esc(shellEd.windPressure)}).</p>
  ${ptbl(['Item', 'Value'], [
    ['Pwv', `${n2(G.Pwv)} kPa = 1.48 x (${G.V}/190)^2`],
    ['Pwd', `${n2(G.Pwd)} kPa = Pwv + 0.24 kPa inward drag`],
    ['Fy', `${G.Fy} MPa = lesser of the material yield and 210 MPa`],
    ['Z required', `6 H D^2 / (0.5 Fy) x (Pwd / 1.72) cm3, D capped at 61 m for the top ring`],
    ['Maximum unstiffened height H1', `${n2(G.spacing.H1)} m = 9.47 t (t/D)^1.5 (1.72/Pwd), t = ${n2(G.spacing.tThin)} mm (nominal less CA, 5.9.6.1 Note 1)`],
    ['Transformed shell height', `${n2(G.spacing.Htr)} m, each course x (t uniform / t actual)^2.5`],
  ])}
  ${ptbl(['Ring', 'HL (m)', 'Z required (cm3)', 'Section', 'Band (mm)', 'Z provided (cm3)', 'Joint clear (mm)', 'Check', 'Weight (kg)'], [
    ['Top', n2(G.top.cover), n1(G.top.required), G.top.section.name, `${G.top.band} (${G.top.bandBasis})`, n1(G.top.provided), 'n/a', G.top.pass ? 'pass' : 'FAIL', n0(G.top.weight)],
    ...G.intermediate.rings.map((r) => [`Intermediate ${r.no}, EL +${n2(r.elevation)} m${r.jointMoved ? ' (moved below joint)' : ''}`, n2(r.h1), n1(r.required), r.section.name, `${r.band} (${r.bandBasis})`, n1(r.provided), `${n0(r.jointGap)} of 150`, r.pass && r.jointOK ? 'pass' : 'FAIL', n0(r.weight)]),
  ])}
  <p class="note">Z is the composite of the ring and the shell band that acts with it: the larger of 16t and 13.4 sqrt(D t) each side for an intermediate ring (5.9.6.6.2), on the lower side only at the top edge (5.9.5.5), about the combined centroid. H1 uses the nominal thickness less the corrosion allowance, the conservative corroded condition of 5.9.6.1 Note 1. Largest transformed gap ${n2(G.spacing.maxGap)} m of H1 ${n2(G.spacing.H1)} m.${G.intermediate.added > 0 ? ` ${G.intermediate.added} ring(s) were added because the 5.9.6.5 joint clearance would otherwise break H1.` : ''} ${esc(G.basis.join(' '))}</p>` : '';

  // Seismic design, Annex E E.3 to E.6.2, with every intermediate value.
  const S = d.loads.seismic;
  const seismicTxt = `<h2 class="pb">Seismic design (API 650 Annex E, E.3 to E.6.2)</h2>
  ${ptbl(['Step (clause)', 'Value'], [
    ['Ss, S1; site class (E.3)', `${S.Ss}, ${S.S1}; ${esc(S.siteClass)}`],
    ['Fa, Fv (Tables E.1, E.2)', `${n2(S.Fa)}, ${n2(S.Fv)}`],
    ['SMS = Fa Ss; SM1 = Fv S1 (E.4.3)', `${n3(S.SMS)}; ${n3(S.SM1)}`],
    ['SDS = 2/3 SMS; SD1 = 2/3 SM1 (E.4.4)', `${n3(S.SDS)}; ${n3(S.SD1)}`],
    ['TL (E.4.6.1)', `${S.TL} s`],
    ['I; SUG (Table E.5)', `${S.I}; ${esc(S.SUG)}`],
    ['Rwi; Rwc (Table E.4, self-anchored)', `${S.Rwi}; ${S.Rwc}`],
    ['Ai = SDS I / Rwi; minimum 0.007 (E.4.6.1-1/-2)', `${n4(S.AiRaw)} -> ${n4(S.Ai)}`],
    ['Ks = 0.578 / sqrt(tanh(3.68 H/D)); Tc = 1.8 Ks sqrt(D) (E.4.5.2)', `${n3(S.Ks)}; ${n2(S.Tc)} s`],
    ['K; Ac = K SD1 I / (Tc Rwc) (E.4.6.1-4)', `${S.K}; ${n4(S.Ac)}`],
    ['Av = 0.14 Ss; Ge = G (1 - 0.4 Av)', `${n4(S.Av)}; ${n3(S.Ge)}`],
    ['Wp = product weight', `${n0(S.Wp)} kN`],
    ['D/H; Wi/Wp; Wc/Wp (E.24-E.26)', `${n3(S.DH)}; ${n3(S.WiRatio)}; ${n3(S.WcRatio)}`],
    ['Wi; Wc', `${n0(S.Wi)} kN; ${n0(S.Wc)} kN`],
    ['Xi/H; Xc/H; Xi; Xc (E.27-E.29)', `${n3(S.XiRatio)}; ${n3(S.XcRatio)}; ${n2(S.Xi)} m; ${n2(S.Xc)} m`],
    ['Ws at Xs; Wr at Xr; Wf', `${n0(S.Ws)} kN at ${n2(S.Xs)} m; ${n0(S.Wr)} kN; ${S.Wf}`],
    ['Vi = Ai (Ws + Wr + Wf + Wi); Vc = Ac Wc; V (E.6.1-1 to -3)', `${n0(S.Vi)} kN; ${n0(S.Vc)} kN; ${n0(S.V)} kN`],
    ['Impulsive moment Ai (Wi Xi + Ws Xs + Wr Xr); convective Ac Wc Xc (E.6.1.5-1)', `${n0(S.momentI)} kNm; ${n0(S.momentC)} kNm`],
    ['Mrw = sqrt(impulsive^2 + convective^2); Ms (slab depth ' + S.ds + ' m)', `${n0(S.Mrw)} kNm; ${n0(S.Ms)} kNm`],
    ['wt = (Ws + Wr) / (pi D); ta; Fty', `${n0(S.wt)} N/m; ${n1(S.ta)} mm; ${S.Fty} MPa`],
    ['wa = 99 ta sqrt(Fy H Ge) (cap 201.1 H D Ge); wint = 99 ta sqrt(Ge H) (E.6.2.1.1.1)', `${n0(S.waRaw)} N/m (cap ${n0(S.waCap)}) -> ${n0(S.wa)} N/m; ${n0(S.wint)} N/m`],
    ['Denominator D^2 (wt (1 + 0.4 Av) + wa - 0.4 wint)', `${n0(S.denom)} N m`],
    ['J = Mrw / denominator (E.50)', `${n3(S.J)} - ${esc(S.Jcrit)}`],
    ['Annulus width provided; limit 0.035 D (E.6.2.1.1.2)', `${n2(S.annulusProvided)} m; ${n2(S.Lmax)} m`],
    ['ts = bottom course less CA; G H D^2 / t^2', `${n2(S.ts)} mm; ${n1(S.ghd)}`],
    ['sigma_c (E.54 or E.56); Fc (E.6.2.2.3)', `${n2(S.sigmaC)} MPa; ${n2(S.Fc)} MPa (${esc(S.FcCase)})`],
    ['Ringwall line load at the compressed toe; Pf = sigma_c ts (E.6.2.3)', `${n1(S.ringLine)} kN/m; ${n1(S.Pf)} N/mm`],
    ['Anchorage (E.6.2.1.1)', S.anchorRequired ? 'Mechanical anchorage required' : 'Self-anchored, no mechanical anchorage required'],
  ])}
  <p class="note">${esc(S.basis.join(' '))}</p>`;

  const FL = d.floating;
  const floatingTxt = FL ? `<h2>Floating roof - API 650 Annex C (C.3 to C.7)</h2>
  ${ptbl(['Clause', 'Item', 'Required', 'Provided', 'Status', 'Note'], FL.rows.map((r) => [esc(r.clause), esc(r.item), esc(r.required), esc(r.provided), r.status === 'pass' ? 'PASS' : r.status === 'fail' ? 'FAIL' : 'CHECK-NOT-DESIGNED', `<span class="note">${esc(r.note)}</span>`]))}
  <p class="note">${esc(FL.basis.join(' '))}</p>` : '';

  // Build 3: roof and junctions (5.10), Annex F pressure (fixed roof only),
  // materials and temperature (5.2, Annex M, Annex S), hydrostatic test (7.3).
  const RC = d.roofChecks, PR = d.pressure, MC = d.materialChecks, HY = d.hydrotest;
  const clauseTbl = (rows) => ptbl(['Clause', 'Item', 'Required', 'Provided', 'Status', 'Note'],
    (rows || []).map((r) => [esc(r.clause), esc(r.item), esc(r.required), esc(r.provided),
      r.status === 'pass' ? 'PASS' : r.status === 'fail' ? 'FAIL' : 'CHECK-NOT-DESIGNED', `<span class="note">${esc(r.note)}</span>`]));
  const roofTxt = RC ? `<h2>Roof structure & junctions - API 650 5.10</h2>${clauseTbl(RC.rows)}
  <p class="note">${esc(RC.basis.join(' '))}</p>` : '';
  const pressureTxt = PR ? `<h2 class="pb">Annex F internal pressure - fixed roof (F.1 to F.7.5)</h2>
  ${ptbl(['Item (clause)', 'Value'], [
    ['Design pressure Pi (F.1.1)', `${PR.Pi} kPa`],
    ['P from compression ring A (F.4.1)', `${PR.P_ring} kPa; A corroded ${PR.A_corr} mm2, required ${PR.A_req} mm2, nominal ${PR.A_nom} mm2`],
    ['Pmax from uplift (F.4.2)', `${PR.P_uplift} kPa (Fp 0.4; DLR ${PR.DLR} N, DLS ${PR.DLS} N)`],
    ['Pf (F.7); 0.8 Pf (F.4.3)', `${PR.Pf} kPa; ${PR.P_limit} kPa`],
    ['Pressure force on roof; roof uplift (F.1.2)', `${PR.FpForce} kN; ${PR.roofUplift} kPa${PR.lightRoof ? ' (below roof plate weight)' : ''}`],
    ['Shell base uplift (F.1.2 / F.1.3)', PR.selfWeighted ? 'F.1.2 met: no anchors for pressure' : `${PR.shellUplift} kN: F.1.3, F.8 anchors required`],
    ['Effective head H_eff (F.2.1)', `${PR.H_eff} m (extra ${PR.headExtra} m)`],
    ['Roof plate under pressure (F.6.1 / F.6.2)', `${PR.tPressReq} mm required (P = ${PR.pEff} kPa, E = ${PR.E}, Sd = ${PR.Sd} MPa)`],
  ])}
  ${clauseTbl(PR.rows)}
  <p class="note">${esc(PR.basis.join(' '))}</p>` : `<h2 class="pb">Annex F internal pressure (F.1 to F.7.5)</h2>
  <p class="note">Floating roof tank: Annex F applies to closed-top (fixed roof) tanks only. This check section is switched off for a floating roof.</p>`;
  const materialTxt = MC ? `<h2>Material &amp; temperature rules - 5.2, Annex M, Annex S</h2>${clauseTbl(MC.rows)}
  <p class="note">${esc(MC.basis.join(' '))}</p>` : '';
  const hydroTxt = HY ? `<div class="pb"><h2>Hydrostatic test sheet - API 650 7.3</h2>
  ${ptbl(['Item (clause)', 'Value'], [
    ['Test water height (7.3.6.1)', `${n2(HY.level)} m - ${esc(HY.levelRule)}`],
    ['Test water volume', `${n0(HY.volume)} m3`],
    ['Test pressure at shell bottom', `${n1(HY.pBottom)} kPa = 9.81 x ${n2(HY.level)} m`],
    ['Bottom course plate', `${HY.tLow} mm nominal`],
    ['Hydrostatic test stress in bottom course (7.3.6, 5.6.1.1)', `${n2(HY.stress)} MPa = 4.9 x ${n2(geo.D)} x (${n2(HY.level)} - 0.3) / ${HY.tLow}, against St ${n1(HY.allow)} MPa: ${HY.stressOK ? 'PASS' : 'FAIL'}`],
    ['Settlement points (7.3.7.5)', `${HY.points} points at <= 10 m spacing (minimum 8), six reading sets`],
    ['Filling rate (7.3.7.5)', esc(HY.fillRates.basis)],
    ['Roof test', HY.annexF ? `F.4.4 air test at ${n2(PR ? PR.Pi : 0)} kPa` : HY.isFixed ? '7.3.8' : '7.3.7.7 rim gap'],
  ])}
  <h3>Settlement and readings</h3><ul>${HY.settlement.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>Test sequence</h3>${ptbl(['No.', 'Activity', 'Clause', 'Detail'], HY.steps.map((s) => [s.no, esc(s.act), esc(s.ref), `<span class="note">${esc(s.detail)}</span>`]))}
  <p class="note">${esc(HY.basis.join(' '))}</p></div>` : '';

  const roofBottom = `<h2>Roof & bottom</h2>${ptbl(['Parameter', 'Roof', 'Bottom / annular'], [
    ['Type', esc(d.roof.shape), d.bottom.annular ? 'Flat / cone up to sump + annular ring' : 'Flat / cone up to sump, sketch plates (no annular ring)'],
    ['Thickness', `${d.roof.deckT} mm${d.roof.roofManual ? ' (manual)' : ''}`, d.bottom.annular ? `${d.bottom.tBottom} mm / ${d.bottom.tAnn} mm${d.bottom.tAnnManual ? ' (manual)' : ''}` : `${d.bottom.tBottom} mm${d.bottom.tBottomManual ? ' (manual)' : ''}`],
    ['Area', `${n0(d.roof.plateArea)} m²`, d.bottom.annular ? `${n0(d.bottom.innerArea)} m² + ${n0(d.bottom.annArea)} m²` : `${n0(d.bottom.innerArea)} m²`],
    ['Weight', `${n0(d.roof.weight)} kg`, `${n0(d.bottom.weight)} kg`],
    ['Details', esc(d.roof.description), d.bottom.annular ? `Annular ${d.bottom.wAnn} mm wide, slope ${n2(d.bottom.slopePct)}%` : `${d.bottom.sketchPlates} sketch plates, slope ${n2(d.bottom.slopePct)}%`],
  ])}${sealBlock(d)}`;

  const civilNote = (boq.clientScope || []).some((s) => s.id === 'civil') ? '<p class="note">By the client. The civil quantities below describe the design and are not in this price.</p>' : '';
  const civilTxt = `<h2>Civil, foundation & bund</h2>${civilNote}${ptbl(['Item', 'Quantity'], [
    ['Ringwall', `${n2(civil.ringW)} m × ${n2(civil.ringH)} m, ${n1(civil.ringVolume)} m³ M30`],
    ['Reinforcement', `${n0(civil.rebarKg)} kg`],
    ['Excavation / backfill', `${n0(civil.excavation)} / ${n0(civil.backfill)} m³`],
    ['Bearing pressure', `${n1(civil.pressure)} kPa of ${n1(civil.bearing)} kPa allowed`],
    ['Bund capacity', `${n0(d.bund.capacity)} m³, wall ${n2(d.bund.wallH)} m`],
    ['Bund lining', `${n0(d.bund.liningArea)} m²`],
  ])}`;

  const clientSystemIds = (boq.clientScope || []).map((s) => s.id);
  const systemsNote = clientSystemIds.includes('cp')
    ? '<p class="note">CP is by the client and is not in this price. The CP design below is shown for coordination.</p>'
    : '';
  const systemsTxt = `<h2>Fire, CP & leak detection</h2>${systemsNote}${ptbl(['System', 'Design'], [
    ['Foam', fire.needsFoam ? `${n0(fire.foamSolution)} L/min of ${fire.foamPct}% solution, ${n0(fire.foamStock)} L stock` : 'Not required for this product'],
    ['Fire water', `${n0(fire.waterDemand)} L/min, ${n0(fire.waterStorage)} m³ storage`],
    ['CP', `${cp.internalAnodes + cp.externalAnodes} anodes, rectifier ${cp.rectifierA} A / ${cp.rectifierV} V, ${cp.schemeName.toLowerCase()}, ${cp.testPoints} test points`],
    ['Leak detection', `${leak.mode}, ${leak.schemeName.toLowerCase()}, ${leak.sensors} sensors, ${leak.sumps} sump${leak.sumps > 1 ? 's' : ''}, ${leak.wells} wells`],
  ])}`;

  const weldTxt = `<h2>Weld plan & NDT</h2>${ptbl(['Parameter', 'Value'], [
    ['Total weld length', `${n0(weld.totalLength)} m`],
    ['Consumables', `${n0(weld.consumablesKg)} kg`],
    ['Welding man-hours', `${n0(weld.weldingMH)}`],
    ['RT / UT / PT', `${n1(weld.rtLength)} m / ${n1(weld.utLength)} m / ${n1(weld.ptLength)} m`],
    ['Vacuum box', `${n1(weld.vacuumLength)} m`],
    ['WPS', weld.wps.map((w) => w.no).join(', ')],
  ])}`;

  // The four construction resource pages: manpower and equipment, materials and
  // temporary works, consumables, and NDT. They print the same rows and amounts
  // as the pages, and the price in the BOQ summary comes from them.
  const R = d.resources || null;
  const rm = (v) => fmtMoney(v, boq);
  const byDisc = (rows) => {
    const map = new Map();
    for (const row of rows) {
      const k = row.discipline || 'Other';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(row);
    }
    return [...map.entries()];
  };
  const byDiscTables = (rows, head, rowOf) => byDisc(rows)
    .map(([dsc, list]) => `<h3>${esc(dsc)}</h3>${ptbl(head, list.map(rowOf))}`).join('');
  const scopeTbl = (rows, total) => ptbl(['Scope', 'Lines', 'Amount', 'Share'], [
    ...rows.map((s) => [esc(s.label), s.rows, rm(s.amount), `${Math.round(s.share * 100)}%`]),
    ['<b>Total</b>', '', `<b>${rm(total)}</b>`, '100%'],
  ]);
  const manpowerTxt = R ? `<h2 class="pb">Manpower &amp; equipment</h2>
  <p>${n0(R.manhours)} man-hours and ${n0(R.plantHours)} plant hours at ${R.hoursPerDay} h per shift, at ${esc(R.city.label)} rates (index ${R.city.index.toFixed(2)}, ${esc(R.city.source)} source). A crew is the man-hours of the trade divided by its working days and shift hours.</p>
  ${scopeTbl(R.scopes, R.total)}
  <h3>Manpower</h3>
  ${byDiscTables(R.manpower, ['Trade', 'Crew', 'Days', 'h / day', 'Rate / h', 'Man-hours', 'Amount'], (x) => [
    `<b>${esc(x.trade)}</b><br><span class="note">${esc(x.note || '')}</span>`, x.qty, x.days, x.hours, rm(x.rate), n0(x.qty * x.days * x.hours), rm(x.amount)])}
  <h3>Plant &amp; equipment</h3>
  ${byDiscTables(R.plant, ['Item', 'Specification', 'Qty', 'Days', 'h / day', 'Rate / h', 'Amount'], (x) => [
    `<b>${esc(x.item)}</b><br><span class="note">${esc(x.note || '')}</span>`, esc(x.spec), x.qty, x.days, x.hours, rm(x.rate), rm(x.amount)])}` : '';
  const tempTxt = R ? `<h2 class="pb">Materials &amp; temporary works</h2>
  ${ptbl(['Permanent material', 'Quantity', 'Basis'], [
    ['Shell plates', `${n2(d.quantities.shellT)} t`, `${d.shell.courses.length} courses`],
    ['Bottom plates', `${n2(d.quantities.bottomT)} t`, `${d.bottom.tBottom} mm${d.bottom.annular ? ` + ${d.bottom.tAnn} mm annular` : ', sketch plates'}`],
    ['Roof plates & framing', `${n2(d.quantities.roofT)} t`, esc(d.roof.shape)],
    ['Total steel', `${n1(d.quantities.totalSteel)} t`, `${n1(d.quantities.steelPerM3)} kg / m³ working`],
    ['Internal / external surface', `${n0(d.quantities.paintIntArea)} / ${n0(d.quantities.paintExtArea)} m²`, 'blast, paint and lining areas'],
    ['Anchor bolts & chairs', `${n0(d.anchor.weight)} kg`, d.anchor.required ? `${d.anchor.n} × ${d.anchor.dia}` : 'not required'],
  ])}
  <h3>Temporary materials &amp; site provision</h3>
  ${byDiscTables(R.temporary, ['Item', 'Unit', 'Qty', 'Rate', 'Amount'], (x) => [
    `<b>${esc(x.desc)}</b><br><span class="note">${esc(x.note || '')}</span>`, esc(x.unit), n1(x.qty), rm(x.rate), rm(x.amount)])}
  <p class="tot">Temporary materials total <b>${rm(R.temporaryTotal)}</b> for the programme.</p>` : '';
  const consTxt = R ? `<h2 class="pb">Consumables</h2>
  <p>${n0(d.weld.consumablesKg)} kg of weld consumables, gases, cutting and grinding discs, blast media and site supplies. Total <b>${rm(R.consumablesTotal)}</b>.</p>
  ${byDiscTables(R.consumables, ['Item', 'Unit', 'Qty', 'Rate', 'Amount'], (x) => [
    `<b>${esc(x.desc)}</b><br><span class="note">${esc(x.note || '')}</span>`, esc(x.unit), n2(x.qty), rm(x.rate), rm(x.amount)])}` : '';
  const ndtTxt = R ? `<h2 class="pb">Non-destructive testing</h2>
  <p>Method, extent and price of every test. Total <b>${rm(R.ndtTotal)}</b>; ${n1(d.weld.rtLength)} m of radiography and ${n1(d.weld.utLength + d.weld.ptLength)} m of UT / PT / MT.</p>
  ${ptbl(['Method', 'Unit', 'Qty', 'Rate', 'Amount'], R.ndt.map((x) => [
    `<b>${esc(x.desc)}</b><br><span class="note">${esc(x.note || '')}</span>`, esc(x.unit), n1(x.qty), rm(x.rate), rm(x.amount)]))}
  <h3>NDT crew &amp; plant</h3>
  ${ptbl(['Resource', 'Crew / qty', 'Days', 'Rate / h', 'Amount'], [
    ...R.manpower.filter((x) => x.discipline === 'NDT & QC').map((x) => [esc(x.trade), x.qty, x.days, rm(x.rate), rm(x.amount)]),
    ...R.plant.filter((x) => x.discipline === 'NDT & QC').map((x) => [esc(x.item), x.qty, x.days, rm(x.rate), rm(x.amount)]),
  ])}` : '';

  // Painting and blasting, then the thermal insulation. Both sections read the
  // same plan objects and the same BOQ lines as the pages.
  const PP = d.paintPlan || null;
  const coatTbl = (rows, area) => ptbl(['Coat', 'Product', 'DFT µm', 'Area m²', 'Paint litres'], [
    ...rows.map((c) => [c.no, esc(c.product), c.dft, n0(c.area), n0(c.litres)]),
    ['<b>Total</b>', '', `<b>${rows.reduce((a, c) => a + c.dft, 0)}</b>`, n0(area), `<b>${n0(rows.reduce((a, c) => a + c.litres, 0))}</b>`],
  ]);
  const paintingTxt = PP ? `<h2 class="pb">Painting &amp; blasting</h2>
  <p>${esc(PP.spec.name)} — ${esc(PP.spec.reference)}.${PP.spec.verified ? '' : ' <b>Indicative:</b> the client schedule could not be verified; this plan uses ISO 12944 C5-M practice.'}</p>
  ${ptbl(['Item', 'Detail'], [
    ['Selected by', PP.spec.pickedBy === 'client name' ? 'Automatic, from the client name' : PP.spec.pickedBy === 'country' ? 'Automatic, from the site country' : 'Picked by the engineer'],
    ['Blast grade', esc(PP.blast.grade)],
    ['Anchor profile', esc(PP.blast.profile)],
    ['Soluble salt limit', esc(PP.blast.salt)],
    ['External system', `${esc(PP.external.system)}${PP.external.required ? ` — ${PP.external.dft} µm in ${PP.external.coats.length} coats` : ' — no paint (stainless)'}`],
    ['Internal system', PP.internal.required ? `${esc(PP.internal.system)} — ${PP.internal.dft} µm in ${PP.internal.coats.length} coats, ${esc(PP.internal.prep.grade)}` : esc(PP.internal.system)],
    ['Blast media', `${esc(PP.blast.media)}; ${PP.blast.consumption} kg/m² → ${n0(PP.blast.kg)} kg (${n1(PP.blast.tonnes)} t)`],
    ['Plant', `${esc(PP.blast.compressor)}; ${PP.blast.nozzles} nozzles at ${PP.blast.production} m²/h`],
    ['Blast hours and days', `${n0(PP.blast.hours)} h over ${PP.blast.days} days at ${d.inp.hoursPerDay} h/day`],
    ['Painting hours and days', `${n0(PP.paint.hours)} h over ${PP.paint.days} days`],
    ['Coating cost', `${fmtMoney(PP.cost.total, boq)} (${fmtMoney(PP.cost.perM2, boq)}/m² painted), BOQ lines I-01 / I-02`],
  ])}
  ${PP.external.required ? `<h3>External coats</h3>${coatTbl(PP.external.coats, PP.external.area)}` : '<p class="note">No external paint: stainless surface in mill finish.</p>'}
  ${PP.internal.required ? `<h3>Internal lining coats</h3>${coatTbl(PP.internal.coats, PP.blast.area - PP.external.area)}` : `<p class="note">${esc(PP.internal.system)}. ${esc(PP.internal.special || '')}</p>`}
  ${PP.warnings.length ? `<p class="note"><b>Before order:</b> ${PP.warnings.map((w) => esc(w)).join(' ')}</p>` : ''}
  <h3>Application limits</h3>${ptbl(['Item', 'Limit'], PP.limits.map(([k, v]) => [esc(k), esc(v)]))}
  <h3>Inspection &amp; records</h3>${ptbl(['No.', 'Check', 'Standard', 'Record'], PP.qc.map((q) => [q.no, esc(q.check), esc(q.standard), esc(q.record)]))}
  <h3>Work sequence</h3>${ptbl(['No.', 'Step', 'Detail'], PP.sequence.map((s) => [s.no, esc(s.step), esc(s.detail)]))}` : '';

  const IP = d.insulationPlan || null;
  const insulTxt = IP ? `<h2 class="pb">Thermal insulation</h2>
  <p>${esc(d.fluid.name)} at ${IP.temperature} °C: ${IP.required ? esc(IP.system) : 'no insulation in this package'}.</p>
  ${ptbl(['Item', 'Detail'], [
    ['Temperature band', esc(IP.band.label)],
    ['Insulated area', `${n0(IP.area)} m² (shell and roof)`],
    ['Wool', `${IP.wool.m3} m³ of ${IP.wool.density} kg/m³ mineral wool (${n0(IP.wool.kg)} kg)`],
    ['Cladding', `${n0(IP.cladding.area)} m² of ${IP.cladding.thickness} mm aluminium with laps and closures`],
    ['Fasteners', `${n0(IP.fasteners)} screws and stainless bands`],
    ['Work hours and days', `${n0(IP.hours.total)} h over ${IP.hours.days} days at ${d.inp.hoursPerDay} h/day`],
    ['Cost', IP.required ? `${fmtMoney(IP.cost.amount, boq)} (${fmtMoney(IP.cost.perM2, boq)}/m²), BOQ line I-03` : '—'],
  ])}
  <h3>Layers and sequence</h3>${ptbl(['No.', 'Layer', 'Specification'], IP.layers.map((l) => [l.no, esc(l.layer), esc(l.spec)]))}
  <h3>Inspection &amp; records</h3>${ptbl(['No.', 'Check', 'Standard', 'Record'], IP.checks.map((q) => [q.no, esc(q.check), esc(q.standard), esc(q.record)]))}
  ${IP.warnings.length ? `<p class="note"><b>Before order:</b> ${IP.warnings.map((w) => esc(w)).join(' ')}</p>` : ''}` : '';

  const boqRows = boq.items.map((i) => [esc(i.code), esc(i.desc), esc(i.unit), n2(i.qty), fmtMoney(i.rate, boq), fmtMoney(i.amount, boq)]);
  const clientRows = boq.clientScope || [];
  const clientTxt = clientRows.length
    ? ptbl(['Client-supplied service — excluded', 'Lines', 'Amount'], clientRows.map((s) => [esc(s.label), s.lines, fmtMoney(s.amount, boq)]))
      + `<p class="note">${fmtMoney(boq.excludedTotal, boq)} of work above is supplied by the client and is not in the total.</p>`
    : '';
  const boqTxt = `<h2 class="pb">Bill of Quantities</h2>${ptbl(['Code', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], boqRows)}
  ${clientTxt}
  <div class="avoid">${ptbl(['Price basis', 'Amount'], [
    ['BOQ lines at all-in rates (reference)', fmtMoney(boq.subtotal, boq)],
    ['Less labour, plant, consumables & NDT removed from those rates', `− ${fmtMoney(boq.worksSubtotal || 0, boq)}`],
    ['<b>Materials & vendor supply</b>', `<b>${fmtMoney(boq.supplySubtotal, boq)}</b>`],
    ...(boq.priceBasis || []).filter((x) => x.id !== 'supply').map((x) => [esc(x.label), fmtMoney(x.amount, boq)]),
    ['<b>Direct cost</b>', `<b>${fmtMoney(boq.direct, boq)}</b>`],
    ['Engineering & documentation', fmtMoney(boq.engineering, boq)],
    ['Mobilisation', fmtMoney(boq.mobilisation, boq)],
    ['Contingency 5%', fmtMoney(boq.contingency, boq)],
    [`Tax ${Math.round(boq.taxPct * 100)}%`, fmtMoney(boq.tax, boq)],
    ['Overall rate per tonne (all-in)', fmtMoney(boq.rates.overall, boq)],
    ['Mechanical rate per tonne (excl. civil, electrical, instruments)', fmtMoney(boq.rates.mechanical, boq)],
    ['<b>Total</b>', `<b>${fmtMoney(boq.total, boq)}</b>`],
  ])}
  <p class="note">The package price is the material and vendor supply from each BOQ line plus the labour, plant, consumables, temporary materials and NDT from the four resource sections above. No rate carries labour twice.</p></div>`;

  // The inspection scope is the same list that the ITP tab and the BOQ show,
  // with the priced amounts taken from the BOQ lines for the same codes.
  const insp = d.inspection;
  const inspLine = (code) => boq.items.find((i) => i.code === code);
  const inspTxt = insp ? `${ptbl(['Code', 'Inspection / test item', 'Unit', 'Qty', 'Rate', 'Amount'],
    insp.items.map((i) => {
      const line = inspLine(i.code);
      return line
        ? [esc(i.code), esc(line.desc), esc(line.unit), n0(line.qty), fmtMoney(line.rate, boq), fmtMoney(line.amount, boq)]
        : [esc(i.code), esc(i.desc), esc(i.unit), n0(i.qty), '—', 'client scope'];
    }))}
    <p class="note">Test water ${n0(insp.water.volume)} m³ supplied by the ${insp.water.by === 'client' ? 'client at the site boundary' : 'contractor'}; fill ${n1(insp.water.fillHours)} h, hold ${insp.water.holdHours} h, drain ${n1(insp.water.drainHours)} h (${insp.water.durationDays} working days). ${insp.dimensional.points} dimensional points, capacity table at ${insp.calibration.steps} steps of 100 mm, settlement at ${insp.settlement.points} points in ${insp.settlement.rounds} rounds.</p>` : '';
  const itpTxt = `<h2 class="pb">Inspection & Test Plan</h2>${ptbl(['No.', 'Activity', 'Reference', 'Acceptance', 'Pt'],
    d.docs.itp.map((r) => [esc(r.no), esc(r.act), esc(r.ref), esc(r.acc), r.pt]))}
  ${inspTxt}
  <h2>QC / testing plan</h2>${ptbl(['No.', 'Test', 'Standard', 'Stage', 'Acceptance'], d.docs.qc.map((r) => [esc(r.no), esc(r.test), esc(r.std), esc(r.stage), esc(r.acc)]))}`;

  const methodTxt = `<h2 class="pb">Construction methodology</h2>${d.docs.methodology.map((s) => `<h3>${esc(s.no)} ${esc(s.title)}</h3>${s.paras.map((p) => `<p>${esc(p)}</p>`).join('')}<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`).join('')}`;

  const schedTxt = `<div class="pb land"><h2>Project schedule</h2><p>${schedule.projectDur} working days, ${esc(schedule.start)} to ${esc(schedule.end)}. Peak manpower ${schedule.peakManpower}.</p>
  <div class="draw">${DW.ganttSVG(d)}</div>
  ${ptbl(['ID', 'Activity', 'Days', 'Start', 'Finish', 'Critical'], schedule.tasks.map((t) => [t.id, esc(t.name), t.dur, esc(t.start), esc(t.finish), t.critical ? 'Yes' : '-']))}</div>`;

  const drawings = [
    ['Elevation', DW.elevationSVG(d)],
    ['Plan', DW.planSVG(d)],
    ['Foundation', DW.foundationSVG(d)],
    ['Bund', DW.bundSVG(d)],
    ['Fire & foam', DW.foamSVG(d)],
    ['CP & leak detection', DW.cpSVG(d)],
    ['Shell plate layout', DW.shellLayoutSVG(d)],
    ['Bottom & annular layout', DW.bottomLayoutSVG(d)],
    ['Roof layout', DW.roofLayoutSVG(d)],
    ['Weld joint map', DW.weldMapSVG(d)],
  ].map(([t, s]) => `<div class="pb land"><h2>${esc(t)}</h2><div class="draw">${s}</div></div>`).join('');

  const deliverables = `<h2 class="pb">Deliverable register</h2>${ptbl(['Doc.', 'Title'], d.deliverables.map((x) => [esc(x.no), esc(x.title)]))}
  <h2>Sign-off</h2><div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
  <p class="note">Generated by TankForge. Parametric design for tender / preliminary engineering. Verify against the governing code edition, project specification and geotechnical report before construction.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.inp.docNo)} - ${esc(d.inp.tankTag)} - Design Report</title><style>${CSS}${printBasisCSS(d)}</style></head><body>
  ${cover}${designBasis}${checks}${shellTable}${girderTxt}${seismicTxt}${floatingTxt}${roofTxt}${pressureTxt}${materialTxt}${roofBottom}${civilTxt}${systemsTxt}${weldTxt}${manpowerTxt}${tempTxt}${consTxt}${ndtTxt}${paintingTxt}${insulTxt}${boqTxt}${itpTxt}${methodTxt}${schedTxt}${drawings}${deliverables}${hydroTxt}
  </body></html>`;
}

// Standalone printable hydrostatic test sheet (API 650 7.3 and F.4.4).
export function hydrotestHTML(d) {
  const HY = d.hydrotest;
  const PR = d.pressure;
  if (!HY) return reportHTML(d);
  const rows = [
    ['Test water height (7.3.6.1)', `${n2(HY.level)} m - ${HY.levelRule}`],
    ['Test water volume', `${n0(HY.volume)} m3`],
    ['Test pressure at shell bottom', `${n1(HY.pBottom)} kPa = 9.81 x ${n2(HY.level)} m`],
    ['Bottom course plate', `${HY.tLow} mm nominal`],
    ['Test stress in bottom course (7.3.6, 5.6.1.1)', `${n2(HY.stress)} MPa against allowable St ${n1(HY.allow)} MPa - ${HY.stressOK ? 'PASS' : 'FAIL'}`],
    ['Settlement points (7.3.7.5)', `${HY.points} points at <= 10 m spacing, six reading sets`],
    ['Filling rate (7.3.7.5)', HY.fillRates.basis],
    ['Roof test', HY.annexF ? `F.4.4 air test at ${n2(PR ? PR.Pi : 0)} kPa for 15 min, then half pressure leak check` : HY.isFixed ? '7.3.8 roof gas-tightness test' : '7.3.7.7 rim gap readings'],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.inp.docNo)} - ${esc(d.inp.tankTag)} - Hydrostatic Test Sheet</title><style>${CSS}</style></head><body>
  <h1>Hydrostatic test sheet</h1>
  <p class="note">${esc(d.tt.name)} - ${n2(d.geo.D)} m dia x ${n2(d.geo.H)} m high - ${esc(d.fluid.name)} - ${esc(d.inp.tankTag)} - Doc ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)} - ${esc(d.inp.startDate)}</p>
  <h2>Test data (API 650 7.3, metric)</h2>
  ${ptbl(['Item (clause)', 'Value'], rows.map((r) => [esc(r[0]), esc(r[1])]))}
  <h3>Settlement and readings</h3><ul>${HY.settlement.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>Test sequence</h3>${ptbl(['No.', 'Activity', 'Clause', 'Detail'], HY.steps.map((s) => [s.no, esc(s.act), esc(s.ref), `<span class="note">${esc(s.detail)}</span>`]))}
  <p class="note">${esc(HY.basis.join(' '))}</p>
  <div class="sign"><div>Test witnessed by</div><div>Contractor</div><div>Client / TPI</div><div>Date</div></div>
  </body></html>`;
}

// Standalone printable nozzle schedule: every shell opening and roof/deck
// fitting, with the API 650 5.7.2 / 5.7.3 reinforcement check per nozzle.
export function nozzleScheduleHTML(d) {
  const s = buildNozzleSchedule(d);
  const dash = '—';
  const f0 = (v) => Math.round(Number(v) || 0).toLocaleString('en-IN');
  const badgeTxt = (ok, fail) => `<b>${ok ? 'PASS' : fail || 'FAIL'}</b>`;
  const rowsA = s.rows.map((r) => [
    `<b>${esc(r.mark)}</b>`, esc(r.code), esc(r.service), esc(r.location), r.qty,
    esc(r.sizeNps), esc(r.sizeMm), esc(r.wall),
    esc(r.flangeRating), esc(r.flangeFacing), esc(r.flangeStandard),
  ]);
  const rowsB = s.rows.map((r) => [
    `<b>${esc(r.mark)}</b>`, esc(r.code), esc(r.projection), esc(r.orientation), f0(r.heightMm),
    esc(r.pad), esc(r.relief), `<span class="note">${esc(r.remarks)}</span>`,
  ]);
  const checkRows = s.checks.map((c) => {
    if (!c.checked) {
      return [
        `<b>${esc(c.mark)}</b>`, esc(c.code), esc(c.location), esc(c.clause),
        dash, dash, dash, dash, dash, dash, dash, dash, dash, `<span class="note">${esc(c.note)}</span>`,
      ];
    }
    return [
      `<b>${esc(c.mark)}</b>`, esc(c.code), esc(c.location), esc(c.clause),
      c.exempt ? '0 (exempt)' : f0(c.AReq), f0(c.AAvail), `${f0(c.A1)} + ${f0(c.A2)} + ${f0(c.A3)}`,
      badgeTxt(c.areaOK, 'FAIL'),
      c.seam ? `${f0(c.seam.horiz)} / ${f0(c.seam.reqHoriz)}${c.seam.bottomAlt ? ' (bottom joint exempt)' : ''}` : dash,
      c.seam ? badgeTxt(c.seamOK) : dash,
      `${n2(c.tn)} / ${n2(c.tNeckMin)} ${badgeTxt(c.neckOK, 'short')}`,
      c.A3 > 0 ? `${f0(c.weldCap)} / ${f0(c.weldReq)} ${badgeTxt(c.weldOK, 'short')}` : dash,
      badgeTxt(c.ok, 'FAIL'),
      `<span class="note">${esc(c.note)}</span>`,
    ];
  });
  return `<!doctype html><html><head><meta charset="utf-8"><title>Nozzle schedule ${esc(d.inp.docNo)}</title><style>${CSS}${printBasisCSS(d)}</style></head><body>
  <div class="land">
  <h1>Nozzle schedule</h1>
  <p>${esc(d.inp.projectName)} · ${esc(d.tt.name)} · ${esc(d.fluid.name)} · ${n2(d.geo.D)} × ${n2(d.geo.H)} m · ${esc(d.inp.tankTag)}</p>
  <div class="meta">
    <span>Client: ${esc(d.inp.client || '-')}</span>
    <span>Location: ${esc(d.inp.location || '-')}</span>
    <span>Tank: ${esc(d.inp.tankTag)}</span>
    <span>Doc: ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)}</span>
    <span>Date: ${esc(d.inp.startDate)}</span>
    <span>Code: ${esc(d.inp.codeEdition)}</span>
  </div>
  ${holdBox(d)}
  <div class="kpis">
    <div class="kpi">Nozzles &amp; fittings<b>${s.summary.total}</b></div>
    <div class="kpi">Shell openings<b>${s.summary.shell}</b></div>
    <div class="kpi">Roof / deck fittings<b>${s.summary.roofDeck}</b></div>
    <div class="kpi">Pads required<b>${s.summary.pads}</b></div>
    <div class="kpi">Reinforcement PASS<b>${s.summary.pass}</b></div>
    <div class="kpi">FAIL / not checked<b>${s.summary.fail} / ${s.summary.notChecked}</b></div>
  </div>
  <h2>1. Nozzle and fitting schedule — identification and dimensions</h2>
  ${ptbl(['Mark', 'Code', 'Service / description', 'Location', 'Qty', 'Size NPS', 'Size mm', 'Schedule / wall', 'Flange rating', 'Facing', 'Flange standard'], rowsA)}
  <h2>2. Nozzle and fitting schedule — position, pad and protection</h2>
  ${ptbl(['Mark', 'Code', 'Projection from shell (mm)', 'Orientation (clock / deg)', 'Height from bottom to centre line (mm)', 'Reinforcement pad', 'Thermal relief / vacuum breaker', 'Remarks'], rowsB)}
  <h2>3. Opening reinforcement check — API 650 5.7.2 and 5.7.3</h2>
  ${ptbl(['Mark', 'Code', 'Location', 'Clause', 'A required (mm²)', 'A available (mm²)', 'A1 + A2 + A3 (mm²)', '5.7.2 area result', '5.7.3 seams clear / required (mm)', '5.7.3 seam result', 'Neck t (mm) / min 5.7.6.4', 'Pad weld cap / req (kN) 5.7.2.6', 'Result', 'Pad reason / note'], checkRows)}
  <h2>4. Basis and model gaps</h2>
  <ul>${s.basis.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  <p class="note">This schedule is an estimating and fabrication aid, not a design of record. Verify dimensions, flange details, projection lengths and materials against the P&amp;ID, project specification and vendor data before fabrication. Values the engine does not hold are shown as “—”.</p>
  </div>
  </body></html>`;
}

export function proposalHTML(d) {
  const p = d.proposal;
  if (!p) return reportHTML(d);
  const M = (v) => fmtMoney(v, d.boq);
  const mx = (v) => (v === '●' ? '<b>●</b>' : v === '○' ? '○' : '—');
  const opt = (id) => p.options.find((o) => o.id === id) || p.options[0];
  const turnkey = opt('C');

  const cover = `
  <div class="cover">
    <h1>Commercial &amp; Technical Proposal</h1>
    <div class="sub">${esc(d.inp.projectName || 'Tank Package')}${d.inp.client ? ' · ' + esc(d.inp.client) : ''}</div>
    <h2 style="border:none;margin:10px 0 2px">${esc(p.tank.type)} — ${n2(p.tank.D)} m dia × ${n2(p.tank.H)} m high</h2>
    <div class="sub">${esc(p.tank.fluid)} · ${n0(p.tank.capacity)} m³ gross · ${n0(p.tank.working)} m³ working</div>
    <div class="meta">
      <span>Ref: ${esc(p.reference)}</span><span>Date: ${esc(p.date)}</span>
      <span>Site: ${esc(p.city)}, ${esc(p.country)}</span><span>Currency: ${esc(p.currency)}</span>
      <span>Validity: ${p.validityDays} days</span>
    </div>
    <div class="kpis">
      <div class="kpi">Turnkey (ex-VAT)<b>${M(turnkey.amount)}</b></div>
      <div class="kpi">Tank package<b>${M(opt('B').amount)}</b></div>
      <div class="kpi">Supply only<b>${M(opt('A').amount)}</b></div>
      <div class="kpi">Total steel<b>${n1(p.tank.tonnes)} t</b></div>
      <div class="kpi">Rate / tonne<b>${M(p.rates.overall)}</b></div>
      <div class="kpi">Mechanical / tonne<b>${M(p.rates.mechanical)}</b></div>
      <div class="kpi">Programme<b>${d.schedule.projectWeeks} weeks</b></div>
    </div>
    ${holdBox(d)}
  </div>`;

  const options = `<h2>1. Commercial options</h2>${ptbl(['Option', 'Scope', 'Basis', `Price (${esc(p.currency)})`],
    p.options.map((o) => [`<b>${o.id}</b>`, esc(o.name), esc(o.note), `<b>${M(o.amount)}</b>`]))}
    <p class="note">Budgetary, ex-VAT. VAT at ${Math.round((d.boq.taxPct || 0.1) * 100)}% is added on the invoice. ${esc(turnkey.name)} — the scope is set out in section 2.</p>
    <h3>Rate per tonne</h3>${ptbl(['Metric', 'Per tonne of steel'], [
      [(d.boq.clientScope || []).length ? 'Overall, all-in — this package, client scope excluded' : 'Overall, all-in (civil, systems, engineering, contingency and tax included)', M(p.rates.overall)],
      ['Mechanical only (civil, electrical and instrumentation excluded)', M(p.rates.mechanical)],
      ['Mechanical, direct cost only', M(p.rates.mechanicalDirect)],
      ['Total fabricated steel', `${n1(p.rates.tonnes)} t`],
    ])}
    <h3>Price build-up</h3>${ptbl(['Cost element', 'A · Supply only', 'B · Supply + erect', 'C · Turnkey'],
      [...p.buildUp.rows.map((r) => [esc(r.label), r.A ? M(r.A) : '—', r.B ? M(r.B) : '—', r.C ? M(r.C) : '—']),
        ['Subtotal', M(p.buildUp.subtotal.A), M(p.buildUp.subtotal.B), M(p.buildUp.subtotal.C)],
        [`Commercial uplift ${p.buildUp.uplift.pct}%`, M(p.buildUp.uplift.A), M(p.buildUp.uplift.B), '—'],
        ['<b>Quoted price (ex-VAT)</b>', `<b>${M(p.buildUp.totals.A)}</b>`, `<b>${M(p.buildUp.totals.B)}</b>`, `<b>${M(p.buildUp.totals.C)}</b>`]])}
    <p class="note">The splits behind this build-up are estimating assumptions (see the cost basis table). Adjust them to firm shop and subcontract quotes before issue.</p>`;

  const technical = `<h2>2. Technical scope</h2>${ptbl(['Discipline', 'Scope of work', 'Deliverables'],
    p.technicalScope.map((s) => [esc(s.area), esc(s.scope), esc(s.deliverable)]))}${sealBlock(d)}`;

  const commercial = `<h2>3. Commercial scope &amp; terms</h2>${ptbl(['Item', 'Basis'], p.commercialScope.map((s) => [esc(s.item), esc(s.detail)]))}`;

  const matrix = `<h2>4. Scope matrix</h2>${ptbl(['Activity', 'A · Supply only', 'B · Supply + erect', 'C · Turnkey'],
    p.matrix.map((r) => [esc(r.activity), mx(r.A), mx(r.B), mx(r.C)]))}
    <p class="note">${esc(p.matrixLegend)}</p>`;

  const inclExc = `<h2>5. Inclusions and exclusions</h2>${ptbl(['Included', 'Excluded'],
    Array.from({ length: Math.max(p.inclusions.length, p.exclusions.length) }, (_, i) => [esc(p.inclusions[i] || ''), esc(p.exclusions[i] || '')]))}`;

  const method = `<h2>6. Construction method</h2>
    <p><b>Shell erection:</b> ${esc(p.construction.recommendation.name)} — ${esc(p.construction.recommendation.when)}</p>
    <ul>${p.construction.recommendation.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p><b>Roof:</b> ${esc(p.construction.roof.name)} — ${esc(p.construction.roof.when)}</p>
    <ul>${p.construction.roofWhy.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${ptbl(['Method', 'Applicability', 'Cost', 'Programme', 'Risk'],
      p.construction.catalog.map((m) => [esc(m.name), esc(m.bestFor || m.when), esc(m.cost), esc(m.schedule), esc(m.risk)]))}
    <h3>Lifting plan</h3>${ptbl(['Parameter', 'Value'], [
      ['Heaviest lift', `${n1(p.construction.lifts.heaviest)} t`],
      ['Roof package', `${n1(p.construction.lifts.roofPackage)} t`],
      ['Recommended crane', esc(p.construction.lifts.crane)],
      ['Working radius', `${n1(p.construction.lifts.radius)} m`],
      ['Crane mobilisation (budget)', M(p.construction.lifts.cost)],
    ])}`;

  const pay = p.paymentPlan;
  const paymentSection = pay ? `<h2 class="pb">7. Payment schedule — material fully funded</h2>
    <p class="note">Material ${M(pay.materialValue)} · ${pay.materialShare}% of the price · material payments ${pay.materialFundedPct}%</p>
    ${ptbl(['No', 'Milestone', '%', `Amount (${esc(p.currency)})`, 'Trigger'], pay.milestones.map((m) => [m.no, esc(m.milestone), `${m.pct}%`, M(m.amount), esc(m.trigger)]))}
    ${ptbl(['', 'Total', '%', 'Amount'], [['', '<b>Total</b>', `<b>${pay.totalPct}%</b>`, `<b>${M(pay.totalAmount)}</b>`],
      ['', pay.retentionPct > 0 ? 'Retention held, released on the defect liability certificate' : 'Retention held', pay.retentionPct > 0 ? `−${pay.retentionPct}%` : '0%', pay.retentionAmount > 0 ? `−${M(pay.retentionAmount)}` : '—'],
      ['', '<b>Net payable in the milestones</b>', '', `<b>${M(pay.netContract)}</b>`]])}
    <ul>${pay.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const lg = p.logistics;
  const transport = lg ? `<h2 class="pb">9. Transport plan — ${esc(lg.fab.name)} to ${esc(lg.site.name)}</h2>
    ${ptbl(['Parameter', 'Value'], [
      ['Prefabrication city', esc(lg.fab.name)],
      ['Load-out port', esc(lg.fab.port)],
      ['Construction city', esc(lg.site.name)],
      ['Discharge port', esc(lg.site.port)],
      ['Mode', lg.mode === 'none' ? 'None — same city' : lg.mode === 'sea' ? 'Sea freight (break-bulk)' : lg.mode === 'air' ? 'Air freight' : 'Road / trailer'],
      ['Direct / chargeable distance', `${lg.straightKm} km / ${lg.mainKm} km`],
      ['Transit time', `${lg.transitDays} days including clearance`],
      ['Cargo mass', `${lg.tonnes} t`],
      ['Customs duty', `${lg.dutyRate}% of CIF`],
      ['Insurance', `${lg.insurancePct}% of CIF`],
    ])}
    ${ptbl(['Cost line', 'Basis', `Amount (${esc(p.currency)})`], [...lg.rows.map((r) => [esc(r.label), esc(r.basis), r.amount ? M(r.amount) : '—']),
      ['<b>Total</b>', `${lg.tonnes} t shipped`, `<b>${M(lg.total)}</b>`]])}
    <ul>${lg.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const au = p.automation;
  const automation = au ? `<h2 class="pb">12. Automation &amp; robotics plan</h2>
    <p class="note">${au.adopted.length} of ${au.measures.length} measures selected. ${au.mhSavedPct}% of site man-hours and ${au.daysSaved} programme days removed.</p>
    ${ptbl(['Measure', 'Man-hours saved', 'Days', 'Cost', 'Net saving', 'In plan'], au.measures.map((m) => [
      esc(m.name), `${m.mhPct}% (${n0(m.savedMH)} h)`, `${m.days}`, m.cost ? M(m.cost) : '—', M(m.net), m.selected ? 'Yes' : m.applies ? 'No' : 'Not applicable',
    ]))}
    ${ptbl(['Result', 'Value'], [
      ['Site man-hours', `${n0(au.baselineMH)} → ${n0(au.manhoursAfter)}`],
      ['Peak manpower', `${au.peakManpower} → ${au.peakAfter}`],
      ['Programme', `${d.schedule.projectDur} → ${au.programmeAfter} days`],
      ['Automation spend', M(au.cost)],
      ['Labour and delay saved', M(au.savings)],
      ['Net benefit', M(au.net)],
    ])}
    <ul>${au.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

  const sourcing = `<h2 class="pb">8. Fabrication location study — ${esc(p.sourcing.site ? p.sourcing.site.name : p.city)} site</h2>${ptbl(
    ['Option', 'Transport', `Landed cost (${esc(p.currency)})`, 'Δ vs local', 'Lead time', 'Comment'],
    p.sourcing.options.map((s) => [esc(s.name), esc(s.mode), M(s.amount), s.delta === 0 ? 'baseline' : `${s.delta > 0 ? '+' : '−'}${M(Math.abs(s.delta))}`, `${s.leadTotal} w`, esc(s.note)]),
  )}<p><b>Recommendation:</b> ${esc(p.sourcing.recommendation.text)}</p>
  <p class="note">Selected route in the Transport plan (section 9): <b>${esc(lg ? lg.fab.name : '')}</b> to ${esc(lg ? lg.site.name : '')} — <b>${M(lg ? lg.total : 0)}</b>. The route rows in section 9 add up to the same transport total for that city pair.</p>
  <p class="note">Each option is a prefabrication city for the site city set in the Transport tab. Freight, duty, insurance, documentation and transit days come from the same route model as the Transport tab, so a city pair shows the same figures in both pages. VAT excluded.</p>
  <h3>Cost basis used</h3>${ptbl(['Assumption', 'Value'], [
    ['Supply &amp; fabrication share of installed steelwork', `${p.priceBasis.supplyShare}%`],
    ['Appurtenances &amp; seals in supply-only', `${p.priceBasis.appurtShare}%`],
    ['Engineering fee in supply-only', `${p.priceBasis.engShare}%`],
    ['Mobilisation in supply + erection', `${p.priceBasis.mobShare}%`],
    ['Commercial uplift on options A and B', `${p.priceBasis.uplift}%`],
    ['Import re-assembly allowance', `${p.priceBasis.importAssembly}% of local fabrication`],
    ['Customs duty — non-GCC origin', `${p.priceBasis.duty}%`],
    ['Minimum saving to recommend an import', `${p.priceBasis.threshold}%`],
    ['Volume discount cap', `${p.priceBasis.scaleCap}% (${p.priceBasis.scale}% applied at this tonnage)`],
    ['Fabrication index KSA / UAE / India', `${p.priceBasis.fab.ksa}% / ${p.priceBasis.fab.uae}% / ${p.priceBasis.fab.ind}% of the local index`],
    ['Transport model', `road ${M(p.priceBasis.transportModel.roadPerTKm)}/t·km (min ${M(p.priceBasis.transportModel.roadMinPerT)}/t), sea ${M(p.priceBasis.transportModel.seaPerTKm)}/t·km (min ${M(p.priceBasis.transportModel.seaMinPerT)}/t) plus ${M(p.priceBasis.transportModel.portPerT)}/t port, air ${M(p.priceBasis.transportModel.airPerTKm)}/t·km`],
  ])}
  <h3>On-site rolling machine</h3>${ptbl(['Parameter', 'Value'], [
    ['Required', p.sourcing.rolling.needed ? 'Yes' : 'No — shop rolling'],
    ['Machine', esc(p.sourcing.rolling.spec)],
    ['Footprint / mass', esc(p.sourcing.rolling.footprint)],
    ['Crew', esc(p.sourcing.rolling.crew)],
    ['Output', esc(p.sourcing.rolling.output)],
    ['Mobilisation (budget)', M(p.sourcing.rolling.mobilisation)],
    ['Monthly rental (budget)', M(p.sourcing.rolling.monthly)],
  ])}<p class="note">${esc(p.sourcing.rolling.reason)} ${esc(p.sourcing.rolling.note)}</p>`;

  const attachments = `<h2 class="pb">10. Attachment register</h2>${ptbl(
    ['Group', 'Code', 'Item', 'Specification', 'Qty', 'Unit', 'Rate', 'Amount'],
    p.attachments.map((a) => [esc(a.group), esc(a.code), esc(a.desc), esc(a.spec), a.qty, esc(a.unit), M(a.rate), M(a.amount)]),
  )}<p class="note">Attachment total ${M(p.attachmentTotal)}. Rim seals, foam pourers, cathodic protection, the ATG and the independent overfill switch are priced separately.</p>`;

  const boi = p.boughtOut ? `<h2 class="pb">11. Brought-out items</h2>${ptbl(
    ['Category', 'Code', 'Item', 'Qty', 'Unit', 'Rate', 'Amount'],
    p.boughtOut.items.map((a) => [esc(a.category), esc(a.code), esc(a.desc), n2(a.qty), esc(a.unit), M(a.rate), M(a.amount)]),
  )}<p class="note">Brought-out total ${M(p.boughtOut.total)} — ${Math.round(p.boughtOut.shareOfDirect * 100)}% of the direct cost. Plates, structural steel, nozzles, ladders, stairways, drains and insulation clips are shop fabricated and excluded from this list.</p>` : '';

  const assumptions = `<h2 class="pb">13. Assumptions &amp; clarifications</h2><ul>${p.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    <h2>14. Sign-off</h2><div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
    <p class="note">Budgetary proposal generated from the parametric design. Firm quotation requires vendor plate prices, freight and duty confirmation, a geotechnical report and the client specification.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.reference)} - Proposal</title><style>${CSS}${printBasisCSS(d)}</style></head><body>
  ${cover}${options}${technical}${commercial}${matrix}${inclExc}${method}${paymentSection}${sourcing}${transport}${attachments}${boi}${automation}${assumptions}
  </body></html>`;
}

export function drawingsHTML(d) {
  const items = [
    ['General arrangement - elevation', DW.elevationSVG(d)],
    ['Plan', DW.planSVG(d)],
    ['Shell plate layout', DW.shellLayoutSVG(d)],
    ['Bottom & annular plate layout', DW.bottomLayoutSVG(d)],
    ['Roof layout', DW.roofLayoutSVG(d)],
    ['Foundation - ringwall section', DW.foundationSVG(d)],
    ['Dyke / bund arrangement', DW.bundSVG(d)],
    ['Fire & foam schematic', DW.foamSVG(d)],
    ['Cathodic protection & leak detection', DW.cpSVG(d)],
    ['Weld joint map', DW.weldMapSVG(d)],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.inp.docNo)} drawing set</title><style>${CSS}${printBasisCSS(d)}</style></head><body>
  <div class="land3"><h1>${esc(d.inp.projectName || 'Tank Package')}</h1>
  <p class="note">${esc(d.tt.name)} · ${n2(d.geo.D)} m × ${n2(d.geo.H)} m · Dwg ${esc(d.inp.docNo)} Rev ${esc(d.inp.rev)}</p>${holdBox(d)}</div>
  ${items.map(([t, s]) => `<div class="pb land3"><h2>${esc(t)}</h2><div class="draw">${s}</div></div>`).join('')}
  </body></html>`;
}

export function boqHTML(d) {
  const { boq } = d;
  const clientRows = boq.clientScope || [];
  const clientTxt = clientRows.length
    ? ptbl(['Client-supplied service — excluded', 'Lines', 'Amount'], clientRows.map((s) => [esc(s.label), s.lines, fmtMoney(s.amount, boq)]))
      + `<p class="note">${fmtMoney(boq.excludedTotal, boq)} of work is supplied by the client and is not in the total. Untick a service in the app to bring it back into the price.</p>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>BOQ ${esc(d.inp.docNo)}</title><style>${CSS}${printBasisCSS(d)}</style></head><body>
  <h1>Bill of Quantities</h1>
  <p>${esc(d.inp.projectName)} · ${esc(d.tt.name)} · ${n2(d.geo.D)} × ${n2(d.geo.H)} m · ${esc(d.fluid.name)}</p>
  ${holdBox(d)}
  ${ptbl(['Code', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], boq.items.map((i) => [esc(i.code), esc(i.desc), esc(i.unit), n2(i.qty), fmtMoney(i.supplyRate ?? i.rate, boq), fmtMoney(i.supplyAmount ?? i.amount, boq)]))}
  ${clientTxt}
  <div class="avoid">${ptbl(['Price basis', 'Amount'], [
    ['BOQ lines at all-in rates (reference)', fmtMoney(boq.subtotal, boq)],
    ['Less labour, plant, consumables & NDT removed from those rates', `− ${fmtMoney(boq.worksSubtotal || 0, boq)}`],
    ['Materials & vendor supply', fmtMoney(boq.supplySubtotal, boq)],
    ...(boq.priceBasis || []).filter((x) => x.id !== 'supply').map((x) => [esc(x.label), fmtMoney(x.amount, boq)]),
    ['<b>Direct cost</b>', `<b>${fmtMoney(boq.direct, boq)}</b>`],
    ['Engineering', fmtMoney(boq.engineering, boq)],
    ['Mobilisation', fmtMoney(boq.mobilisation, boq)],
    ['Contingency', fmtMoney(boq.contingency, boq)],
    ['Tax', fmtMoney(boq.tax, boq)],
    ['<b>Total</b>', `<b>${fmtMoney(boq.total, boq)}</b>`],
    ['Overall rate per tonne', fmtMoney(boq.rates.overall, boq)],
    ['Mechanical rate per tonne', fmtMoney(boq.rates.mechanical, boq)],
  ])}
  <p class="note">The rate column is the material and vendor supply part of each all-in rate. The labour, plant, consumables, temporary materials and NDT are priced in the resource sections of the design report.</p></div>
  </body></html>`;
}

// Tank farm summary: one page per view of the whole battery, with a line per
// tank and a priced detail block for each tank.
export function farmHTML(designs) {
  const list = (designs || []).filter(Boolean);
  if (!list.length) return '<!doctype html><html><body><p>No tanks.</p></body></html>';
  const first = list[0];
  const boq = first.boq;
  const M = (v) => fmtMoney(v, boq);
  const sum = list.reduce((a, d) => ({
    gross: a.gross + d.geo.capacity, working: a.working + d.geo.working,
    steel: a.steel + d.quantities.totalSteel, cost: a.cost + d.boq.total,
    excl: a.excl + (d.boq.excludedTotal || 0), days: Math.max(a.days, d.schedule.projectDur),
  }), { gross: 0, working: 0, steel: 0, cost: 0, excl: 0, days: 0 });

  const cover = `<div class="cover">
    <h1>${esc(first.inp.projectName || 'Tank Farm')}</h1>
    <div class="sub">Tank farm summary — design, quantities and price</div>
    <div class="meta">
      <span>Client: ${esc(first.inp.client || '-')}</span>
      <span>Location: ${esc(first.inp.location || '-')}</span>
      <span>Tanks: ${list.length}</span>
      <span>Currency: ${esc(boq.currency)}</span>
      <span>Date: ${esc(first.inp.startDate)}</span>
    </div>
    <div class="kpis">
      <div class="kpi">Total tanks<b>${list.length}</b></div>
      <div class="kpi">Gross capacity<b>${n0(sum.gross)} m³</b></div>
      <div class="kpi">Working capacity<b>${n0(sum.working)} m³</b></div>
      <div class="kpi">Total steel<b>${n1(sum.steel)} t</b></div>
      <div class="kpi">Package total<b>${M(sum.cost)}</b></div>
      <div class="kpi">Cost / m³<b>${M(sum.cost / Math.max(sum.working, 1))}</b></div>
      <div class="kpi">Longest programme<b>${sum.days} days</b></div>
    </div>
  </div>`;

  const rows = list.map((d) => [
    esc(d.inp.tankTag), esc(d.fluid.name), esc(d.tt.short),
    `${n2(d.geo.D)} × ${n2(d.geo.H)}`, n0(d.geo.capacity), n0(d.geo.working),
    n1(d.quantities.totalSteel), M(d.boq.total), M(d.boq.costPerM3),
    `${Math.round((d.boq.total / Math.max(sum.cost, 1)) * 100)}%`,
  ]);
  rows.push(['<b>Total</b>', '', '', '', `<b>${n0(sum.gross)}</b>`, `<b>${n0(sum.working)}</b>`, `<b>${n1(sum.steel)}</b>`, `<b>${M(sum.cost)}</b>`, M(sum.cost / Math.max(sum.working, 1)), '100%']);
  const summary = `<h2>1. Farm summary</h2>${ptbl(
    ['Tank', 'Product', 'Configuration', 'D × H (m)', 'Gross m³', 'Working m³', 'Steel t', 'Package', 'Cost / m³', 'Share'],
    rows,
  )}<p class="note">Prices are the package totals of each tank, all in ${esc(boq.currency)}. ${sum.excl > 0 ? `${M(sum.excl)} of client-supplied scope is excluded from these totals.` : 'No client-supplied scope is excluded.'} VAT is included at the tank tax rate.</p>`;

  const detail = list.map((d, i) => {
    const b = d.boq;
    return `<div class="avoid"><h3>${esc(d.inp.tankTag)} — ${esc(d.tt.name)}, ${esc(d.fluid.name)}</h3>
    ${ptbl(['Design item', 'Value'], [
      ['Nominal size', `${n2(d.geo.D)} m dia × ${n2(d.geo.H)} m high, ${d.geo.nCourses} courses`],
      ['Plate width / length', `${d.inp.plateWidth} mm / ${d.inp.plateLength} mm`],
      ['Material', esc(d.mat.name)],
      ['Corrosion allowance', `${n2(d.inp.ca)} mm`],
      ['Roof', esc(d.roof.shape)],
      ['Rim seals', d.seals.required ? `${esc(d.seals.primaryName)} + ${esc(d.seals.secondaryName)}` : 'Not applicable (fixed roof)'],
      ['Gross / working capacity', `${n0(d.geo.capacity)} / ${n0(d.geo.working)} m³`],
      ['Total steel', `${n1(d.quantities.totalSteel)} t`],
      ['Inspection & test scope', d.inspection ? `${M(d.inspection.total)} (water ${n0(d.inspection.water.volume)} m³, ${d.inspection.water.by})` : '—'],
      ['Programme', `${d.schedule.projectDur} days, ${d.schedule.projectWeeks} weeks`],
    ])}
    ${ptbl(['Price build-up', 'Amount'], [
      ['Materials & vendor supply', M(b.supplySubtotal)],
      ['Manpower, plant, consumables, temporary & NDT', M(b.resourcesTotal)],
      ['Direct cost', M(b.direct)],
      ['Engineering & documentation', M(b.engineering)],
      ['Mobilisation', M(b.mobilisation)],
      ['Contingency', M(b.contingency)],
      [`Tax ${Math.round(b.taxPct * 100)}%`, M(b.tax)],
      [`<b>Package total — tank ${i + 1}</b>`, `<b>${M(b.total)}</b>`],
      ['Rate per tonne (all-in)', M(b.rates.overall)],
      ['Rate per tonne (mechanical)', M(b.rates.mechanical)],
      ['Cost per m³ working', M(b.costPerM3)],
    ])}</div>`;
  }).join('');

  const totals = `<h2 class="pb">3. Farm totals</h2>${ptbl(['Item', 'Amount'], [
    ['Direct cost, all tanks', M(list.reduce((a, d) => a + d.boq.direct, 0))],
    ['Engineering & documentation', M(list.reduce((a, d) => a + d.boq.engineering, 0))],
    ['Mobilisation', M(list.reduce((a, d) => a + d.boq.mobilisation, 0))],
    ['Contingency', M(list.reduce((a, d) => a + d.boq.contingency, 0))],
    ['Tax', M(list.reduce((a, d) => a + d.boq.tax, 0))],
    ['<b>Package total, all tanks</b>', `<b>${M(sum.cost)}</b>`],
    ['Client-supplied scope excluded', M(sum.excl)],
    ['Overall rate per tonne', M(sum.cost / Math.max(sum.steel, 1))],
    ['Cost per m³ working', M(sum.cost / Math.max(sum.working, 1))],
  ])}
  <div class="sign"><div>Prepared by</div><div>Checked by</div><div>Approved by</div><div>Client / TPI</div></div>
  <p class="note">Generated by TankForge. Each tank is designed on its own inputs. Verify against the governing code edition, the project specification and the geotechnical report before construction.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>Tank farm summary</title><style>${CSS}${printBasisCSS(first)}</style></head><body>
  ${cover}${summary}<h2>2. Tank details</h2>${detail}${totals}
  </body></html>`;
}

export function openPrint(html) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('Please allow pop-ups to print the report.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch (e) { /* user cancelled */ } }, 500);
}

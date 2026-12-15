// Material and temperature rules: 5.2, Table 4.4a, 4.2.2 thickness limits,
// 4.2.9/4.2.10.3 impact testing (Figure 4.1a, Table 4.3a), Annex M above
// 93 °C and Annex S for austenitic stainless steel.
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const G_ACC = 9.81;

const GROUP_NAME = {
  I: 'Group I — as-rolled, semi-killed (A283 Gr C)',
  II: 'Group II — as-rolled, killed or semi-killed (A36)',
  III: 'Group III — as-rolled, killed fine-grain (A516 Gr 60, A573 Gr 58)',
  IV: 'Group IV — as-rolled, killed fine-grain (A516 Gr 65/70)',
  S: 'Annex S — austenitic stainless steel (Table S.1a)',
};

// 4.2.2 maximum plate thickness by ASTM grade, mm (stainless: Annex S).
const MAX_T = {
  'A283-C': 25, A36: 40, 'A516-60': 40, 'A516-65': 40, 'A516-70': 40, 'A573-58': 40,
  'A240-304L': 0, 'A240-316L': 0,
};

// Table 4.3a linear equations: lowest design metal temperature without impact
// testing, °C, for the material group and plate thickness X including corrosion.
export function dmtWithoutImpact(group, t) {
  const x = Math.max(0, Number(t) || 0);
  if (group === 'I') return x < 13 ? 0.714 * x - 16.286 : 1.417 * x - 25.417;
  if (group === 'II') return x < 13 ? 0.634 * x - 31.81 : 1.243 * x - 39.72;
  if (group === 'III') return x < 13 ? -40 : 1.222 * x - 55.89;
  if (group === 'IV') return 0.7059 * x - 18.235;
  if (group === 'IVA') return 0.7353 * x - 23.412;
  if (group === 'V') return 0.6176 * x - 31.71;
  if (group === 'VI') return 0.4112 * x - 40.471;
  return null;
}

export function buildMaterialChecks({ geo, inp, mat, shell, roof, bottom, tt, fluid }) {
  const rows = [];
  const add = (clause, item, required, provided, status, note) => rows.push({
    clause, item, required, provided,
    status: status === true ? 'pass' : status === false ? 'fail' : status, note,
  });
  const DMT = Number(inp.designMetalTemp) || 40;
  const ca = Number(inp.ca) || 0;
  const group = mat.group === 'S' ? 'S' : (mat.group || 'I');
  const stainless = group === 'S';
  const tGov = Math.max(Number(shell.maxT) || 0, Number(bottom.tBottom) || 0, Number(bottom.tAnn) || 0,
    Number(roof.deckT) || 0);
  const maxPlate = Math.max(...shell.courses.map((c) => c.t), Number(roof.deckT) || 0,
    Number(bottom.tBottom) || 0, Number(bottom.annular ? bottom.tAnn : 0) || 0);
  const maxAllowed = MAX_T[mat.id];
  const dmtCurve = stainless ? null : dmtWithoutImpact(group, maxPlate);

  // 5.2.3 design metal temperature input.
  add('5.2.3', 'Design metal temperature', 'stated by the purchaser; used for material, impact and allowable stress',
    `${DMT} °C (${inp.metalTempBasis || 'engineer input'})`, DMT >= -196 && DMT <= 300,
    `Table 5.2a and 5.2b stresses apply to 93 °C and below; above 93 °C Annex M applies; Annex S applies to stainless up to 260 °C. DMT is the input to the impact test exemption (4.2.10.3) and to the Sd values used in the shell.`);

  // Table 4.4a material group.
  add('Table 4.4a', 'Material group', 'one of the API 650 material groups',
    `${mat.name} — ${GROUP_NAME[group] || `Group ${group}`}`, !!GROUP_NAME[group] || !!group,
    'Material group from Table 4.4a drives the impact test exemption curve (Figure 4.1a) and the annular plate trigger (5.5.1).');

  // 4.2.2 thickness limit by grade.
  if (stainless) {
    add('S.1.1', 'Stainless grade and thickness', 'grade in Table S.1a: 201-1, 201LN, 304, 304L, 316, 316L, 317, 317L',
      `${mat.name}; thickest plate ${r2(maxPlate, 1)} mm`, /^(A240-304L|A240-316L)$/.test(mat.id),
      'Annex S covers austenitic stainless steel tanks; 4.2.2 does not set a thickness limit for these grades.');
  } else if (maxAllowed) {
    add('4.2.2', 'Plate thickness limit for the grade',
      `<= ${maxAllowed} mm for ${mat.name}`, `thickest plate ${r2(maxPlate, 1)} mm`, maxPlate <= maxAllowed + 1e-9,
      `4.2.2 caps ${mat.name} plate at ${maxAllowed} mm. Thicker plate needs a grade with a higher limit (for example A516 Gr 70 to 40 mm, 4.2.2(e)).`);
  }

  // 4.2.9 / 4.2.10.3 impact testing.
  let impact = null;
  if (stainless) {
    impact = { required: false, note: 'Austenitic stainless steel is not subject to the Charpy requirement of 4.2.9.' };
    add('4.2.9 / S.1.1', 'Impact testing', 'not required for austenitic stainless steel', `${mat.name}`, true,
      'Figure 4.1a does not cover austenitic stainless; Annex S Table S.2a sets the allowable stresses, with the low yield/tensile ratio stated in the Annex S note.');
  } else if (dmtCurve !== null) {
    const exempt = DMT >= dmtCurve - 1e-9;
    const permitted = DMT >= Number(mat.minT) - 1e-9;
    impact = {
      required: !exempt, exempt, permitted, dmtCurve: r2(dmtCurve, 2), minT: mat.minT,
      charpy: (group === 'I' || group === 'II' || group === 'III') ? '20 J average longitudinal (Table 4.5a, groups I to IIIA)' : '41 J average longitudinal, t <= 40 mm (Table 4.5a, group IV)',
    };
    add('4.2.10.3 / Figure 4.1a', 'Impact test exemption',
      `DMT >= ${r2(dmtCurve, 1)} °C for Group ${group}, ${r2(maxPlate, 1)} mm (Table 4.3a)`,
      `DMT ${DMT} °C: ${exempt ? 'exempt from impact testing' : 'impact testing required'}${!permitted ? `; below the ${mat.minT} °C minimum of the grade` : ''}`,
      exempt || permitted,
      exempt
        ? `Table 4.3a Group ${group} curve: minimum permissible DMT without impact testing = ${r2(dmtCurve, 2)} °C at ${r2(maxPlate, 1)} mm including corrosion. DMT ${DMT} °C is at or above the curve, so no Charpy test is required.`
        : permitted
          ? `DMT ${DMT} °C is below the ${r2(dmtCurve, 2)} °C exemption curve, so Charpy V-notch tests are required at or below DMT per 4.2.9 and 4.2.11.2: ${impact.charpy}. ${mat.name} is accepted down to ${mat.minT} °C with impact testing.`
          : `FAIL: DMT ${DMT} °C is below the ${mat.minT} °C limit of ${mat.name}. The material is not permitted at this temperature; select an impact-tested grade (A516 Gr 60/65/70 to -29 °C) or a stainless grade.`);
  }

  // 5.2.2 / Table 5.2a allowable stress at temperature.
  add('5.2.2 / Table 5.2a', 'Allowable design stress at the design metal temperature',
    'Sd from Table 5.2a, or Annex M / Table S.2a at temperature',
    `Sd = ${mat.Sd} MPa${mat.ambientSd && mat.ambientSd !== mat.Sd ? `, down from ${mat.ambientSd} MPa` : ''}; St = ${mat.St} MPa`,
    mat.Sd > 0,
    mat.annexM
      ? `Annex M M.3.2: Sd = min(2/3 Fy f, Table 5.2a) = ${mat.Sd} MPa at ${DMT} °C; the hydrostatic test stress St stays at ${mat.St} MPa.`
      : stainless
        ? `Annex S Table S.2a: Sd = ${mat.Sd} MPa at ${DMT} °C (interpolated between 40, 90, 150, 200 and 260 °C per Table S.2a Note 1).`
        : `Table 5.2a: Sd = ${mat.Sd} MPa at 40 °C, valid up to 93 °C.`);
  rows[rows.length - 1].checks = false;

  // Annex S rules for stainless steel.
  if (stainless) {
    const inRange = DMT >= 40 - 1e-9 && DMT <= 260 + 1e-9;
    add('S.1.2', 'Annex S temperature range', 'maximum design temperature 40 °C to 260 °C',
      `${DMT} °C`, inRange,
      inRange ? 'Inside the Annex S range; Table S.2a applies.' : 'FAIL: Annex S applies only to non-refrigerated tanks with a maximum design temperature of 40 °C to 260 °C.');
    add('S.3.2.1.1', 'Stainless shell thickness', 'greatest of design + CA, hydrostatic test thickness, and the 5.6.1.1 minimum',
      shell.courses.every((c) => c.t >= Math.max(c.tReq, c.tMin, c.tTest) - 1e-6) ? 'all courses OK' : 'a course is below the requirement',
      shell.courses.every((c) => c.t >= Math.max(c.tReq, c.tMin, c.tTest) - 1e-6),
      'S.3.2.2: 5.6 applies with the Table S.2a stresses; the alternate S.3.2.2.3 formula may be used at 60 m diameter and below.');
    if (bottom.calc && bottom.calc.annular && bottom.calc.annular.trigger) {
      const trig = bottom.calc.annular.trigger.stainless;
      add('S.3.1.3', 'Stainless annular bottom plate', 'annular plate when the first-course stress exceeds S.3.1.3 limits',
        bottom.annular ? `annular ring provided, ${bottom.wAnn} × ${bottom.tAnn} mm` : 'no annular ring',
        bottom.annular || !trig,
        'S.3.1.3: for stainless tanks the annular plate is required when the first-course product or test stress exceeds the limits in S.3.1.3; the 5.5.1 carbon-steel stress trigger does not apply.');
    }
  }

  // Annex M rules above 93 °C.
  const hot = DMT > 93 + 1e-9;
  if (!stainless && hot) {
    const inside = DMT <= 260 + 1e-9;
    add('M.1.1', 'Annex M scope', '93 °C < maximum design temperature <= 260 °C', `${DMT} °C`, inside,
      inside ? 'Inside the Annex M range; M.3 applies.' : 'FAIL: above 260 °C Annex M does not apply. The design basis and materials must be changed; the shell release is held.');
    const isFix = roof.type === 'fixed';
    add('M.1.2', 'Annex M tank type', 'open-top, external floating roof and aluminium internal floating roofs not permitted above 93 °C',
      `${roof.shape}`, isFix,
      isFix ? 'Fixed steel roof is permitted with the Annex M modifications.' : 'FAIL: floating roofs are not permitted above 93 °C (M.1.2 b). A fixed roof is required.');
    add('M.3.2', 'Allowable stress reduction (Annex M)', 'Sd = min(2/3 Fy f, Table 5.2a Sd)',
      mat.annexM ? `${mat.Sd} MPa, factor ${mat.annexM.factor} (${mat.annexM.band} yield band)` : 'no Annex M stress resolved',
      !!mat.annexM,
      'Table M.1a reduction factor f on the yield strength, interpolated at the design temperature; the table value caps the result. The hydrostatic test stress St is not reduced.');
    const factor = mat.annexM ? mat.annexM.factor : 1;
    add('M.3.3 / M.3.6', 'Structural yield at temperature', 'Fy of the roof plate and structural members multiplied by the Table M.1a factor; modulus E from Table M.2a',
      `Fy = ${mat.Fy} MPa × ${factor} = ${r2(mat.Fy * factor, 1)} MPa; E at ${DMT} °C to Table M.2a`,
      !!mat.annexM,
      'M.3.3: Fy in the rafter spacing 5.10.4.4 is reduced; M.3.6: structural allowable stresses use Fy and E at the maximum design temperature; M.3.7: Fa = 0.6 Fy at temperature in the roof-to-shell joint area.');
    const m41 = geo.D <= 30 + 1e-9 || bottom.annular;
    add('M.4.1', 'Annular plate for a hot tank over 30 m', 'butt-welded annular bottom plates when D > 30 m',
      `D = ${geo.D} m, ${bottom.annular ? 'annular ring provided' : 'no annular ring'}`, m41,
      m41 ? 'M.4.1 met (D <= 30 m or an annular ring is provided); the annular ring welds are butt-welded.' : 'FAIL: D > 30 m above 93 °C requires an annular bottom with butt-welded plates (M.4.1).');
  } else if (!stainless && !hot) {
    add('M.3.1', 'Elevated temperature rules (Annex M)', 'not applicable at or below 93 °C',
      `${DMT} °C <= 93 °C`, true,
      'M.3.1: Table 5.2a allowances apply without modification at or below 93 °C.');
  }

  const ok = rows.every((r) => r.status !== 'fail');
  return {
    rows, dmt: DMT, group, groupName: GROUP_NAME[group] || `Group ${group}`, stainless, tGov,
    maxPlate: r2(maxPlate, 1), maxAllowed: maxAllowed || null, dmtCurve: dmtCurve === null ? null : r2(dmtCurve, 2),
    impact, ok, pass: ok,
    basis: [
      '5.2.3: the purchaser states the design metal temperature; it drives the material selection, the impact test exemption and the allowable stress.',
      'Table 4.4a material group and 4.2.2 plate thickness limits per ASTM grade.',
      '4.2.9 / 4.2.10.3 / Figure 4.1a / Table 4.3a: plates at or above the group curve are exempt from Charpy testing; below the curve the plate is impact tested per 4.2.11.2 (Table 4.5a energy values) down to the grade minimum.',
      'Annex M (93 °C < T <= 260 °C): Sd = 2/3 Fy f capped by Table 5.2a (M.3.2, Table M.1a); rafter Fy and structural Fy/E reduced (M.3.3, M.3.6); butt-welded annular above 30 m (M.4.1); floating roofs not permitted (M.1.2).',
      'Annex S (austenitic stainless, 40 °C to 260 °C): grades of Table S.1a, Sd from Table S.2a at temperature, shell thickness S.3.2.1.1, annular trigger S.3.1.3.',
    ],
  };
}

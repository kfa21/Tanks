// Hydrostatic test sheet data, API 650 7.3 (7.3.6 shell test, 7.3.7 hydrostatic
// requirements, 7.3.7.5 settlement readings, 7.3.8 roof test) and F.4.4 for
// Annex F tanks. Metric only.
const r2 = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const G_WATER = 9.81;   // kN/m3

export function buildHydrotest({ geo, inp, mat, shell, roof, bottom, tt, pressure }) {
  const D = geo.D;
  const H = geo.H;
  const level = geo.liquidLevel;                       // test water height, m
  const area = geo.area;
  const volume = area * level;                         // m3
  const pBottom = G_WATER * level;                     // kPa at the shell bottom (fresh water)
  const tLow = shell.courses[0].t;                     // bottom course nominal plate, mm
  const hd = Math.max(level - 0.3, 0);                 // one-foot design point height
  // Hoop stress in the bottom course at the test water level, 4.9 D hd / t.
  const stress = (4.9 * D * hd) / Math.max(tLow, 0.1); // MPa
  const allow = Number(mat.St) || 154;                 // Table 5.2a hydrostatic test stress
  const stressOK = stress <= allow + 1e-6 && shell.courses.every((c) => c.hydroTestOK);
  const bottomT = Number(bottom.tBottom) || 0;
  const fillRates = bottomT < 22
    ? { top: 300, lower: 460, basis: '7.3.7.5: bottom course < 22 mm — top course 300 mm/h, below top course 460 mm/h' }
    : { top: null, lower: null, basis: '7.3.7.5: bottom course >= 22 mm — filling rate as agreed with the purchaser' };
  const annexF = !!(pressure && pressure.active);
  const gasTight = roof.type !== 'external-floating' && roof.type !== 'fixed';
  const isFixed = roof.type === 'fixed';
  const levelRule = isFixed
    ? '7.3.6.1 a) i): fill to the maximum design liquid level H'
    : '7.3.6.1 a) i)/iii): fill to the maximum design liquid level; monitor the floating roof rim gap (7.3.7.7)';
  const points = Math.max(8, Math.ceil((Math.PI * D) / 10));
  const steps = [
    { no: 1, act: 'Prepare the tank and water supply', ref: '7.3.7.2', detail: 'Clean the interior and roof; lay fill and drain lines; blinds, gaskets and test materials ready; confirm the water source and disposal point.' },
    { no: 2, act: 'Water quality and cold-weather check', ref: '7.3.7.3, 7.3.7.4', detail: 'Potable water preferred; tank metal temperature not below the design metal temperature; confirm no freezing risk and any biocide or treatment.' },
    { no: 3, act: 'Initial readings', ref: '7.3.7.5 a)/b), 7.3.7.8', detail: `Set out ${points} shell settlement points at <= 10 m spacing to a permanent benchmark; take the zero set of readings before filling; record bottom elevations.` },
    { no: 4, act: 'Fill to 1/4, 1/2 and 3/4 test height', ref: '7.3.7.5', detail: `Take a settlement set at each level (±600 mm). Filling rate: ${fillRates.basis}. Watch all shell and bottom joints during filling (7.3.6.1 b).` },
    { no: 5, act: `Fill to test height ${r2(level, 2)} m and hold at least 24 h`, ref: '7.3.6.1 a), 7.3.7.5 b) 5)', detail: `Top up to the test water height ${r2(level, 2)} m; hold at least 24 h; take the full settlement set; check for leaks and distortion.` },
    { no: 6, act: 'Leak check of joints above the water level', ref: '7.3.7.1', detail: 'Apply penetrating oil to the inside joints and inspect the outside, or apply vacuum, or use internal air pressure per 7.3.8.' },
    { no: 7, act: 'Settlement assessment', ref: '7.3.7.6', detail: 'Report any differential settlement over 13 mm per 10 m of circumference, or uniform settlement over 50 mm, to the purchaser and stop filling until cleared.' },
    { no: 8, act: 'Roof test', ref: gasTight ? '7.3.8' : (annexF ? 'F.4.4' : '7.3.8.1 excluding'), detail: annexF
      ? `F.4.4: fill to the top angle or the design liquid level ${r2(level, 2)} m; apply the design air pressure ${r2(pressure.Pi, 2)} kPa for 15 minutes; reduce to half (${r2(pressure.Pi / 2, 2)} kPa) and leak-check all welded joints above the water level with soap film; test the tank vents.`
      : isFixed
        ? '7.3.8: test the roof for gas tightness if specified: air pressure not exceeding the roof plate weight, bubble solution on all joints; or the vacuum/air method of 7.3.8.2.'
        : 'Open-top tank: no roof air test. Record the floating roof rim gap before flotation and at the full height (7.3.7.7).' },
    { no: 9, act: 'Empty the tank', ref: '7.3.7.2 3), 7.3.7.5 b) 6)', detail: 'Empty at the agreed rate; do not leave water standing in the wind girder (7.3.7.2 7)); take the final settlement set after emptying; record bottom elevations (7.3.7.8).' },
    { no: 10, act: 'Test report', ref: '7.3.7.9', detail: 'Attach all elevation readings, the test record, leak-check record and acceptance statement to the post-construction document package.' },
  ];
  return {
    applicable: true, level: r2(level, 2), volume: r2(volume, 0), pBottom: r2(pBottom, 1),
    tLow, hd: r2(hd, 2), stress: r2(stress, 2), allow, stressOK, fillRates, points, steps,
    bottomT, annexF, gasTight, isFixed, levelRule,
    waterTonnes: r2(volume, 0),
    settlement: [
      '7.3.7.5: shell elevation points at <= 10 m spacing around the circumference, minimum 8 points, referred to a permanent benchmark; six sets of readings (before fill, 1/4, 1/2, 3/4, at least 24 h after reaching test height, after emptying).',
      `7.3.7.6: report differential settlement over 13 mm per 10 m of circumference, or uniform settlement over 50 mm, to the purchaser for evaluation; stop filling until cleared.`,
      fillRates.basis + '.',
      '7.3.7.7: for a floating-roof tank, measure and record the annular space between the shell and the rim plate before first flotation and at the maximum test fill height.',
      '7.3.7.8: measure bottom elevations before and after the test on at least four diametrical lines at <= 3 m spacing.',
    ],
    basis: [
      'API 650 7.3.6: shell strength test by water fill to the maximum design liquid level H (7.3.6.1 a) i). For an Annex F tank the test is F.4.4. 7.3.6.2 allows a hydrostatic test exemption only when specified by the purchaser.',
      'Hydrostatic test stress in the bottom course: σ = 4.9 D (H_test - 0.3) / t, compared with the allowable test stress St of Table 5.2a (5.6.1.1); t is the nominal bottom course plate.',
      'Test pressure at the bottom: p = 9.81 × H_test kPa (fresh water, 1.0 t/m3); metric units only.',
      '7.3.7.5 settlement readings and fill rates; 7.3.7.6 settlement limits; 7.3.7.7 floating roof rim gap; 7.3.7.8 bottom elevations; 7.3.7.9 test records; 7.3.8 roof test; F.4.4 air pressure test for Annex F.',
    ],
  };
}

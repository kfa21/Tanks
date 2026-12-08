// Weld plan: joint-by-joint lengths, consumables, man-hours, NDT scope, WPS list.
import { r2 } from './core.js';

const buttKgPerM = (t) => (0.58 * t * t + 2 * t) * 0.00785 * 1.15;   // 60 deg V, 2 mm root, +15% spatter
const filletKgPerM = (t) => 0.245 * t * t * 0.00785 * 1.15;

export function buildWelding(geo, tt, inp, shell, bottom, roof, mat) {
  const D = geo.D;
  const circ = Math.PI * D;
  const joints = [];
  const addJoint = (id, desc, type, lengthM, t, process, ndt) => {
    const kg = type === 'butt' ? buttKgPerM(t) * lengthM : filletKgPerM(t) * lengthM;
    joints.push({
      id, desc, type, length: r2(lengthM, 1), t, process, ndt,
      passes: Math.max(1, Math.ceil(t / 3)), consumables: r2(kg, 1),
    });
  };

  // vertical shell seams, staggered 1/3 between courses
  let vertLength = 0;
  shell.courses.forEach((c) => {
    const L = c.nPlates * c.height;
    vertLength += L;
    addJoint(`V-${c.no}`, `Vertical shell seams, course ${c.no} (staggered with course ${Math.max(1, c.no - 1)})`, 'butt', L, c.t,
      c.t > 20 ? 'SAW (double sided) / FCAW' : 'SMAW root + FCAW fill', 'RT');
  });

  // horizontal shell seams
  let horizLength = 0;
  for (let i = 1; i < shell.courses.length; i++) {
    const t = Math.max(shell.courses[i].t, shell.courses[i - 1].t);
    horizLength += circ;
    addJoint(`H-${i}`, `Horizontal shell seam between course ${i} and ${i + 1}`, 'butt', circ, t, 'SMAW / FCAW', 'RT spot');
  }
  // shell to bottom (fillet both sides) and shell to roof
  addJoint('SB', 'Shell-to-bottom corner weld (continuous fillet, both sides)', 'fillet', circ * 2, shell.courses[0].t, 'SMAW', 'PT/MT');
  if (tt.fixed) addJoint('SR', 'Shell-to-roof junction weld (continuous fillet)', 'fillet', circ, Math.min(8, shell.courses[shell.courses.length - 1].t), 'SMAW', 'PT');

  // bottom
  const nx = Math.max(2, Math.ceil(D / 6));
  const ny = Math.max(2, Math.ceil(D / 1.8));
  const bottomWeld = ((nx - 1) * ny * 1.8 + (ny - 1) * nx * 6) * 0.82;
  addJoint('B-1', `Bottom lap welds (${nx} x ${ny} plate grid, 3-pass lap)`, 'fillet', bottomWeld, bottom.tBottom, 'SMAW / FCAW', 'VACUUM');
  if (bottom.annular) {
    addJoint('B-2', 'Annular ring circumferential butt welds (inner + outer)', 'butt', 2 * Math.PI * (D + bottom.wAnn / 1000), bottom.tAnn, 'SMAW / SAW', 'RT spot');
  } else {
    addJoint('B-2', `Sketch plates at shell junction (no annular ring, ${bottom.sketchPlates} plates)`, 'fillet', Math.PI * D * 2, bottom.tBottom, 'SMAW', 'PT/MT');
  }

  // roof
  let roofWeld = 0;
  if (roof.type === 'external-floating' || roof.type.startsWith('internal-floating')) {
    const deckW = ((Math.ceil(roof.deckDia / 6) - 1) * Math.ceil(roof.deckDia / 1.8) * 1.8) * 0.8;
    addJoint('FR-1', 'Floating roof deck plate lap/seam welds', 'fillet', deckW, roof.deckT, 'FCAW / GMAW', 'PT spot');
    addJoint('FR-2', 'Pontoon / bulkhead & rim plate welds', 'fillet', 2 * Math.PI * D * 3, roof.pontoonT || 6, 'FCAW', 'PT');
    roofWeld = deckW + 6 * Math.PI * D;
    if (roof.type === 'internal-floating-alu') {
      addJoint('FR-3', 'Aluminium deck seams / riveted lap (mechanical + sealant)', 'fillet', deckW, 1.2, 'GTAW / riveting', 'VISUAL');
    }
  } else {
    const slantR = (D / 2) / Math.cos((roof.slope * Math.PI) / 180);
    const nRadial = Math.max(4, Math.ceil(circ / 6));
    const radialLen = nRadial * slantR;
    addJoint('R-1', `Roof radial seams (${nRadial} plates)`, 'butt', radialLen, roof.deckT, 'SMAW / FCAW', 'RT spot');
    const rings = Math.max(1, Math.floor((D / 2) / ((Number(inp.plateWidth) || 2000) / 1000)));
    const ringLen = rings * circ * 0.85;
    addJoint('R-2', 'Roof circumferential seams between plate rings', 'butt', ringLen, roof.deckT, 'SMAW', 'PT');
    roofWeld = radialLen + ringLen;
  }

  const totalLength = joints.reduce((a, j) => a + j.length, 0);
  const consumables = joints.reduce((a, j) => a + j.consumables, 0);
  const weldingMH = consumables / 1.35;                   // kg per man-hour, average all processes
  const fitupMH = totalLength * 0.55;
  const totalMH = weldingMH + fitupMH;
  const welders = Math.max(4, Math.ceil(weldingMH / (22 * 8)));

  const rtPct = Number(inp.rtPct);
  const rtVerticalPct = isNaN(rtPct) ? 10 : rtPct;
  const rtLength = (vertLength * rtVerticalPct) / 100 + (horizLength * 5) / 100;
  const utLength = (shell.courses.length - 1) * shell.courses[0].nPlates * 0.35;
  const ptLength = circ * 0.1 + (tt.fixed ? circ * 0.05 : 0);
  const vacuumLength = bottomWeld * 0.35;

  const preheat = shell.maxT > 38;
  const wps = [
    { no: 'WPS-01', process: 'SMAW (E7018)', position: '3G/4G', thickness: '6-25 mm', joint: 'Root pass, shell & bottom', qual: 'ASME IX, PQR-01' },
    { no: 'WPS-02', process: 'FCAW-G (E71T-1)', position: '3G', thickness: '8-25 mm', joint: 'Fill & cap, shell', qual: 'ASME IX, PQR-02' },
    { no: 'WPS-03', process: 'SAW (F7A2-EM12K)', position: '1G/2G', thickness: '10-50 mm', joint: 'Longitudinal & circumferential butt', qual: 'ASME IX, PQR-03' },
    { no: 'WPS-04', process: 'GMAW (ER70S-6)', position: '1G-3G', thickness: '3-10 mm', joint: 'Roof plates & small fittings', qual: 'ASME IX, PQR-04' },
    { no: 'WPS-05', process: preheat ? 'SMAW with 100 C preheat' : 'GTAW (ER316L)', position: 'All', thickness: '3-12 mm', joint: 'Nozzle necks / stainless', qual: 'ASME IX, PQR-05' },
  ];

  return {
    joints, totalLength: r2(totalLength, 0), vertLength: r2(vertLength, 0), horizLength: r2(horizLength, 0),
    bottomLength: r2(bottomWeld, 0), roofLength: r2(roofWeld, 0),
    consumablesKg: r2(consumables, 0), weldingMH: r2(weldingMH, 0), fitupMH: r2(fitupMH, 0),
    totalMH: r2(totalMH, 0), welders, rtLength: r2(rtLength, 1), rtFilms: Math.ceil(rtLength / 0.3),
    utLength: r2(utLength, 1), ptLength: r2(ptLength, 1), vacuumLength: r2(vacuumLength, 1),
    rtPct: rtVerticalPct, preheat, preheatTemp: preheat ? 100 : 0, wps,
    sequence: [
      'Bottom plates: centre plates first, then annular ring, lap welds short-arc, vacuum box test before shell erection.',
      'Shell: erect course 1 on bottom, align and tack; vertical seams staggered by at least 1/3 plate length between adjacent courses.',
      'Weld vertical seams before horizontal seams; balance welding around the circumference to limit distortion.',
      'Shell-to-bottom corner weld last, with 100% PT on the first 100 mm of each vertical seam.',
      'Roof: weld radial seams from centre outwards, then circumferential seams, leaving the shell-to-roof closure to the end.',
      'All welds by qualified welders to ASME IX WPS; welder ID stamped adjacent to each seam.',
    ],
  };
}

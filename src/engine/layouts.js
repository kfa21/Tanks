// Plate layout schedules for shell, bottom, roof and annular plates.
import { r2, STEEL_DENSITY } from './core.js';

export function buildLayouts(d) {
  const { geo, tt, inp, shell, bottom, roof } = d;
  const D = geo.D;
  const plateLen = Number(inp.plateLength) || 6000;

  const shellCourses = shell.courses.map((c, idx) => {
    const plates = [];
    for (let p = 0; p < c.nPlates; p++) {
      plates.push({
        no: `${c.no}-${p + 1}`,
        devLength: r2(c.plateDevLength * 1000, 0),
        width: r2(c.height * 1000, 0),
        thickness: c.t,
        weight: r2((c.plateDevLength * c.height * c.t * STEEL_DENSITY), 0),
        offset: r2(((idx % 3) * (Math.PI * D / c.nPlates)) / 3, 0),
      });
    }
    return {
      no: c.no, height: c.height, t: c.t, nPlates: c.nPlates,
      devTotal: r2(Math.PI * D * 1000, 0), plateDev: r2(c.plateDevLength * 1000, 0),
      plates, stagger: idx % 3,
      staggerNote: idx === 0 ? 'Vertical joints of adjacent courses staggered by 1/3 plate length (min 300 mm).' : '',
      buttWeld: r2(c.nPlates * c.height, 1),
    };
  });

  // Bottom: centre plates 6000 x 1800 + annular segments
  const nx = Math.max(1, Math.ceil((D - 2 * bottom.wAnn / 1000) / 6));
  const ny = Math.max(1, Math.ceil((D - 2 * bottom.wAnn / 1000) / 1.8));
  const centreCount = Math.max(2, Math.ceil(((Math.PI * (D - 2 * bottom.wAnn / 1000) ** 2) / 4) / (6 * 1.8)));
  const bottomSchedule = {
    nx, ny, plateL: 6000, plateW: 1800, centreCount,
    centreWeight: r2(centreCount * 6 * 1.8 * bottom.tBottom * STEEL_DENSITY, 0),
    annular: {
      on: bottom.annular, segments: bottom.annularSegments, width: bottom.wAnn, t: bottom.annular ? bottom.tAnn : 0,
      arcLength: bottom.annularSegments > 0
        ? r2((Math.PI * (D + bottom.wAnn / 1000)) / bottom.annularSegments, 0)
        : 0,
      weight: r2(bottom.weightAnn, 0),
    },
    sketchPlates: bottom.sketchPlates || 8,
    slope: bottom.slopePct,
    note: bottom.annular
      ? 'Centre plates lap-welded with 3-pass fillet; annular ring butt-welded with sketch plates at 45 deg corners, 50 mm projection outside shell.'
      : `No annular ring: ${bottom.sketchPlates} sketch plates at the shell junction, butt-welded to the bottom lap plates and dressed flush under the shell.`,
  };

  // Roof plate schedule
  let roofSchedule;
  if (roof.type === 'external-floating' || roof.type.startsWith('internal-floating')) {
    const pitch = 1200;
    const n = Math.max(4, Math.ceil((Math.PI * roof.deckDia) / pitch));
    roofSchedule = {
      mode: 'deck', nPlates: n, plateL: plateLen, plateW: 1200, t: roof.deckT,
      rings: Math.max(2, Math.ceil(roof.deckDia / 2 / plateLen)),
      pontoonT: roof.pontoonT || 6, rimSpace: roof.rimSpace * 1000,
      doubleDeck: !!roof.doubleDeck, decks: roof.decks || 1,
      lowerDeckT: roof.lowerDeckT || 0, rimDepth: roof.rimDepth ? r2(roof.rimDepth * 1000, 0) : 0,
      bulkheads: roof.bulkheads || 0, compartments: roof.compartments || 0,
      note: roof.doubleDeck
        ? 'Both decks laid in parallel strips and lap-welded; radial bulkheads divide the rim into sealed compartments, each leak tested before the top deck is closed.'
        : 'Deck plates laid in parallel strips, lap-welded top side; pontoons fabricated as separate boxes and welded to deck.',
    };
  } else {
    const slantR = (D / 2) / Math.cos((roof.slope * Math.PI) / 180);
    const rings = Math.max(2, Math.ceil(slantR / ((Number(inp.plateWidth) || 2000) / 1000)));
    const radialCount = Math.max(4, Math.ceil((Math.PI * D) / plateLen));
    const rows = [];
    for (let r = 0; r < rings; r++) {
      const rIn = (slantR * r) / rings;
      const rOut = (slantR * (r + 1)) / rings;
      rows.push({
        ring: r + 1, radiusIn: r2(rIn, 2), radiusOut: r2(rOut, 2),
        plates: Math.max(4, Math.ceil((2 * Math.PI * rOut) / plateLen)),
        width: r2(rOut - rIn, 2), t: roof.deckT,
      });
    }
    roofSchedule = {
      mode: 'radial', rings, radialCount, slantR: r2(slantR, 2), rise: roof.rise,
      plateL: plateLen, t: roof.deckT, rows,
      note: 'Roof plates laid in concentric rings with radial seams staggered between rings; butt welds ground flush on the underside.',
    };
  }

  const totalShellPlates = shellCourses.reduce((a, c) => a + c.nPlates, 0);
  return {
    shellCourses, bottomSchedule, roofSchedule,
    summary: {
      shellPlates: totalShellPlates,
      bottomPlates: centreCount + bottom.annularSegments,
      roofPlates: roofSchedule.mode === 'deck' ? roofSchedule.nPlates : roofSchedule.rows.reduce((a, r) => a + r.plates, 0),
      heaviestPlate: r2(Math.max(...shellCourses.flatMap((c) => c.plates.map((p) => p.weight))), 0),
      plateLen,
    },
  };
}

// Stiffening-ring catalogue for the top and intermediate wind girders.
//
// The catalogue Z is the gross value of the ring about its own horizontal axis
// through the centroid, with the extreme fibre on the far side. Weight is the
// ring only, in kg per metre. The design uses providedZ(), which adds the shell
// band that acts with the ring (5.9.5.5 / 5.9.6.6.2).
const DENSITY = 7.85e-3;   // kg/m per mm² of area

// An equal or unequal angle with the long leg vertical, toe against the shell.
function angleProps(legA, legB, t) {
  const b = Math.max(legA, legB);   // vertical leg
  const a = Math.min(legA, legB);   // horizontal leg
  const A1 = t * b, A2 = a * t, A3 = t * t;
  const y1 = b / 2, y2 = t / 2, y3 = t / 2;
  const I1 = (t * b ** 3) / 12 + A1 * y1 ** 2;
  const I2 = (a * t ** 3) / 12 + A2 * y2 ** 2;
  const I3 = t ** 4 / 12 + A3 * y3 ** 2;
  const A = A1 + A2 - A3;
  const yBar = (A1 * y1 + A2 * y2 - A3 * y3) / A;
  const I = I1 + I2 - I3 - A * yBar ** 2;
  const c = Math.max(yBar, b - yBar);
  return { area: A, I, Z: I / c, yBar, kgPerM: A * DENSITY };
}

// A vertical plate ring welded to the shell, height h and thickness t.
function plateProps(h, t) {
  const A = h * t;
  const I = (t * h ** 3) / 12;
  return { area: A, I, Z: I / (h / 2), yBar: h / 2, kgPerM: A * DENSITY };
}

function entry(id, type, name, dims) {
  const p = type === 'angle' ? angleProps(dims.legA, dims.legB, dims.t) : plateProps(dims.h, dims.t);
  return {
    id, type, name, ...dims,
    areaMm2: Math.round(p.area),
    iMm4: Math.round(p.I),
    Z: Math.round((p.Z / 1000) * 10) / 10,     // cm³
    kgPerM: Math.round(p.kgPerM * 100) / 100,
  };
}

export const GIRDER_SECTIONS = [
  entry('angle-75', 'angle', 'Angle 75 × 75 × 10', { legA: 75, legB: 75, t: 10 }),
  entry('angle-100', 'angle', 'Angle 100 × 100 × 10', { legA: 100, legB: 100, t: 10 }),
  entry('angle-120', 'angle', 'Angle 120 × 120 × 12', { legA: 120, legB: 120, t: 12 }),
  entry('ring-300x8', 'plate', 'Plate ring 300 × 8', { h: 300, t: 8 }),
  entry('ring-400x8', 'plate', 'Plate ring 400 × 8', { h: 400, t: 8 }),
  entry('ring-500x8', 'plate', 'Plate ring 500 × 8', { h: 500, t: 8 }),
  entry('ring-500x10', 'plate', 'Plate ring 500 × 10', { h: 500, t: 10 }),
  entry('ring-600x10', 'plate', 'Plate ring 600 × 10', { h: 600, t: 10 }),
  entry('ring-700x10', 'plate', 'Plate ring 700 × 10', { h: 700, t: 10 }),
  entry('ring-800x10', 'plate', 'Plate ring 800 × 10', { h: 800, t: 10 }),
  entry('ring-900x12', 'plate', 'Plate ring 900 × 12', { h: 900, t: 12 }),
  entry('ring-1000x12', 'plate', 'Plate ring 1000 × 12', { h: 1000, t: 12 }),
];

export function findGirder(id) {
  return GIRDER_SECTIONS.find((g) => g.id === id) || null;
}

// Vertical extent, area and second moment of a catalogue ring about its own
// horizontal centroid. A plate ring is one rectangle; an angle is its two legs.
function ringGeometry(section) {
  if (section.type === 'angle') {
    const b = Math.max(section.legA, section.legB);
    const p = angleProps(section.legA, section.legB, section.t);
    return { A: p.area, I: p.I, yBar: p.yBar, top: b };
  }
  return {
    A: section.h * section.t,
    I: (section.t * section.h ** 3) / 12,
    yBar: section.h / 2,
    top: section.h,
  };
}

// Width of shell plate that acts with the ring. API 650 5.9.6.6.2 allows the
// larger of 16t and 13.4 sqrt(D t), each side for an intermediate ring and on
// the lower side only for a ring at the top edge (5.9.5.5). D in metres, t in
// mm, the band in mm. bandBasis says which rule governed.
export function bandWidth(tShell, Dm) {
  const b16 = 16 * tShell;
  const bCode = 13.4 * Math.sqrt(Math.max(Dm, 0) * tShell);
  return bCode >= b16
    ? { band: bCode, basis: '13.4 sqrt(D t)' }
    : { band: b16, basis: '16t' };
}

// Composite section modulus of the ring plus the shell band that acts with it
// (5.9.5.5 for the top ring, 5.9.6.6.2 for an intermediate ring). The parts are
// combined about the common centroid and divided by the distance to the
// extreme fibre.
export function providedZ(section, tShell, Dm, mode) {
  if (!(tShell > 0)) return section.Z;
  const band = bandWidth(tShell, Dm).band;
  const g = ringGeometry(section);
  const parts = [
    { A: g.A, y: g.yBar, I: g.I },
    { A: band * tShell, y: -band / 2, I: (tShell * band ** 3) / 12 },
  ];
  let top = g.top;
  if (mode === 'intermediate') {
    parts.push({ A: band * tShell, y: g.top + band / 2, I: (tShell * band ** 3) / 12 });
    top = g.top + band;
  }
  const A = parts.reduce((s, p) => s + p.A, 0);
  const yc = parts.reduce((s, p) => s + p.A * p.y, 0) / A;
  const I = parts.reduce((s, p) => s + p.I + p.A * (p.y - yc) ** 2, 0);
  const bottom = -band;
  const c = Math.max(top - yc, yc - bottom);
  return Math.round(((I / c) / 1000) * 10) / 10;
}

// The lightest section that gives the required section modulus. If nothing is
// light enough, the largest section is returned with pass = false. The shell
// thickness at the ring sets the band that acts with a plate ring.
// 5.9.3.1 minimum angle 65 × 65 × 6 mm and minimum plate thickness 6 mm for a
// stiffening ring. 5.9.4 requires supports when the horizontal leg or web
// exceeds 16 times its thickness. Returns the rule result and the note that
// goes on the girder check.
export function ringRule(section) {
  const isAngle = section.type === 'angle';
  const leg = isAngle ? Math.max(section.legA, section.legB) : section.h;
  const t = section.t;
  const minSize = isAngle ? (Math.min(section.legA, section.legB) >= 65 - 1e-9 && t >= 6 - 1e-9) : t >= 6 - 1e-9;
  const supportRequired = leg > 16 * t + 1e-9;
  const ratio = Math.round((leg / t) * 10) / 10;
  const ruleNote = isAngle
    ? `angle ${section.legA} × ${section.legB} × ${t} meets the 5.9.3.1 minimum 65 × 65 × 6; leg/t = ${ratio} ${supportRequired ? '> 16, supports required (5.9.4)' : '<= 16, no supports (5.9.4)'}`
    : `plate ${t} mm >= 6 mm (5.9.3.1); h/t = ${ratio} ${supportRequired ? '> 16, supports required (5.9.4)' : '<= 16, no supports (5.9.4)'}`;
  return { minSize, supportRequired, ruleNote };
}

export function pickGirder(required, forcedId, opt = {}) {
  const tShell = Number(opt.tShell) || 0;
  const D = Number(opt.D) || 0;
  const mode = opt.mode || 'top';
  const z = (g) => providedZ(g, tShell, D, mode);
  const bw = bandWidth(tShell, D);
  const base = { band: Math.round(bw.band), bandBasis: bw.basis };
  const forced = forcedId && forcedId !== 'auto' ? findGirder(forcedId) : null;
  if (forced) return { section: forced, provided: z(forced), pass: z(forced) >= required, forced: true, ...ringRule(forced), ...base };
  // Only sections that meet the 5.9.3.1 minimum size are eligible; the picker
  // steps up to the smallest catalogue angle that meets 5.9.6 and 5.9.3.1.
  const sorted = GIRDER_SECTIONS.filter((g) => ringRule(g).minSize).sort((a, b) => a.kgPerM - b.kgPerM);
  const hit = sorted.find((g) => z(g) >= required);
  if (hit) return { section: hit, provided: z(hit), pass: true, forced: false, ...ringRule(hit), ...base };
  const biggest = sorted[sorted.length - 1];
  return { section: biggest, provided: z(biggest), pass: false, forced: false, ...ringRule(biggest), ...base };
}

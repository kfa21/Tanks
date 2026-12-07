// Attachment placement shared by the drawings and the 3D model.
// All distances in metres. Angles are measured from +X, counter-clockwise
// seen from above, so cos(angle) is the screen-x direction in elevation.

const IN = 0.0254;

function sizeIn(spec, fallback) {
  const m = String(spec || '').match(/(\d+(?:\.\d+)?)\s*"/);
  return m ? Number(m[1]) : fallback;
}

// Shell openings: fixed azimuth and elevation fraction of the design liquid level.
const SHELL = {
  'APP-01': { angle: -120, frac: 0.55, kind: 'manway', size: 24 },
  'APP-03': { angle: 170, kind: 'door', size: 600 },
  'APP-07': { angle: -95, frac: 0.55, kind: 'nozzle', size: 12 },
  'APP-08': { angle: -5, frac: 0.25, kind: 'nozzle', size: 12 },
  'APP-09': { angle: 35, frac: 0.05, kind: 'nozzle', size: 6, minY: 0.35 },
  'APP-11': { angle: 130, frac: 0.82, kind: 'nozzle', size: 4 },
  'APP-12': { angle: 200, frac: 0.45, kind: 'nozzle', size: 4 },
  'APP-14': { angle: 55, frac: 0.32, kind: 'nozzle', size: 2 },
  'APP-15': { angle: 240, frac: 0.65, kind: 'nozzle', size: 6 },
  'APP-16': { angle: -35, frac: 0.35, kind: 'nozzle', size: 8 },
  'APP-17': { angle: 300, frac: 0.20, kind: 'nozzle', size: 6 },
  'APP-18': { angle: 75, frac: 0.40, kind: 'nozzle', size: 3 },
  'APP-20': { angle: 160, frac: 0.75, kind: 'nozzle', size: 2 },
  'APP-21': { angle: 110, frac: 0.90, kind: 'nozzle', size: 12 },
  'APP-53': { angle: 260, frac: 0.30, kind: 'mixer', size: 8 },
  'APP-54': { angle: -20, frac: 0.22, kind: 'nozzle', size: 6 },
  'APP-60': { angle: -130, frac: 0.50, kind: 'plate', size: 300 },
};

// Roof / deck mounted items: radial fraction of the tank radius and azimuth.
const ROOF = {
  'APP-02': { r: 0.45, angle: 40, kind: 'manway', size: 24 },
  'APP-04': { r: 0.62, angle: 150, kind: 'door', size: 600 },
  'APP-05': { r: 0.30, angle: -70, kind: 'hatch', size: 8 },
  'APP-06': { r: 0.55, angle: -130, kind: 'hatch', size: 4 },
  'APP-10': { r: 0.66, angle: 20, kind: 'vent', size: 8 },
  'APP-13': { r: 0.24, angle: 100, kind: 'instrument', size: 6 },
  'APP-19': { r: 0.58, angle: 210, kind: 'instrument', size: 2 },
  'APP-22': { r: 0.70, angle: 200, kind: 'vent', size: 8 },
  'APP-23': { r: 0.82, angle: 300, kind: 'vent', size: 12 },
  'APP-25': { r: 0.96, angle: 0, kind: 'rimvent', size: 4 },
  'APP-26': { r: 0.50, angle: 265, kind: 'vent', size: 4 },
  'APP-27': { r: 0.36, angle: 315, kind: 'instrument', size: 2 },
  'APP-28': { r: 0.44, angle: 155, kind: 'instrument', size: 2 },
  'APP-30': { r: 0.88, angle: 118, kind: 'gauge', size: 4 },
  'APP-33': { r: 0.88, angle: 118, kind: 'gauge', size: 6 },
  'APP-45': { r: 0.62, angle: 60, kind: 'drain', size: 6 },
  'APP-56': { r: 0.88, angle: 0, kind: 'foamdam', size: 0 },
  'APP-57': { r: 0.35, angle: 250, kind: 'pole', size: 6 },
  'APP-58': { r: 0.42, angle: 290, kind: 'pole', size: 0 },
};

// Height of the fixed roof surface at radius r.
export function roofY(d, r) {
  const R = d.geo.D / 2;
  const rise = d.roof.rise || 0;
  const shape = d.tt.roofShape;
  if (shape === 'dome') {
    const RR = d.geo.D;
    return d.geo.H - Math.sqrt(Math.max(RR * RR - R * R, 0)) + Math.sqrt(Math.max(RR * RR - r * r, 0));
  }
  return d.geo.H + rise * (1 - Math.min(1, r / Math.max(R, 0.1)));
}

export function isFloatingRoof(d) {
  return !d.tt.fixed || String(d.roof.type).includes('floating');
}

export function attachmentLayout(d) {
  const { geo } = d;
  const R = geo.D / 2;
  const L = geo.liquidLevel;
  const codes = new Map(d.appurts.map((a) => [a.code, a]));
  const floating = isFloatingRoof(d);
  const out = [];

  const pushShell = (code, p, copy, angle) => {
    const a = codes.get(code);
    if (!a) return;
    const size = p.size;
    const dia = p.kind === 'door' || p.kind === 'plate' ? size / 1000 : size * IN;
    out.push({
      code: copy ? `${code}-${copy}` : code, baseCode: code, desc: a.desc, side: 'shell',
      kind: p.kind, sizeIn: p.kind === 'door' || p.kind === 'plate' ? 0 : size,
      dia, angle,
      elev: p.kind === 'door' ? 0.40 : Math.max(p.minY || 0.25, (p.frac || 0.3) * L),
    });
  };

  for (const [code, p] of Object.entries(SHELL)) {
    const a = codes.get(code);
    if (!a) continue;
    const copies = p.kind === 'manway' ? Math.min(3, a.qty) : 1;
    const offsets = [0, 150, -150];
    for (let i = 0; i < copies; i++) {
      pushShell(code, p, copies > 1 ? i + 1 : 0, ((p.angle + offsets[i]) * Math.PI) / 180);
    }
  }

  for (const [code, p] of Object.entries(ROOF)) {
    const a = codes.get(code);
    if (!a) continue;
    const deck = floating && ['APP-45', 'APP-57', 'APP-58', 'APP-26', 'APP-25'].includes(code);
    const r = (deck || code === 'APP-25' ? Math.min(p.r, 0.97) : p.r) * R;
    const copies = code === 'APP-45' ? Math.min(4, a.qty) : code === 'APP-25' ? Math.min(4, a.qty) : 1;
    for (let i = 0; i < copies; i++) {
      const angle = ((p.angle + (copies > 1 ? (360 / copies) * i : 0)) * Math.PI) / 180;
      out.push({
        code: copies > 1 ? `${code}-${i + 1}` : code, baseCode: code, desc: a.desc,
        side: deck ? 'deck' : code === 'APP-25' ? 'rim' : 'roof',
        kind: p.kind, sizeIn: p.size, dia: p.size * IN, angle, r,
        elev: deck ? L : code === 'APP-25' ? geo.H : roofY(d, r),
      });
    }
  }

  // shell access
  if (codes.get('APP-41')) out.push({ code: 'APP-41', baseCode: 'APP-41', desc: codes.get('APP-41').desc, side: 'access', kind: 'stair', angle: Math.PI, elev: 0, r: R + 1.1 });
  if (codes.get('APP-42')) out.push({ code: 'APP-42', baseCode: 'APP-42', desc: codes.get('APP-42').desc, side: 'access', kind: 'ladder', angle: Math.PI / 2, elev: 0, r: R + 0.35 });
  if (codes.get('APP-37')) out.push({ code: 'APP-37', baseCode: 'APP-37', desc: codes.get('APP-37').desc, side: 'deck', kind: 'rolling', angle: (240 * Math.PI) / 180, elev: L, r: R - 0.4 });
  if (codes.get('APP-39')) out.push({ code: 'APP-39', baseCode: 'APP-39', desc: codes.get('APP-39').desc, side: 'roof', kind: 'walkway', angle: (150 * Math.PI) / 180, elev: roofY(d, R * 0.75), r: R * 0.75 });

  // bottom sump and drain pipework
  if (codes.get('APP-44')) out.push({ code: 'APP-44', baseCode: 'APP-44', desc: codes.get('APP-44').desc, side: 'bottom', kind: 'sump', angle: 0, elev: 0.15, r: 0 });
  if (codes.get('APP-46')) {
    const drains = out.filter((i) => i.baseCode === 'APP-45');
    for (const dr of drains) out.push({ code: 'APP-46', baseCode: 'APP-46', desc: codes.get('APP-46').desc, side: 'pipe', kind: 'downpipe', angle: dr.angle, elev: 0, r: dr.r, from: dr.elev });
  }
  if (codes.get('APP-48')) out.push({ code: 'APP-48', baseCode: 'APP-48', desc: codes.get('APP-48').desc, side: 'pipe', kind: 'overflow', angle: (110 * Math.PI) / 180, elev: 0, r: R + 0.25, from: Math.max(0.5, L * 0.9) });
  if (codes.get('APP-47')) out.push({ code: 'APP-47', baseCode: 'APP-47', desc: codes.get('APP-47').desc, side: 'pipe', kind: 'sumpdrain', angle: 0, elev: 0, r: R, from: 0.05 });

  return out;
}

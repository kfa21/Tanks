// Lightweight 3D viewer (canvas 2D, painter's algorithm) - no external libraries.
// Builds a parametric tank model and lets the user orbit / zoom.

const SEG = 64;

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function buildModel(d) {
  const { geo, roof, tt } = d;
  const R = geo.D / 2;
  const H = geo.H;
  const faces = [];
  const push = (pts, color) => faces.push({ pts, color });

  // ground plate
  const G = R * 2.2;
  push([[-G, 0, -G], [G, 0, -G], [G, 0, G], [-G, 0, G]], '#cbd5e1');

  // shell (per course colour band)
  const nC = geo.nCourses;
  for (let c = 0; c < nC; c++) {
    const y0 = (H * c) / nC;
    const y1 = (H * (c + 1)) / nC;
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * Math.PI * 2;
      const a1 = ((s + 1) / SEG) * Math.PI * 2;
      const x0 = Math.cos(a0) * R, z0 = Math.sin(a0) * R;
      const x1 = Math.cos(a1) * R, z1 = Math.sin(a1) * R;
      push([[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], c === 0 ? '#7f8ea3' : '#94a3b8');
    }
  }

  // bottom
  push([[-R, 0.01, -R], [R, 0.01, -R], [R, 0.01, R], [-R, 0.01, R]], '#64748b');

  const shape = tt.roofShape;
  if (shape === 'cone' || shape === 'dome' || shape === 'flat') {
    if (shape === 'dome') {
      const RR = geo.D;                       // sphere radius
      const rise = RR - Math.sqrt(Math.max(RR * RR - R * R, 0.01));
      const nR = 10;
      for (let r = 0; r < nR; r++) {
        const f0 = r / nR, f1 = (r + 1) / nR;
        const rad0 = R * Math.cos((f0 * Math.PI) / 2);
        const rad1 = R * Math.cos((f1 * Math.PI) / 2);
        const y0 = H + rise * Math.sin((f0 * Math.PI) / 2);
        const y1 = H + rise * Math.sin((f1 * Math.PI) / 2);
        for (let s = 0; s < SEG; s++) {
          const a0 = (s / SEG) * Math.PI * 2;
          const a1 = ((s + 1) / SEG) * Math.PI * 2;
          push([
            [Math.cos(a0) * rad0, y0, Math.sin(a0) * rad0],
            [Math.cos(a1) * rad0, y0, Math.sin(a1) * rad0],
            [Math.cos(a1) * rad1, y1, Math.sin(a1) * rad1],
            [Math.cos(a0) * rad1, y1, Math.sin(a0) * rad1],
          ], '#8b9bb0');
        }
      }
    } else {
      const rise = shape === 'cone' ? R / (Number(d.inp.roofSlope) || 16) : R / 50;
      for (let s = 0; s < SEG; s++) {
        const a0 = (s / SEG) * Math.PI * 2;
        const a1 = ((s + 1) / SEG) * Math.PI * 2;
        push([
          [Math.cos(a0) * R, H, Math.sin(a0) * R],
          [Math.cos(a1) * R, H, Math.sin(a1) * R],
          [0, H + rise, 0],
        ], '#a6b3c4');
      }
    }
  } else {
    // floating roof deck + pontoon
    const deckY = H * 0.82;
    const deckR = R - 0.2;
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * Math.PI * 2;
      const a1 = ((s + 1) / SEG) * Math.PI * 2;
      push([
        [0, deckY, 0],
        [Math.cos(a0) * deckR, deckY, Math.sin(a0) * deckR],
        [Math.cos(a1) * deckR, deckY, Math.sin(a1) * deckR],
      ], '#0e7490');
    }
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * Math.PI * 2;
      const a1 = ((s + 1) / SEG) * Math.PI * 2;
      const rIn = deckR - 1.4;
      push([
        [Math.cos(a0) * rIn, deckY - 0.5, Math.sin(a0) * rIn],
        [Math.cos(a0) * deckR, deckY - 0.5, Math.sin(a0) * deckR],
        [Math.cos(a1) * deckR, deckY - 0.5, Math.sin(a1) * deckR],
        [Math.cos(a1) * rIn, deckY - 0.5, Math.sin(a1) * rIn],
      ], '#0f766e');
    }
    // top rim for EFR (open top)
    if (shape === 'efr') {
      for (let s = 0; s < SEG; s++) {
        const a0 = (s / SEG) * Math.PI * 2;
        const a1 = ((s + 1) / SEG) * Math.PI * 2;
        push([
          [Math.cos(a0) * R, H - 0.3, Math.sin(a0) * R],
          [Math.cos(a1) * R, H - 0.3, Math.sin(a1) * R],
          [Math.cos(a1) * R, H, Math.sin(a1) * R],
          [Math.cos(a0) * R, H, Math.sin(a0) * R],
        ], '#f59e0b');
      }
    }
  }

  // stair (simple inclined box)
  const sx = R + 0.6;
  for (let i = 0; i < 16; i++) {
    const f = i / 16;
    const y = H * f;
    push([[sx - 0.5, y, -0.6], [sx + 0.5, y, -0.6], [sx + 0.5, y + 0.15, -0.6], [sx - 0.5, y + 0.15, -0.6]], '#475569');
  }

  // nozzles (small boxes on shell)
  const nozzles = [
    { a: -0.5, y: H * 0.25, l: 0.9 },
    { a: 0.9, y: H * 0.55, l: 0.9 },
    { a: 2.4, y: H * 0.15, l: 0.8 },
    { a: 3.6, y: H * 0.7, l: 0.8 },
  ];
  nozzles.forEach((n) => {
    const x = Math.cos(n.a) * (R + n.l / 2);
    const z = Math.sin(n.a) * (R + n.l / 2);
    const w = 0.35;
    push([[x - w, n.y - w, z - w], [x + w, n.y - w, z + w], [x + w, n.y + w, z + w], [x - w, n.y + w, z - w]], '#334155');
  });

  return { faces, R, H };
}

function project(p, cam, w, h) {
  const [x, y, z] = p;
  const dx = x - cam.eye[0], dy = y - cam.eye[1], dz = z - cam.eye[2];
  const vx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
  const vy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
  const vz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
  if (vz < 0.2) return null;
  const s = cam.f / vz;
  return [w / 2 + vx * s, h / 2 - vy * s, vz];
}

function normal(pts) {
  const [a, b, c] = pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

export function mount3D(canvas, design) {
  const state = { yaw: -0.9, pitch: 0.42, dist: 0, dragging: false, lastX: 0, lastY: 0 };
  const model = buildModel(design);
  const span = Math.max(design.geo.D, design.geo.H) * 1.6;
  state.dist = span * 1.9;

  const draw = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, rect.width), h = Math.max(280, rect.height);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const target = [0, model.H * 0.45, 0];
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const eye = [
      target[0] + state.dist * cp * Math.cos(state.yaw),
      target[1] + state.dist * sp,
      target[2] + state.dist * cp * Math.sin(state.yaw),
    ];
    const fwd = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const fl = Math.hypot(...fwd);
    const F = fwd.map((v) => v / fl);
    const right = [F[2], 0, -F[0]];
    const rl = Math.hypot(...right) || 1;
    const Rv = right.map((v) => v / rl);
    const up = [
      Rv[1] * F[2] - Rv[2] * F[1],
      Rv[2] * F[0] - Rv[0] * F[2],
      Rv[0] * F[1] - Rv[1] * F[0],
    ];
    const cam = { eye, fwd: F, right: Rv, up, f: Math.min(w, h) * 1.15 };

    const light = [0.4, 0.85, 0.3];
    const ll = Math.hypot(...light);
    const L = light.map((v) => v / ll);

    const drawn = [];
    for (const face of model.faces) {
      const pts2 = [];
      let zsum = 0, ok = true;
      for (const p of face.pts) {
        const q = project(p, cam, w, h);
        if (!q) { ok = false; break; }
        pts2.push(q);
        zsum += q[2];
      }
      if (!ok || pts2.length < 3) continue;
      const n = normal(face.pts);
      const nl = Math.hypot(...n) || 1;
      const nn = n.map((v) => v / nl);
      const diff = Math.abs(nn[0] * L[0] + nn[1] * L[1] + nn[2] * L[2]);
      drawn.push({ pts2, z: zsum / pts2.length, color: shade(face.color, 0.55 + 0.55 * diff) });
    }
    drawn.sort((a, b) => b.z - a.z);
    for (const f of drawn) {
      ctx.beginPath();
      ctx.moveTo(f.pts2[0][0], f.pts2[0][1]);
      for (let i = 1; i < f.pts2.length; i++) ctx.lineTo(f.pts2[i][0], f.pts2[i][1]);
      ctx.closePath();
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.10)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // scale reference
    ctx.fillStyle = '#334155';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`${design.geo.D.toFixed(1)} m dia x ${design.geo.H.toFixed(1)} m high`, 14, h - 16);
    ctx.fillText('drag to orbit  |  wheel to zoom', 14, h - 34);
  };

  const onDown = (e) => {
    state.dragging = true;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!state.dragging) return;
    state.yaw += (e.clientX - state.lastX) * 0.01;
    state.pitch = Math.max(-0.15, Math.min(1.35, state.pitch + (e.clientY - state.lastY) * 0.008));
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    draw();
  };
  const onUp = () => { state.dragging = false; };
  const onWheel = (e) => {
    e.preventDefault();
    state.dist = Math.max(span * 0.7, Math.min(span * 5, state.dist * (1 + Math.sign(e.deltaY) * 0.12)));
    draw();
  };
  const onResize = () => draw();

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', onResize);
  draw();

  return {
    redraw: draw,
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
    },
  };
}

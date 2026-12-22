import * as THREE from 'three';

// Birds are modelled wings-flat in local space: +x right, +y up, +z forward,
// half-span 1. aInfo = (part, signed span, chord 0..1 from the leading edge, v).
// part: 0 body, 1 wing, 2 tail, 3 bill
const starling = {
  lead: (s) => (s < 0.4 ? 0.2 + 0.1 * (s / 0.4) : 0.3 - 0.52 * Math.pow((s - 0.4) / 0.6, 1.25)),
  trail: (s) => (s < 0.45 ? -0.22 + 0.03 * s : -0.206 - 0.03 * ((s - 0.45) / 0.55)),
  body: 1, bill: 1,
};
const falcon = {
  lead: (s) => (s < 0.38 ? 0.2 + 0.2 * (s / 0.38) : 0.4 - 0.92 * Math.pow((s - 0.38) / 0.62, 1.15)),
  trail: (s) => (s < 0.4 ? -0.2 + 0.05 * s : -0.18 - 0.36 * Math.pow((s - 0.4) / 0.6, 1.3)),
  body: 1.12, bill: 0.45,
};

export function detailedBird(kind = 'starling') {
  const K = kind === 'falcon' ? falcon : starling;
  const P = [], N = [], I = [], idx = [];
  const push = (p, n, i) => { P.push(...p); N.push(...n); I.push(...i); return P.length / 3 - 1; };

  // wings
  const S = 16, C = 4;
  for (const side of [-1, 1]) {
    const base = P.length / 3;
    for (let i = 0; i <= S; i++) {
      const s = 0.05 + 0.95 * (i / S);
      const l = K.lead(s), t = Math.min(K.trail(s), l - 0.002);
      for (let j = 0; j <= C; j++) {
        const c = j / C;
        const camber = 0.05 * Math.sin(Math.PI * Math.min(1, c * 1.2)) * (1 - s * 0.7);
        push([side * s, camber, l + (t - l) * c], [0, 1, 0], [1, side * s, c, i / S]);
      }
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < C; j++) {
      const a = base + i * (C + 1) + j, b = a + C + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // body: rings along z, radius from a hand-set profile
  const prof = [
    [0.60, 0.004, 3], [0.55, 0.014, 3], [0.485, 0.030, 3], [0.47, 0.046, 0], [0.42, 0.072, 0], [0.36, 0.082, 0], [0.29, 0.080, 0],
    [0.20, 0.098, 0], [0.08, 0.118, 0], [-0.06, 0.114, 0], [-0.20, 0.088, 0], [-0.32, 0.054, 0], [-0.42, 0.018, 0],
  ].map(([z, r, k]) => [k === 3 ? 0.47 + (z - 0.47) * K.bill : z, r * K.body, k]);
  const R = 12, b0 = P.length / 3;
  prof.forEach(([z, r, k], i) => {
    const z0 = prof[Math.max(0, i - 1)], z1 = prof[Math.min(prof.length - 1, i + 1)];
    const slope = (z1[1] - z0[1]) / ((z1[0] - z0[0]) || 1);
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      const n = new THREE.Vector3(x, y, -slope).normalize();
      push([x * r, y * r * 0.95 - (k === 3 ? 0.008 : 0) + 0.012, z], [n.x, n.y, n.z], [k, 0, j / R, z]);
    }
  });
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < R; j++) {
    const a = b0 + i * (R + 1) + j, b = a + R + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  // tail: short square fan
  const t0 = P.length / 3, T = 6, len = kind === 'falcon' ? -0.78 : -0.62;
  for (let i = 0; i <= T; i++) {
    const u = (i / T) * 2 - 1;
    push([u * 0.035, 0.008, -0.30], [0, 1, 0], [2, 0, 0, u]);
    push([u * 0.125, 0.004, len + 0.035 * (1 - Math.abs(u))], [0, 1, 0], [2, 0, 1, u]);
  }
  for (let i = 0; i < T; i++) { const a = t0 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  return pack(P, N, I, idx);
}

// Ten triangles, for the birds that are only ever a few pixels wide.
export function simpleBird() {
  const P = [], N = [], I = [], idx = [];
  const v = (x, y, z, k, s) => { P.push(x, y, z); N.push(0, 1, 0); I.push(k, s, 0.5, 0); return P.length / 3 - 1; };
  const nose = v(0, 0, 0.56, 0, 0), tail = v(0, 0, -0.6, 0, 0);
  const l = v(-0.11, 0, 0.1, 0, 0), r = v(0.11, 0, 0.1, 0, 0), u = v(0, 0.1, 0.1, 0, 0), d = v(0, -0.1, 0.1, 0, 0);
  idx.push(nose, l, tail, nose, tail, r, nose, u, tail, nose, tail, d);
  for (const s of [-1, 1]) {
    const a = v(s * 0.06, 0, 0.2, 1, s * 0.06), b = v(s * 0.06, 0, -0.22, 1, s * 0.06);
    const c = v(s * 0.42, 0, 0.3, 1, s * 0.42), e = v(s * 0.45, 0, -0.2, 1, s * 0.45), f = v(s, 0, -0.2, 1, s);
    idx.push(a, b, c, b, e, c, c, e, f);
  }
  return pack(P, N, I, idx);
}

function pack(P, N, I, idx) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(I, 4));
  g.setIndex(idx);
  return g;
}

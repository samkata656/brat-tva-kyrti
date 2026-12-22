import * as THREE from 'three';

// Tileable gradient-noise textures, built once on the CPU.
// tNoise: r,g = two independent fbm fields, b = fine fbm, a = ridged fbm
// tGrad:  rg = gradient of r, ba = gradient of b (water ripples)
export function makeNoise(size = 512) {
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const table = () => {
    const a = new Float32Array(65536 * 2);
    for (let i = 0; i < 65536; i++) {
      const t = rnd() * Math.PI * 2;
      a[i * 2] = Math.cos(t);
      a[i * 2 + 1] = Math.sin(t);
    }
    return a;
  };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (g, x, y, per) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const u = fade(fx), v = fade(fy);
    const at = (ix, iy, dx, dy) => {
      const k = ((((iy % per) + per) % per) * 256 + (((ix % per) + per) % per)) & 65535;
      return g[k * 2] * dx + g[k * 2 + 1] * dy;
    };
    const a = at(x0, y0, fx, fy), b = at(x0 + 1, y0, fx - 1, fy);
    const c = at(x0, y0 + 1, fx, fy - 1), d = at(x0 + 1, y0 + 1, fx - 1, fy - 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const field = (base, oct, ridged = false) => {
    const out = new Float32Array(size * size);
    const g = table();
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let f = base, amp = 1, s = 0;
      for (let o = 0; o < oct; o++) {
        const n = perlin(g, (x / size) * f, (y / size) * f, f);
        s += amp * (ridged ? 0.5 - Math.abs(n) : n);
        amp *= 0.5; f *= 2;
      }
      out[y * size + x] = s;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    return out;
  };
  const f1 = field(4, 6), f2 = field(5, 6), f3 = field(16, 4), f4 = field(4, 5, true);
  const h = THREE.DataUtils.toHalfFloat;
  const n = new Uint16Array(size * size * 4), gr = new Uint16Array(size * size * 4);
  const w = (i) => ((i % size) + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    n[i * 4] = h(f1[i]); n[i * 4 + 1] = h(f2[i]); n[i * 4 + 2] = h(f3[i]); n[i * 4 + 3] = h(f4[i]);
    const xp = y * size + w(x + 1), xm = y * size + w(x - 1), yp = w(y + 1) * size + x, ym = w(y - 1) * size + x;
    gr[i * 4] = h((f1[xp] - f1[xm]) * 24); gr[i * 4 + 1] = h((f1[yp] - f1[ym]) * 24);
    gr[i * 4 + 2] = h((f3[xp] - f3[xm]) * 10); gr[i * 4 + 3] = h((f3[yp] - f3[ym]) * 10);
  }
  const tex = (d) => {
    const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { tNoise: tex(n), tGrad: tex(gr) };
}

import * as THREE from 'three';

// colours are authored in display space, so no conversion on the way in
THREE.ColorManagement.enabled = false;
const c = (h) => new THREE.Color(parseInt(h, 16));

// One entry per chapter. Everything between two chapters is interpolated.
export const KEYS = [
  { // 0 opening: late gold
    time: 15 * 60 + 41, cam: [0, 3.3, 62], look: [0, 38, -200], fov: 40, sun: [4.9, 0.115], sunAmt: 1, stars: 0, moon: 0, cloud: 0.95,
    zenith: '294a82', high: '6a6a9e', low: 'd97f79', horizon: 'fbae68', sunCol: 'ffe3a8', lit: 'ffc498', dark: '665a86', deep: '27305a', land: '241c33', bird: '1a1424',
    size: 0.62, alpha: 0.86, air: 0.0011, mist: 0.0009, bloom: 0.36, rays: 0.24, wind: [0, 0, 0], radial: 0, ptr: [0.075, 0.55],
  },
  { // 1 gathering: the sun low and red
    time: 15 * 60 + 58, cam: [-26, 9, 78], look: [14, 70, -170], fov: 50, sun: [3.2, 0.15], sunAmt: 1, stars: 0, moon: 0, cloud: 1,
    zenith: '2c417c', high: '8a5f92', low: 'f27a60', horizon: 'ffb45c', sunCol: 'ffdb94', lit: 'ff9f7c', dark: '58466f', deep: '28294f', land: '20162f', bird: '180f20',
    size: 0.66, alpha: 0.88, air: 0.0010, mist: 0.0010, bloom: 0.46, rays: 0.62, wind: [0, 0, 0], radial: 0, ptr: [0.075, 0.6],
  },
  { // 2 inside the flock
    time: 16 * 60 + 4, cam: [0, 92, -40], look: [36, 90.5, -190], fov: 52, sun: [2.3, 0.36], sunAmt: 1, stars: 0, moon: 0, cloud: 1,
    zenith: '26397a', high: '86548e', low: 'f56b52', horizon: 'ffab50', sunCol: 'ffd084', lit: 'ff8f6c', dark: '4e3c6e', deep: '2a2450', land: '1d132c', bird: '170f22',
    size: 0.90, alpha: 0.92, air: 0.0030, mist: 0.0014, bloom: 0.46, rays: 0.34, wind: [-12, 0.4, -6], radial: 0, ptr: [0.085, 0.8],
  },
  { // 3 the falcon
    time: 16 * 60 + 13, cam: [8, 30, 98], look: [0, 68, -160], fov: 46, sun: [0.35, 0.02], sunAmt: 0.95, stars: 0.03, moon: 0, cloud: 1,
    zenith: '1c2560', high: '71387f', low: 'e04862', horizon: 'ff944c', sunCol: 'ffa660', lit: 'f8667c', dark: '3b2b5f', deep: '1e1b46', land: '170f26', bird: '130b1c',
    size: 0.66, alpha: 0.88, air: 0.0009, mist: 0.0010, bloom: 0.5, rays: 0.5, wind: [0, 0, 0], radial: 0, ptr: [0.115, 1],
  },
  { // 4 one animal
    time: 16 * 60 + 22, cam: [-4, 6, 92], look: [0, 56, -190], fov: 46, sun: [-2.4, 0.02], sunAmt: 0.45, stars: 0.12, moon: 0.15, cloud: 0.8,
    zenith: '172050', high: '4f3a82', low: 'b8609a', horizon: 'ffb298', sunCol: 'ff9f80', lit: 'e287a8', dark: '32295e', deep: '171940', land: '130e24', bird: '0f0a1a',
    size: 0.60, alpha: 0.88, air: 0.0007, mist: 0.0009, bloom: 0.42, rays: 0.1, wind: [16, 3, 4], radial: 0, ptr: [0.07, 0.75],
  },
  { // 5 the pour
    time: 16 * 60 + 34, cam: [16, 8.5, 62], look: [10, 48, -160], fov: 50, sun: [-6, 0.02], sunAmt: 0.15, stars: 0.42, moon: 0.7, cloud: 0.55,
    zenith: '15285c', high: '34508f', low: '7d86bd', horizon: 'f0bfb4', sunCol: 'e8b7b4', lit: 'a99cc8', dark: '253766', deep: '101f45', land: '080d1f', bird: '070a18',
    size: 0.62, alpha: 0.90, air: 0.0008, mist: 0.0010, bloom: 0.4, rays: 0, wind: [0, 0, 0], radial: 0, ptr: [0.07, 0.7],
  },
  { // 6 asleep
    time: 21 * 60 + 40, cam: [0, 2.7, 40], look: [2, 46, -200], fov: 50, sun: [-16, 0.1], sunAmt: 0, stars: 1, moon: 1, cloud: 0.10,
    zenith: '03060f', high: '070e24', low: '0f1f3e', horizon: '27435c', sunCol: '8fa6d0', lit: '22365a', dark: '070d1e', deep: '030815', land: '02040b', bird: '03050c',
    size: 0.62, alpha: 0.85, air: 0.0006, mist: 0.0012, bloom: 0.5, rays: 0, wind: [0, 0, 0], radial: 0, ptr: [0.07, 0.5],
  },
  { // 7 dawn rings
    time: 32 * 60 + 5, cam: [0, 150, 176], look: [0, 70, -160], fov: 48, sun: [5.2, 0.34], sunAmt: 0.9, stars: 0, moon: 0, cloud: 0.8,
    zenith: '5f8fcb', high: '9db4dc', low: 'f3b7ac', horizon: 'ffd79a', sunCol: 'fff0c4', lit: 'ffe2cc', dark: '9b93bd', deep: '6f8db8', land: '2f2440', bird: '1c1430',
    size: 1.0, alpha: 0.95, air: 0.0005, mist: 0.0007, bloom: 0.30, rays: 0.22, wind: [0, 0, 0], radial: 18, ptr: [0.05, 0],
  },
];

const COL = ['zenith', 'high', 'low', 'horizon', 'sunCol', 'lit', 'dark', 'deep', 'land', 'bird'];
const VEC = ['cam', 'look', 'sun', 'wind', 'ptr'];
const NUM = ['time', 'fov', 'sunAmt', 'stars', 'moon', 'cloud', 'size', 'alpha', 'air', 'mist', 'bloom', 'rays', 'radial'];
KEYS.forEach((k) => COL.forEach((n) => (k[n] = c(k[n]))));

export const now = { ...Object.fromEntries(COL.map((n) => [n, new THREE.Color()])), ...Object.fromEntries(VEC.map((n) => [n, [0, 0, 0]])) };

export function sample(p) {
  const i = Math.min(KEYS.length - 2, Math.max(0, Math.floor(p))), f = Math.min(1, Math.max(0, p - i)), a = KEYS[i], b = KEYS[i + 1];
  for (const n of COL) now[n].lerpColors(a[n], b[n], f);
  for (const n of VEC) for (let j = 0; j < a[n].length; j++) now[n][j] = a[n][j] + (b[n][j] - a[n][j]) * f;
  for (const n of NUM) now[n] = a[n] + (b[n] - a[n]) * f;
  now.i = i; now.f = f;
  return now;
}

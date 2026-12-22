import * as THREE from 'three';
import { ROOST } from './flock.js';
import { skyChunk } from './sky.js';

const V = 4;      // drawn variants, side by side in one texture

// Red = stem and leaf, green = seed head (lets light through), alpha = coverage.
function drawReeds() {
  const w = 256, h = 1024, c = document.createElement('canvas');
  c.width = w * V; c.height = h;
  const g = c.getContext('2d');
  let s = 7;
  const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let v = 0; v < V; v++) {
    g.save();
    g.beginPath(); g.rect(v * w, 0, w, h); g.clip();
    g.translate(v * w + w / 2, h);
    // common reed: thin canes, blades flagging downwind, a nodding silky head
    const canes = 2 + (v % 2);
    for (let n = 0; n < canes; n++) {
      const size = n ? 0.62 + R() * 0.26 : 1, foot = n ? (R() - 0.5) * 74 : -10;
      const lean = 8 + R() * 38, bow = (R() - 0.5) * 30, top = -(h * (0.72 + R() * 0.05)) * size;
      const at = (t) => [foot - 14 + lean * t * t + bow * Math.sin(t * Math.PI), top * t];
      g.fillStyle = g.strokeStyle = '#f00';
      g.lineCap = 'round';
      for (let i = 0; i < 70; i++) {
        g.lineWidth = (6.2 - 3.6 * (i / 70)) * (0.7 + 0.3 * size);
        g.beginPath(); g.moveTo(...at(i / 70)); g.lineTo(...at((i + 1) / 70)); g.stroke();
      }
      const leaves = 5 + Math.floor(R() * 3);
      for (let i = 0; i < leaves; i++) {
        const t = 0.16 + (i / leaves) * 0.70 + R() * 0.06, [x, y] = at(t), dir = R() < 0.72 ? 1 : -1;
        const len = (dir > 0 ? 58 : 34) + R() * 40, rise = 120 + R() * 105, tip = R() * 26, wd = 3.2 + R() * 2.4;
        g.beginPath();
        g.moveTo(x, y + 4);
        g.quadraticCurveTo(x + dir * len * 0.30, y - rise * 0.66, x + dir * len, y - rise + tip);
        g.quadraticCurveTo(x + dir * len * 0.38, y - rise * 0.52 + wd * 2, x, y + 20);
        g.fill();
      }
      g.strokeStyle = '#0f0';
      const nod = (26 + R() * 30) * size, tall = (190 + R() * 50) * size, [hx, hy] = at(1);
      for (let i = 0; i < 360; i++) {
        const t = Math.pow(R(), 0.8), x = hx + nod * t * t, y = hy + 26 - tall * t * (1 - 0.14 * t);
        const l = size * (30 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.14 + (1 - t) * 0.86)), 0.9) + 7) * (0.4 + R() * 0.9);
        const ang = R() < 0.7 ? 0.14 + R() * 0.55 : -0.10 - R() * 0.36;
        g.lineWidth = 0.7 + R() * 1.4;
        g.strokeStyle = `rgb(0,${Math.round(70 + 185 * R() * (0.35 + 0.65 * i / 360))},0)`;
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.sin(ang) * l * 0.7, y - Math.cos(ang) * l * 1.2, x + Math.sin(ang) * l * 1.5, y - Math.cos(ang) * l * 1.15 + R() * 12);
        g.stroke();
      }
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return t;
}

const vert = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 aPos;
in vec4 aMisc;    // height, variant, phase, lean
uniform mat4 projectionMatrix, viewMatrix;
uniform float uTime, uGust;
uniform vec3 uCam;
uniform vec4 uPush;
out vec2 vUv;
out vec3 vW;
out float vY;
void main() {
  float y = position.y, h = aMisc.x;
  vec3 to = normalize(vec3(uCam.x - aPos.x, 0.0, uCam.z - aPos.z) + 1e-4);
  vec3 r = vec3(to.z, 0.0, -to.x);
  vec3 p = aPos + r * position.x * h * 0.25 * (aMisc.w > 0.0 ? 1.0 : -1.0);
  p.y += y * h;
  float gust = sin(uTime * 0.9 + aPos.x * 0.07 + aPos.z * 0.05) * 0.6 + sin(uTime * 2.3 + aMisc.z) * 0.25;
  float bend = (gust * (0.045 + 0.10 * uGust) + aMisc.w * 0.10) * y * y * h;
  p.x += bend; p.z += bend * 0.35;
  vec2 d = p.xz - uPush.xy;
  float push = exp(-dot(d, d) * 0.05) * uPush.z * y * y;
  p.xz += normalize(d + 1e-3) * push * h * 0.35;
  p.y -= abs(bend) * 0.25;
  vUv = vec2((position.x + 0.5 + aMisc.y) / ${V.toFixed(1)}, y);
  vW = p; vY = y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const frag = /* glsl */ `
precision highp float;
in vec2 vUv;
in vec3 vW;
in float vY;
out vec4 o;
uniform sampler2D tReed;
uniform vec3 uCam, uLand;
uniform float uCut;
${skyChunk}
void main() {
  vec4 k = texture(tReed, vUv);
  float dist = length(vW - uCam);
  float a = k.a * (1.0 + min(dist * 0.012, 1.6));
  float w = max(fwidth(a), 1e-4);
  float cov = clamp((a - 0.42) / w + 0.5, 0.0, 1.0);
  if (cov < uCut) discard;
  vec3 d = (vW - uCam) / dist;
  float head = k.g / max(k.a, 1e-3), silk = step(k.r, k.g * 0.6 + 0.001);
  float back = pow(max(dot(d, uSunDir), 0.0), 6.0) * uSunAmt;
  vec3 hz = skyGradient(normalize(vec3(d.x, 0.01, d.z)));
  vec3 c = uLand * (0.35 + 0.55 * vY);
  c = mix(c, c * 0.8 + (hz * 0.30 + uSunCol * vec3(1.0, 0.72, 0.45) * back * 0.95) * head * head, silk);
  c += hz * 0.05 * vY + uSunCol * back * 0.05 * vY;
  c = mix(c, hz, 1.0 - exp(-max(dist - 30.0, 0.0) * 0.00125));
  o = vec4(c, cov);
}
`;

export function makeReeds(shared, density = 1) {
  const P = [], M = [], R = Math.random;
  const add = (x, z, h) => { P.push(x, -0.15, z); M.push(h, Math.floor(R() * V), R() * 6.28, (R() - 0.5) * 2); };
  const cluster = (n, x0, x1, z0, z1, h0, h1, edge = 0) => {
    for (let i = 0; i < n * density; i++) {
      const u = R(), x = x0 + (x1 - x0) * u;
      if (edge && R() < Math.pow(edge > 0 ? u : 1 - u, 1.6) * 0.96) continue;   // thin out towards open water
      add(x, z0 + (z1 - z0) * R(), h0 + (h1 - h0) * R() * R());
    }
  };
  // the near frame, left and right of the opening view
  cluster(120, -34, -13.5, 24, 44, 4.0, 8.6, 1);
  cluster(260, 9.5, 34, 18, 45, 3.6, 7.8, -1);
  cluster(460, -84, -24, -30, 16, 3.4, 7.2, 1);
  cluster(460, 26, 86, -36, 12, 3.4, 7.0, -1);
  // the bed the flock roosts in: ragged at the rim, tallest in the middle
  for (let i = 0; i < 7400 * density; i++) {
    const a = R() * 6.283, r = Math.pow(R(), 0.55), rim = 0.80 + 0.13 * Math.sin(a * 3 + 1.1) + 0.09 * Math.sin(a * 7 + 0.4) + 0.05 * Math.sin(a * 17);
    add(ROOST.x + Math.cos(a) * r * 116 * rim, ROOST.z + Math.sin(a) * r * 50 * rim, (2.2 + R() * 3.4) * (1 - 0.55 * Math.pow(r, 4)) + 0.7);
  }
  // long banks further out across the marsh
  for (let b = 0; b < 26; b++) {
    const z = -250 - b * 34 - R() * 30, x = (R() - 0.5) * (520 + b * 40), len = 50 + R() * 190;
    if (Math.abs(x) < 70 && b < 6) continue;
    for (let i = 0; i < 210 * density; i++) add(x + (R() + R() - 1) * len, z + (R() - 0.5) * 16, 3.5 + R() * 3.5);
  }
  const seg = 6, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) pos.push(-0.5, i / seg, 0, 0.5, i / seg, 0);
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3));
  g.setAttribute('aMisc', new THREE.InstancedBufferAttribute(new Float32Array(M), 4));
  g.setIndex(idx);
  g.instanceCount = P.length / 3;
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: { ...shared.sky, tReed: { value: drawReeds() }, uCam: { value: new THREE.Vector3() }, uLand: shared.uLand, uGust: { value: 0 }, uPush: { value: new THREE.Vector4() }, uCut: { value: 0.02 } },
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

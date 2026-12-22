import * as THREE from 'three';
import { skyChunk } from './sky.js';

const vert = /* glsl */ `
precision highp float;
in vec3 position; in vec2 uv;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
out vec2 vUv; out vec3 vW;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const frag = /* glsl */ `
precision highp float;
in vec2 vUv; in vec3 vW;
out vec4 o;
uniform sampler2D tText;
uniform vec3 uCam, uInk;
uniform float uGrow, uGone;
${skyChunk}
void main() {
  // the letters stand up out of the mist, left to right, and blow away again
  float edge = texture(tNoise, vec2(vUv.x * 2.3, 0.4)).r - 0.5;
  float rise = smoothstep(0.0, 0.22, uGrow * 1.75 - vUv.x * 0.42 - vUv.y + edge * 0.25);
  float n = texture(tNoise, vUv * vec2(1.7, 0.6) + vec2(uGone * 0.12, -uGone * 0.05)).r * 0.7 + texture(tNoise, vUv * vec2(6.0, 2.1)).b * 0.3;
  float blow = 1.0 - smoothstep(n - 0.06, n + 0.10, uGone * 1.45 - 0.22 + (1.0 - vUv.x) * uGone * 0.2);
  float a = texture(tText, vUv).a * rise * blow;
  if (a < 0.02) discard;
  vec3 d = normalize(vW - uCam);
  vec3 hz = skyGradient(normalize(vec3(d.x, 0.004, d.z)));
  float base = 1.0 - smoothstep(0.0, 0.34, vUv.y);
  vec3 c = mix(uInk, uInk * mix(vec3(1.0), uSunCol, 0.4), 1.0 - vUv.y);
  c = mix(c, hz, base * 0.22);
  o = vec4(c * 1.04, a * (1.0 - 0.30 * base * base));
}
`;

export class Title {
  constructor(shared, z = -262) {
    this.z = z;
    this.canvas = document.createElement('canvas');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.anisotropy = 8;
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: true, side: THREE.DoubleSide,
      uniforms: { ...shared.sky, tText: { value: this.tex }, uCam: { value: new THREE.Vector3() }, uInk: { value: new THREE.Color(1.0, 0.955, 0.86) }, uGrow: { value: 0 }, uGone: { value: 0 } },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.mat);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }

  // Where the dot of an "i" sits, in pixels from its pen position.
  dot(font) {
    const c = document.createElement('canvas'), n = 520, g = c.getContext('2d', { willReadFrequently: true });
    c.width = c.height = n;
    g.font = font; g.fillText('i', 60, n - 40);
    const d = g.getImageData(0, 0, n, n).data;
    let top = -1, bottom = -1, l = n, r = 0;
    for (let y = 0; y < n; y++) {
      let any = false;
      for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 100) { any = true; if (bottom < 0) { l = Math.min(l, x); r = Math.max(r, x); } }
      if (any && top < 0) top = y;
      if (!any && top >= 0 && bottom < 0) { bottom = y; break; }
    }
    return { x: (l + r) / 2 - 60, bottom: n - 40 - bottom, r: (r - l) / 2 };
  }

  // Fit the word to what the opening camera can see at this distance.
  // The i goes undotted: the sun takes that place (see sunSpot).
  layout(cam, fov, aspect) {
    const dist = cam.z - this.z, visH = 2 * dist * Math.tan((fov * Math.PI) / 360), visW = visH * aspect, stacked = aspect < 0.85;
    const lines = stacked ? ['Murmur', 'at\u0131on'] : ['Murmurat\u0131on'];
    const F = 420, g = this.canvas.getContext('2d'), font = `300 ${F}px "Imbue Variable", "Bodoni 72", Didot, serif`;
    g.font = font;
    const ms = lines.map((l) => g.measureText(l));
    const w = Math.max(...ms.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
    const last = lines[lines.length - 1], before = g.measureText(last.slice(0, last.indexOf('\u0131'))).width, dot = this.dot(font);
    const asc = Math.max(...ms.map((m) => m.actualBoundingBoxAscent), stacked ? 0 : dot.bottom + dot.r * 2), desc = 8, lead = F * 0.86;
    this.canvas.width = Math.ceil(w + 24);
    this.canvas.height = Math.ceil(asc + desc + lead * (lines.length - 1) + 12);
    g.font = font;
    g.fillStyle = '#fff';
    const base = asc + 8 + (lines.length - 1) * lead, left = 12 + ms[lines.length - 1].actualBoundingBoxLeft;
    lines.forEach((l, i) => g.fillText(l, 12 + ms[i].actualBoundingBoxLeft, asc + 8 + i * lead));
    this.tex.dispose();
    this.tex.needsUpdate = true;
    const ratio = this.canvas.width / this.canvas.height;
    const W = Math.min(visW * (stacked ? 0.86 : 0.88), visH * 0.56 * ratio), k = W / this.canvas.width;
    this.mesh.scale.set(W, W / ratio, 1);
    this.mesh.position.set(cam.x, 0.2, this.z);
    const r = dot.r * k * (stacked ? 1.15 : 1.5);
    this.sunSpot = { pos: new THREE.Vector3(cam.x - W / 2 + (left + before + dot.x) * k, 0.2 + (this.canvas.height - base + dot.bottom) * k + r, this.z), r: r / dist };
  }
}

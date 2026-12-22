import * as THREE from 'three';

const qv = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const head = `precision highp float; in vec2 vUv; out vec4 o;\n`;

const bright = head + /* glsl */ `
uniform sampler2D t; uniform vec2 uPx; uniform float uCut;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture(t, vUv + uPx * vec2(float(i % 2) * 2.0 - 1.0, float(i / 2) * 2.0 - 1.0)).rgb, 2.0);
  c *= 0.25;
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  o = vec4(c * smoothstep(uCut, uCut + 0.45, l), 1.0);
}`;
// Light shafts: smear the bright sky away from the sun. The flock blocks it.
const rays = head + /* glsl */ `
uniform sampler2D t; uniform vec2 uSun; uniform float uStep, uJit;
void main() {
  vec2 d = (uSun - vUv) * uStep / 16.0;
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uJit) * 43758.5453);
  vec2 p = vUv + d * n; vec3 c = vec3(0.0); float w = 1.0, s = 0.0;
  for (int i = 0; i < 16; i++) { c += texture(t, p).rgb * w; s += w; w *= 0.955; p += d; }
  o = vec4(c / s, 1.0);
}`;
const blur = head + /* glsl */ `
uniform sampler2D t; uniform vec2 uDir;
void main() {
  vec3 c = texture(t, vUv).rgb * 0.204;
  c += (texture(t, vUv + uDir * 1.407).rgb + texture(t, vUv - uDir * 1.407).rgb) * 0.304;
  c += (texture(t, vUv + uDir * 3.294).rgb + texture(t, vUv - uDir * 3.294).rgb) * 0.094;
  o = vec4(c, 1.0);
}`;
const final = head + /* glsl */ `
uniform sampler2D tScene, tBloom, tRays;
uniform vec2 uRes; uniform float uBloom, uRays, uTime, uFade, uShake, uGrain; uniform vec3 uVeil;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  float r2 = dot(q, q);
  vec2 ca = (vUv - 0.5) * r2 * (0.0022 + uShake * 0.012);
  vec3 c = vec3(texture(tScene, vUv + ca).r, texture(tScene, vUv).g, texture(tScene, vUv - ca).b);
  vec3 b = texture(tBloom, vUv).rgb;
  c += b * uBloom * max(1.0 - c * 0.55, 0.0);
  vec3 r = texture(tRays, vUv).rgb;
  c += r * uRays * max(1.0 - c * 0.5, 0.0);
  // gentle shoulder so the sun rolls off instead of clipping
  const float K = 0.80;
  vec3 over = max(c - K, 0.0), each = min(c, vec3(K)) + (1.02 - K) * (1.0 - exp(-over / (1.02 - K)));
  float m = max(c.r, max(c.g, c.b)), mo = max(m - K, 0.0);
  float ms = min(m, K) + (1.02 - K) * (1.0 - exp(-mo / (1.02 - K)));
  c = mix(each, c * ms / max(m, 1e-3), 0.62 * (1.0 - smoothstep(1.2, 2.2, m)));      // hold the hue of the glow
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(l), c, 1.08);
  c *= 1.0 - 0.30 * smoothstep(0.22, 0.95, r2);
  c = mix(uVeil, c, uFade);
  float g = h(gl_FragCoord.xy + fract(uTime * 7.13) * 311.0) + h(gl_FragCoord.xy * 1.31 + fract(uTime * 3.7) * 97.0) - 1.0;
  c += g * uGrain * (0.55 + 0.45 * (1.0 - l));
  o = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer, samples) {
    this.r = renderer;
    const o = { type: THREE.HalfFloatType, generateMipmaps: false };
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...o, samples, depthBuffer: true });
    this.reflect = new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: true });
    const small = () => new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false });
    this.a = small(); this.b = small(); this.c = small(); this.d = small(); this.e = small();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g);
    this.mesh.frustumCulled = false;
    this.s = new THREE.Scene().add(this.mesh);
    this.cam = new THREE.Camera();
    const m = (f, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: qv, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    this.mBright = m(bright, { t: { value: null }, uPx: { value: new THREE.Vector2() }, uCut: { value: 0.62 } });
    this.mRays = m(rays, { t: { value: null }, uSun: { value: new THREE.Vector2() }, uStep: { value: 1 }, uJit: { value: 0 } });
    this.mBlur = m(blur, { t: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.mFinal = m(final, {
      tScene: { value: this.scene.texture }, tBloom: { value: this.c.texture }, tRays: { value: this.b.texture }, uRes: { value: new THREE.Vector2() },
      uBloom: { value: 0.5 }, uRays: { value: 0.5 }, uTime: { value: 0 }, uFade: { value: 0 }, uShake: { value: 0 }, uGrain: { value: 0.022 }, uVeil: { value: new THREE.Color() },
    });
  }
  size(w, h, reflectScale) {
    this.w = w; this.h = h;
    this.scene.setSize(w, h);
    this.reflect.setSize(Math.ceil(w * reflectScale), Math.ceil(h * reflectScale));
    const q = [Math.ceil(w / 4), Math.ceil(h / 4)], e = [Math.ceil(w / 10), Math.ceil(h / 10)];
    this.a.setSize(...q); this.b.setSize(...q); this.e.setSize(...q); this.c.setSize(...e); this.d.setSize(...e);
    this.mFinal.uniforms.uRes.value.set(w, h);
  }
  pass(m, to) { this.mesh.material = m; this.r.setRenderTarget(to); this.r.render(this.s, this.cam); }
  blit(src, x, y, to) { const u = this.mBlur.uniforms; u.t.value = src.texture; u.uDir.value.set(x, y); this.pass(this.mBlur, to); }
  render(sun, t) {
    const { a, b, c, d, e } = this;
    this.mBright.uniforms.t.value = this.scene.texture;
    this.mBright.uniforms.uPx.value.set(1 / this.w, 1 / this.h);
    this.pass(this.mBright, a);
    if (this.mFinal.uniforms.uRays.value > 0.002) {
      const u = this.mRays.uniforms;
      u.uSun.value.copy(sun); u.uJit.value = t % 10;
      u.t.value = a.texture; u.uStep.value = 0.85; this.pass(this.mRays, e);
      u.t.value = e.texture; u.uStep.value = 0.30; this.pass(this.mRays, b);
    }
    this.blit(a, 2 / c.width, 0, d); this.blit(d, 0, 2 / c.height, c);
    this.blit(c, 2.4 / c.width, 0, d); this.blit(d, 0, 2.4 / c.height, c);
    this.mFinal.uniforms.uTime.value = t;
    this.pass(this.mFinal, null);
  }
}

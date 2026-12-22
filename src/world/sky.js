import * as THREE from 'three';

// Shared by the sky, the water and everything that fades into the haze.
export const skyChunk = /* glsl */ `
uniform vec3 uZenith, uHigh, uLow, uHorizon, uSunCol, uCloudLit, uCloudDark, uSunDir;
uniform float uSunAmt, uStars, uTime, uCloud;
uniform sampler2D tNoise;

vec3 skyGradient(vec3 d) {
  float y = max(d.y, 0.0);
  float az = dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz));
  vec3 c = mix(uHorizon, uLow, smoothstep(0.0, 0.13, y));
  c = mix(c, uHigh, smoothstep(0.07, 0.34, y));
  c = mix(c, uZenith, smoothstep(0.26, 0.80, y));
  // the side of the sky turned away from the sun cools down first
  float away = 1.0 - smoothstep(0.55, 0.995, az);
  c = mix(c, mix(uHigh, uLow, 0.35), away * 0.62 * (1.0 - smoothstep(0.0, 0.30, y)));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunCol * uSunAmt * (pow(s, 14.0) * 0.09 + pow(s, 110.0) * 0.16 + pow(s, 1100.0) * 0.40);
  return c;
}
`;

const vert = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;

const frag = /* glsl */ `
precision highp float;
in vec2 vP;
out vec4 o;
uniform mat4 uInvVP;
uniform vec3 uCam, uLand;
uniform float uMoon, uSunR;
${skyChunk}

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

float cover(vec2 p) {
  vec2 w = texture(tNoise, p * 0.021 + uTime * 0.00025).rg - 0.5;
  vec2 q = p * vec2(0.055, 0.105) + w * 0.16 + uTime * vec2(0.0010, 0.0003);
  float a = texture(tNoise, q).r;
  float b = texture(tNoise, q * 2.7 + w * 0.3).g;
  float c = texture(tNoise, q * 6.1).b;
  return a * 0.62 + b * 0.27 + c * 0.11;
}

vec4 clouds(vec3 d) {
  if (d.y < 0.004) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.10);
  vec2 toSun = normalize(uSunDir.xz);
  float n = cover(p);
  float n1 = cover(p + toSun * 0.55);
  float n2 = cover(p + toSun * 1.5);
  float dens = smoothstep(0.50, 0.70, n);
  float lit = clamp(0.42 + (n - n1) * 3.6 + (n - n2) * 1.6, 0.0, 1.0);
  float s = max(dot(d, uSunDir), 0.0);
  float az = smoothstep(-0.2, 1.0, dot(normalize(d.xz), toSun));
  vec3 lc = mix(mix(uHigh, uCloudLit, 0.55), uCloudLit, az);
  vec3 c = mix(uCloudDark, lc, lit * (0.35 + 0.65 * az));
  // thin edges catch the light
  c += uSunCol * uSunAmt * pow(s, 10.0) * (1.0 - dens) * 0.55;
  c = mix(c, lc * 1.08, (1.0 - dens) * 0.45);
  float a = dens * 0.92;
  // high cirrus, combed by the wind
  vec2 q = mat2(0.92, 0.39, -0.39, 0.92) * p;
  float ci = texture(tNoise, q * vec2(0.018, 0.16) + uTime * 0.0004).a * texture(tNoise, q * vec2(0.05, 0.05) + 0.37).g;
  ci = smoothstep(0.30, 0.62, ci) * 0.5 * (1.0 - a);
  c = mix(c, lc * 1.05, ci / max(a + ci, 1e-3));
  a += ci;
  a *= 1.0 - 0.75 * smoothstep(0.985, 0.9993, s) * uSunAmt;      // let the sun's disc through
  return vec4(c, a * uCloud * smoothstep(0.012, 0.13, d.y));
}

float starField(vec3 d) {
  vec2 uv = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = 46.0 + float(i) * 61.0;
    vec2 g = uv * k, id = floor(g), f = fract(g) - 0.5;
    float r = h21(id + float(i) * 17.3);
    vec2 off = (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.7;
    float px = length(fwidth(g)) * 0.75;
    float m = pow(fract(r * 91.7), 6.0) * 1.8 + 0.22;
    float tw = 0.72 + 0.28 * sin(uTime * (1.5 + r * 4.0) + r * 60.0);
    sum += step(0.85, r) * m * tw * smoothstep(px + 0.018, 0.0, length(f - off)) ;
  }
  return sum;
}

// Hills and trees on the horizon, with Glastonbury Tor and its tower.
float ridge(float az, float el, float h) { float w = max(fwidth(el), 1e-5); return 1.0 - smoothstep(h - w, h + w, el); }

void main() {
  vec4 a = uInvVP * vec4(vP, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uCam);
  vec3 c = skyGradient(d);
  if (uStars > 0.002) {
    float mw = texture(tNoise, vec2(atan(d.x, -d.z) * 0.21 + d.y * 0.32, d.y * 0.25)).r;
    float band = exp(-pow((d.y - 0.62 - d.x * 0.75) * 3.3, 2.0));
    float dust = texture(tNoise, d.xy * 1.3 + 0.2).g;
    c += uStars * band * (0.05 + 0.46 * smoothstep(0.38, 0.8, mw) * smoothstep(0.75, 0.35, dust)) * vec3(0.62, 0.72, 1.0);
    c += uStars * starField(d) * smoothstep(0.02, 0.22, d.y) * vec3(0.86, 0.92, 1.0) * (1.0 + band);
  }
  // crescent moon
  if (uMoon > 0.002) {
    vec3 m = normalize(vec3(0.30, 0.205, -0.93));
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), m)), mu = cross(m, mr);
    vec2 q = vec2(dot(d, mr), dot(d, mu)) / 0.0185;
    float w = fwidth(q.x);
    float disc = 1.0 - smoothstep(1.0 - w, 1.0 + w, length(q));
    float cut = smoothstep(1.0 - w * 1.5, 1.0 + w * 1.5, length(q - vec2(0.46, 0.22)));
    float glow = pow(max(dot(d, m), 0.0), 700.0) * 0.16 + pow(max(dot(d, m), 0.0), 60.0) * 0.045;
    c += uMoon * (disc * mix(0.05, 1.05, cut) + glow) * vec3(1.0, 0.94, 0.84);
  }
  // the sun's disc sits behind the cloud
  float s = dot(d, uSunDir), sw = fwidth(s);
  c = mix(c, uSunCol * 1.55 + 0.12, smoothstep(cos(uSunR) - sw, cos(uSunR) + sw, s) * uSunAmt);
  vec4 cl = clouds(d);
  c = mix(c, cl.rgb, cl.a);

  float az = atan(d.x, -d.z), el = d.y;
  vec3 haze = skyGradient(normalize(vec3(d.x, 0.004, d.z)));
  float n1 = texture(tNoise, vec2(az * 0.55, 0.13)).r, n2 = texture(tNoise, vec2(az * 1.9, 0.61)).g, n3 = texture(tNoise, vec2(az * 7.0, 0.37)).b;
  float far = 0.004 + 0.022 * n1 * n1 + 0.0015 * n3;
  float tx = (az + 0.245) / (az < -0.245 ? 0.125 : 0.078);
  float tor = 0.047 * (0.82 * exp(-pow(abs(tx), 1.7) * 1.7) + 0.18 * exp(-pow(abs(tx), 2.0) * 0.45));
  tor += 0.0011 * sin(tor * 720.0) * smoothstep(0.008, 0.02, tor);      // the old terraces
  far = max(far, tor + 0.0045);
  c = mix(c, mix(haze, uLand, 0.40), ridge(az, el, far));
  float bx = abs(az + 0.245);
  float tw = 0.0572 - 0.0009 * step(0.00035, bx) * step(bx, 0.0007);
  float px = fwidth(az);
  c = mix(c, mix(haze, uLand, 0.52), (1.0 - smoothstep(0.00125 - px, 0.00125 + px, bx)) * ridge(az, el, tw) * step(tor * 0.985 + 0.0045, el));
  float mid = 0.0015 + 0.013 * smoothstep(0.42, 0.75, n2) + 0.0035 * n3;
  c = mix(c, mix(haze, uLand, 0.62), ridge(az, el, mid));
  // mist lying along the water
  c = mix(c, haze, 0.75 * exp(-max(el, 0.0) * 260.0) + 0.0);
  if (el < 0.0) c = haze;
  o = vec4(c, 1.0);
}
`;

export function makeSky(shared) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag,
    depthWrite: false, depthTest: false,
    uniforms: { ...shared.sky, uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uLand: shared.uLand, uMoon: { value: 0 }, uSunR: { value: 0.0275 } },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.onBeforeRender = (_r, _s, cam) => {
    mat.uniforms.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    mat.uniforms.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    mat.uniformsNeedUpdate = true;
  };
  return mesh;
}

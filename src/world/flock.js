import * as THREE from 'three';
import { detailedBird, simpleBird } from './birdGeometry.js';
import { skyChunk } from './sky.js';

export const ROOST = new THREE.Vector3(0, 0, -168);
export const HEROES = 1500;      // birds drawn with the detailed model
const LINKED = 1100;             // of those, the ones wired into the neighbour network

/* ------------------------------------------------------------------ sim */

const simFrag = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oPos;   // xyz, wingbeat phase
layout(location = 1) out vec4 oVel;   // xyz, alarm
uniform sampler2D tPos, tVel, tSeed, tShape, tVol;
uniform float uWide, uTime, uDt, uArrive, uPour, uRingT, uMix;
uniform int uA, uB;
uniform vec3 uCam, uRay, uVolC, uGiantC;
uniform vec2 uPtr;
uniform vec4 uFalcon;
uniform mat3 uGiant;
uniform vec4 uShock[4];
uniform float uShockAmp[4];
#define TAU 6.2831853
const vec3 ROOST = vec3(0.0, 0.0, ${ROOST.z.toFixed(1)});

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 flow(vec3 p, float t) {
  p *= 0.05;
  return vec3(sin(p.y * 1.7 + t * 0.7) + cos(p.z * 1.3 - t * 0.5),
              sin(p.z * 1.9 + t * 0.6) + cos(p.x * 1.1 + t * 0.4),
              sin(p.x * 1.5 - t * 0.8) + cos(p.y * 1.4 + t * 0.3));
}

// The free flock: a thin sheet that is pinched, twisted and folded. Seen
// edge-on, the folds stack up into the dark bands real murmurations show.
vec3 sheet(vec4 s, vec3 C, vec3 L, float t) {
  float th = s.x * TAU + t * (0.16 + 0.12 * s.z);
  float r = mix(sqrt(s.y), s.y, 0.45);
  vec3 p = vec3(cos(th) * r, (s.w - 0.5) * (1.0 - r * 0.7), sin(th) * r);
  float x = p.x;
  float pinch = 0.30 + 0.70 * smoothstep(-1.0, 1.0, sin(x * 3.0 + t * 0.31) + 0.6 * sin(x * 1.4 - t * 0.19 + 1.0));
  p.yz *= pinch;
  p.yz = rot(x * 1.9 * sin(t * 0.12 + 0.6) + 0.9 * sin(t * 0.16 + x * 1.3)) * p.yz;
  L.x *= uWide;
  p *= L;
  p.y += L.y * (0.50 * sin(p.x * 0.024 + t * 0.42) + 0.20 * sin(p.z * 0.05 - t * 0.55 + p.x * 0.02));
  p.z += 18.0 * sin(p.x * 0.028 - t * 0.35);
  p.x += 12.0 * sin(p.y * 0.045 + t * 0.28);
  // stragglers trail off the end in a wisp
  float w = smoothstep(0.90, 1.0, s.z);
  p.x -= w * (30.0 + 90.0 * s.y) * (0.6 + 0.4 * sin(t * 0.2));
  p.y += w * 14.0 * sin(s.y * 5.0 + t * 0.6);
  return C + p;
}

vec3 landing(vec4 s) {
  float a = s.y * TAU, r = sqrt(fract(s.x * 7.13 + s.z * 3.7));
  return ROOST + vec3(cos(a) * r * 88.0, 1.0, sin(a) * r * 40.0);
}

vec3 form(int k, vec4 s, ivec2 px, float t) {
  if (k == 0) {
    vec3 c = vec3(46.0 * sin(t * 0.10 + 0.5), 63.0 + 9.0 * sin(t * 0.16), -205.0 + 62.0 * sin(t * 0.13 + 0.8));
    vec3 h = sheet(s, c, vec3(98.0, 36.0, 58.0), t);
    float a = clamp((uArrive * 1.5 - s.w) / 0.5, 0.0, 1.0);
    if (a >= 1.0) return h;
    float n = floor(s.z * 5.0), an = -2.7 + n * 0.62;
    vec3 dir = vec3(cos(an), 0.0, sin(an));
    float u = pow(1.0 - a, 1.4);
    vec3 st = c + dir * u * 560.0 + vec3(-dir.z, 0.0, dir.x) * (sin(u * 7.0 + n * 2.0 + t * 0.3) * 26.0 + (s.x - 0.5) * 34.0);
    st.y = mix(c.y, 26.0 + n * 9.0, u) + (s.y - 0.5) * 16.0 + sin(u * 9.0 + n) * 9.0;
    return mix(st, h, smoothstep(0.45, 1.0, a));
  }
  if (k == 1) {
    vec3 c = vec3(18.0 * sin(t * 0.09), 74.0 + 7.0 * sin(t * 0.14), -150.0 + 26.0 * sin(t * 0.11));
    return sheet(s, c, vec3(132.0, 52.0, 76.0), t * 1.05);
  }
  if (k == 2) {
    vec3 v = texelFetch(tVol, px, 0).xyz;
    return uVolC + v + flow(v * 0.6, t * 0.8) * 0.55;
  }
  if (k == 3) {
    vec3 c = vec3(8.0 * sin(t * 0.12), 73.0 + 5.0 * sin(t * 0.17), -150.0);
    vec3 p = sheet(s, c, vec3(112.0, 58.0, 62.0), t * 1.15 + 20.0);
    return p;
  }
  if (k == 4) {
    vec4 sh = texelFetch(tShape, px, 0);
    float sp = abs(sh.x), sg = sh.x < 0.0 ? -1.0 : 1.0, ph = t * 0.95;
    float a1 = 0.20 + 0.26 * sin(ph), a2 = -0.02 + 0.40 * sin(ph - 0.95);
    float xi = min(sp, 0.45), xo = max(sp - 0.45, 0.0);
    vec3 p = vec3(sg * (xi * cos(a1) + xo * cos(a1 + a2)), xi * sin(a1) + xo * sin(a1 + a2) + sh.z - 0.07 * sin(ph), sh.y);
    p = uGiant * (p * 104.0);
    return uGiantC + p + flow(p + s.xyz * 20.0, t) * (0.8 + 5.0 * sh.w);
  }
  if (k == 5 || k == 6) {
    vec3 land = landing(s);
    float q = k == 6 ? 1.0 : clamp((uPour * 1.24 - fract(s.w * 0.7 + s.x * 5.3) * 0.86) / 0.38, 0.0, 1.0);
    if (q >= 1.0) {
      // a few still hop between perches after dark
      float hop = max(0.0, sin(t * 0.35 + s.x * 700.0) - 0.9965) * 3400.0;
      return land + vec3(sin(s.z * 90.0) * hop * 0.5, hop, 0.0);
    }
    // the flock hangs as a long low sheet and drains from one end of it
    vec3 cloud = sheet(s, vec3(-16.0 + 10.0 * sin(t * 0.1), 88.0 + 5.0 * sin(t * 0.17), -172.0), vec3(128.0, 30.0, 52.0), t + 40.0);
    float ang = s.y * TAU + t * (0.50 + 0.3 * s.z) + q * 7.0, h = smoothstep(0.10, 0.98, q);
    float rad = mix(30.0, 4.5 + 3.5 * s.z, smoothstep(0.0, 0.50, h)) * (1.0 + 0.30 * sin(h * 11.0 - t * 1.2)) * sqrt(s.x);
    vec3 axis = vec3(mix(58.0, 0.0, smoothstep(0.0, 0.85, h)) + 15.0 * sin(h * 5.0 + t * 0.4) * (1.0 - h), mix(84.0, 2.5, h), ROOST.z + 10.0 * cos(h * 4.0 + t * 0.35) * (1.0 - h));
    vec3 f = axis + vec3(cos(ang) * rad, (s.z - 0.5) * 14.0 * (1.0 - h), sin(ang) * rad);
    vec3 p = mix(cloud, f, smoothstep(0.0, 0.34, q));
    return mix(p, land, smoothstep(0.80, 1.0, q));
  }
  // dawn: the roost empties in expanding rings, a few minutes apart
  float raw = uRingT * 0.058 - floor(s.x * 6.0) / 6.0;
  if (raw < 0.0) return landing(s);
  float age = fract(raw), a = s.y * TAU + age * 0.35;
  float rad = 6.0 + age * 430.0 + (s.z - 0.5) * (3.0 + 26.0 * age) + 7.0 * age * sin(a * 9.0 + s.x * 20.0);
  float y = 2.0 + 34.0 * smoothstep(0.0, 0.35, age) + (s.w - 0.5) * 12.0 * smoothstep(0.0, 0.3, age) + 5.0 * age * sin(a * 5.0 + t * 0.4);
  return ROOST + vec3(cos(a) * rad, y, sin(a) * rad);
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 P = texelFetch(tPos, px, 0), V = texelFetch(tVel, px, 0), s = texelFetch(tSeed, px, 0);
  vec3 pos = P.xyz, vel = V.xyz;
  float t = uTime, m = smoothstep(s.z * 0.42, s.z * 0.42 + 0.58, uMix);
  vec3 tgt = m <= 0.0 ? form(uA, s, px, t) : (m >= 1.0 ? form(uB, s, px, t) : mix(form(uA, s, px, t), form(uB, s, px, t), m));

  float k = mix(1.5, 3.4, s.w);
  vec3 acc = (tgt - pos) * k - vel * 2.0 * sqrt(k) * 0.82;
  acc += flow(pos + s.xyz * 9.0, t * 1.4) * 2.6;

  // the falcon (or the cursor): a hole opens along the line of sight
  float alarm = V.w * exp(-uDt * 2.2);
  vec3 rel = pos - uCam;
  float al = dot(rel, uRay);
  vec3 perp = rel - uRay * al;
  float dd = length(perp) + 1e-3, R = uPtr.x * max(al, 0.0);
  float f = (1.0 - smoothstep(0.0, R + 1e-3, dd)) * uPtr.y * step(0.0, al);
  acc += perp / dd * f * f * 520.0;
  alarm = max(alarm, f * 0.9);
  if (uFalcon.w > 0.0) {
    vec3 q = pos - uFalcon.xyz;
    float d = length(q) + 1e-3, g = exp(-d * d / 640.0) * uFalcon.w;
    acc += q / d * g * 900.0;
    alarm = max(alarm, g);
  }
  // waves of alarm run outward from each strike
  for (int i = 0; i < 4; i++) {
    float age = t - uShock[i].w;
    if (age < 0.0 || age > 5.0) continue;
    vec3 q = pos - uShock[i].xyz;
    float d = length(q) + 1e-3, w = exp(-pow((d - age * 62.0) / 11.0, 2.0)) * uShockAmp[i] * exp(-age * 0.45);
    alarm = max(alarm, w);
    acc += q / d * w * 95.0;
  }

  vel += acc * uDt;
  float sp = length(vel), mx = 135.0;
  if (sp > mx) vel *= mx / sp;
  pos += vel * uDt;
  pos.y = max(pos.y, 0.6);
  if (uB == 7) {
    // once the rings are running, ride them exactly so they can loop unseen
    float r = smoothstep(0.985, 1.0, uMix);
    vec3 np = mix(pos, tgt, r);
    if (r >= 1.0) { vec3 o = P.xyz; vec3 dv = (np - o) / max(uDt, 1e-3); if (length(dv) < 90.0) vel = dv; }
    pos = np;
  }
  float beat = P.w + uDt * (15.0 + 7.0 * s.y + alarm * 14.0);
  oPos = vec4(pos, mod(beat, TAU * 64.0));
  oVel = vec4(vel, alarm);
}
`;

const quadVert = /* glsl */ `
precision highp float;
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/* --------------------------------------------------------------- render */

const birdVert = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position, normal;
in vec4 aInfo;
uniform mat4 projectionMatrix, viewMatrix;
uniform sampler2D tPos, tVel;
uniform int uWidth, uOffset;
uniform float uSize, uScale, uPx, uMinPx, uTime, uFlap, uRadial;
uniform vec3 uCam, uWind;
uniform vec2 uBank;
out vec3 vW, vN;
out vec4 vInfo;
out float vA, vDist;
flat out float vSeed;
const vec3 ROOST = vec3(0.0, 0.0, ${ROOST.z.toFixed(1)});
void main() {
  int id = gl_InstanceID + uOffset;
  ivec2 px = ivec2(id % uWidth, id / uWidth);
  vec4 P = texelFetch(tPos, px, 0), V = texelFetch(tVel, px, 0);
  float seed = fract(float(id) * 0.61803398875);
  vSeed = seed;
  float dist = length(P.xyz - uCam);
  float grow = 1.0 + V.w * 0.45;
  float size = uSize * uScale * grow * (0.88 + 0.24 * seed);
  float span = size * 2.0 * uPx / dist;
  float up = max(1.0, uMinPx / span);
  size *= up;
  vA = 1.0 / (up * up);
  vA *= smoothstep(1.6, 4.0, P.y) * (1.0 - smoothstep(330.0, 460.0, length(P.xz - ROOST.xz)));
  // vanish just before crossing the lens
  float near = smoothstep(2.2, 4.0, dist);
  size *= near * step(0.004, vA);

  vec3 h = V.xyz + uWind + vec3(normalize(P.xz - ROOST.xz + 1e-3) * uRadial, 0.0).xzy;
  h.y *= 0.55;
  h += 1e-4;
  vec3 f = normalize(h), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r);
  // neighbours bank together, so the sheet shimmers as it turns
  float roll = 0.75 * sin(dot(P.xyz, vec3(0.031, 0.043, 0.027)) + uTime * 0.9) + 0.35 * sin(seed * 40.0 + uTime * 1.7) + V.w * 1.25 * (seed > 0.5 ? 1.0 : -0.6);
  roll = mix(roll, uBank.x, uBank.y);
  float cr = cos(roll), sr = sin(roll);
  vec3 r2 = r * cr + u * sr, u2 = u * cr - r * sr;

  vec3 p = position, n = normal;
  float ph = P.w + seed * 50.0;
  float glide = smoothstep(-0.55, 0.15, sin(uTime * 1.3 + seed * 90.0) + V.w * 2.0);
  float A = mix(0.10, 0.78, glide) * uFlap;
  float s = abs(aInfo.y);
  if (aInfo.x > 0.5 && aInfo.x < 1.5) {
    float sg = sign(aInfo.y);
    float a1 = 0.14 + A * sin(ph), a2 = A * 0.95 * sin(ph - 1.05) - 0.10;
    float fold = max(0.0, cos(ph)) * A;
    float xi = min(s, 0.42), xo = max(s - 0.42, 0.0) * (1.0 - 0.30 * fold);
    float b = a1 + a2;
    p.x = sg * (xi * cos(a1) + xo * cos(b));
    p.y += xi * sin(a1) + xo * sin(b);
    p.z -= xo * fold * 0.45;
    float an = s < 0.42 ? a1 : b;
    n = vec3(-sg * sin(an), cos(an), 0.0);
  }
  p.y -= 0.075 * A * sin(ph);
  vec3 w = P.xyz + (r2 * p.x + u2 * p.y + f * p.z) * size;
  vN = r2 * n.x + u2 * n.y + f * n.z;
  vW = w; vInfo = aInfo; vDist = dist;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const massFrag = /* glsl */ `
precision highp float;
in vec3 vW, vN;
in vec4 vInfo;
in float vA, vDist;
out vec4 o;
uniform vec3 uCam, uBird;
uniform float uAlpha, uAir;
${skyChunk}
void main() {
  vec3 d = (vW - uCam) / vDist;
  vec3 hz = skyGradient(normalize(vec3(d.x, max(d.y, 0.02), d.z)));
  float s = pow(max(dot(d, uSunDir), 0.0), 40.0) * uSunAmt;
  vec3 c = mix(uBird, hz, clamp(1.0 - exp(-vDist * uAir), 0.0, 0.85));
  c += uSunCol * s * 0.10;
  o = vec4(c, vA * uAlpha);
}
`;

const heroFrag = /* glsl */ `
precision highp float;
in vec3 vW, vN;
in vec4 vInfo;
in float vA, vDist;
flat in float vSeed;
out vec4 o;
uniform vec3 uCam, uBird;
uniform float uAlpha, uAir, uRaptor;
${skyChunk}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec3 d = (vW - uCam) / vDist;
  vec3 hz = skyGradient(normalize(vec3(d.x, max(d.y, 0.02), d.z)));
  vec3 N = normalize(vN);
  if (dot(N, d) > 0.0) N = -N;
  float ndv = clamp(-dot(N, d), 0.0, 1.0);
  float part = vInfo.x, near = 1.0 - smoothstep(26.0, 80.0, vDist);
  vec3 sky = mix(uLow, uHigh, N.y * 0.5 + 0.5);
  float back = pow(max(dot(d, uSunDir), 0.0), 5.0) * uSunAmt;
  float dif = max(dot(N, uSunDir), 0.0) * uSunAmt;
  float rim = pow(1.0 - ndv, 3.0);

  // oil-slick gloss: green into violet with the viewing angle
  vec3 film = 0.5 + 0.5 * cos(6.2831 * (vec3(0.02, 0.36, 0.62) + (1.0 - ndv) * 0.85 + vInfo.w * 0.45 + vSeed * 0.12));
  vec3 c = uBird * 0.75;
  if (part < 0.5) {
    c += film * (0.07 + 0.34 * rim) * (0.35 + sky) * (1.0 - uRaptor);
    vec2 g = vec2(vInfo.z * 17.0, vInfo.w * 25.0 + step(0.5, fract(vInfo.z * 8.5)) * 0.5);
    vec2 id = floor(g), q = fract(g) - 0.5;
    float sp = smoothstep(0.20, 0.10, length(q * vec2(1.0, 0.75)) + 0.10 * h21(id));
    c = mix(c, vec3(0.80, 0.70, 0.56) * (0.30 + 0.70 * sky), sp * 0.62 * (1.0 - smoothstep(9.0, 24.0, vDist)) * smoothstep(0.46, 0.36, vInfo.w) * (1.0 - uRaptor));
    c = mix(c, mix(vec3(0.42, 0.36, 0.42), mix(uSunCol, vec3(1.0, 0.94, 0.84), 0.55), smoothstep(-0.7, 0.5, dot(N, normalize(vec3(0.0, 0.5, 1.0))))), uRaptor);
    c += uSunCol * dif * 0.30 + (hz * 0.6 + uSunCol * back * 0.5) * rim;
  } else if (part < 1.5) {
    // flight feathers, lit through from behind
    float s = abs(vInfo.y), feather = fract(s * 13.0 - vInfo.z * 2.2 * smoothstep(0.3, 1.0, s));
    float shaft = smoothstep(0.10, 0.0, abs(feather - 0.5)) * smoothstep(0.25, 0.5, vInfo.z);
    float gap = smoothstep(0.06, 0.0, min(feather, 1.0 - feather)) * smoothstep(0.35, 0.9, vInfo.z);
    if (near > 0.2 && vInfo.z > 0.80 + 0.17 * cos((feather - 0.5) * 3.0) * step(0.02, s)) discard;
    float thin = smoothstep(0.10, 0.75, vInfo.z);
    vec3 glow = mix(uSunCol, uLow, 0.45) * vec3(1.0, 0.66, 0.44);
    c += film * (0.035 + 0.16 * rim) * (1.0 - thin) * (0.3 + sky) * (1.0 - uRaptor);
    c += glow * thin * (0.10 + 0.95 * back) * (1.0 - 0.55 * shaft) * (0.65 + 0.35 * near);
    c += uSunCol * gap * back * 0.5 * near;
    c += uSunCol * dif * 0.16 + hz * rim * 0.18;
    if (uRaptor > 0.5) {
      float bar = 0.86 + 0.14 * step(0.5, fract(vInfo.z * 4.0 + s * 2.0));
      c = mix(uSunCol, vec3(1.0, 0.94, 0.84), 0.55) * bar * mix(0.98, 0.55, smoothstep(0.80, 1.0, s)) * mix(0.82, 1.0, thin);
    }
  } else if (part < 2.5) {
    c += mix(uSunCol, uLow, 0.5) * vec3(1.0, 0.66, 0.44) * smoothstep(0.1, 0.9, vInfo.z) * (0.08 + 0.7 * back);
    c += hz * rim * 0.15;
    c = mix(c, mix(uSunCol, vec3(1.0, 0.94, 0.84), 0.5) * (0.92 - 0.35 * smoothstep(0.75, 0.9, vInfo.z)), uRaptor);
  } else {
    c = mix(vec3(0.16, 0.13, 0.12), vec3(0.85, 0.62, 0.22) * (0.5 + 0.5 * sky), 0.25 + uRaptor * 0.4) + uSunCol * rim * 0.2 * (1.0 - uRaptor);
  }
  c = mix(c, hz, clamp(1.0 - exp(-vDist * uAir), 0.0, 0.85));
  o = vec4(c, min(1.0, vA * mix(uAlpha, 1.0, near)));
}
`;

/* -------------------------------------------------------------- network */

const linkVert = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
in vec3 aLink;   // bird a, bird b, generation
uniform mat4 projectionMatrix, viewMatrix;
uniform sampler2D tPos;
uniform int uWidth;
uniform vec2 uRes;
uniform float uGen;
out vec2 vUv;
out float vK;
vec3 at(float i) { int id = int(i + 0.5); return texelFetch(tPos, ivec2(id % uWidth, id / uWidth), 0).xyz; }
void main() {
  vec4 a = projectionMatrix * viewMatrix * vec4(at(aLink.x), 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(at(aLink.y), 1.0);
  float grow = clamp(uGen - aLink.z, 0.0, 1.0);
  vUv = vec2(position.x, position.y);
  vK = grow * (aLink.z < 0.5 ? 1.0 : 0.5 * exp(-(aLink.z - 1.0) * 0.42));
  if (grow <= 0.0 || a.w < 1.0 || b.w < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  b = mix(a, b, grow);
  vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes, d = sb - sa;
  d = length(d) > 1e-3 ? normalize(d) : vec2(1.0, 0.0);
  vec4 p = mix(a, b, position.x);
  float w = aLink.z < 0.5 ? 2.3 : 1.35;
  p.xy += vec2(-d.y, d.x) * position.y * w * 2.0 / uRes * p.w;
  gl_Position = p;
}
`;
const linkFrag = /* glsl */ `
precision highp float;
in vec2 vUv;
in float vK;
out vec4 o;
uniform vec3 uLinkCol;
uniform float uLinkA, uTime;
void main() {
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vUv.y));
  float pulse = 0.55 + 0.75 * exp(-pow((fract(vUv.x * 0.5 - uTime * 0.45) - 0.25) * 9.0, 2.0));
  o = vec4(uLinkCol * pulse, edge * vK * uLinkA);
}
`;

/* ------------------------------------------------------------- assembly */

export class Flock {
  constructor(renderer, shared, side) {
    this.renderer = renderer;
    this.width = side[0];
    this.height = side[1];
    this.count = side[0] * side[1];
    const seeds = this.makeSeeds();
    const mk = () => new THREE.WebGLRenderTarget(this.width, this.height, {
      count: 2, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, generateMipmaps: false,
    });
    this.rt = [mk(), mk()];
    this.flip = 0;
    this.shocks = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, -100));
    this.shockAmp = [0, 0, 0, 0];
    this.nextShock = 0;
    this.sim = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: quadVert, fragmentShader: simFrag, depthTest: false, depthWrite: false,
      uniforms: {
        tPos: { value: null }, tVel: { value: null }, tSeed: { value: seeds.seed }, tShape: { value: this.makeGiant() }, tVol: { value: seeds.vol },
        uTime: shared.sky.uTime, uWide: { value: 1 }, uDt: { value: 0.016 }, uArrive: { value: 0 }, uPour: { value: 0 }, uRingT: { value: 0 }, uMix: { value: 0 },
        uA: { value: 0 }, uB: { value: 1 }, uCam: { value: new THREE.Vector3() }, uRay: { value: new THREE.Vector3(0, 0, -1) }, uVolC: { value: new THREE.Vector3() },
        uGiantC: { value: new THREE.Vector3(0, 74, -196) }, uGiant: { value: new THREE.Matrix3() }, uPtr: { value: new THREE.Vector2(0.1, 0) },
        uFalcon: { value: new THREE.Vector4(0, -999, 0, 0) }, uShock: { value: this.shocks }, uShockAmp: { value: this.shockAmp },
      },
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri, this.sim);
    this.quad.frustumCulled = false;
    this.simScene = new THREE.Scene().add(this.quad);
    this.simCam = new THREE.Camera();
    this.seedInitial(seeds.start);

    const u = (this.uniforms = {
      ...shared.sky, tPos: { value: null }, tVel: { value: null }, uWidth: { value: this.width }, uSize: { value: 0.55 }, uPx: { value: 1000 }, uMinPx: { value: 1.6 },
      uFlap: { value: 1 }, uRadial: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() }, uBird: { value: new THREE.Color() },
      uAlpha: { value: 0.85 }, uAir: { value: 0.0012 }, uRaptor: { value: 0 },
    });
    this.heroScale = { value: 1 };
    const mat = (frag, offset) => new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: birdVert, fragmentShader: frag, side: THREE.DoubleSide, transparent: true,
      uniforms: { ...u, uOffset: { value: offset }, uScale: offset ? { value: 1 } : this.heroScale, uBank: { value: new THREE.Vector2() } },
    });
    const mg = simpleBird();
    mg.instanceCount = this.count - HEROES;
    this.mass = new THREE.Mesh(mg, mat(massFrag, HEROES));
    this.mass.material.depthWrite = false;
    const hg = detailedBird();
    hg.instanceCount = HEROES;
    this.heroes = new THREE.Mesh(hg, mat(heroFrag, 0));
    this.mass.renderOrder = 5;
    this.heroes.renderOrder = 6;

    const lg = new THREE.InstancedBufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    lg.setIndex([0, 1, 2, 0, 2, 3]);
    lg.setAttribute('aLink', new THREE.InstancedBufferAttribute(seeds.links, 3));
    lg.instanceCount = seeds.links.length / 3;
    this.links = new THREE.Mesh(lg, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: linkVert, fragmentShader: linkFrag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { tPos: u.tPos, uWidth: u.uWidth, uRes: { value: new THREE.Vector2() }, uGen: { value: 0 }, uLinkCol: { value: new THREE.Color(1, 0.86, 0.6) }, uLinkA: { value: 0 }, uTime: shared.sky.uTime },
    }));
    this.links.renderOrder = 7;
    this.links.visible = false;

    // the falcon reads its position from a one-texel "flock" of its own
    this.falconPos = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    this.falconVel = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    const fg = detailedBird('falcon');
    fg.instanceCount = 1;
    this.falcon = new THREE.Mesh(fg, new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: birdVert, fragmentShader: heroFrag, side: THREE.DoubleSide, transparent: true,
      uniforms: { ...u, tPos: { value: this.falconPos }, tVel: { value: this.falconVel }, uWidth: { value: 1 }, uOffset: { value: 0 }, uSize: { value: 5.2 }, uScale: { value: 1 }, uBank: { value: new THREE.Vector2(0, 1) }, uRaptor: { value: 1 }, uWind: { value: new THREE.Vector3() }, uRadial: { value: 0 }, uAlpha: { value: 1 }, uFlap: { value: 0.55 } },
    }));
    this.falcon.renderOrder = 8;
    this.falcon.visible = false;

    this.group = new THREE.Group();
    this.group.add(this.mass, this.heroes, this.links, this.falcon);
    this.group.children.forEach((m) => (m.frustumCulled = false));
  }

  tex(data) {
    const t = new THREE.DataTexture(data, this.width, this.height, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  makeSeeds() {
    const n = this.count, seed = new Float32Array(n * 4), vol = new Float32Array(n * 4), start = new Float32Array(n * 4);
    const R = Math.random;
    for (let i = 0; i < n * 4; i++) seed[i] = R();
    // loose volume the camera flies inside: clear air close by, streams beyond
    for (let i = 0; i < n; i++) {
      let x, y, z, keep;
      do {
        x = (R() * 2 - 1) * 330; y = (R() * 2 - 1) * 84; z = (R() * 2 - 1) * 330;
        const d = Math.hypot(x, y * 1.4, z);
        const stream = 0.5 + 0.5 * Math.sin(x * 0.021 + y * 0.05 + 1.3 * Math.sin(z * 0.013)) * Math.cos(z * 0.019 - y * 0.035);
        keep = d > 78 && R() < Math.min(1, (d - 78) / 90) * (0.06 + 0.94 * stream * stream);
      } while (!keep);
      vol.set([x, y, z, 0], i * 4);
    }
    // the near cluster, hand-spaced, so neighbours can be worked out here
    const H = [8.6, -1.5, -17];
    const pts = [[0, 0, 0], [-5.2, 1.9, 0.6], [-3.8, -3.0, -2.2], [0.2, 5.0, -1.2], [4.9, 2.2, -2.4], [3.7, -3.1, 0.4], [-2.4, 2.4, -5.6], [1.3, -2.2, -6.0]].map((o) => o.map((v, j) => v + H[j]));
    let guard = 0;
    while (pts.length < LINKED && guard++ < 4e5) {
      const p = [(R() * 2 - 1) * 74, (R() * 2 - 1) * 34, 6 - R() * 116];
      if (Math.hypot(p[0], p[1], p[2]) < 9) continue;
      const dh = Math.hypot(p[0] - H[0], p[1] - H[1], p[2] - H[2]), md = 4.4 + dh * 0.03;
      if (dh < 9) continue;
      if (pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < md)) continue;
      pts.push(p);
    }
    pts.forEach((p, i) => vol.set([...p, 0], i * 4));
    // seven nearest neighbours, then how many hops each link is from bird 0
    const near = pts.map((p, i) => pts.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), j]).filter((e) => e[1] !== i).sort((a, b) => a[0] - b[0]).slice(0, 7).map((e) => e[1]));
    const hop = new Array(pts.length).fill(-1);
    hop[0] = 0;
    const queue = [0], links = [], seen = new Set();
    while (queue.length) {
      const a = queue.shift();
      for (const b of near[a]) {
        const key = a < b ? a * 1e5 + b : b * 1e5 + a;
        if (!seen.has(key)) { seen.add(key); links.push(a, b, hop[a]); }
        if (hop[b] < 0) { hop[b] = hop[a] + 1; queue.push(b); }
      }
    }
    for (let i = 0; i < n; i++) {
      const s = seed.subarray(i * 4, i * 4 + 4), k = Math.floor(s[2] * 5), an = -2.7 + k * 0.62;
      start.set([Math.cos(an) * 640 + (s[0] - 0.5) * 80, 30 + k * 9 + s[1] * 20, -205 + Math.sin(an) * 640, s[3] * 100], i * 4);
    }
    return { seed: this.tex(seed), vol: this.tex(vol), start: this.tex(start), links: new Float32Array(links) };
  }

  // Sample a starling's outline, seen from above, into flock-sized points.
  makeGiant() {
    const half = [[0, 1.02], [0.020, 0.90], [0.050, 0.81], [0.098, 0.76], [0.122, 0.68], [0.112, 0.60], [0.115, 0.54], [0.17, 0.50], [0.34, 0.60], [0.52, 0.60], [0.74, 0.45], [0.96, 0.20], [1.13, -0.12],
      [0.99, 0.03], [1.02, -0.20], [0.88, 0.04], [0.89, -0.21], [0.77, 0.06], [0.755, -0.16], [0.66, 0.09], [0.62, -0.06], [0.54, 0.12], [0.44, 0.06], [0.31, 0.15], [0.17, 0.12],
      [0.105, -0.04], [0.065, -0.18], [0.215, -0.52], [0.11, -0.49], [0, -0.45]];
    const S = 512, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.beginPath();
    const X = (x) => (x / 1.15) * S / 2 + S / 2, Y = (y) => S / 2 - ((y - 0.20) / 1.15) * S / 2;
    half.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    [...half].reverse().forEach(([x, y]) => g.lineTo(X(-x), Y(y)));
    g.fill();
    const px = g.getImageData(0, 0, S, S).data, out = new Float32Array(this.count * 4), R = Math.random;
    for (let i = 0; i < this.count; i++) {
      let x, y, body;
      for (;;) {
        const a = R(), b = R();
        if (px[(Math.floor(b * S) * S + Math.floor(a * S)) * 4 + 3] < 128) continue;
        x = (a * 2 - 1) * 1.15; y = -(b * 2 - 1) * 1.15 + 0.20;
        body = Math.max(0, 1 - Math.abs(x) / 0.11);
        if (R() < 0.5 + body * 0.5) break;
      }
      const stray = R() < 0.035 ? R() : 0;
      out.set([x + (R() - 0.5) * stray * 0.3, y - stray * 0.22, (R() - 0.5) * (0.03 + 0.12 * Math.sqrt(body) * (y > 0.8 || y < -0.15 ? 0.25 : 1)), stray], i * 4);
    }
    return this.tex(out);
  }

  seedInitial(start) {
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: quadVert, depthTest: false, depthWrite: false, uniforms: { t: { value: start } },
      fragmentShader: `precision highp float; layout(location=0) out vec4 a; layout(location=1) out vec4 b; uniform sampler2D t; void main(){ a = texelFetch(t, ivec2(gl_FragCoord.xy), 0); b = vec4(0.0); }`,
    });
    this.quad.material = m;
    for (const rt of this.rt) { this.renderer.setRenderTarget(rt); this.renderer.render(this.simScene, this.simCam); }
    this.renderer.setRenderTarget(null);
    this.quad.material = this.sim;
    m.dispose();
  }

  shock(x, y, z, t, amp = 1) {
    this.shocks[this.nextShock].set(x, y, z, t);
    this.shockAmp[this.nextShock] = amp;
    this.nextShock = (this.nextShock + 1) % 4;
  }

  setFalcon(p, v, beat, alarm) {
    this.falconPos.image.data.set([p.x, p.y, p.z, beat]);
    this.falconVel.image.data.set([v.x, v.y, v.z, alarm]);
    this.falconPos.needsUpdate = this.falconVel.needsUpdate = true;
  }

  step(dt) {
    const from = this.rt[this.flip], to = this.rt[1 - this.flip], u = this.sim.uniforms;
    u.tPos.value = from.textures[0];
    u.tVel.value = from.textures[1];
    u.uDt.value = dt;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.simScene, this.simCam);
    this.renderer.setRenderTarget(null);
    this.flip = 1 - this.flip;
    this.uniforms.tPos.value = to.textures[0];
    this.uniforms.tVel.value = to.textures[1];
  }
}

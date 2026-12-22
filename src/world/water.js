import * as THREE from 'three';
import { skyChunk } from './sky.js';

const vert = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec3 uCam;
out vec3 vW;
void main() {
  vW = vec3(position.x + uCam.x, 0.0, position.z + uCam.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}
`;

const frag = /* glsl */ `
precision highp float;
in vec3 vW;
out vec4 o;
uniform sampler2D tReflect, tGrad;
uniform vec2 uRes, uTravel;
uniform vec3 uCam, uDeep;
uniform float uMist;
uniform vec4 uRings[6];
${skyChunk}

void main() {
  vec3 v = uCam - vW;
  float dist = length(v);
  v /= dist;
  vec2 p = vW.xz + uTravel;
  float t = uTime;
  // open water ruffles in patches; the rest lies flat as glass
  float calm = smoothstep(0.36, 0.64, texture(tNoise, p * 0.0021 + t * 0.0004).g);
  vec2 n = texture(tGrad, p * 0.0065 + t * vec2(0.0022, 0.0015)).xy * 0.55;
  n += texture(tGrad, p * 0.021 + t * vec2(-0.0050, 0.0062)).xy * 0.40;
  n += texture(tGrad, p * 0.050 + t * vec2(0.013, 0.010)).zw * mix(0.10, 0.55, calm);
  n *= mix(0.45, 1.0, calm);
  for (int i = 0; i < 6; i++) {
    float age = t - uRings[i].z;
    if (age < 0.0 || age > 6.0) continue;
    vec2 q = vW.xz - uRings[i].xy;
    float r = length(q) + 1e-3, front = age * 5.5;
    float env = exp(-pow((r - front) * 0.34, 2.0)) * exp(-age * 0.75) * uRings[i].w;
    n += q / r * cos((r - front) * 2.1) * env * 1.6;
  }
  vec2 suv = gl_FragCoord.xy / uRes;
  float k = clamp(46.0 / dist, 0.05, 1.0);
  vec2 off = vec2(n.x * 0.022, n.y * 0.050) * k;
  vec3 r = texture(tReflect, clamp(suv + off, 0.001, 0.999)).rgb;
  r = mix(r, texture(tReflect, clamp(suv + off * vec2(1.4, 2.1), 0.001, 0.999)).rgb, 0.4);

  float cosT = clamp(dot(v, normalize(vec3(-n.x * 0.12, 1.0, -n.y * 0.12))), 0.0, 1.0);
  float f = 0.12 + 0.88 * pow(1.0 - cosT, 3.4);
  vec3 c = mix(uDeep, r * 0.97, f);
  // sky light scattered by the ruffled patches
  c += (skyGradient(normalize(vec3(-v.x, 0.25, -v.z))) - c) * calm * 0.05;

  vec3 hz = skyGradient(normalize(vec3(-v.x, 0.004, -v.z)));
  float drift = texture(tNoise, p * vec2(0.0017, 0.0040) + t * vec2(0.0011, 0.0)).r;
  float mist = 1.0 - exp(-dist * uMist * (0.35 + 1.3 * smoothstep(0.3, 0.8, drift)));
  mist = max(mist, smoothstep(1400.0, 4200.0, dist));
  c = mix(c, hz, mist);
  o = vec4(c, 1.0);
}
`;

export function makeWater(shared, reflectTexture) {
  const geo = new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -100, 0));
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide,
    uniforms: {
      ...shared.sky, tGrad: shared.tGrad, uCam: { value: new THREE.Vector3() }, uDeep: { value: new THREE.Color() },
      tReflect: { value: reflectTexture }, uRes: { value: new THREE.Vector2() }, uTravel: { value: new THREE.Vector2() },
      uMist: { value: 0.0006 }, uRings: { value: rings },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  let next = 0;
  mesh.ripple = (x, z, t, amp = 1) => { rings[next].set(x, z, t, amp); next = (next + 1) % 6; };
  return mesh;
}

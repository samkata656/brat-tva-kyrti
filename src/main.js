import '@fontsource-variable/imbue/standard.css';
import '@fontsource-variable/ysabeau/wght.css';
import './style.css';
import * as THREE from 'three';
import { makeNoise } from './world/noise.js';
import { makeSky } from './world/sky.js';
import { makeWater } from './world/water.js';
import { makeReeds } from './world/reeds.js';
import { Flock } from './world/flock.js';
import { Title } from './world/title.js';
import { Post } from './world/post.js';
import { KEYS, sample } from './timeline.js';
import { Sound } from './audio.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(hover: none)').matches;
const query = new URLSearchParams(location.search);

/* ---- words ------------------------------------------------------------ */

const chapters = $$('.ch').map((el) => {
  const h = $('h2', el);
  let letters = [];
  if (h) {
    const text = h.textContent;
    h.setAttribute('aria-label', text);
    h.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="c">${c}</span>`).join('')}</span>`).join(' ');
    letters = $$('.c', h).map((c, i, all) => ({ c, u: i / all.length, a: Math.random(), b: Math.random(), d: Math.random() }));
  }
  return { el, copy: $('.copy', el), letters, dark: el.dataset.tone === 'dark', shown: -1 };
});

function showWords(ch, inn, out) {
  const key = inn * 1000 + out;
  if (Math.abs(key - ch.shown) < 0.01) return;
  ch.shown = key;
  const on = inn > 0.001 && out < 0.999;
  ch.copy.classList.toggle('on', on);
  if (!on) return;
  ch.copy.style.setProperty('--a', (ss(0.25, 1, inn) * (1 - ss(0, 0.6, out))).toFixed(3));
  for (const l of ch.letters) {
    // letters settle like landing birds, and scatter like startled ones
    const i = calm ? inn : ss(0, 1, inn * 1.7 - l.u * 0.45 - l.a * 0.25), o = calm ? out : ss(0, 1, out * 1.7 - l.u * 0.4 - l.b * 0.3);
    const far = 1 - i;
    const x = calm ? 0 : -far * (30 + 90 * l.a) + o * (60 + 260 * l.a), y = calm ? 0 : -far * (20 + 90 * l.b) - o * (50 + 230 * l.b), r = calm ? 0 : far * (l.d - 0.5) * 60 - o * (l.d - 0.2) * 95;
    l.c.style.opacity = (i * (1 - o)).toFixed(3);
    l.c.style.transform = i > 0.999 && o < 0.001 ? 'none' : `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${(1 - o * 0.5).toFixed(3)})`;
  }
}

/* ---- clock ------------------------------------------------------------ */

const sunPath = $('.arc'), sunDot = $('#sun'), clock = $('#clock'), state = $('#state'), dusk = $('#dusk');
const sunLen = sunPath.getTotalLength ? sunPath.getTotalLength() : 0;
const SUNSET = 16 * 60 + 4, stops = [0, 0.15, 0.36, 0.41, 0.47, 0.56, 0.72, 0.96];
let lastMin = -1;
function setClock(p, minutes) {
  const i = Math.min(6, Math.floor(p)), at = sunPath.getPointAtLength(sunLen * (stops[i] + (stops[i + 1] - stops[i]) * (p - i)));
  sunDot.setAttribute('cx', at.x.toFixed(1)); sunDot.setAttribute('cy', at.y.toFixed(1));
  const m = Math.round(minutes);
  if (m === lastMin) return;
  lastMin = m;
  const d = m % 1440, left = SUNSET - m;
  clock.textContent = `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`;
  dusk.classList.toggle('down', left <= 0 && m < 1920);
  state.textContent = left > 0 ? `Sunset in ${left} min` : left === 0 ? 'Sunset' : m < 16 * 60 + 40 ? `Sun down ${-left} min ago` : m < 1890 ? 'Night' : 'First light';
}

/* ---- scroll ----------------------------------------------------------- */

let tops = [], heights = [];
const measure = () => { tops = chapters.map((c) => c.el.offsetTop); heights = chapters.map((c) => c.el.offsetHeight); };
function rawProgress() {
  const y = Math.max(0, scrollY);
  let i = tops.length - 1;
  while (i > 0 && y < tops[i]) i--;
  return i + clamp((y - tops[i]) / heights[i], 0, 0.9999);
}
// the camera rests while there is something to read, then travels
const chapterPos = (raw) => { const i = Math.floor(raw), l = raw - i; return i >= 7 ? 7 : i + (i === 0 ? ss(0.08, 1, l) : ss(0.44, 1, l)); };

$('#again').addEventListener('click', () => scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }));

/* ---- world ------------------------------------------------------------ */

function start() {
  const canvas = $('#sky');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch { return fallback(); }
  if (!renderer.getContext().getExtension('EXT_color_buffer_float')) return fallback();
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // colours are authored in display space

  const size = { 32: [256, 128], 65: [256, 256], 131: [512, 256], 262: [512, 512] }[query.get('birds')] || (coarse ? [256, 256] : [512, 256]);
  const color = () => ({ value: new THREE.Color() });
  const { tNoise, tGrad } = makeNoise();
  const shared = {
    tGrad: { value: tGrad }, uLand: color(),
    sky: {
      uZenith: color(), uHigh: color(), uLow: color(), uHorizon: color(), uSunCol: color(), uCloudLit: color(), uCloudDark: color(),
      uSunDir: { value: new THREE.Vector3(0, 0.1, -1) }, uSunAmt: { value: 1 }, uStars: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 1 }, tNoise: { value: tNoise },
    },
  };
  const S = shared.sky;
  const post = new Post(renderer, 4);
  const flock = new Flock(renderer, shared, size);
  $$('.n').forEach((n) => (n.textContent = flock.count.toLocaleString('en-GB')));
  const sky = makeSky(shared), water = makeWater(shared, post.reflect.texture), reeds = makeReeds(shared, coarse ? 0.6 : 1), title = new Title(shared);
  const scene = new THREE.Scene();
  scene.add(sky, water, reeds, title.mesh, flock.group);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.5, 9000), mirror = new THREE.PerspectiveCamera();
  mirror.matrixAutoUpdate = mirror.matrixWorldAutoUpdate = false;
  const flipY = new THREE.Matrix4().makeScale(1, -1, 1);

  // one vast bird, turned three-quarters to the viewer
  const giantFwd = new THREE.Vector3(0.90, 0.24, 0.22).normalize();
  const gr = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), giantFwd).normalize().applyAxisAngle(giantFwd, 0.95), gu = new THREE.Vector3().crossVectors(giantFwd, gr);

  let W = 0, H = 0, quality = 0, tall = false;
  const caps = coarse ? [1.5, 1.2, 1, 0.8] : [1.75, 1.4, 1.1, 0.85];
  function resize() {
    W = innerWidth; H = canvas.clientHeight || innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, caps[quality]);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(W * dpr), Math.round(H * dpr), false);
    post.size(Math.round(W * dpr), Math.round(H * dpr), quality > 1 ? 0.4 : 0.5);
    tall = W / H < 0.85;
    cam.aspect = W / H;
    // on a phone the flock draws itself in so its shapes still fit the frame
    const fit = tall ? 0.66 : 1;
    flock.sim.uniforms.uWide.value = tall ? 0.62 : 1;
    flock.sim.uniforms.uGiant.value.set(gr.x, gu.x, giantFwd.x, gr.y, gu.y, giantFwd.y, gr.z, gu.z, giantFwd.z).multiplyScalar(fit);
    title.layout({ x: KEYS[0].cam[0], z: KEYS[0].cam[2] }, fovFor(KEYS[0].fov), W / H);
    measure();
  }
  // narrow screens see a taller slice of the same scene
  const fovFor = (f) => (tall ? f * 1.28 : W / H < 1.25 ? f * 1.12 : f);
  resize();
  let rw = innerWidth;
  addEventListener('resize', () => { if (coarse && innerWidth === rw) { measure(); return; } rw = innerWidth; resize(); });

  /* pointer, falcon */
  const ptr = new THREE.Vector2(0, 0.2), ptrS = new THREE.Vector2(0, 0.2), ray = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let moved = -99, inside = false, kick = 0;
  const aim = (e) => { ptr.set((e.clientX / W) * 2 - 1, 1 - (e.clientY / H) * 2); moved = T; inside = true; };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') aim(e); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => (inside = false));
  addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    aim(e);
    tmp.set(ptr.x, ptr.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const p = chapterPos(sRaw), near = Math.abs(p - 2) < 0.5;
    if (near) tmp.multiplyScalar(26).add(cam.position);
    else tmp.multiplyScalar((-155 - cam.position.z) / Math.min(tmp.z, -0.15)).add(cam.position);
    if (Math.abs(p - 3) < 0.5) fv.add(tmp2.copy(tmp).sub(falcon).setZ(-60).multiplyScalar(1.6));
    flock.shock(tmp.x, tmp.y, tmp.z, T, near ? 0.8 : 1.5);
    kick = calm ? 0 : 1;
    sound.strike(1);
  });
  const FZ = -72;      // the falcon flies on the viewer's side of the flock
  const behind = () => { tmp2.copy(falcon).sub(cam.position); return tmp2.multiplyScalar((-150 - cam.position.z) / Math.min(tmp2.z, -1)).add(cam.position).toArray(); };
  const falcon = new THREE.Vector3(120, 90, FZ), fv = new THREE.Vector3(), rip = new THREE.Vector2(1e4, 0);
  let lastStrike = 0, lastAmbient = 0, fBeat = 0, wings = 0, side = 1;

  const sound = new Sound(), sb = $('#sound');
  sb.addEventListener('click', () => { const on = sound.toggle(); sb.setAttribute('aria-pressed', on); sb.textContent = on ? 'Turn sound off' : 'Turn sound on'; });

  /* loop */
  let T = 0, prev = 0, sRaw = rawProgress(), ringT = 0, travel = new THREE.Vector2(), born = -1, slow = 0, frames = 0, busy = 0;
  const midway = sRaw > 0.3;
  const sun2 = new THREE.Vector2(), look = new THREE.Vector3(), pos = new THREE.Vector3();

  function tick(ms) {
    requestAnimationFrame(tick);
    const real = Math.min(0.25, (ms - prev) / 1000 || 0.016);
    prev = ms;
    frame(Math.min(real, 1 / 24), real);
  }

  function frame(dt, real = dt) {
    if (born < 0) born = T;
    const speed = calm ? 0.45 : 1;
    T += dt * speed;
    const age = T - born, raw = rawProgress();
    sRaw += (raw - sRaw) * (1 - Math.exp(-dt * (Math.abs(raw - sRaw) > 1.2 ? 2.6 : 5.5)));
    const p = chapterPos(sRaw), k = sample(p), near = (n, w = 1) => ss(0, 1, 1 - Math.abs(p - n) / w);

    /* camera */
    ptrS.lerp(ptr, 1 - Math.exp(-dt * 3));
    const w2 = near(2, 0.8), osc = [12 * Math.sin(T * 0.11), 3.5 * Math.sin(T * 0.19), 9 * Math.cos(T * 0.09) - 9];
    pos.set(...k.cam); look.set(...k.look);
    if (tall) { look.x += 40 * w2; look.y -= (p > 0.5 ? 26 : 8) - 8 * near(6) + 10 * near(7); }
    const par = 1 + 2.2 * near(3) + 1.2 * near(1);
    if (!calm) { pos.x += ptrS.x * 1.1 * par + 0.35 * Math.sin(T * 0.23); pos.y += Math.max(-pos.y + 1.6, ptrS.y * 0.5 * par + 0.12 * Math.sin(T * 0.31)); }
    pos.x += osc[0] * w2; pos.y += osc[1] * w2; pos.z += osc[2] * w2;
    look.x += osc[0] * w2; look.y += osc[1] * w2; look.z += osc[2] * w2;
    cam.position.copy(pos);
    cam.up.set(calm ? 0 : 0.055 * Math.sin(T * 0.27) * w2, 1, 0);
    cam.lookAt(look);
    cam.fov = fovFor(k.fov);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    mirror.projectionMatrix.copy(cam.projectionMatrix); mirror.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mirror.matrixWorldInverse.multiplyMatrices(cam.matrixWorldInverse, flipY);
    mirror.matrixWorld.copy(mirror.matrixWorldInverse).invert();

    /* sky */
    S.uTime.value = T;
    S.uZenith.value.copy(k.zenith); S.uHigh.value.copy(k.high); S.uLow.value.copy(k.low); S.uHorizon.value.copy(k.horizon);
    S.uSunCol.value.copy(k.sunCol); S.uCloudLit.value.copy(k.lit); S.uCloudDark.value.copy(k.dark); shared.uLand.value.copy(k.land);
    const el = (k.sun[0] * Math.PI) / 180;
    S.uSunDir.value.set(Math.sin(k.sun[1]) * Math.cos(el), Math.sin(el), -Math.cos(k.sun[1]) * Math.cos(el));
    if (p < 1) {
      // in the opening frame the sun is the dot of the i
      const f = ss(0, 1, p);
      tmp.copy(title.sunSpot.pos).sub(cam.position).normalize();
      S.uSunDir.value.lerp(tmp, 1 - f).normalize();
      sky.material.uniforms.uSunR.value = title.sunSpot.r + (0.0275 - title.sunSpot.r) * f;
    } else sky.material.uniforms.uSunR.value = 0.0275;
    S.uSunAmt.value = k.sunAmt; S.uStars.value = k.stars * k.stars; S.uCloud.value = k.cloud;
    sky.material.uniforms.uMoon.value = k.moon * k.moon;

    /* falcon and cursor */
    const f3 = near(3, 0.62), hunting = f3 > 0.35;
    ray.set(ptr.x, ptr.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const free = T - moved > 3.5 || coarse || !inside;
    if (free) tmp.set(70 * Math.sin(T * 0.62), 66 + 22 * Math.sin(T * 0.97 + 1), FZ + 14 * Math.cos(T * 0.62));
    else tmp.copy(ray).multiplyScalar((FZ - cam.position.z) / Math.min(ray.z, -0.2)).add(cam.position);
    tmp.y = Math.max(tmp.y, 5);
    fv.add(tmp2.copy(tmp).sub(falcon).multiplyScalar(dt * (free ? 9 : 46))).multiplyScalar(Math.exp(-dt * (free ? 3.2 : 8.2)));
    falcon.addScaledVector(fv, dt);
    const fs = fv.length();
    fBeat += dt * (9 + Math.max(0, 14 - fs * 0.08));
    if (Math.abs(fv.x) > 6) side += (Math.sign(fv.x) - side) * (1 - Math.exp(-dt * 7));
    const hold = Math.max(0, 26 - fs);      // hovering: keep a wing turned to the viewer
    flock.setFalcon(falcon, tmp2.copy(fv).add(new THREE.Vector3(side * hold, 0, -0.35 * hold - 0.1)), fBeat, 0);
    flock.falcon.material.uniforms.uBank.value.x = side * (1.02 + 0.16 * Math.sin(T * 1.3));
    flock.falcon.visible = f3 > 0.02;
    flock.falcon.material.uniforms.uSize.value = 10.5 * f3;
    document.body.classList.toggle('hunting', hunting && !coarse && !free);
    if (hunting && fs > 70 && T - lastStrike > 1.5) { lastStrike = T; flock.shock(...behind(), T, 1.0); busy = 1; sound.strike(0.7); }
    if (T - lastAmbient > 6.5) {
      lastAmbient = T;
      if (p < 4.6 && !(p > 1.4 && p < 2.6)) flock.shock((Math.random() - 0.5) * 150, 50 + Math.random() * 60, -150 - Math.random() * 60, T, 0.55);
    }
    busy *= Math.exp(-dt * 1.6);
    kick *= Math.exp(-dt * 3.4);

    // rings on the water, and the near reeds lean away from the cursor
    if (ray.y < -0.004 && T - moved < 0.2 && !calm) {
      const d = -cam.position.y / ray.y, x = cam.position.x + ray.x * d, z = cam.position.z + ray.z * d;
      if (d < 260 && Math.hypot(x - rip.x, z - rip.y) > 5 + d * 0.05) { rip.set(x, z); water.ripple(x, z, T, 1); }
    }
    reeds.material.uniforms.uPush.value.set(cam.position.x + ray.x * 30, cam.position.z + ray.z * 30, inside && !calm ? 1 : 0, 0);

    /* flock */
    const u = flock.sim.uniforms;
    u.uArrive.value = midway ? 1 : clamp((age - 0.2) / 8.5);
    u.uA.value = k.i; u.uB.value = k.i + 1; u.uMix.value = k.f;
    u.uPour.value = clamp((sRaw - 5.0) / 0.92);
    ringT = p > 6.25 ? ringT + dt * speed * ss(6.25, 6.7, p) : 0;
    u.uRingT.value = ringT;
    u.uCam.value.copy(cam.position);
    u.uRay.value.copy(ray);
    if (f3 > 0.5) u.uRay.value.copy(falcon).sub(cam.position).normalize();
    wings += (((inside && T - moved < 2.5) ? 1 : 0) - wings) * (1 - Math.exp(-dt * 3));
    u.uPtr.value.set(k.ptr[0], f3 > 0.5 ? ss(0.5, 0.9, f3) * (0.75 + 0.5 * kick) : k.ptr[1] * wings * (1 - ss(0.2, 0.5, f3)));
    u.uFalcon.value.set(falcon.x, falcon.y, falcon.z, f3);
    u.uVolC.value.set(KEYS[2].cam[0] + osc[0], KEYS[2].cam[1] + osc[1], KEYS[2].cam[2] + osc[2]);
    flock.step(Math.min(dt * speed, 1 / 30));

    const b = flock.uniforms;
    b.uSize.value = k.size; flock.heroScale.value = 1 + 0.45 * w2; b.uAlpha.value = k.alpha; b.uAir.value = k.air; b.uBird.value.copy(k.bird); b.uWind.value.set(...k.wind); b.uRadial.value = k.radial;
    const L = flock.links.material.uniforms, l2 = sRaw - 2;
    L.uLinkA.value = ss(0.0, 0.06, l2) * (1 - ss(0.44, 0.60, l2)) * 0.9;
    L.uGen.value = 0.15 + Math.max(0, l2 - 0.02) * 11;
    L.uRes.value.set(W, H);
    const linksOn = L.uLinkA.value > 0.004;

    /* water, reeds, title */
    travel.x += dt * speed * 13 * w2; travel.y -= dt * speed * 12 * w2;
    const wu = water.material.uniforms, ru = reeds.material.uniforms, tu = title.mat.uniforms;
    wu.uCam.value.copy(cam.position); wu.uDeep.value.copy(k.deep); wu.uMist.value = k.mist; wu.uTravel.value.copy(travel); wu.uRes.value.set(post.w, post.h);
    ru.uGust.value = 0.25 + 0.9 * near(5) + busy * 0.4;
    tu.uGrow.value = midway ? 1 : clamp((age - 0.9) / 4.2);
    tu.uGone.value = ss(0.16, 0.86, sRaw);
    tu.uCam.value.copy(cam.position);
    title.mesh.visible = tu.uGone.value < 0.995;

    /* mirror pass, then the real one */
    const rh = post.reflect.height;
    tmp.set(cam.position.x, -cam.position.y, cam.position.z);
    b.uCam.value.copy(tmp); flock.falcon.material.uniforms.uCam.value.copy(tmp); ru.uCam.value.copy(tmp);
    b.uPx.value = rh / (2 * Math.tan((cam.fov * Math.PI) / 360)); b.uMinPx.value = 1.3;
    ru.uCut.value = 0.5;
    water.visible = false; flock.links.visible = false;
    renderer.setRenderTarget(post.reflect);
    renderer.render(scene, mirror);
    b.uCam.value.copy(cam.position); ru.uCam.value.copy(cam.position); flock.falcon.material.uniforms.uCam.value.copy(cam.position);
    b.uPx.value = post.h / (2 * Math.tan((cam.fov * Math.PI) / 360)); b.uMinPx.value = 1.7 * Math.min(1.5, post.h / H);
    ru.uCut.value = 0.02;
    water.visible = true; flock.links.visible = linksOn;
    renderer.setRenderTarget(post.scene);
    renderer.render(scene, cam);

    /* finish */
    tmp.copy(S.uSunDir.value).multiplyScalar(4000).add(cam.position).project(cam);
    sun2.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
    const seen = (1 - ss(0.9, 1.6, Math.max(Math.abs(tmp.x), Math.abs(tmp.y)))) * (tmp.z < 1 ? 1 : 0), fu = post.mFinal.uniforms;
    fu.uBloom.value = k.bloom; fu.uRays.value = k.rays * seen;
    fu.uFade.value = ss(0, 2.2, age); fu.uVeil.value.set(0xb98f97);
    fu.uShake.value = kick;
    post.render(sun2, T);

    /* words */
    const i = Math.floor(sRaw), l = sRaw - i;
    chapters.forEach((ch, n) => {
      if (n !== i) return showWords(ch, 0, 0);
      if (n === 0) showWords(ch, midway ? 1 : ss(2.6, 4.4, age), ss(0.05, 0.30, l));
      else showWords(ch, ss(0.0, 0.15, l), n === 7 ? 0 : ss(0.37, 0.53, l));
    });
    document.body.classList.toggle('dark-ink', p > 6.62);
    setClock(p, k.time);
    sound.update(p, dt, busy);

    /* keep it smooth: step resolution down if the machine is struggling */
    if (age > 3 && document.visibilityState === 'visible') {
      slow += real; frames++;
      if (frames === 50) {
        if (slow / frames > 0.0235 && quality < caps.length - 1) { quality++; resize(); }
        slow = frames = 0;
      }
    }
  }

  requestAnimationFrame(tick);
}

function fallback() {
  document.body.classList.add('no-gl');
  chapters.forEach((c) => { c.copy.classList.add('on'); });
}

Promise.race([Promise.all([document.fonts.load('300 200px "Imbue Variable"', 'Murmuration'), document.fonts.load('18px "Ysabeau Variable"')]), new Promise((r) => setTimeout(r, 2500))]).finally(start);

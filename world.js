// The planet. Everything here is modelled in code: no 3D files are downloaded.
// Seven regions sit on a ring around the planet, one per app. Scrolling turns the
// planet so the current region is always on top, in front of the camera.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Points, Color,
  Vector2, Vector3, Matrix4, Quaternion, Euler, Raycaster, MathUtils,
  MeshStandardMaterial, MeshBasicMaterial, PointsMaterial, Float32BufferAttribute, BufferGeometry,
  SphereGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, PlaneGeometry,
  CircleGeometry, CapsuleGeometry, IcosahedronGeometry, ExtrudeGeometry, Shape,
  HemisphereLight, DirectionalLight, CanvasTexture, TextureLoader, SRGBColorSpace,
  RepeatWrapping, DoubleSide, PCFShadowMap, mergeGeometries, RoundedBoxGeometry,
} from './vendor/three-lite.min.js';

export const COUNT = 7;
const R = 10;
const STEP = (Math.PI * 2) / COUNT;
const UP = new Vector3(0, 1, 0);
const { lerp, clamp, smoothstep, damp } = MathUtils;

/* ------------------------------------------------------------------ palette */

// sky, land, leaf colours for trees, key light strength, star visibility
export const LOOK = [
  { sky: '#ffc629', land: '#69bf4b', key: 2.7, fill: 1.75, stars: 0 },  // whole planet
  { sky: '#86cff2', land: '#69bf4b', key: 2.7, fill: 1.75, stars: 0 },  // Ants & Bugs
  { sky: '#103038', land: '#2f6f62', key: 2.6, fill: 1.15, stars: 1 },  // Hexa Bloom
  { sky: '#dd1230', land: '#f3e4d2', key: 2.5, fill: 1.5, stars: 0 },   // Seçim Türkiye
  { sky: '#1273cc', land: '#f1d9a8', key: 2.7, fill: 1.6, stars: 0 },   // Randevu+
  { sky: '#233443', land: '#415a70', key: 2.2, fill: 1.05, stars: 1 },  // Randevu+ İşyerim
  { sky: '#ff9d45', land: '#6d25d4', key: 2.7, fill: 1.6, stars: 0 },   // Follow Scope
  { sky: '#cdea5c', land: '#2f9344', key: 2.8, fill: 1.7, stars: 0 },   // Apple Pie
  { sky: '#cdea5c', land: '#2f9344', key: 2.8, fill: 1.7, stars: 0 },   // below the surface
];

const LEAF = [
  ['#3f9b3c', '#57b046', '#2f8636'],
  ['#3fa08a', '#57c4a0', '#277065'],
  ['#e8677a', '#f4a3a3', '#c9344c'],
  ['#4f9e57', '#86bf5b', '#3a8a63'],
  ['#5d7f9b', '#4a6b87', '#7795ad'],
  ['#ff7a3c', '#ffab4f', '#e8467c'],
  ['#1f7a36', '#49a83e', '#2c8f3c'],
];

/* ------------------------------------------------------------ small helpers */

const rand = (seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646)(90210);
const between = (a, b) => a + rand() * (b - a);
const pick = list => list[Math.floor(rand() * list.length)];

const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz));

// A spot on the ground: x runs along the ring, z comes towards the viewer, both in units.
const _d = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _p = new Vector3(), _s = new Vector3();
function ground(x, z, ry = 0, s = 1, h = 0, out = new Matrix4()) {
  const a = x / R, b = z / R;
  _d.set(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b));
  _q.setFromUnitVectors(UP, _d).multiply(_q2.setFromAxisAngle(UP, ry));
  return out.compose(_p.copy(_d).multiplyScalar(R + h), _q, typeof s === 'number' ? _s.setScalar(s) : _s.copy(s));
}

// Collects coloured parts and welds them into a single mesh, so a whole scene costs one draw call.
class Kit {
  parts = [];
  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    const c = new Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new Float32BufferAttribute(a, 3));
    this.parts.push(g);
    return this;
  }
  // Same as add, inside an object that stands at matrix `base`.
  in(base) { return { add: (geo, color, m = M()) => { this.add(geo, color, base.clone().multiply(m)); return this.in(base); } }; }
  geometry() { const g = mergeGeometries(this.parts); this.parts.forEach(p => p.dispose()); return g; }
  mesh(mat) { const m = new Mesh(this.geometry(), mat); m.castShadow = m.receiveShadow = true; return m; }
}

const ball = (r = 1, w = 20, h = 14) => new SphereGeometry(r, w, h);
const tube = (r1, r2, h, n = 20) => new CylinderGeometry(r1, r2, h, n);
const rbox = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const BALL = ball();

// A rod between two points.
function rod(kit, a, b, r, color, n = 8) {
  const A = new Vector3(...a), B = new Vector3(...b), v = B.clone().sub(A), len = v.length();
  const m = new Matrix4().compose(A.add(B).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, v.normalize()), new Vector3(1, 1, 1));
  kit.add(new CylinderGeometry(r, r, len, n), color, m);
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------- world */

export function createWorld(canvas, { still = false, lite = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 1, 160);
  const planet = new Group();
  scene.add(planet);

  const hemi = new HemisphereLight('#ffffff', '#88aa66', 1.7);
  const key = new DirectionalLight('#fff3df', 2.7);
  key.position.set(-9, R + 15, 12);
  key.target.position.set(0, R - 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(lite ? 1024 : 2048);
  key.shadow.camera.near = 4; key.shadow.camera.far = 60;
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.035; key.shadow.radius = 3;
  const rim = new DirectionalLight('#ffffff', 0.7);
  rim.position.set(12, R + 4, -14); rim.target = key.target;
  scene.add(hemi, key, key.target, rim);

  const clay = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const glow = new MeshBasicMaterial({ vertexColors: true });
  const loader = new TextureLoader();
  const pointer = new Vector2(0, 0), eased = new Vector2(0, 0);

  planet.add(makeGround());

  const env = { clay, glow, loader, eased, camera, lite };
  const builders = [picnic, hexGarden, ballotSquare, barberStreet, calendarTower, observatory, orchard];
  const regions = builders.map((build, i) => {
    const g = new Group();
    g.rotation.z = -i * STEP;
    planet.add(g);
    const kit = new Kit();
    const live = build(g, kit, env) || {};
    plant(kit, i);
    g.add(kit.mesh(clay));
    return { g, ...live };
  });

  const sky = makeSky(env);
  planet.add(sky.orbit);
  scene.add(sky.stars);

  /* ---- posters: a standing board in every region showing real store screenshots */

  const boards = regions.map((r, i) => {
    const b = makeBoard(env, [
      [3.35, -0.5, '#4a2a1a'], [-3.45, -0.8, '#c9a227'], [3.5, -0.2, '#8f0d22'], [-3.5, 0.2, '#0c3f75'],
      [3.45, 0.6, '#16222e'], [-3.45, 0.1, '#3c0e80'], [3.5, 0.2, '#5d3a1c'],
    ][i]);
    r.g.add(b.group);
    return b;
  });

  /* ------------------------------------------------------------ state + loop */

  const state = { t: 0, want: 0, spin: -STEP * 0.55, boost: 0, rise: still ? 1 : 0, w: 1, h: 1, dpr: 1, running: false, narrow: false };
  const skyColor = new Color(), tmpA = new Color(), tmpB = new Color(), tmpC = new Color();
  const listeners = new Set();
  let last = 0, time = 0, slow = 0, frames = 0;

  // Where the camera stands for each stop. view = units visible top to bottom (wide screens),
  // wide = units visible left to right (phones), x/y = where the top of the planet lands on screen.
  const SHOT = [
    { view: 25.5, wide: 25, elev: 9, x: 0.62, y: 0.6, my: 0.5 },
    { view: 11, wide: 8.4, elev: 25, x: 0.635, y: 0.7, my: 0.41 },
    { view: 11.2, wide: 8.6, elev: 31, x: 0.36, y: 0.69, my: 0.41 },
    { view: 11, wide: 9.4, elev: 11, x: 0.64, y: 0.78, my: 0.455 },
    { view: 10.6, wide: 9.2, elev: 13, x: 0.36, y: 0.77, my: 0.455 },
    { view: 11.6, wide: 10.6, elev: 9, x: 0.64, y: 0.82, my: 0.47 },
    { view: 11, wide: 9.2, elev: 10, x: 0.36, y: 0.79, my: 0.455 },
    { view: 11.2, wide: 11.4, elev: 13, x: 0.64, y: 0.79, my: 0.475 },
    { view: 8.6, wide: 7, elev: 13, x: 0.66, y: 0.6, my: 0.3 },
  ];

  function resize() {
    state.w = canvas.clientWidth || innerWidth;
    state.h = canvas.clientHeight || innerHeight;
    state.narrow = state.w < 820 || state.h < 560;
    state.dpr = Math.min(devicePixelRatio || 1, lite ? 1.75 : 2);
    renderer.setPixelRatio(state.dpr);
    renderer.setSize(state.w, state.h, false);
    camera.aspect = state.w / state.h;
  }

  function aim() {
    const i = clamp(Math.floor(state.t), 0, SHOT.length - 2), f = smoothstep(state.t - i, 0, 1);
    const a = SHOT[i], b = SHOT[i + 1], n = state.narrow && camera.aspect < 1;
    const mix = k => lerp(a[k], b[k], f);
    // pull back a little while travelling between two regions
    const travel = state.t > 1 ? Math.sin(f * Math.PI) * 0.16 : 0;
    const view = (n ? Math.max(mix('wide') / camera.aspect, 15.5) : Math.max(mix('view'), mix('wide') * 1.5 / camera.aspect)) * (1 + travel);
    const elev = mix('elev') * Math.PI / 180;
    const dist = view / 2 / Math.tan(camera.fov * Math.PI / 360);
    const rise = 1 - Math.pow(1 - state.rise, 3);
    const px = eased.x * 0.02, py = eased.y * 0.02;
    camera.position.set(Math.sin(px) * dist, R + Math.sin(elev - py) * dist, Math.cos(elev - py) * dist);
    camera.lookAt(0, R, 0);
    const x = n ? 0.5 : state.narrow ? lerp(0.66, 0.5, clamp(state.t, 0, 1)) : mix('x') + (0.08 * smoothstep(1.75 - camera.aspect, 0, 0.25) + 0.06 * smoothstep(1.4 - camera.aspect, 0, 0.3)) * (1 - clamp(state.t, 0, 1)); // squarer windows: keep clear of the intro
    let y = n ? mix('my') : mix('y');
    y += (1 - rise) * 0.75;
    camera.setViewOffset(state.w, state.h, (0.5 - x) * state.w, (0.5 - y) * state.h, state.w, state.h);
    // shadows cover what the camera sees
    const reach = lerp(10, 16, 1 - clamp(state.t, 0, 1)), sc = key.shadow.camera;
    if (Math.abs(sc.right - reach) > 0.2) { sc.left = sc.bottom = -reach; sc.right = sc.top = reach; sc.updateProjectionMatrix(); }
    return rise;
  }

  function light() {
    const i = clamp(Math.floor(state.t), 0, LOOK.length - 2), f = smoothstep(state.t - i, 0.28, 0.72);
    const a = LOOK[i], b = LOOK[i + 1];
    skyColor.copy(tmpA.set(a.sky)).lerp(tmpB.set(b.sky), f);
    hemi.color.copy(skyColor).lerp(tmpC.set('#ffffff'), 0.72);
    hemi.groundColor.copy(tmpA.set(a.land)).lerp(tmpB.set(b.land), f);
    hemi.intensity = lerp(a.fill, b.fill, f);
    key.intensity = lerp(a.key, b.key, f);
    sky.stars.material.opacity = lerp(a.stars, b.stars, f);
    sky.stars.visible = sky.stars.material.opacity > 0.01;
  }

  function frame(now) {
    if (!state.running) return;
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 0.25); last = now; // the first timestamp can predate start()
    step(dt);

    // machines that can't keep up get fewer pixels first, then no shadows
    frames++; slow += dt;
    if (slow > 1.2) {
      if (frames / slow < 38) {
        if (state.dpr > 1) { state.dpr = Math.max(1, state.dpr - 0.5); renderer.setPixelRatio(state.dpr); renderer.setSize(state.w, state.h, false); }
        else if (frames / slow < 28) key.castShadow = false;
      }
      frames = slow = 0;
    }
  }

  function step(dt) {
    if (!still) time += dt;
    state.t = still ? Math.round(state.want) : damp(state.t, state.want, 6.5, dt);
    if (Math.abs(state.t - state.want) < 0.0004) state.t = state.want;
    state.rise = Math.min(1, state.rise + dt / 1.9);
    eased.x = damp(eased.x, pointer.x, 4, dt); eased.y = damp(eased.y, pointer.y, 4, dt);

    const home = 1 - smoothstep(state.t, 0, 0.12);
    state.boost = damp(state.boost, 0, 1.1, dt);
    if (!still) state.spin += (0.085 * home + state.boost + (1 - state.rise) * 2.2 * home) * dt;
    if (state.spin > 0) state.spin -= Math.PI * 2;
    // the hero spin unwinds into region one, then every stop is one step further round
    const u = smoothstep(state.t, 0, 1);
    planet.rotation.z = state.t < 1 ? state.spin * (1 - u) : Math.min(state.t - 1, COUNT - 1 + 0.25) * STEP;

    const at = state.t - 1;
    regions.forEach((r, i) => {
      const off = Math.abs(at - i), near = state.t < 1 || off < 1.35;
      const up = raised(i);
      r.g.visible = up > 0.001 && (state.t < 1 || off < 2.2);
      r.g.scale.setScalar(lerp(0.6, 1, up));
      if (near) r.update?.(time, dt, off < 0.5);
      const b = state.t < 0.6 ? 1 : 1 - smoothstep(off, 0.45, 0.85);
      boards[i].group.visible = b > 0.001; boards[i].lift.scale.setScalar(b || 0.001);
      boards[i].update(time, dt, state.t < 1.2 || off < 1.2, state.t < 0.5 || off < 0.5);
    });
    sky.update(time, dt, textSide(), planet.rotation.z, state.narrow && state.t > 0.5 ? 0.5 : 1);
    const rise = aim();
    light();
    renderer.render(scene, camera);
    for (const fn of listeners) fn({ t: state.t, sky: skyColor, turn: planet.rotation.z, rise });
  }

  // Text sits left of odd stops and right of even ones. Regions on the text side wait
  // under the ground and rise as the planet brings them round.
  function raised(i) {
    if (state.narrow) return 1;
    const stop = s => {
      if (s < 1) return 1;
      const here = Math.min(s, COUNT) - 1, left = here % 2 === 0;
      return i === here || (left ? i > here : i < here) ? 1 : 0;
    };
    const s = Math.floor(state.t), f = state.t - s, a = stop(s), b = stop(s + 1);
    return a === b ? a : b ? smoothstep(f, 0.3, 0.92) : 1 - smoothstep(f, 0.12, 0.62);
  }
  // which side of the screen holds text right now: -1 left, 1 right, 0 none
  const textSide = () => state.narrow || state.t < 0.5 ? 0 : Math.round(state.t) % 2 ? -1 : 1;

  const ray = new Raycaster();
  resize();

  return {
    start() { if (!state.running) { state.running = true; last = performance.now(); requestAnimationFrame(frame); } },
    stop() { state.running = false; },
    step, resize,
    onFrame(fn) { listeners.add(fn); },
    setTarget(t) { state.want = t; },
    jump(t) { state.want = state.t = t; state.rise = t < 0.5 && !still ? 0 : 1; },
    setPointer(x, y) { pointer.set(x, y); },
    setPosters(i, urls) { boards[i].set(urls); },
    // A tap anywhere on the scene. Returns what happened so the page can react.
    poke(x, y) {
      const ndc = new Vector2((x / state.w) * 2 - 1, -(y / state.h) * 2 + 1);
      if (state.t < 0.5) { state.boost = Math.min(state.boost + 1.6, 4); return { kind: 'spin' }; }
      const i = Math.round(state.t) - 1;
      if (i < 0 || i >= COUNT) return null;
      ray.setFromCamera(ndc, camera);
      const r = regions[i];
      const toScreen = v => { r.g.localToWorld(v).project(camera); return [(v.x + 1) / 2 * state.w, (1 - v.y) / 2 * state.h]; };
      return r.poke?.({ x, y, ndc, ray, toScreen }) || null;
    },
    get t() { return state.t; },
  };
}

/* ------------------------------------------------------------------ ground */

function makeGround() {
  const mat = new MeshStandardMaterial({ roughness: 0.85 });
  const land = LOOK.slice(1, 1 + COUNT).map(l => new Color(l.land));
  mat.onBeforeCompile = s => {
    s.uniforms.uLand = { value: land };
    s.uniforms.uSea = { value: new Color('#21a7c4') };
    s.uniforms.uDeep = { value: new Color('#1586ad') };
    s.uniforms.uFoam = { value: new Color('#f2fbff') };
    s.uniforms.uPath = { value: new Color('#f3dfb3') };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOnPlanet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOnPlanet = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOnPlanet;
      uniform vec3 uLand[${COUNT}]; uniform vec3 uSea, uDeep, uFoam, uPath;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float edge(float d){ float w = fwidth(d); return smoothstep(-w, w, d); }
      vec3 planetColor(vec3 p){
        vec3 d = normalize(p);
        float ang = atan(d.x, d.y), lat = asin(clamp(d.z,-1.,1.)) * ${R.toFixed(1)};
        float wob = (n3(d*9.)-.5)*.16 + (n3(d*22.)-.5)*.04;
        float f = ang / ${STEP.toFixed(6)} + .5 + wob;
        float k = mod(floor(f), ${COUNT}.);
        vec3 c = uLand[0];
        for (int i=0;i<${COUNT};i++) if (abs(float(i)-k)<.5) c = uLand[i];
        c *= .965 + .07*step(.5, n3(d*6.5));
        // path that links every region
        float road = abs(lat - 3.05 - sin(ang*9.)*.22) - .2;
        c = mix(uPath, c, edge(road));
        // rivers between regions
        float fr = fract(f), river = min(fr, 1.-fr) * ${(STEP * R).toFixed(4)};
        float coast = 5.4 + (n3(d*4.2)-.5)*3.4 + (n3(d*13.)-.5)*.7 - abs(lat);
        float isle = n3(d*5.1+7.) - .69 ;
        float shore = min(river - .2, max(coast, isle*9.));
        vec3 sea = mix(uDeep, uSea, smoothstep(-2.2, -.2, shore));
        sea = mix(sea, uFoam, (1.-edge(abs(shore+.34+.05*sin(ang*60.))-.035))*.75);
        c = mix(uFoam, c, edge(shore-.08));
        return mix(sea, c, edge(shore));
      }`).replace('#include <color_fragment>', 'diffuseColor.rgb = planetColor(vOnPlanet);');
  };
  const m = new Mesh(new SphereGeometry(R, 160, 110), mat);
  m.receiveShadow = true;
  return m;
}

/* ------------------------------------------------ trees, rocks, hills, bridges */

function tree(kit, base, kind, color, color2) {
  const o = kit.in(base);
  if (kind === 0) { // round
    o.add(tube(0.07, 0.1, 0.6, 8), '#7a4a2b', M(0, 0.3));
    o.add(BALL, color, M(0, 0.95, 0, 0, 0, 0, 0.48, 0.52, 0.48));
    o.add(BALL, color2, M(0.28, 0.72, 0.16, 0, 0, 0, 0.28));
  } else if (kind === 1) { // fir
    o.add(tube(0.06, 0.08, 0.4, 8), '#7a4a2b', M(0, 0.2));
    o.add(new ConeGeometry(0.5, 0.75, 9), color, M(0, 0.68));
    o.add(new ConeGeometry(0.38, 0.65, 9), color2, M(0, 1.08));
    o.add(new ConeGeometry(0.25, 0.5, 9), color, M(0, 1.45));
  } else { // cypress, the Aegean kind
    o.add(tube(0.05, 0.06, 0.3, 8), '#7a4a2b', M(0, 0.15));
    o.add(BALL, color, M(0, 1.1, 0, 0, 0, 0, 0.23, 0.95, 0.23));
  }
}

function plant(kit, i) {
  const leaf = LEAF[i], half = STEP * R / 2 - 0.75;
  // behind the scene and at its sides
  for (let n = 0; n < 34; n++) {
    const z = n % 3 ? between(-5, -2.7) : between(3.9, 5.2), x = between(-half, half);
    const s = between(0.55, 1.15) * (z > 0 ? 0.6 : 1);
    tree(kit, ground(x, z, between(0, 6), s), i === 1 ? 1 : pick([0, 0, 1, 2]), pick(leaf), pick(leaf));
  }
  for (let n = 0; n < 10; n++) {
    const x = between(-half, half), z = pick([between(-4.6, -2.4), between(3.5, 5)]), s = between(0.12, 0.28);
    kit.add(new IcosahedronGeometry(1, 0), pick(['#c9c2b6', '#a9a397', '#ded7c9']), ground(x, z, between(0, 6), new Vector3(s * 1.3, s, s)));
  }
  // low hills on the horizon
  for (let n = 0; n < 3; n++) {
    const x = [-2.9, 0.4, 3][n] + between(-0.3, 0.3), s = between(0.9, 1.5);
    kit.add(ball(1, 24, 12), new Color(LOOK[i + 1].land).lerp(new Color(leaf[2]), 0.35), ground(x, -5.6, 0, new Vector3(s * 1.5, s * 0.85, s), -0.1));
  }
  // wooden bridge over the river to the next region
  const bx = STEP * R / 2, b = ground(bx, 3.0), o = kit.in(b);
  for (let k = -4; k <= 4; k++) o.add(rbox(0.17, 0.07, 0.62, 0.02), k % 2 ? '#a9713f' : '#bb8250', M(k * 0.19, 0.28 - k * k * 0.014, 0, 0, 0, -k * 0.03));
  for (const z of [-0.3, 0.3]) for (const k of [-4, 0, 4]) o.add(tube(0.03, 0.03, 0.36, 6), '#7a4a2b', M(k * 0.19, 0.42 - k * k * 0.014, z));
}

/* ------------------------------------------------------------ sky furniture */

function makeSky({ clay, lite }) {
  const orbit = new Group(), clouds = [];
  const puff = new Kit();
  [[0, 0, 0, 0.62], [0.7, -0.08, 0.05, 0.46], [-0.72, -0.1, 0, 0.44], [0.25, 0.28, -0.1, 0.42], [1.2, -0.2, 0, 0.26], [-1.18, -0.2, 0, 0.26]]
    .forEach(([x, y, z, s]) => puff.add(BALL, '#ffffff', M(x, y, z, 0, 0, 0, s, s * 0.82, s)));
  const geo = puff.geometry(), mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.16 });
  for (let i = 0; i < 9; i++) {
    const c = new Mesh(geo, mat), arm = new Group(), s = between(0.5, 0.95);
    c.position.set(0, R + between(4.6, 6), between(-4.6, -1.6)); c.scale.setScalar(s); c.castShadow = false;
    arm.rotation.z = i / 9 * Math.PI * 2 + between(-0.2, 0.2); arm.add(c); orbit.add(arm);
    clouds.push([arm, between(0.008, 0.022), s, 1]);
  }
  // paper plane on its own lap around the planet
  const p = new Kit(), tri = (...v) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
  p.add(tri(1, 0, 0, -0.7, 0.12, 0.62, -0.5, 0, 0.08), '#ffffff').add(tri(1, 0, 0, -0.5, 0, -0.08, -0.7, 0.12, -0.62), '#f1f4f7')
    .add(tri(1, 0, 0, -0.5, 0, 0.08, -0.55, -0.3, 0), '#ced8e0').add(tri(1, 0, 0, -0.55, -0.3, 0, -0.5, 0, -0.08), '#bccad4');
  const planeMat = clay.clone(); planeMat.side = DoubleSide;
  const plane = new Mesh(p.geometry(), planeMat), arm = new Group(); let fly = 1;
  plane.castShadow = true; plane.scale.setScalar(0.62); arm.add(plane); orbit.add(arm);

  const n = lite ? 260 : 520, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([between(-46, 46), between(-8, 44), between(-46, -24)], i * 3);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const stars = new Points(g, new PointsMaterial({ color: '#fff6da', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }));
  return {
    orbit, stars,
    update(t, dt, side, turn, size) {
      // nothing drifts behind the text: clouds shrink away on that side, and stay small on phones
      const clear = (arm, h) => side ? 1 - smoothstep(-Math.sin(arm.rotation.z + turn) * h * side, 0.2, 2) : size;
      for (const c of clouds) {
        c[0].rotation.z -= c[1] * dt;
        c[3] = damp(c[3], clear(c[0], R + 5), 5, dt); c[0].children[0].scale.setScalar(Math.max(0.001, c[2] * c[3]));
      }
      fly = damp(fly, clear(arm, R + 4.3), 7, dt); plane.scale.setScalar(Math.max(0.001, 0.62 * fly));
      arm.rotation.z = -t * 0.16;
      plane.position.set(0, R + 4.3 + Math.sin(t * 0.9) * 0.35, 1.4 + Math.sin(t * 0.5) * 0.9);
      plane.rotation.set(Math.sin(t * 0.5) * 0.5, Math.cos(t * 0.5) * -0.2, Math.cos(t * 0.9) * 0.14);
    },
  };
}

/* ------------------------------------------------------------------ posters */

function makeBoard({ clay, loader }, [x, z, frame]) {
  const group = new Group(), lift = new Group(), sign = new Group(), kit = new Kit();
  group.applyMatrix4(ground(x, z, -x * 0.07, 1)); group.add(lift);
  kit.add(tube(0.07, 0.09, 1, 10), frame, M(0, 0.4)).add(tube(0.36, 0.42, 0.1, 20), frame, M(0, 0.05));
  lift.add(kit.mesh(clay));
  const W = 1.62, H = 3.5;
  const panel = new Kit().add(rbox(W + 0.16, H + 0.16, 0.16, 0.07), frame).mesh(clay);
  const mat = new MeshBasicMaterial({ color: frame });
  const front = new Mesh(new PlaneGeometry(W, H), mat), back = front.clone();
  front.position.z = 0.086; back.position.z = -0.086; back.rotation.y = Math.PI;
  sign.add(panel, front, back); sign.position.y = 0.72 + H / 2; lift.add(sign);

  let urls = [], tex = [], want = false, at = 0, clock = 0, turn = 0, stage = 0;
  const show = i => { const t = tex[i]; if (t) { mat.map = t; mat.color.set('#ffffff'); mat.needsUpdate = true; } };
  const load = i => {
    if (tex[i] !== undefined || !urls[i]) return;
    tex[i] = null;
    const mine = urls;
    loader.load(urls[i], t => {
      if (mine !== urls) return;
      t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      // fill the board, keep the top of the picture
      const a = t.image.width / t.image.height, b = W / H;
      if (a > b) { t.repeat.x = b / a; t.offset.x = (1 - t.repeat.x) / 2; } else { t.repeat.y = a / b; t.offset.y = 1 - t.repeat.y; }
      tex[i] = t; if (i === at) show(i);
    });
  };
  return {
    group, lift,
    set(list) { tex.forEach(t => t?.dispose()); urls = list; tex = []; at = 0; if (want) load(0); },
    update(t, dt, near, active) {
      want = near; if (near) load(at);
      if (active) {
        load((at + 1) % (urls.length || 1));
        clock += dt;
        if (clock > 3.6 && !stage && tex[(at + 1) % urls.length]) { stage = 1; clock = 0; }
      }
      if (stage) {
        turn += dt * 5.2;
        if (stage === 1 && turn > Math.PI / 2) { at = (at + 1) % urls.length; show(at); stage = 2; }
        if (turn >= Math.PI) { turn = 0; stage = 0; }
      }
      sign.rotation.y = turn;
    },
  };
}

/* --------------------------------------------------------------- 1. picnic */

function antGeometry(body, dark, crown) {
  const k = new Kit();
  k.add(BALL, body, M(0, 0.26, -0.42, 0.15, 0, 0, 0.27, 0.24, 0.36));
  k.add(BALL, body, M(0, 0.25, 0.02, 0, 0, 0, 0.16, 0.15, 0.2));
  k.add(BALL, body, M(0, 0.33, 0.38, 0, 0, 0, 0.23, 0.21, 0.22));
  if (crown) for (const z of [-0.3, -0.5]) k.add(new TorusGeometry(0.235, 0.028, 6, 20), '#ffcf3f', M(0, 0.27, z, 0, 0, 0, 1, 0.9, 1));
  for (const s of [-1, 1]) {
    k.add(BALL, '#ffffff', M(s * 0.11, 0.42, 0.53, 0, 0, 0, 0.085)).add(BALL, '#1c0f0a', M(s * 0.115, 0.43, 0.6, 0, 0, 0, 0.045));
    rod(k, [s * 0.07, 0.5, 0.46], [s * 0.2, 0.76, 0.66], 0.018, dark, 5);
    k.add(BALL, dark, M(s * 0.2, 0.76, 0.66, 0, 0, 0, 0.038));
    for (const [z, r] of [[0.14, 0.34], [0, 0], [-0.14, -0.36]]) {
      rod(k, [s * 0.1, 0.24, z], [s * 0.36, 0.34, z + r * 0.6], 0.026, dark, 5);
      rod(k, [s * 0.36, 0.34, z + r * 0.6], [s * 0.52, 0, z + r], 0.022, dark, 5);
    }
  }
  if (crown) {
    k.add(tube(0.15, 0.13, 0.1, 10), '#ffcf3f', M(0, 0.56, 0.36));
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; k.add(new ConeGeometry(0.045, 0.14, 6), '#ffcf3f', M(Math.cos(a) * 0.13, 0.67, 0.36 + Math.sin(a) * 0.13)); }
  }
  return k.geometry();
}

function picnic(g, kit, { clay }) {
  // gingham cloth, laid over the curve of the planet
  const check = canvasTexture(128, 128, (c, w) => {
    c.fillStyle = '#fff6e6'; c.fillRect(0, 0, w, w);
    c.fillStyle = 'rgba(226,58,58,.55)'; c.fillRect(0, 0, w / 2, w); c.fillRect(0, 0, w, w / 2);
    c.fillStyle = 'rgba(255,255,255,.13)'; for (let i = 0; i < w; i += 4) c.fillRect(0, i, w, 1);
  });
  check.wrapS = check.wrapT = RepeatWrapping; check.repeat.set(6, 5);
  const cloth = new PlaneGeometry(6.3, 5.2, 48, 40), pos = cloth.attributes.position, m = new Matrix4(), v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), e = Math.max(Math.abs(x) / 3.15, Math.abs(y) / 2.6);
    ground(x, -y, 0, 1, 0.05 + (e > 0.93 ? 0.03 * Math.sin(x * 5 + y * 4) : 0), m);
    v.setFromMatrixPosition(m); pos.setXYZ(i, v.x, v.y, v.z);
  }
  cloth.computeVertexNormals();
  const cm = new Mesh(cloth, new MeshStandardMaterial({ map: check, roughness: 0.95, side: DoubleSide })); cm.receiveShadow = true; g.add(cm);

  // cake, one slice already gone
  const cut = 1.02, full = Math.PI * 2 - cut, start = 0.12;
  const cake = kit.in(ground(-0.1, -0.35, 0, 1.32, 0.05));
  const ringCyl = (r, h) => new CylinderGeometry(r, r, h, 48, 1, false, start + cut / 2 + 0.0, full);
  cake.add(tube(1.62, 1.35, 0.12, 48), '#ffffff', M(0, 0.07));
  const layers = [[1.18, 0.34, '#f0ad57'], [1.2, 0.1, '#fff3e0'], [1.18, 0.34, '#f0ad57'], [1.24, 0.2, '#ff8fab']];
  let y = 0.13;
  for (const [r, h, c] of layers) {
    cake.add(ringCyl(r, h), c, M(0, y + h / 2));
    for (const a of [start + cut / 2, start + cut / 2 + full]) // faces of the cut
      cake.add(new BoxGeometry(0.02, h, r), c, M(Math.sin(a) * r / 2, y + h / 2, Math.cos(a) * r / 2, 0, a, 0));
    y += h;
  }
  for (let i = 0; i < 22; i++) { const a = start + cut / 2 + (i + 0.5) / 22 * full; cake.add(BALL, '#ffb3c6', M(Math.sin(a) * 1.22, y - 0.2, Math.cos(a) * 1.22, 0, 0, 0, 0.13, 0.17, 0.1)); }
  for (let i = 0; i < 9; i++) {
    const a = start + cut / 2 + (i + 0.5) / 9 * full;
    cake.add(BALL, '#fff6ea', M(Math.sin(a) * 0.88, y + 0.04, Math.cos(a) * 0.88, 0, 0, 0, 0.2, 0.13, 0.2)).add(BALL, '#d81f3d', M(Math.sin(a) * 0.88, y + 0.23, Math.cos(a) * 0.88, 0, 0, 0, 0.14));
  }
  ['#ff5252', '#ff9f2e', '#ffd93b', '#54c46a', '#3fa3f0'].forEach((c, i) => cake.add(new TorusGeometry(0.56 - i * 0.1, 0.052, 8, 40, full), c, M(0, y + 0.02, 0, Math.PI / 2, 0, Math.PI / 2 - (start + cut / 2) - full)));

  // basket, juice, melon
  const bk = kit.in(ground(2.2, -1.75, 0.5, 1, 0.04));
  bk.add(rbox(1.35, 0.7, 0.9, 0.16), '#c98a44', M(0, 0.38)).add(rbox(1.46, 0.14, 1.0, 0.06), '#a86c30', M(0, 0.72));
  for (let i = -2; i <= 2; i++) bk.add(rbox(0.09, 0.62, 0.94, 0.02), '#b37a38', M(i * 0.27, 0.38));
  bk.add(new TorusGeometry(0.52, 0.055, 8, 24, Math.PI), '#a86c30', M(0, 0.74)).add(rbox(0.7, 0.14, 0.5, 0.05), '#e23a3a', M(0.1, 0.83, 0.05, 0.1, 0.3, 0.12));
  const ju = kit.in(ground(-2.35, -1.3, 0, 1, 0.04));
  ju.add(tube(0.28, 0.22, 0.78, 20), '#ffad33', M(0, 0.4)).add(tube(0.3, 0.29, 0.08, 20), '#fff2d8', M(0, 0.8));
  rod(kit, [0, 0, 0], [0, 0.001, 0], 0.001, '#fff');
  ju.add(tube(0.035, 0.035, 0.9, 8), '#e23a3a', M(0.1, 0.95, 0, 0, 0, -0.22)).add(new CylinderGeometry(0.24, 0.24, 0.05, 20), '#ffd257', M(-0.26, 0.84, 0, 1.57, 0, 0.3));
  const wm = kit.in(ground(-2.3, 1.5, 0.6, 1, 0.06));
  wm.add(new CylinderGeometry(0.72, 0.72, 0.26, 28, 1, false, 0, Math.PI), '#2f9344', M(0, 0.05, 0, Math.PI / 2, Math.PI / 2, 0))
    .add(new CylinderGeometry(0.62, 0.62, 0.28, 28, 1, false, 0, Math.PI), '#ff4d5e', M(0, 0.06, 0, Math.PI / 2, Math.PI / 2, 0));
  for (const [x, yy] of [[-0.3, 0.2], [0, 0.32], [0.28, 0.18], [-0.08, 0.12]]) for (const s of [-1, 1]) wm.add(BALL, '#2a1410', M(x, yy, s * 0.145, 0, 0, 0, 0.032, 0.05, 0.012));

  // ants marching on the cake
  const N = 15, ants = new InstancedMesh(antGeometry('#7b2f1c', '#4a1a10'), clay, N);
  ants.castShadow = true; ants.frustumCulled = false; g.add(ants);
  const list = Array.from({ length: N }, (_, i) => ({ a: i / N * 6.283 + between(-0.15, 0.15), r: between(1.9, 4), v: between(0.22, 0.4), dead: 0, x: 0, z: 0, ry: 0 }));
  const queen = new Mesh(antGeometry('#6f3cc0', '#3d1c78', true), clay); queen.castShadow = true; queen.matrixAutoUpdate = false; g.add(queen);

  const blot = new Kit(); blot.add(tube(0.34, 0.34, 0.03, 20), '#a5e02b');
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, d = between(0.34, 0.6), s = between(0.07, 0.15); blot.add(tube(1, 1, 0.03, 12), '#a5e02b', M(Math.cos(a) * d, 0, Math.sin(a) * d, 0, 0, 0, s, 1, s)); }
  const splats = new InstancedMesh(blot.geometry(), clay, N); splats.frustumCulled = false; g.add(splats);
  let killed = 0;
  const squash = new Vector3();
  return {
    update(t, dt) {
      list.forEach((n, i) => {
        if (n.dead > 0) {
          n.dead -= dt;
          ants.setMatrixAt(i, ground(n.x, n.z, n.ry, squash.set(0.8, 0.08, 0.8), 0.07, m));
          const k = n.dead > 1.4 ? (1.7 - n.dead) / 0.3 : Math.min(1, n.dead / 0.5);
          splats.setMatrixAt(i, ground(n.x, n.z, i, Math.max(0.001, k), 0.075, m));
          if (n.dead <= 0) { n.r = between(3.8, 4.4); n.a += between(0.6, 2.4); }
          return;
        }
        splats.setMatrixAt(i, ground(0, 0, 0, 0.0001, -1, m));
        n.r -= n.v * dt; if (n.r < 1.95) { n.r = between(3.9, 4.5); n.a += between(0.4, 2); }
        const w = n.a + Math.sin(t * 1.4 + i * 2) * 0.06;
        n.x = Math.sin(w) * n.r * 0.98 - 0.1; n.z = Math.cos(w) * n.r * 0.72 - 0.3;
        n.ry = w + Math.PI + Math.cos(t * 1.4 + i * 2) * 0.35;
        const grow = clamp((4.4 - n.r) * 3, 0, 1);
        ants.setMatrixAt(i, ground(n.x, n.z, n.ry + Math.sin(t * 22 + i) * 0.06, 0.62 * grow, 0.06 + Math.abs(Math.sin(t * 11 + i)) * 0.02, m));
      });
      ants.instanceMatrix.needsUpdate = splats.instanceMatrix.needsUpdate = true;
      ground(2.15 + Math.sin(t * 0.5) * 0.25, 1.35, -2.1 + Math.sin(t * 0.7) * 0.25, 1.5, 0.06 + Math.abs(Math.sin(t * 5)) * 0.04, queen.matrix);
      queen.matrixWorldNeedsUpdate = true;
    },
    poke({ x, y, toScreen }) {
      let best = null, bd = 46;
      for (const n of list) {
        if (n.dead > 0) continue;
        const [sx, sy] = toScreen(new Vector3().setFromMatrixPosition(ground(n.x, n.z, 0, 1, 0.2, m)));
        const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = n; }
      }
      if (!best) return null;
      best.dead = 1.7; killed++;
      return { kind: 'ant', count: killed };
    },
  };
}

/* ----------------------------------------------------------- 2. hex garden */

function hexGarden(g, kit, { clay, eased }) {
  const COL = ['#8fdcb2', '#4fc3f7', '#6674d8', '#b455cc', '#f0467f', '#ff7a45', '#ffca2b'].map(c => new Color(c));
  const one = new Kit(), hex = (r, h) => new CylinderGeometry(r, r * 1.02, h, 6);
  one.add(hex(0.5, 0.34), '#c4c4c4', M(0, 0)).add(hex(0.31, 0.04), '#ffffff', M(0, 0.18));
  const cells = [];
  for (let q = -4; q <= 4; q++) for (let r = -3; r <= 3; r++) if (Math.abs(q + r) <= 4 && Math.abs(q) <= 4) cells.push([q, r]);
  const S = 0.535, tiles = new InstancedMesh(one.geometry(), clay, cells.length);
  tiles.castShadow = tiles.receiveShadow = true; tiles.frustumCulled = false; g.add(tiles);
  const list = cells.map(([q, r], i) => {
    const x = S * Math.sqrt(3) * (q + r / 2), z = S * 1.5 * r - 0.1, k = Math.floor(rand() * 6);
    tiles.setColorAt(i, COL[k]);
    return { x, z, k, d: Math.hypot(x, z), hit: 9 };
  });
  // dark bed under the tiles
  const bed = new CylinderGeometry(4.35, 4.35, 0.06, 6, 1); bed.rotateY(Math.PI / 6);
  const bp = new PlaneGeometry(8.4, 6.2, 30, 24), pos = bp.attributes.position, m = new Matrix4(), v = new Vector3();
  for (let i = 0; i < pos.count; i++) { let x = pos.getX(i), z = -pos.getY(i); const lim = 4.15 - Math.abs(z) * 0.52; x = clamp(x, -lim, lim); v.setFromMatrixPosition(ground(x, z - 0.1, 0, 1, 0.03, m)); pos.setXYZ(i, v.x, v.y, v.z); }
  bp.computeVertexNormals(); kit.add(bp, '#142f37'); bed.dispose();

  // flowers: the petals are the game's own hexagons
  const flower = (x, z, h, s, petal, core) => {
    const f = new Group(), k = new Kit();
    k.add(tube(0.05, 0.07, h, 8), '#57b98a', M(0, h / 2));
    for (const side of [-1, 1]) k.add(BALL, '#57b98a', M(side * 0.26, h * 0.42, 0, 0, 0, side * 0.6, 0.28, 0.07, 0.13));
    const head = (r, n, tilt, c, off, y) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + off; k.add(hex(0.33, 0.1), c, M(0, h + y, 0, 0, a).multiply(M(0, 0, r, tilt)).multiply(M(0, 0, 0, 0, Math.PI / 6))); } };
    head(0.6, 6, 0.95, petal[0], 0, 0.12); head(0.36, 6, 0.6, petal[1], 0.52, 0.22);
    k.add(hex(0.3, 0.16), core, M(0, h + 0.2, 0.1, 0.5)).add(hex(0.17, 0.06), '#fff1b8', M(0, h + 0.29, 0.14, 0.5));
    f.add(k.mesh(clay)); f.applyMatrix4(ground(x, z, 0, s)); g.add(f); return f.children[0];
  };
  const blooms = [
    flower(0, -0.1, 2.0, 1.45, ['#f0467f', '#ff8fb1'], '#ffca2b'),
    flower(-1.75, -1.1, 1.7, 1, ['#ff7a45', '#ffab7d'], '#ffca2b'),
    flower(1.85, -0.9, 2.1, 0.95, ['#4fc3f7', '#a3e2ff'], '#ffca2b'),
    flower(2.6, 1.1, 1.0, 0.75, ['#b455cc', '#dca0ea'], '#ffca2b'),
    flower(-2.35, 1.25, 0.95, 0.7, ['#8fdcb2', '#d3f7e3'], '#ffca2b'),
  ];
  let wave = 9, wx = 0, wz = 0;
  const gold = COL[6], c = new Color();
  return {
    update(t, dt) {
      wave += dt;
      list.forEach((n, i) => {
        const idle = Math.max(0, Math.sin(n.d * 1.15 - t * 1.25)) ** 4 * 0.2;
        const d = Math.hypot(n.x - wx, n.z - wz), p = wave * 4.2 - d, hit = p > 0 && p < 1.6 ? Math.sin(p / 1.6 * Math.PI) : 0;
        n.hit = hit;
        tiles.setMatrixAt(i, ground(n.x, n.z, Math.PI / 6 * 0 + (hit ? hit * Math.PI / 3 : 0), 1, 0.14 + idle + hit * 0.55, m));
        tiles.setColorAt(i, hit > 0.02 ? c.copy(COL[n.k]).lerp(gold, hit) : COL[n.k]);
      });
      tiles.instanceMatrix.needsUpdate = true; tiles.instanceColor.needsUpdate = true;
      blooms.forEach((b, i) => { b.rotation.set(Math.sin(t * 0.9 + i) * 0.035 + eased.y * -0.05, 0, Math.sin(t * 1.1 + i * 1.7) * 0.05 - eased.x * 0.07); const s = 1 + (wave < 1.4 ? Math.sin(wave * 9) * 0.06 * (1.4 - wave) : 0); b.scale.setScalar(s); });
    },
    poke({ x, y, toScreen }) {
      let bd = 1e9;
      for (const n of list) { const [sx, sy] = toScreen(new Vector3().setFromMatrixPosition(ground(n.x, n.z, 0, 1, 0.3, m))); const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; wx = n.x; wz = n.z; } }
      if (bd > 160) return null;
      wave = 0; return { kind: 'bloom' };
    },
  };
}

/* -------------------------------------------------------- 3. ballot square */

function starShape(r) { const s = new Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + Math.PI / 2, d = i % 2 ? r * 0.382 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); } return s; }
function crescentShape(r) { const s = new Shape(); s.absarc(0, 0, r, 0.62, Math.PI * 2 - 0.62, false); const x = r * 0.26; s.absarc(x, 0, r * 0.8, Math.PI * 2 - 0.83, 0.83, true); return s; }

function ballotSquare(g, kit, { clay }) {
  const red = '#d4102c', deep = '#a30b20', cream = '#fffaf2';
  const base = kit.in(ground(0, -0.4));
  base.add(rbox(5.2, 0.5, 3.8, 0.1), '#e2cdb6', M(0, 0.02)).add(rbox(4.3, 0.42, 3.1, 0.1), '#f9efe2', M(0, 0.36));
  const top = 0.57;
  base.add(rbox(3.2, 2.3, 2.1, 0.16), cream, M(0, top + 1.15)).add(rbox(3.5, 0.34, 2.4, 0.12), red, M(0, top + 2.42)).add(rbox(1.7, 0.05, 0.34, 0.02), '#3a0710', M(0, top + 2.59));
  base.add(rbox(3.3, 0.22, 2.2, 0.08), red, M(0, top + 0.12));
  const ex = { depth: 0.09, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 40 };
  base.add(new ExtrudeGeometry(crescentShape(0.62), ex), red, M(-0.22, top + 1.25, 1.04)).add(new ExtrudeGeometry(starShape(0.33), ex), red, M(0.55, top + 1.25, 1.04, 0, 0, 0.3));

  // people queueing from both sides
  const skin = ['#f2c7a0', '#d99a6c', '#a86b42', '#f7d8bd'], cloth = ['#1b3a6b', '#d4102c', '#f2a33a', '#2b8a6f', '#6b4aa8', '#e8e2d8', '#333c48'];
  const peg = new Kit().add(new CapsuleGeometry(0.17, 0.34, 6, 14), '#ffffff', M(0, 0.34)).geometry(), head = new Kit().add(BALL, '#ffffff', M(0, 0.8, 0, 0, 0, 0, 0.165)).geometry();
  const N = 15, bodies = new InstancedMesh(peg, clay, N), heads = new InstancedMesh(head, clay, N);
  for (const o of [bodies, heads]) { o.castShadow = true; o.frustumCulled = false; g.add(o); }
  const folk = Array.from({ length: N }, (_, i) => { const left = i < 8, k = left ? i : i - 8; bodies.setColorAt(i, new Color(cloth[(i * 3) % 7])); heads.setColorAt(i, new Color(skin[i % 4])); return { x: (left ? -1 : 1) * (0.75 + k * 0.52), z: 2.05 + Math.sin(k * 0.8) * 0.25, ry: left ? 1.4 : -1.4, p: between(0, 6) }; });

  // flags
  const flagTex = canvasTexture(300, 200, (c, w, h) => {
    c.fillStyle = '#e30a17'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.beginPath(); c.arc(100, 100, 50, 0, 7); c.fill();
    c.fillStyle = '#e30a17'; c.beginPath(); c.arc(112.5, 100, 40, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + Math.PI, r = i % 2 ? 9.6 : 25; c.lineTo(166 + Math.cos(a) * r, 100 + Math.sin(a) * r); } c.fill();
  });
  const flags = [-2.55, 2.45].map((x, i) => {
    const m = ground(x, -1.7), p = kit.in(m), h = 4.3;
    p.add(tube(0.045, 0.06, h, 8), '#ffffff', M(0, h / 2)).add(BALL, '#ffcf3f', M(0, h + 0.05, 0, 0, 0, 0, 0.11));
    const f = new Mesh(new PlaneGeometry(1.8, 1.2, 18, 6), new MeshStandardMaterial({ map: flagTex, side: DoubleSide, roughness: 0.9 }));
    f.geometry.translate(0.95, h - 0.72, 0); f.applyMatrix4(m); f.castShadow = true; g.add(f);
    return { pos: f.geometry.attributes.position, home: f.geometry.attributes.position.array.slice(), p: i };
  });

  // ballots gliding into the slot
  const env = new Kit().add(rbox(1.15, 0.76, 0.05, 0.03), '#ffffff').add(rbox(0.2, 0.2, 0.06, 0.02), red, M(0.36, 0.18));
  rod(env, [-0.55, 0.36, 0.028], [0, 0.0, 0.034], 0.014, '#d9cdbd', 5); rod(env, [0.55, 0.36, 0.028], [0, 0.0, 0.034], 0.014, '#d9cdbd', 5);
  const eg = env.geometry(), holder = new Group(); holder.applyMatrix4(ground(0, -0.4)); g.add(holder);
  const votes = [0, 0.34, 0.67].map(p => { const e = new Mesh(eg, clay); e.castShadow = true; holder.add(e); return { e, p, side: p > 0.5 ? -1 : 1, once: false }; });
  const m = new Matrix4();
  return {
    update(t, dt) {
      for (const n of votes) {
        n.p += dt * 0.24; if (n.p > 1) { if (n.once) { holder.remove(n.e); n.gone = true; continue; } n.p -= 1; n.side *= -1; }
        const u = n.p, drop = smoothstep(u, 0.62, 0.95), a = 1 - smoothstep(u, 0, 0.66);
        n.e.position.set(n.side * a * 3.4, top + 3.55 + Math.sin(a * 2.6) * 1.1 - drop * 1.75, a * 1.2);
        n.e.rotation.set(a * 0.8 * Math.sin(t * 3 + n.side), a * n.side * 1.4, a * n.side * -0.7 + Math.PI * 0);
        n.e.scale.setScalar(smoothstep(u, 0, 0.12) * (u > 0.94 ? 1 - (u - 0.94) / 0.06 : 1) || 0.001);
      }
      for (let i = votes.length; i--;) if (votes[i].gone) votes.splice(i, 1);
      folk.forEach((f, i) => { const hop = Math.max(0, Math.sin(t * 2.2 + f.p)) ** 6 * 0.14; ground(f.x, f.z, f.ry, 1.05, hop, m); bodies.setMatrixAt(i, m); heads.setMatrixAt(i, m); });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      for (const f of flags) { for (let i = 0; i < f.pos.count; i++) { const x = f.home[i * 3]; f.pos.setZ(i, Math.sin(x * 3.6 - t * 4.2 + f.p) * 0.13 * x); } f.pos.needsUpdate = true; }
    },
    poke() { if (votes.length < 12) { const e = new Mesh(eg, clay); e.castShadow = true; holder.add(e); votes.push({ e, p: 0.05, side: Math.random() > 0.5 ? 1 : -1, once: true }); } return { kind: 'vote' }; },
  };
}

/* -------------------------------------------------------- 4. barber street */

function barberStreet(g, kit, { clay, loader }) {
  const blue = '#1e88e5', navy = '#12365c', cream = '#fff8ec';
  const shop = (x, z, ry, s, wall, trim, stripe, w = 2.7) => {
    const b = kit.in(ground(x, z, ry, s));
    b.add(rbox(w, 2.3, 1.9, 0.1), wall, M(0, 1.12)).add(rbox(w + 0.22, 0.2, 2.1, 0.07), trim, M(0, 2.32)).add(rbox(w + 0.1, 0.22, 2, 0.05), trim, M(0, 0.08));
    b.add(rbox(w * 0.52, 1.02, 0.08, 0.05), trim, M(-w * 0.17, 1.0, 0.95)).add(rbox(w * 0.46, 0.88, 0.08, 0.03), '#bfe6fb', M(-w * 0.17, 1.0, 0.98));
    b.add(rbox(0.1, 0.8, 0.02, 0.01), '#e8f7ff', M(-w * 0.25, 1.02, 1.03, 0, 0, -0.4));
    b.add(rbox(0.66, 1.4, 0.08, 0.05), trim, M(w * 0.3, 0.82, 0.95)).add(rbox(0.48, 0.82, 0.08, 0.03), '#bfe6fb', M(w * 0.3, 1.02, 0.98)).add(BALL, '#ffcf3f', M(w * 0.3 + 0.2, 0.72, 1.02, 0, 0, 0, 0.045));
    const n = 9; for (let i = 0; i < n; i++) b.add(rbox(w / n + 0.005, 0.07, 0.82, 0.03), i % 2 ? '#ffffff' : stripe, M(-w / 2 + (i + 0.5) * w / n, 1.78, 1.28, 0.5));
    return b;
  };
  const s1 = shop(0.15, -0.9, 0, 1.28, cream, navy, blue);
  s1.add(rbox(1.5, 0.16, 0.2, 0.05), navy, M(0, 2.46, 0.5));
  shop(3.15, -1.7, -0.35, 0.95, '#ff9fb2', '#8c2f4d', '#e8467c', 2.2);
  shop(-2.75, -2.15, 0.3, 0.9, '#9be0c8', '#17624f', '#2b9e7c', 2.1);

  // round sign with the app icon
  const tex = loader.load('./assets/apps/randevu/icon.webp'); tex.colorSpace = SRGBColorSpace;
  const sign = new Group(), disc = new Mesh(new CircleGeometry(0.62, 40), new MeshBasicMaterial({ map: tex })); disc.position.z = 0.09;
  const rimKit = new Kit().add(new CylinderGeometry(0.7, 0.7, 0.16, 40), '#ffffff', M(0, 0, 0, Math.PI / 2)); sign.add(rimKit.mesh(clay), disc);
  const sh = new Group(); sh.applyMatrix4(ground(0.15, -0.9, 0, 1.28)); sign.position.set(0, 3.02, 0.5); sh.add(sign); g.add(sh);

  // barber pole
  const spiral = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, w); for (const [o, col] of [[0, '#e0243f'], [64, '#1769c2']]) { c.fillStyle = col; for (const d of [-128, 0, 128]) { c.beginPath(); c.moveTo(0, o + d); c.lineTo(w, o + d - 128); c.lineTo(w, o + d - 100); c.lineTo(0, o + d + 28); c.fill(); } } });
  spiral.wrapS = spiral.wrapT = RepeatWrapping; spiral.repeat.set(1, 2);
  const pm = ground(2.0, 0.95, 0, 1.05), pk = kit.in(pm);
  pk.add(tube(0.42, 0.5, 0.22, 24), '#e9eef2', M(0, 0.1)).add(tube(0.2, 0.28, 0.4, 20), '#c3ccd4', M(0, 0.4)).add(tube(0.37, 0.37, 0.14, 24), '#e9eef2', M(0, 0.66))
    .add(tube(0.37, 0.37, 0.14, 24), '#e9eef2', M(0, 2.5)).add(BALL, '#ffffff', M(0, 2.78, 0, 0, 0, 0, 0.3));
  const pole = new Mesh(new CylinderGeometry(0.3, 0.3, 1.75, 28, 1, true), new MeshStandardMaterial({ map: spiral, roughness: 0.25 })); pole.castShadow = true;
  const pg = new Group(); pg.applyMatrix4(pm); pole.position.y = 1.58; pg.add(pole); g.add(pg);

  // giant scissors, snipping
  const half = flip => {
    const k = new Kit(), bl = new Shape(); bl.moveTo(-0.12, 0); bl.lineTo(0.13, 0); bl.quadraticCurveTo(0.14, 1.1, -0.06, 1.75); bl.lineTo(-0.12, 1.6);
    k.add(new ExtrudeGeometry(bl, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }), '#dfe7ee', M(0, 0, flip * 0.04 - 0.025, 0, flip > 0 ? 0 : Math.PI, 0));
    rod(k, [0, 0.05, flip * 0.04], [flip * -0.2, -0.5, flip * 0.04], 0.07, '#e0243f', 10);
    k.add(new TorusGeometry(0.27, 0.075, 10, 26), '#e0243f', M(flip * -0.34, -0.78, flip * 0.04)); return k.mesh(clay);
  };
  const sc = new Group(), a = half(1), b = half(-1), bolt = new Kit().add(tube(0.075, 0.075, 0.2, 14), '#ffcf3f', M(0, 0, 0, Math.PI / 2)).mesh(clay); sc.add(a, b, bolt);
  const sw = new Group(); sw.applyMatrix4(ground(-2.15, 0.85, 0.25, 1.15)); sc.position.y = 1.15; sc.rotation.z = 0.22; sw.add(sc); g.add(sw);

  // map pins
  const pin = new Kit(); const drop = []; for (let i = 0; i <= 10; i++) drop.push(i);
  pin.add(new ConeGeometry(0.3, 0.72, 22), '#f0323c', M(0, 0.36, 0, Math.PI)).add(BALL, '#f0323c', M(0, 0.84, 0, 0, 0, 0, 0.36)).add(BALL, '#ffffff', M(0, 0.86, 0.24, 0, 0, 0, 0.17));
  const pgm = pin.geometry(), pins = [[3.15, -1.7, 2.7], [-2.75, -2.15, 2.6], [-0.6, 1.7, 0.25]].map(([x, z, h], i) => { const o = new Group(); o.applyMatrix4(ground(x, z, 0, i === 2 ? 0.8 : 0.85)); const p = new Mesh(pgm, clay); p.castShadow = true; o.add(p); g.add(o); return { p, h, i }; });
  let snip = 0;
  return {
    update(t, dt) {
      spiral.offset.y = -t * 0.28; pole.rotation.y = t * 0.6; snip = Math.max(0, snip - dt);
      const o = snip > 0 ? Math.abs(Math.sin(t * 16)) * 0.4 : 0.13 + Math.max(0, Math.sin(t * 1.8)) * 0.24; a.rotation.z = o; b.rotation.z = -o;
      pins.forEach(({ p, h, i }) => { p.position.y = h + Math.abs(Math.sin(t * 2 + i * 1.2)) * 0.34; p.rotation.y = Math.sin(t + i) * 0.5; });
      sign.rotation.y = Math.sin(t * 0.8) * 0.28;
    },
    poke() { snip = 1; return { kind: 'snip' }; },
  };
}

/* ------------------------------------------------------- 5. calendar tower */

function calendarTower(g, kit, { clay, glow, loader }) {
  const wall = '#e9eff4', navy = '#1b2a38';
  const base = ground(0, -0.6), b = kit.in(base), W = 3.3, H = 4.9;
  b.add(rbox(W + 0.5, 0.24, 2.4, 0.08), '#8ea3b5', M(0, 0.1)).add(rbox(W, H, 1.9, 0.14), wall, M(0, H / 2 + 0.1)).add(rbox(W + 0.02, 0.92, 1.92, 0.14), '#e0314b', M(0, H - 0.32));
  for (const x of [-0.95, 0.95]) b.add(new TorusGeometry(0.2, 0.06, 10, 24), '#c9d4dd', M(x, H + 0.22, 0.6, 0, Math.PI / 2, 0)).add(tube(0.12, 0.12, 0.05, 16), '#7c1626', M(x, H + 0.0, 0.97, Math.PI / 2));
  b.add(rbox(0.8, 0.86, 0.08, 0.04), navy, M(0, 0.6, 0.95));

  // windows are calendar slots: free, booked, waiting
  const COLS = 6, ROWS = 6, slot = new InstancedMesh(new RoundedBoxGeometry(0.4, 0.44, 0.07, 2, 0.04), new MeshBasicMaterial(), COLS * ROWS);
  const free = new Color('#c5d2dd'), booked = new Color('#2fd07a'), wait = new Color('#ffa726'), mine = new Color('#2f9bff'), cells = [], m = new Matrix4();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const door = r === 0 && (c === 2 || c === 3), i = r * COLS + c;
    slot.setMatrixAt(i, door ? new Matrix4().makeScale(0, 0, 0) : base.clone().multiply(M((c - (COLS - 1) / 2) * 0.5, 0.62 + r * 0.6, 0.96)));
    const k = rand(); cells.push({ now: free.clone(), want: k < 0.42 ? booked : k < 0.6 ? wait : k < 0.68 ? mine : free }); slot.setColorAt(i, free);
  }
  slot.frustumCulled = false; g.add(slot);
  const tex = loader.load('./assets/apps/isyerim/icon.webp'); tex.colorSpace = SRGBColorSpace;
  const logo = new Mesh(new PlaneGeometry(0.74, 0.74), new MeshBasicMaterial({ map: tex })); logo.applyMatrix4(base.clone().multiply(M(0, H - 0.32, 0.975))); g.add(logo);

  // neighbours with the lights on
  const lights = new Kit();
  const block = (x, z, w, h, d, c, ry) => {
    const bm = ground(x, z, ry), o = kit.in(bm); o.add(rbox(w, h, d, 0.08), c, M(0, h / 2)).add(rbox(w + 0.12, 0.12, d + 0.12, 0.04), navy, M(0, h));
    for (let yy = 0.5; yy < h - 0.3; yy += 0.5) for (let xx = -w / 2 + 0.32; xx < w / 2 - 0.2; xx += 0.42) if (rand() > 0.3) lights.add(new BoxGeometry(0.22, 0.27, 0.03), pick(['#ffd98a', '#ffe9b8', '#ffc65c']), bm.clone().multiply(M(xx, yy, d / 2 + 0.01)));
  };
  block(-2.75, -1.3, 1.5, 3.1, 1.4, '#5b7f9f', 0.14); block(-3.9, -2.2, 1.2, 2.0, 1.2, '#86a3ba', 0.2); block(2.75, -1.9, 1.45, 3.7, 1.4, '#3f6f9a', -0.16); block(-1.95, -2.9, 1.3, 4.2, 1.2, '#36536d', 0.1); block(1.6, -3.0, 1.2, 4.6, 1.2, '#4b6c88', -0.1);
  for (const x of [-2.35, -0.95, 1.5, 2.5]) { const l = ground(x, 2.2), o = kit.in(l); o.add(tube(0.035, 0.05, 1.35, 8), '#0f1a24', M(0, 0.68)).add(tube(0.17, 0.06, 0.1, 14), '#0f1a24', M(0, 1.5)); lights.add(BALL, '#ffe2a0', l.clone().multiply(M(0, 1.4, 0, 0, 0, 0, 0.12))); }
  g.add(new Mesh(lights.geometry(), glow));

  // desk bell out front: ring it and the day fills up
  const bell = new Group(), bk = new Kit(); bk.add(tube(0.5, 0.56, 0.12, 30), navy, M(0, 0.06)).add(new SphereGeometry(0.44, 28, 14, 0, 6.283, 0, 1.57), '#ffcf3f', M(0, 0.14)).add(tube(0.05, 0.05, 0.14, 10), '#b78a12', M(0, 0.62)).add(BALL, '#ffcf3f', M(0, 0.72, 0, 0, 0, 0, 0.085));
  const bm = bk.mesh(clay); bell.applyMatrix4(ground(0.3, 1.5, 0, 1.05)); bell.add(bm); g.add(bell);
  let next = 0, ring = 0;
  return {
    update(t, dt) {
      next -= dt; if (next < 0) { next = 0.5; pickCell(); }
      ring = Math.max(0, ring - dt); bm.rotation.z = Math.sin(t * 46) * ring * 0.14;
      cells.forEach((c, i) => slot.setColorAt(i, c.now.lerp(c.want, 1 - Math.exp(-dt * 7)))); slot.instanceColor.needsUpdate = true;
    },
    poke() { ring = 0.7; cells.forEach((c, i) => { const r = Math.random(); c.want = r < 0.62 ? booked : r < 0.8 ? wait : r < 0.9 ? mine : free; }); return { kind: 'bell' }; },
  };
  function pickCell() { const c = cells[Math.floor(Math.random() * cells.length)], r = Math.random(); c.want = r < 0.45 ? booked : r < 0.62 ? wait : r < 0.7 ? mine : free; }
}

/* --------------------------------------------------------- 6. observatory */

function heartShape(s) { const h = new Shape(); h.moveTo(0, -0.95 * s); h.bezierCurveTo(-1.5 * s, 0.1 * s, -0.85 * s, 1.15 * s, 0, 0.45 * s); h.bezierCurveTo(0.85 * s, 1.15 * s, 1.5 * s, 0.1 * s, 0, -0.95 * s); return h; }

function observatory(g, kit, { clay, eased }) {
  const white = '#fff6ee', violet = '#4c14a3', coral = '#ff5a4e';
  const o = kit.in(ground(1.9, -1.7, -0.2, 1.1));
  o.add(tube(1.25, 1.35, 1.5, 36), white, M(0, 0.75)).add(tube(1.36, 1.36, 0.18, 36), coral, M(0, 1.52)).add(new SphereGeometry(1.24, 36, 18, 0, 6.283, 0, 1.57), '#ffd1b0', M(0, 1.58));
  o.add(new TorusGeometry(1.26, 0.13, 8, 30, 1.45), violet, M(0, 1.6, 0, 0, -1.1, 0)).add(rbox(0.6, 0.95, 0.12, 0.05), violet, M(0, 0.52, 1.3));
  for (const a of [-0.75, 0.75]) o.add(rbox(0.34, 0.42, 0.1, 0.05), '#ffb054', M(Math.sin(a) * 1.3, 0.85, Math.cos(a) * 1.3, 0, a));

  // telescope on a tripod, follows the pointer
  const st = ground(-0.75, 0.15, 0, 1.3), stand = kit.in(st);
  const legs = new Kit(); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.5; rod(legs, [0, 1.62, 0], [Math.sin(a) * 0.82, 0.02, Math.cos(a) * 0.82], 0.06, '#8a4a1f', 8); } legs.add(tube(0.17, 0.17, 0.2, 18), violet, M(0, 1.64)).add(new TorusGeometry(0.42, 0.03, 8, 24), '#8a4a1f', M(0, 0.8, 0, 1.57));
  const lg = new Group(); lg.applyMatrix4(st); lg.add(legs.mesh(clay)); stand.add(tube(0.95, 1.0, 0.06, 40), '#8d4bf0', M(0, 0.02));
  const yaw = new Group(), tk = new Kit(), X = (y, l, r1, r2, c) => tk.add(new CylinderGeometry(r1, r2, l, 30), c, M(0, 0, y, Math.PI / 2));
  X(0.3, 1.9, 0.33, 0.27, white); X(1.32, 0.26, 0.4, 0.38, coral); X(-0.75, 0.3, 0.29, 0.29, coral); X(-1.02, 0.4, 0.17, 0.2, white); X(-1.28, 0.16, 0.22, 0.2, violet); X(0.45, 0.1, 0.355, 0.35, '#ffb054'); X(1.452, 0.02, 0.33, 0.33, '#8ad8ff');
  tk.add(new CylinderGeometry(0.07, 0.07, 0.8, 14), violet, M(0, 0.42, -0.1, Math.PI / 2));
  yaw.add(tk.mesh(clay)); yaw.position.y = 1.95; yaw.rotation.order = 'YXZ'; lg.add(yaw); g.add(lg);

  // hearts, followers and comments drifting past the lens
  const thick = { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 18 };
  const heart = new Kit().add(new ExtrudeGeometry(heartShape(0.36), thick), '#ff3d6e', M(0, 0, -0.08)).geometry();
  const person = new Kit().add(new CylinderGeometry(0.46, 0.46, 0.14, 36), '#ffffff', M(0, 0, 0, 1.57)).add(new CylinderGeometry(0.39, 0.39, 0.15, 36), '#a05cff', M(0, 0, 0, 1.57)).add(BALL, '#ffffff', M(0, 0.1, 0.08, 0, 0, 0, 0.135, 0.135, 0.05)).add(new SphereGeometry(0.24, 20, 10, 0, 6.283, 0, 1.57), '#ffffff', M(0, -0.24, 0.08, 0, 0, 0, 1, 0.9, 0.22)).geometry();
  const chat = new Kit().add(rbox(0.95, 0.64, 0.18, 0.09), '#ffffff').add(new ConeGeometry(0.13, 0.26, 4), '#ffffff', M(-0.2, -0.38, 0, Math.PI, 0.78, 0)); for (const x of [-0.24, 0, 0.24]) chat.add(BALL, violet, M(x, 0, 0.09, 0, 0, 0, 0.065, 0.065, 0.03));
  const kinds = [heart, person, chat.geometry()], floats = new Group(); g.add(floats);
  const items = Array.from({ length: 9 }, (_, i) => { const e = new Mesh(kinds[i % 3], clay); e.castShadow = true; floats.add(e); return { e, a: i / 9 * 6.283, r: 2.5 + (i % 2) * 0.9, h: 3.4 + (i % 4) * 0.5, s: between(0.62, 0.95), pop: 0, v: 0 }; });
  let burst = 9;
  return {
    update(t, dt) {
      yaw.rotation.y = damp(yaw.rotation.y, 0.75 + eased.x * 1.15, 5, dt); yaw.rotation.x = damp(yaw.rotation.x, -0.42 - eased.y * 0.42, 5, dt);
      burst += dt; const b = burst < 1.6 ? Math.sin(burst / 1.6 * Math.PI) : 0;
      for (const n of items) { const a = n.a + t * 0.17 + b * 1.2; n.e.position.set(Math.sin(a) * (n.r + b) - 0.1, R + n.h + Math.sin(t * 1.1 + n.a * 3) * 0.2 + b * 0.6, Math.cos(a) * 1.5 - 0.3); n.e.rotation.set(0, Math.sin(t * 0.8 + n.a) * 0.45 + b * 6, Math.sin(t + n.a) * 0.12); n.e.scale.setScalar(n.s * (1 + b * 0.35)); }
    },
    poke() { burst = 0; return { kind: 'heart' }; },
  };
}

/* ------------------------------------------------------------- 7. orchard */

function orchard(g, kit, { clay }) {
  const tm = ground(-0.2, -0.9, 0, 1.25), t0 = kit.in(tm), bark = '#7a4a2b';
  t0.add(new CylinderGeometry(0.3, 0.5, 2.1, 12), bark, M(0, 1.0)); for (const a of [0.4, 2.2, 4.1]) t0.add(new ConeGeometry(0.2, 0.7, 8), bark, M(Math.sin(a) * 0.42, 0.16, Math.cos(a) * 0.42, 1.1, a, 0, 1, 1, 1));
  const tk = new Kit(); rod(tk, [0, 1.6, 0], [0.9, 2.5, 0.2], 0.13, bark); rod(tk, [0, 1.5, 0], [-0.9, 2.4, 0.1], 0.13, bark);
  const crown = [[0, 3.3, 0, 1.25, 0], [1.1, 2.85, 0.15, 0.92, 1], [-1.12, 2.8, 0.1, 0.95, 1], [0.55, 3.75, -0.1, 0.85, 2], [-0.6, 3.75, 0, 0.82, 2], [0.1, 2.65, 0.6, 0.8, 1]];
  const green = ['#3c9f3a', '#55b844', '#6fcb4c']; crown.forEach(([x, y, z, s, c]) => tk.add(new IcosahedronGeometry(1, 3), green[c], M(x, y, z, 0, 0, 0, s, s * 0.86, s)));
  const tree3 = new Group(), tmesh = tk.mesh(clay); tree3.applyMatrix4(tm); tree3.add(tmesh); g.add(tree3);

  const ak = new Kit().add(BALL, '#e01f2d', M(0, 0, 0, 0, 0, 0, 0.2, 0.185, 0.2)).add(BALL, '#ff7d7d', M(-0.08, 0.08, 0.14, 0, 0, 0, 0.045, 0.06, 0.03)).add(tube(0.018, 0.022, 0.14, 6), '#5b3418', M(0, 0.22, 0, 0, 0, 0.2)).add(BALL, '#49a83e', M(0.08, 0.24, 0, 0, 0, 0.4, 0.09, 0.02, 0.045));
  const spots = [[-1.45, 2.75, 0.85], [-0.75, 3.2, 1.0], [0.05, 2.9, 1.35], [0.75, 3.25, 1.0], [1.5, 2.8, 0.85], [-1.05, 2.2, 0.75], [0.5, 2.2, 1.15], [-0.35, 3.9, 0.95], [0.45, 4.05, 0.7], [1.15, 3.6, 0.6], [-1.15, 3.6, 0.55], [-0.35, 2.3, 1.25], [1.2, 2.25, 0.7]];
  const apples = new InstancedMesh(ak.geometry(), clay, spots.length); apples.castShadow = true; apples.frustumCulled = false; tree3.add(apples);
  const fruit = spots.map(p => ({ p, f: -1, v: 0, y: p[1], x: 0, g: 1 }));

  // pie cooling on a stump
  const pm = kit.in(ground(1.95, 0.95, 0.2, 1.12));
  pm.add(tube(0.92, 1.05, 0.72, 22), '#8a5630', M(0, 0.34)).add(tube(0.84, 0.84, 0.03, 22), '#e0b27a', M(0, 0.71)).add(tube(0.5, 0.5, 0.034, 20), '#cf9a5e', M(0, 0.711));
  pm.add(tube(0.82, 0.6, 0.24, 36), '#cfd8df', M(0, 0.86)).add(tube(0.74, 0.74, 0.1, 36), '#b3321f', M(0, 0.96)).add(new TorusGeometry(0.76, 0.1, 10, 40), '#e0a047', M(0, 1.0, 0, 1.57));
  for (let i = -2; i <= 2; i++) { const l = Math.sqrt(0.56 - (i * 0.26) ** 2) * 2; pm.add(rbox(0.13, 0.06, l, 0.02), '#eeb65c', M(i * 0.26, 1.04)).add(rbox(l, 0.06, 0.13, 0.02), '#e8ab4e', M(0, 1.08, i * 0.26)); }

  // letter tiles: guess the word
  const word = 'APPLE', tiles = [...word].map((ch, i) => {
    const tex = canvasTexture(128, 128, (c, w) => { c.fillStyle = '#f7b733'; c.fillRect(0, 0, w, w); c.fillStyle = '#5b2a0c'; c.font = '900 92px "Anybody", "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, w / 2, w / 2 + 8); });
    const o = new Group(), b = new Kit().add(rbox(0.64, 0.64, 0.22, 0.07), '#f7b733').mesh(clay), f = new Mesh(new PlaneGeometry(0.5, 0.5), new MeshBasicMaterial({ map: tex })); f.position.z = 0.112; b.add(f);
    o.applyMatrix4(ground(-2.75 + i * 0.7, 1.75 - Math.abs(i - 2) * 0.05, 0)); b.position.y = 0.34; o.add(b); g.add(o); return b;
  });
  for (let i = 0; i < 26; i++) { const f = kit.in(ground(between(-3.6, 3.6), between(0.6, 3.9), 0, between(0.5, 0.9))), c = pick(['#ffffff', '#ff8fb1', '#ffd93b']); f.add(tube(0.02, 0.02, 0.24, 5), '#1f7a36', M(0, 0.12)); for (let k = 0; k < 5; k++) f.add(BALL, c, M(Math.sin(k * 1.257) * 0.08, 0.26, Math.cos(k * 1.257) * 0.08, 0, 0, 0, 0.065, 0.03, 0.065)); f.add(BALL, '#ffab2e', M(0, 0.28, 0, 0, 0, 0, 0.045)); }

  const m = new Matrix4(); let wait = 1.2, shake = 0, jump = 9;
  const drop = n => { if (n.f < 0) { n.f = 0; n.v = 0; n.x = 0; } };
  return {
    update(t, dt) {
      wait -= dt; if (wait < 0) { wait = between(1.4, 2.6); drop(fruit[Math.floor(Math.random() * fruit.length)]); }
      shake = Math.max(0, shake - dt); jump += dt; tmesh.rotation.z = Math.sin(t * 1.1) * 0.012 + Math.sin(t * 30) * 0.03 * shake;
      fruit.forEach((n, i) => {
        if (n.f >= 0) { n.f += dt; n.v -= 9 * dt; n.y += n.v * dt; n.x += dt * 0.35 * (n.p[0] > 0 ? 1 : -1); if (n.y < 0.17) { n.y = 0.17; n.v *= -0.42; } if (n.f > 3) { n.f = -1; n.y = n.p[1]; n.x = 0; n.g = 0; } } else n.g = Math.min(1, n.g + dt * 0.8);
        apples.setMatrixAt(i, m.copy(M(n.p[0] + n.x, n.y + (n.f < 0 ? Math.sin(t * 1.6 + i) * 0.015 : 0), n.p[2] + (n.f >= 0 ? Math.min(n.f, 1) * 0.5 : 0), 0, 0, n.f >= 0 ? -n.x * 4 : Math.sin(t * 1.3 + i) * 0.1, Math.max(0.01, n.f > 2.6 ? (3 - n.f) / 0.4 : n.g))));
      });
      apples.instanceMatrix.needsUpdate = true;
      tiles.forEach((b, i) => { const p = jump * 3.4 - i * 0.35, h = p > 0 && p < 1 ? Math.sin(p * Math.PI) : Math.max(0, Math.sin(t * 1.5 - i * 0.5)) ** 12 * 0.35; b.position.y = 0.34 + h * 0.7; b.rotation.y = p > 0 && p < 1 ? p * Math.PI * 2 : 0; });
    },
    poke() { shake = 0.8; jump = 0; fruit.filter((_, i) => i % 3 === 0 || Math.random() > 0.6).forEach(drop); return { kind: 'apple' }; },
  };
}

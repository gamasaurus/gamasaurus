// Homepage WebGL experience: hero voxel bust, project cards, About/Experience/Contact stage.
// Ported from the standalone prototype. Everything lives inside startExperience() so React can
// mount and unmount it cleanly (the returned function tears it all down).
import * as THREE from 'three';
import Lenis from 'lenis';

THREE.ColorManagement.enabled = false;

export function startExperience(root, DATA) {
  let dead = false, rafId = 0;
  const listeners = [], intervals = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); listeners.push([target, type, fn, opts]); };
  const trackInterval = (fn, ms) => { const id = setInterval(fn, ms); intervals.push(id); return id; };

  /* =========================================================
     Shared state + small helpers
     ========================================================= */
  const $ = s => root.querySelector(s);
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mouse = { x: 0, y: 0, vx: 0, vy: 0, has: false };
  on(window, 'pointermove', e => {
    const nx = e.clientX / innerWidth * 2 - 1, ny = e.clientY / innerHeight * 2 - 1;
    mouse.vx = nx - mouse.x; mouse.vy = ny - mouse.y; mouse.x = nx; mouse.y = ny; mouse.has = true;
  });
  let glitchKick = 0;
  const kick = v => glitchKick = Math.max(glitchKick, v);
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ---------- Text scramble ---------- */
  const GLYPHS = '!<>-_\\/[]{}=+*^?#01█▓▒░XZ';
  function scramble(el, dur = 22) {
    if (!el) return;
    if (!el.dataset.final) el.dataset.final = el.innerHTML;
    const html = el.dataset.final, fin = html.replace(/<br\s*\/?>/g, '\n');
    let f = 0; clearInterval(el._sc);
    el._sc = trackInterval(() => {
      f++; const shown = f / dur * fin.length * 1.15; let out = '';
      for (let i = 0; i < fin.length; i++) { const ch = fin[i]; out += (i < shown - 3 || ch === ' ' || ch === '\n') ? ch : (i < shown ? GLYPHS[Math.random() * GLYPHS.length | 0] : ''); }
      el.innerHTML = out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
      if (f >= dur) { clearInterval(el._sc); el.innerHTML = html; }
    }, 28);
  }

  /* ---------- Typewriter ---------- */
  function typeBlock(root) {
    if (root._typed) return; root._typed = true;
    const els = [...root.querySelectorAll('.type')]; let idx = 0;
    const next = () => { if (idx >= els.length) return; const el = els[idx++], txt = el.dataset.text; let i = 0;
      const step = () => { el.textContent = txt.slice(0, i) + (i < txt.length ? '█' : ''); if (i++ < txt.length) setTimeout(step, 10 + Math.random() * 16); else next(); }; step(); };
    next();
  }

  /* ---------- Smooth scroll (Lenis) ---------- */
  const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1 });
  root.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href'); if (id.length < 2) { e.preventDefault(); return; }
    const t = $(id); if (!t) return; e.preventDefault(); kick(0.6);
    lenis ? lenis.scrollTo(t, { duration: 2 }) : t.scrollIntoView({ behavior: 'smooth' });
  }));

  /* ---------- Menu ---------- */
  const menu = $('#menu');
  $('#openMenu').onclick = () => {
    menu.classList.add('open'); kick(0.5);
    menu.querySelectorAll('.mlist > a').forEach((a, i) => { a.style.animationDelay = i * 45 + 'ms'; setTimeout(() => scramble(a.querySelector('[data-scramble]'), 14), i * 45); });
  };
  const closeMenu = () => { if (!menu.classList.contains('open')) return; menu.classList.remove('open'); kick(0.3); };
  $('#closeMenu').onclick = closeMenu;
  menu.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));
  on(window, 'keydown', e => e.key === 'Escape' && closeMenu());

  /* =========================================================
     Renderer. One fixed canvas; every visual is a mesh synced
     to a DOM element's rect (1 world unit = 1 CSS px), rendered
     to a target, then through the CRT / fisheye / glitch pass.
     ========================================================= */
  // own canvas per mount: a canvas whose WebGL context was disposed can't be reused (React dev mounts twice)
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; root.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const PR = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(PR);
  renderer.setClearColor(0x030405, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 10, 20000);
  const rtMain = new THREE.WebGLRenderTarget(2, 2);
  const rtA = new THREE.WebGLRenderTarget(2, 2);   // current stage scene
  const rtB = new THREE.WebGLRenderTarget(2, 2);   // contact scene seen through the portal
  const rtC = new THREE.WebGLRenderTarget(2, 2);   // incoming stage scene during a transition

  function sync(obj, el) {
    const r = el.getBoundingClientRect();
    obj.position.x = r.left + r.width / 2 - innerWidth / 2;
    obj.position.y = -(r.top + r.height / 2 - innerHeight / 2);
    return r;
  }
  const onScreen = r => r.bottom > -innerHeight * 0.3 && r.top < innerHeight * 1.3;

  /* =========================================================
     HERO: flickering grid + voxel bust
     ========================================================= */
  function makeGrid(cols, rows, opacity) {
    const g = new THREE.Group(), pts = [];
    for (let i = 0; i <= cols; i++) { const x = i / cols - 0.5; pts.push(x, -0.5, 0, x, 0.5, 0); }
    for (let j = 0; j <= rows; j++) { const y = j / rows - 0.5; pts.push(-0.5, y, 0, 0.5, y, 0); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc8d7dc, transparent: true, opacity, depthTest: false, depthWrite: false })));
    const N = 60, sub = new THREE.BufferGeometry();
    sub.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 8 * 3), 3));
    g.add(new THREE.LineSegments(sub, new THREE.LineBasicMaterial({ color: 0xc8d7dc, transparent: true, opacity: opacity * 0.7, depthTest: false, depthWrite: false })));
    g.userData.reroll = () => {
      const a = sub.attributes.position.array; let k = 0;
      for (let n = 0; n < N; n++) {
        const ci = Math.random() * cols | 0, cj = Math.random() * rows | 0, q = [2, 3, 4][Math.random() * 3 | 0];
        const cw = 1 / cols, ch = 1 / rows, x0 = ci * cw - 0.5, y0 = cj * ch - 0.5, t = (1 + (Math.random() * (q - 1) | 0)) / q;
        const xs = x0 + cw * t, ys = y0 + ch * (Math.random() < 0.5 ? t : 1 - t);
        a.set([xs, y0, 0, xs, y0 + ch, 0, x0, ys, 0, x0 + cw, ys, 0, x0 + cw * t * 0.5, ys, 0, x0 + cw * t * 0.5, y0 + ch, 0, x0, y0 + ch * 0.25, 0, xs, y0 + ch * 0.25, 0], k); k += 24;
      }
      sub.attributes.position.needsUpdate = true;
    };
    g.userData.reroll();
    return g;
  }
  const heroGrid = makeGrid(16, 10, 0.3); scene.add(heroGrid);

  function sdEll(x, y, z, cx, cy, cz, rx, ry, rz) {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
    return k1 === 0 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
  }
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  function bustSDF(x, y, z) {
    let d = sdEll(x, y, z, 0, 0.58, -0.02, 0.56, 0.72, 0.64);
    d = smin(d, sdEll(x, y, z, 0, 0.94, -0.06, 0.6, 0.42, 0.62), 0.15);     // hair volume on top
    d = smin(d, sdEll(x, y, z, 0, 0.18, 0.1, 0.47, 0.46, 0.52), 0.18);      // full cheeks / jaw
    d = smin(d, sdEll(x, y, z, 0, 0.66, 0.44, 0.44, 0.1, 0.2), 0.08);
    d = smin(d, sdEll(x, y, z, 0, 0.4, 0.6, 0.085, 0.17, 0.12), 0.06);
    d = smin(d, sdEll(x, y, z, 0, 0.12, 0.5, 0.17, 0.05, 0.08), 0.05);
    d = smin(d, sdEll(x, y, z, 0, -0.08, 0.38, 0.16, 0.1, 0.14), 0.08);
    d = smin(d, sdEll(x, y, z, 0.57, 0.4, 0, 0.08, 0.17, 0.12), 0.05);
    d = smin(d, sdEll(x, y, z, -0.57, 0.4, 0, 0.08, 0.17, 0.12), 0.05);
    d = Math.max(d, -sdEll(x, y, z, 0.2, 0.55, 0.56, 0.12, 0.07, 0.1));
    d = Math.max(d, -sdEll(x, y, z, -0.2, 0.55, 0.56, 0.12, 0.07, 0.1));
    d = smin(d, sdEll(x, y, z, 0, -0.42, -0.05, 0.27, 0.5, 0.28), 0.12);
    d = smin(d, sdEll(x, y, z, 0, -1.3, -0.08, 1.45, 0.72, 0.58), 0.3);
    return Math.max(d, -1.62 - y);
  }
  // Where the bust sits on the portrait: centre x and top-of-hair y in image pixels, and pixels per model
  // unit. Tuned for public/profile (906×1024 portrait, head ≈ 312px per unit).
  const PHOTO = { cx: 425, top: 85, ppu: 312 };
  const toPx = (x, y) => [PHOTO.cx + x * PHOTO.ppu, PHOTO.top + (1.36 - y) * PHOTO.ppu];
  const toModel = (px, py) => [(px - PHOTO.cx) / PHOTO.ppu, 1.36 - (py - PHOTO.top) / PHOTO.ppu];

  // Front depth of the sculpted head (SDF) on a coarse grid; the photo relief sits on this surface.
  function buildDepthMap(res) {
    const x0 = -1.6, y0 = -1.65, nx = Math.ceil(3.2 / res) + 1, ny = Math.ceil(3.05 / res) + 1;
    const z = new Float32Array(nx * ny).fill(NaN);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * res, y = y0 + j * res;
      let prev = 0.85;
      for (let zz = 0.85; zz >= -0.75; zz -= 0.02) {
        if (bustSDF(x, y, zz) <= 0) {                           // refine the hit with a short bisection
          let a = zz, b = prev; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (bustSDF(x, y, m) <= 0) a = m; else b = m; }
          z[j * nx + i] = a; break;
        }
        prev = zz;
      }
    }
    const at = (x, y) => {
      const fi = (x - x0) / res, fj = (y - y0) / res, i = Math.floor(fi), j = Math.floor(fj);
      if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return NaN;
      const tx = fi - i, ty = fj - j, q = (a, b) => z[(j + b) * nx + i + a];
      const v = [q(0, 0), q(1, 0), q(0, 1), q(1, 1)];
      if (v.some(Number.isNaN)) { const ok = v.filter(n => !Number.isNaN(n)); return ok.length ? Math.max(...ok) : NaN; }
      return (v[0] * (1 - tx) + v[1] * tx) * (1 - ty) + (v[2] * (1 - tx) + v[3] * tx) * ty;
    };
    return at;
  }

  // Hologram cloud = (1) a dense photo relief: one dot per few photo pixels, placed on the head's surface,
  // sized/brightened by the pixel (halftone) — this carries the likeness; (2) a faint SDF shell for volume.
  function buildCloud(img, reliefStep, shellStep) {
    const pos = [], nrm = [], rnd = [], lum = [], kind = [];
    const depth = buildDepthMap(0.025);
    let data = null, W = 0, H = 0;
    if (img) {
      W = img.naturalWidth; H = img.naturalHeight;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      data = g.getImageData(0, 0, W, H).data;
    }
    const L = (px, py) => { const k = ((py | 0) * W + (px | 0)) * 4; return (0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2]) / 255; };
    const near = (px, py) => { const k = ((py | 0) * W + (px | 0)) * 4, r = data[k], g = data[k + 1], b = data[k + 2]; return Math.min(r, g, b) > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 18; };

    if (data) {
      // background = near-white pixels connected to the top/side edges (keeps the white shirt, which is enclosed)
      const gw = Math.ceil(W / reliefStep), gh = Math.ceil(H / reliefStep), bg = new Uint8Array(gw * gh), queue = [];
      const push = (i, j) => { if (i < 0 || j < 0 || i >= gw || j >= gh) return; const id = j * gw + i; if (bg[id] || !near(i * reliefStep, j * reliefStep)) return; bg[id] = 1; queue.push(id); };
      for (let i = 0; i < gw; i++) push(i, 0);
      for (let j = 0; j < gh; j++) { push(0, j); push(gw - 1, j); }
      while (queue.length) { const id = queue.pop(), i = id % gw, j = (id / gw) | 0; push(i + 1, j); push(i - 1, j); push(i, j + 1); push(i, j - 1); }
      const e = 0.02;
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        if (bg[j * gw + i]) continue;
        const px = i * reliefStep + (Math.random() - 0.5) * reliefStep * 0.6, py = j * reliefStep + (Math.random() - 0.5) * reliefStep * 0.6;
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const [x, y] = toModel(px, py);
        if (y < -1.62) continue;
        let z = depth(x, y);
        if (Number.isNaN(z)) z = 0.05;                            // photo pixels just outside the sculpt (stray hair, shoulder edge)
        const zx = depth(x + e, y) - depth(x - e, y), zy = depth(x, y + e) - depth(x, y - e);
        let nx = Number.isNaN(zx) ? 0 : -zx / (2 * e), ny = Number.isNaN(zy) ? 0 : -zy / (2 * e), nz = 1;
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        const v = Math.pow(Math.min(1, Math.max(0, (L(px, py) - 0.06) / 0.86)), 1.1);
        pos.push(x, y, z + 0.01); nrm.push(nx, ny, nz); rnd.push(Math.random()); lum.push(v); kind.push(1);
      }
    }
    // faint volumetric shell so the head still has a back and sides when it turns
    for (let x = -1.55; x <= 1.55; x += shellStep)
      for (let y = -1.6; y <= 1.36; y += shellStep)
        for (let z = -0.75; z <= 0.8; z += shellStep) {
          const d = bustSDF(x, y, z);
          if (d > 0 || d < -shellStep * 1.1) continue;
          const ee = shellStep * 0.5;
          let nx = bustSDF(x + ee, y, z) - bustSDF(x - ee, y, z), ny = bustSDF(x, y + ee, z) - bustSDF(x, y - ee, z), nz = bustSDF(x, y, z + ee) - bustSDF(x, y, z - ee);
          const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          if (nz > 0.55 || nz < -0.5) continue;                    // front is covered by the relief; back is never seen
          const j = () => (Math.random() - 0.5) * shellStep;
          const [px, py] = toPx(x, y);
          const v = data && px >= 0 && py >= 0 && px < W && py < H ? L(px, py) : 0.5;
          pos.push(x + j(), y + j(), z + j()); nrm.push(nx, ny, nz); rnd.push(Math.random()); lum.push(v); kind.push(0);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aN', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aRand', new THREE.Float32BufferAttribute(rnd, 1));
    g.setAttribute('aLum', new THREE.Float32BufferAttribute(lum, 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
    return g;
  }
  const bustVert = /* glsl */`
    attribute vec3 aN; attribute float aRand, aLum, aKind;
    uniform float uTime, uGlitch, uIntro, uSeed, uSize; uniform vec3 uLight;
    varying float vB, vFade, vWorldY;
    float h1(float n){ return fract(sin(n) * 43758.5453); }
    void main(){
      vec3 p = position;
      // intro: dots stream in from a scattered cloud, bottom-up
      float k = clamp(uIntro * 1.8 - aRand * 0.5 - (1.0 - (p.y + 1.6) / 3.0) * 0.3, 0.0, 1.0);
      k = k * k * (3.0 - 2.0 * k);
      vec3 scatter = p + (vec3(h1(aRand * 91.7), h1(aRand * 13.3), h1(aRand * 57.1)) - 0.5) * vec3(6.0, 4.0, 3.0);
      p = mix(scatter, p, k);
      // glitch: horizontal bands tear sideways
      float t = floor(uTime * 14.0) + uSeed;
      float band = floor(p.y * 9.0 + h1(t) * 4.0);
      p.x += step(1.0 - uGlitch * 0.45, h1(band * 7.13 + t)) * (h1(band + t * 3.1) - 0.5) * uGlitch * 1.1;
      p += aN * sin(uTime * 1.3 + aRand * 40.0) * 0.004;           // slow shimmer
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vec4 mv = viewMatrix * wp;
      vec3 wn = normalize(mat3(modelMatrix) * aN);
      float facing = max(dot(wn, normalize(cameraPosition - wp.xyz)), 0.0);
      float rim = pow(1.0 - facing, 2.2);
      float lit = 0.78 + 0.22 * max(dot(wn, uLight), 0.0);
      float sweep = smoothstep(0.06, 0.0, abs(fract(uTime * 0.12) * 3.4 - 0.2 - (1.36 - position.y)));
      // relief dots: halftone — brightness and size follow the photo pixel; shell dots: faint volume
      float relief = aKind;
      vB = mix((0.12 + aLum * 0.35) + rim * 0.5, 0.1 + aLum * 1.6, relief) * lit + sweep * 0.45;
      vFade = smoothstep(-1.65, -0.5, position.y);
      vWorldY = wp.y;
      gl_Position = projectionMatrix * mv;
      float sz = mix(1.4 + aRand * 0.8, 0.9 + aLum * 2.1, relief);
      gl_PointSize = uSize * sz * (1.0 + sweep * 0.35) / -mv.z;
    }`;
  const bustFrag = /* glsl */`
    uniform vec3 uColor; uniform float uOpacity, uClipY; varying float vB, vFade, vWorldY;
    void main(){
      if (vWorldY < uClipY) discard;                               // never draw below the hero section
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float n = fract(sin(dot(floor(gl_FragCoord.xy / 2.0), vec2(12.9898, 78.233))) * 43758.5453);
      if (n > vFade) discard;                                      // shoulders dissolve toward the bottom
      float a = smoothstep(0.5, 0.1, d);
      gl_FragColor = vec4(uColor * vB * a * uOpacity, 1.0);
    }`;
  function bustMat(color, opacity = 1) {
    return new THREE.ShaderMaterial({ vertexShader: bustVert, fragmentShader: bustFrag, uniforms: {
      uTime: { value: 0 }, uGlitch: { value: 0 }, uIntro: { value: 0 }, uSeed: { value: Math.random() * 100 }, uSize: { value: 1000 },
      uLight: { value: new THREE.Vector3(-0.5, 0.45, 0.75).normalize() }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uClipY: { value: -1e6 } },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  }
  const bustMain = new THREE.Points(new THREE.BufferGeometry(), bustMat(0xb4f0ff));
  const ghostAMat = bustMat(0x10e8ff, 0), ghostBMat = bustMat(0xff1e6e, 0);
  const ghostA = new THREE.Points(bustMain.geometry, ghostAMat), ghostB = new THREE.Points(bustMain.geometry, ghostBMat);
  [bustMain, ghostA, ghostB].forEach(m => { m.frustumCulled = false; scene.add(m); });
  bustMain.renderOrder = 2; ghostA.renderOrder = 3; ghostB.renderOrder = 3;
  const phone = innerWidth < 760;
  const setBustGeometry = img => {
    const g = buildCloud(img, phone ? 4 : 3, phone ? 0.04 : 0.032);
    for (const m of [bustMain, ghostA, ghostB]) m.geometry = g;
  };
  if (DATA.photoUrl) {
    const img = new Image();
    img.onload = () => { if (!dead) setBustGeometry(img); };
    img.onerror = () => { if (!dead) setBustGeometry(null); };
    img.src = DATA.photoUrl;
  } else setBustGeometry(null);
  const rot = { x: 0, y: 0 }, lead = { x: 0, y: 0 }, trail = { x: 0, y: 0 };
  let freeze = 0, catchUp = 0, bustGlitch = 0;

  /* =========================================================
     WORK: white code backdrop + rounded "screen" cards
     ========================================================= */
  function codeTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.fillStyle = '#f2f3f0'; x.fillRect(0, 0, 1024, 1024);
    const lines = ['const scene = new Scene();', 'renderer.setPixelRatio(dpr);', 'uniform float uTime;', 'gl_FragColor = vec4(col, 1.0);', '› Downloading assets  [###----]', 'await loadAssets(manifest);', 'mesh.rotation.y += delta * 0.2;', 'vec2 uv = barrel(vUv, 0.22);', '› Background: https://cdn.example.com', 'npm run build && deploy', 'git commit -m "fix: hydration"', 'float n = noise(uv * 4.0 + t);', '› Support: https://example.com/help', 'export default function Page() {'];
    x.font = '15px VT323, monospace'; x.fillStyle = 'rgba(0,0,0,.075)';
    for (let i = 0; i < 64; i++) x.fillText('  '.repeat(i % 3) + lines[(i * 5) % lines.length], 24 + (i % 2) * 512, 16 * i + 14);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const codeTex = codeTexture();
  const workBg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { map: { value: codeTex }, uRep: { value: new THREE.Vector2(1, 1) }, uOff: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform vec2 uRep; uniform float uOff; varying vec2 vUv;
      void main(){ vec3 c = texture2D(map, vUv * uRep + vec2(0.0, uOff)).rgb;
        float edge = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);   // soft top/bottom into black
        gl_FragColor = vec4(c * mix(0.0, 1.0, edge), 1.0); }`,
    depthTest: false, depthWrite: false,
  }));
  scene.add(workBg);

  const cardVert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const cardFrag = /* glsl */`
    uniform sampler2D map; uniform vec2 uSize; uniform float uHover, uRad;
    varying vec2 vUv;
    float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    void main(){
      vec2 p = (vUv - 0.5) * uSize;
      float d = rbox(p, uSize * 0.5, uRad);
      if (d > 0.0) discard;
      float sh = 0.0015 + uHover * 0.006;
      vec3 c = vec3(texture2D(map, vUv + vec2(sh, 0.0)).r, texture2D(map, vUv).g, texture2D(map, vUv - vec2(sh, 0.0)).b);
      c *= 1.0 - smoothstep(0.35, 0.8, length(vUv - 0.5)) * 0.22;
      c += smoothstep(-2.0, 0.0, d) * 0.08;                  // thin glass rim
      gl_FragColor = vec4(c, 1.0);
    }`;
  const shadowFrag = /* glsl */`
    uniform vec2 uSize; varying vec2 vUv;
    float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    void main(){ vec2 p = (vUv - 0.5) * uSize; float d = rbox(p, uSize * 0.5 - 60.0, 20.0);
      gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(-20.0, 60.0, d)) * 0.28); }`;

  const cards = [...root.querySelectorAll('.project')].map((pr, i) => {
    const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 800;
    const tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uSize: { value: new THREE.Vector2(1, 1) }, uHover: { value: 0 }, uRad: { value: 14 } }, vertexShader: cardVert, fragmentShader: cardFrag, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.renderOrder = 2; scene.add(mesh);
    const shMat = new THREE.ShaderMaterial({ uniforms: { uSize: { value: new THREE.Vector2(1, 1) } }, vertexShader: cardVert, fragmentShader: shadowFrag, transparent: true, depthTest: false, depthWrite: false });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shMat); shadow.renderOrder = 1; scene.add(shadow);
    const el = pr.querySelector('.screen');
    const img = new Image(); img.decoding = 'async'; img.src = pr.dataset.img;
    const cd = { pr, el, mesh, shadow, tex, ctx: cv.getContext('2d'), cv, img, dir: i % 2 ? 1 : -1, hover: 0, hoverT: 0, drawn: false, lastHover: 0,
      name: pr.dataset.name, role: pr.dataset.role };
    // mouse hover/click are hit-tested in the frame loop (see pickCard); this handles keyboard Enter
    el.addEventListener('click', e => { e.preventDefault(); openDetail(i); });
    return cd;
  });

  /* =========================================================
     Project detail overlay
     ========================================================= */
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const DETAILS = DATA.projects.map(p => ({
    slug: p.slug, year: p.year, client: host(p.url), stack: p.stack.join(' · '), url: p.url,
    tagline: p.impact, lead: p.description, text: [],
  }));
  const cur = $('#cur');
  const ptr = { x: -1, y: -1, in: false };
  on(window, 'pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true; cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; });
  on(document.documentElement, 'pointerleave', () => ptr.in = false);
  // screen point -> where that pixel's content lives in page space (the fisheye pass samples barrel(uv))
  function unwarp(x, y) {
    const k = post.material.uniforms.uBarrel.value, a = innerWidth / innerHeight;
    const cx = (x / innerWidth - 0.5) * a, cy = y / innerHeight - 0.5;
    const f = (1 + k * (cx * cx + cy * cy)) / (1 + k * 0.25);
    return [(cx * f / a + 0.5) * innerWidth, (cy * f + 0.5) * innerHeight];
  }
  let hovered = -1;
  function pickCard() {
    let hit = -1;
    if (ptr.in && D.open < 0 && !menu.classList.contains('open')) {
      const [x, y] = unwarp(ptr.x, ptr.y);
      cards.forEach((cd, i) => { if (!cd.mesh.visible) return; const r = cd.el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) hit = i; });
    }
    if (hit !== hovered) { if (hit >= 0) kick(0.1); hovered = hit; }
    cards.forEach((cd, i) => cd.hoverT = i === hit ? 1 : 0);
    cur.classList.toggle('on', hit >= 0);
    document.body.style.cursor = hit >= 0 ? 'none' : '';
  }
  on(window, 'click', e => { if (hovered >= 0 && !e.target.closest('a,button,#detail,#menu,header')) openDetail(hovered); });
  const D = { el: $('#detail'), open: -1, hero: $('#dHero').getContext('2d'), g1: $('#dG1').getContext('2d'), g2: $('#dG2').getContext('2d') };
  let lastFocus = null;
  function fillDetail(i) {
    const cd = cards[i], d = DETAILS[i], n = cards.length;
    $('#dIdx').textContent = `[${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}]`;
    const t = $('#dTitle'); t.dataset.final = cd.name; t.textContent = cd.name;
    $('#dTagline').textContent = d.tagline;
    $('#dYear').textContent = d.year; $('#dClient').textContent = d.client; $('#dRole').textContent = cd.role; $('#dStack').textContent = d.stack;
    $('#dVisit').href = d.url;
    $('#dLead').textContent = d.lead;
    $('#dText').innerHTML = d.text.map(s => `<p>${s}</p>`).join('');
    $('#dNextName').textContent = cards[(i + 1) % n].name;
    $('#dScroll').scrollTop = 0;
    scramble(t, 18);
  }
  function openDetail(i) {
    if (D.open === i) return;
    const wasOpen = D.open >= 0;
    D.open = i; fillDetail(i);
    cur.classList.remove('on'); document.body.style.cursor = ''; hovered = -1;
    if (!wasOpen) {
      lastFocus = document.activeElement;
      D.el.classList.remove('closing'); D.el.classList.add('open'); D.el.setAttribute('aria-hidden', 'false');
      document.body.classList.add('detail-open'); lenis?.stop();
      $('#dClose').focus({ preventScroll: true });
    }
    history.replaceState(null, '', '#project/' + DETAILS[i].slug);
  }
  function closeDetail() {
    if (D.open < 0) return;
    const i = D.open; D.open = -1;
    D.el.classList.remove('open'); D.el.classList.add('closing'); D.el.setAttribute('aria-hidden', 'true');
    setTimeout(() => D.el.classList.remove('closing'), 420);
    document.body.classList.remove('detail-open'); lenis?.start();
    history.replaceState(null, '', '#work');
    kick(0.35);
    // land on the card that was open
    const el = cards[i].el, y = el.getBoundingClientRect().top + scrollY - innerHeight / 2 + el.offsetHeight / 2;
    lenis ? lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y);
    (lastFocus && lastFocus.focus) ? lastFocus.focus({ preventScroll: true }) : null;
  }
  $('#dClose').onclick = closeDetail; $('#dBack').onclick = closeDetail;
  $('#dNext').onclick = () => openDetail((D.open + 1) % cards.length);
  on(window, 'keydown', e => { if (e.key === 'Escape' && D.open >= 0) closeDetail(); });
  // draw the live card into the detail canvases (hero = whole site, gallery = zoomed crops)
  function drawDetail() {
    const cv = cards[D.open].cv, W = cv.width, H = cv.height;
    D.hero.drawImage(cv, 0, 0, 1280, 800);
    D.g1.drawImage(cv, 0, 0, W * 0.5, H * 0.5, 0, 0, 800, 600);
    D.g2.drawImage(cv, W * 0.4, H * 0.35, W * 0.55, H * 0.55, 0, 0, 800, 600);
  }
  // Card texture = the project's screenshot (cover-fit, top-aligned so the site's hero shows).
  // Only redrawn while loading or while the hover tear effect runs.
  function drawCard(cd) {
    const { ctx: c, cv } = cd, w = cv.width, h = cv.height;
    if (cd.drawn && cd.hover < 0.02 && cd.lastHover < 0.02) return;
    cd.lastHover = cd.hover;
    c.fillStyle = '#0b0d10'; c.fillRect(0, 0, w, h);
    if (cd.img.complete && cd.img.naturalWidth) {
      const iw = cd.img.naturalWidth, ih = cd.img.naturalHeight, k = Math.max(w / iw, h / ih);
      c.drawImage(cd.img, (w - iw * k) / 2, 0, iw * k, ih * k);
      cd.drawn = true;
    } else {
      c.fillStyle = '#e8f1f2'; c.textBaseline = 'middle';
      c.font = `${h * 0.1}px "Archivo Black", Impact, sans-serif`; c.fillText(cd.name.toUpperCase(), w * 0.05, h * 0.5);
    }
    if (cd.hover > 0.05) for (let n = 0; n < 5; n++) { const y = Math.random() * h | 0, hh = 2 + Math.random() * 16 | 0; c.drawImage(cv, 0, y, w, hh, (Math.random() - 0.5) * 60 * cd.hover, y, w, hh); }
    cd.tex.needsUpdate = true;
  }
  const hud = $('#hud'), hudIdx = $('#hudIdx'), hudName = $('#hudName'), hudRole = $('#hudRole'), hudDots = $('#hudDots');
  hudDots.innerHTML = cards.map(() => '<b></b>').join('') + '<span>&nbsp;Click to view</span>';
  let hudActive = -1;

  /* =========================================================
     Shared sci-fi bits
     ========================================================= */
  const NOISE_GLSL = /* glsl */`
    float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }`;
  function starPoints(n, radius, seed, minY = -1) {
    const r = rng(seed), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.05 || y / Math.hypot(x, y, z) < minY);
      const l = Math.hypot(x, y, z); pos.set([x / l * radius, y / l * radius, z / l * radius], i * 3);
      const t = r(), b = 0.5 + r() * 0.5; col.set(t < 0.15 ? [b, b * 0.8, b * 0.6] : t < 0.35 ? [b * 0.7, b * 0.85, b] : [b, b, b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6 * PR, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  }
  function glowTexture(stops) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, col]) => g.addColorStop(o, col));
    x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  }
  // procedural planet: continents, clouds, night-side city lights, atmosphere rim
  function planetMaterial(sun) {
    return new THREE.ShaderMaterial({
      uniforms: { uSun: { value: sun.clone().normalize() }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vN, vP, vView; void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position;
        vec4 wp = modelMatrix * vec4(position, 1.0); vView = cameraPosition - wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: NOISE_GLSL + /* glsl */`
        uniform vec3 uSun; uniform float uTime; varying vec3 vN, vP, vView;
        void main(){
          vec3 p = normalize(vP), n = normalize(vN);
          float h = fbm(p * 2.2 + 3.0);
          float land = smoothstep(0.5, 0.53, h);
          vec3 ocean = mix(vec3(0.01, 0.05, 0.13), vec3(0.03, 0.14, 0.28), fbm(p * 6.0));
          vec3 ground = mix(vec3(0.13, 0.2, 0.19), vec3(0.4, 0.36, 0.28), fbm(p * 8.0 + 7.0));
          vec3 col = mix(ocean, ground, land);
          float clouds = smoothstep(0.56, 0.78, fbm(p * 4.0 + vec3(uTime * 0.01, 0.0, 0.0)));
          float d = dot(n, uSun), day = smoothstep(-0.12, 0.25, d);
          vec3 lit = col * (0.12 + 0.88 * max(d, 0.0)) + clouds * vec3(0.92) * max(d, 0.0) * 0.8;
          float city = step(0.94, hash3(floor(p * 230.0))) * land * smoothstep(0.55, 0.66, fbm(p * 5.0 + 11.0) + h * 0.3);
          vec3 night = vec3(1.0, 0.72, 0.38) * city * 1.2 + col * 0.06;
          vec3 c = mix(night, lit, day);
          float fres = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 3.0);
          c += vec3(0.3, 0.6, 1.0) * fres * (0.25 + 0.75 * smoothstep(-0.35, 0.4, d));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }
  function atmosphere(radius) {
    return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vNv; void main(){ vNv = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vNv; void main(){ float i = pow(max(0.0, 0.62 + dot(vNv, vec3(0.0, 0.0, 1.0))), 3.5); gl_FragColor = vec4(vec3(0.3, 0.62, 1.0) * i * 1.3, 1.0); }`,
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
  }
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  /* =========================================================
     STAGE scene 1 — hologram workstation (About me)
     A projector on a glowing grid floor; above it a 3D hologram of
     a website assembles itself element by element as you scroll.
     Thin HUD rings turn slowly; labels appear as parts land.
     ========================================================= */
  const hScene = new THREE.Scene(); hScene.background = new THREE.Color(0x02040a);
  const hCam = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
  const HOLO_C = new THREE.Color(0x5fe3ff), HOLO_ACCENT = new THREE.Color(0xff5fd2);

  // backdrop: dark dome with a soft cyan horizon glow
  hScene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vD; void main(){ float h = 1.0 - smoothstep(-0.05, 0.35, vD.y); float side = smoothstep(-0.6, 0.6, vD.x) * 0.5 + 0.5;
      vec3 c = vec3(0.006, 0.01, 0.025) + vec3(0.02, 0.09, 0.14) * h * side + vec3(0.06, 0.02, 0.09) * h * (1.0 - side) * 0.6; gl_FragColor = vec4(c, 1.0); }`,
    side: THREE.BackSide, depthWrite: false,
  })));
  // grid floor that fades into the distance
  const gridMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Vector3(5.4, 0, 0) } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uC; varying vec3 vW;
      float line(float v, float w){ float f = abs(fract(v - 0.5) - 0.5) / fwidth(v); return 1.0 - min(f / w, 1.0); }
      void main(){
        float minor = max(line(vW.x, 1.0), line(vW.z, 1.0)) * 0.35;
        float major = max(line(vW.x / 5.0, 1.2), line(vW.z / 5.0, 1.2));
        float d = length(vW.xz - uC.xz);
        float fade = exp(-d * 0.055);
        float pool = exp(-d * d * 0.18) * 0.5;                       // light pooled under the projector
        float pulse = smoothstep(0.25, 0.0, abs(fract(d * 0.06 - uTime * 0.08) - 0.5)) * 0.25;   // slow outward ring
        vec3 c = vec3(0.25, 0.85, 1.0) * ((minor + major) * fade * 0.6 + pool + pulse * fade);
        gl_FragColor = vec4(c, 1.0);
      }`,
    extensions: { derivatives: true },
  });
  { const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), gridMat); floor.rotation.x = -Math.PI / 2; hScene.add(floor); }
  // projector + light cone
  const HOLO_POS = new THREE.Vector3(5.4, 2.6, 0);
  {
    const metal = new THREE.MeshStandardMaterial({ color: 0x232b36, roughness: 0.5, metalness: 0.6 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.35, 48), metal); base.position.set(HOLO_POS.x, 0.175, 0); hScene.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 8, 64), new THREE.MeshBasicMaterial({ color: 0x5fe3ff })); ring.rotation.x = Math.PI / 2; ring.position.set(HOLO_POS.x, 0.37, 0); hScene.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshBasicMaterial({ color: 0xbff6ff })); lens.rotation.x = -Math.PI / 2; lens.position.set(HOLO_POS.x, 0.36, 0); hScene.add(lens);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 0.9, 1.9, 64, 1, true), new THREE.ShaderMaterial({
      vertexShader: `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vY; void main(){ float a = smoothstep(0.95, -0.95, vY) * 0.16; gl_FragColor = vec4(vec3(0.35, 0.85, 1.0) * a, 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    cone.position.set(HOLO_POS.x, 0.37 + 0.95, 0); hScene.add(cone);
    hScene.add(new THREE.AmbientLight(0x7aa0c8, 0.6));
    const l = new THREE.PointLight(0x5fe3ff, 6, 10, 1.6); l.position.set(HOLO_POS.x, 1.2, 1); hScene.add(l);
  }
  // slow dust motes
  const dustGeo = new THREE.BufferGeometry();
  { const r = rng(44), a = new Float32Array(500 * 3); for (let i = 0; i < 500; i++) a.set([(r() - 0.5) * 40, r() * 12, (r() - 0.5) * 30 - 4], i * 3); dustGeo.setAttribute('position', new THREE.BufferAttribute(a, 3)); }
  hScene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9fdfff, size: 1.6 * PR, sizeAttenuation: false, transparent: true, opacity: 0.45, depthWrite: false })));

  // --- the hologram itself: a website made of outline + scanline-fill panels
  const holo = new THREE.Group(); holo.position.copy(HOLO_POS); holo.scale.setScalar(0.82); hScene.add(holo);
  const holoFillFrag = /* glsl */`
    uniform vec3 uColor; uniform float uAlpha, uTime; varying vec2 vUv; varying vec3 vW;
    void main(){ float scan = 0.7 + 0.3 * sin(vW.y * 70.0 - uTime * 2.5);
      float edge = smoothstep(0.0, 0.04, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
      gl_FragColor = vec4(uColor * scan * (0.6 + 0.4 * (1.0 - edge)) * uAlpha, 1.0); }`;
  const holoFillVert = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const holoEls = [];
  function holoRect(x, y, w, h, { z = 0, th = 0, fill = 0.22, color = HOLO_C, outline = true, from } = {}) {
    const g = new THREE.Group();
    if (outline) {
      const geo = new THREE.BufferGeometry().setFromPoints([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]].map(([a, b]) => new THREE.Vector3(a, b, 0)));
      g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })));
    }
    let fillMat = null;
    if (fill > 0) {
      fillMat = new THREE.ShaderMaterial({ uniforms: { uColor: { value: color.clone() }, uAlpha: { value: 0 }, uTime: { value: 0 } }, vertexShader: holoFillVert, fragmentShader: holoFillFrag, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), fillMat));
    }
    const fin = new THREE.Vector3(x, y, z);
    const r = Math.sin(th * 999) * 0.5 + 0.5;
    g.position.copy(fin); holo.add(g);
    holoEls.push({ g, fin, from: from || new THREE.Vector3((r - 0.5) * 3, (0.5 - r) * 1.5, 2.5 + r * 2), th, fill, fillMat });
    return g;
  }
  // browser chrome
  holoRect(0, 0, 6.4, 4.0, { th: 0.0, fill: 0.05, z: -0.3 });
  holoRect(0, 1.85, 6.4, 0.3, { th: 0.04, fill: 0.18, z: -0.28 });
  [-2.95, -2.75, -2.55].forEach((x, i) => holoRect(x, 1.85, 0.1, 0.1, { th: 0.06 + i * 0.01, fill: 0.9, outline: false, color: i ? HOLO_C : HOLO_ACCENT, z: -0.26 }));
  // nav
  holoRect(-2.4, 1.38, 0.8, 0.2, { th: 0.12, fill: 0.6, z: -0.1 });
  [1.2, 1.8, 2.4].forEach((x, i) => holoRect(x, 1.38, 0.42, 0.1, { th: 0.15 + i * 0.02, fill: 0.5, outline: false, z: -0.1 }));
  // headline + copy + button
  holoRect(-1.45, 0.86, 2.8, 0.32, { th: 0.24, fill: 0.7, z: 0.15 });
  holoRect(-1.65, 0.44, 2.4, 0.32, { th: 0.28, fill: 0.7, z: 0.15 });
  [0.08, -0.1].forEach((y, i) => holoRect(-1.85 + i * 0.1, y, 2.0 - i * 0.2, 0.06, { th: 0.33 + i * 0.02, fill: 0.5, outline: false, z: 0.1 }));
  holoRect(-2.35, -0.42, 0.95, 0.28, { th: 0.38, fill: 0.55, color: HOLO_ACCENT, z: 0.2 });
  // hero media block with a spinning 3D object inside
  const media = holoRect(1.55, 0.42, 2.5, 1.7, { th: 0.44, fill: 0.12, z: 0.05 });
  const holoGem = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.55, 1)), new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  holoGem.position.set(0, 0, 0.4); media.add(holoGem);
  // cards row
  [-2.1, 0, 2.1].forEach((x, i) => {
    holoRect(x, -1.3, 1.9, 0.95, { th: 0.56 + i * 0.05, fill: 0.1, z: 0.0 });
    holoRect(x - 0.35, -1.12, 1.0, 0.1, { th: 0.62 + i * 0.05, fill: 0.6, outline: false, z: 0.03 });
    holoRect(x - 0.15, -1.36, 1.4, 0.05, { th: 0.65 + i * 0.05, fill: 0.4, outline: false, z: 0.03 });
    holoRect(x - 0.3, -1.5, 1.1, 0.05, { th: 0.67 + i * 0.05, fill: 0.4, outline: false, z: 0.03 });
  });
  // HUD rings around the hologram
  const hudRings = [];
  function dashedRing(r, dashes, color, opacity) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.035, 256), new THREE.ShaderMaterial({
      uniforms: { uOp: { value: opacity }, uC: { value: new THREE.Color(color) } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uOp; uniform vec3 uC; varying vec2 vP; void main(){ float a = atan(vP.y, vP.x); float d = step(0.45, fract(a * ${(dashes / (2 * Math.PI)).toFixed(4)}));
        gl_FragColor = vec4(uC * d * uOp, 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    hScene.add(m); hudRings.push(m); return m;
  }
  const ringA = dashedRing(3.9, 120, 0x5fe3ff, 0.55); ringA.position.copy(HOLO_POS); ringA.rotation.x = Math.PI / 2 - 0.18;
  const ringB = dashedRing(4.4, 36, 0x5fe3ff, 0.3); ringB.position.copy(HOLO_POS); ringB.rotation.x = Math.PI / 2 - 0.18;
  const ringC = dashedRing(3.3, 8, 0xff5fd2, 0.35); ringC.position.copy(HOLO_POS).y -= 2.15; ringC.rotation.x = Math.PI / 2;
  // floating labels that appear as each part lands
  const holoLabels = [];
  function holoLabel(text, x, y, th) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d');
    g.fillStyle = 'rgba(95,227,255,1)'; g.fillRect(0, 20, 6, 6); g.font = '28px VT323, monospace'; g.fillText(text, 16, 32);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(x, y, 0.6); holo.add(m); holoLabels.push({ m, th });
  }
  holoLabel('// LAYOUT', -3.9, 2.25, 0.1); holoLabel('// TYPE', -4.1, 0.65, 0.3); holoLabel('// 3D', 3.4, 1.45, 0.5); holoLabel('// MOTION', 3.6, -1.85, 0.7);
  const _hv = new THREE.Vector3();
  function updateHolo(build) {
    gridMat.uniforms.uTime.value = time;
    holo.rotation.y = -0.42 + Math.sin(time * 0.18) * 0.07;
    holo.position.y = HOLO_POS.y + Math.sin(time * 0.6) * 0.04;
    for (const e of holoEls) {
      const k = clamp01((build - e.th) / 0.14), ek = 1 - Math.pow(1 - k, 3);
      e.g.position.copy(e.fin).addScaledVector(_hv.copy(e.from), 1 - ek);
      e.g.children.forEach(ch => { if (ch.isLine) ch.material.opacity = k * 0.9; });
      if (e.fillMat) { e.fillMat.uniforms.uAlpha.value = e.fill * clamp01((k - 0.35) / 0.65) * (0.92 + 0.08 * Math.sin(time * 7 + e.th * 40)); e.fillMat.uniforms.uTime.value = time; }
    }
    holoGem.rotation.set(time * 0.3, time * 0.45, 0); holoGem.material.opacity = clamp01((build - 0.5) / 0.1) * 0.9;
    for (const l of holoLabels) l.m.material.opacity = clamp01((build - l.th - 0.08) / 0.08) * 0.9;
    ringA.rotation.z = time * 0.05; ringB.rotation.z = -time * 0.03; ringC.rotation.z = time * 0.08;
    const pos = dustGeo.attributes.position.array; for (let i = 1; i < pos.length; i += 3) { pos[i] += dt * 0.12; if (pos[i] > 12) pos[i] = 0; } dustGeo.attributes.position.needsUpdate = true;
  }

  /* =========================================================
     STAGE scene 2 — planet with a glowing client network (Who I work with)
     ========================================================= */
  const pScene = new THREE.Scene(); pScene.background = new THREE.Color(0x01020a);
  const pCam = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  pScene.add(starPoints(3500, 900, 4));
  const SUN = new THREE.Vector3(-0.75, 0.3, 0.6);
  const planet = new THREE.Group(); pScene.add(planet);
  const PR_R = 20;
  const planetMat = planetMaterial(SUN);
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(PR_R, 128, 96), planetMat));
  pScene.add(atmosphere(PR_R * 1.08));
  // rings
  {
    const ring = new THREE.Mesh(new THREE.RingGeometry(PR_R * 1.35, PR_R * 2.1, 160, 1), new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vP; uniform float uR0, uR1; void main(){ float r = length(vP.xy); float t = (r - uR0) / (uR1 - uR0);
        float a = (0.35 + 0.3 * sin(r * 3.1) + 0.2 * sin(r * 11.7) + 0.15 * sin(r * 27.0)) * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t);
        gl_FragColor = vec4(vec3(0.75, 0.82, 0.95) * a * 0.55, a * 0.6); }`,
      uniforms: { uR0: { value: PR_R * 1.35 }, uR1: { value: PR_R * 2.1 } },
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ring.rotation.x = Math.PI / 2 - 0.32; ring.rotation.y = 0.18; pScene.add(ring);
  }
  // network arcs between "client" cities, with pulses travelling along them
  const arcMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float aT; attribute float aSeed; varying float vT, vSeed; void main(){ vT = aT; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; varying float vT, vSeed; void main(){ float head = fract(uTime * 0.28 + vSeed);
      float pulse = exp(-pow((head - vT) * 9.0, 2.0)); float a = 0.18 + pulse * 1.2;
      gl_FragColor = vec4(vec3(0.35, 0.9, 1.0) * a, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  {
    const r = rng(33), randDir = () => new THREE.Vector3(r() * 2 - 1, (r() * 2 - 1) * 0.7, r() * 2 - 1).normalize();
    const hubs = Array.from({ length: 11 }, randDir);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x9ff0ff });
    hubs.forEach(h => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), nodeMat); m.position.copy(h).multiplyScalar(PR_R * 1.005); planet.add(m); });
    for (let i = 0; i < 18; i++) {
      const a = hubs[i % hubs.length], b = hubs[(i * 7 + 3) % hubs.length]; if (a === b) continue;
      const ang = a.angleTo(b), mid = a.clone().add(b).normalize().multiplyScalar(PR_R * (1 + 0.28 * ang));
      const pts = new THREE.QuadraticBezierCurve3(a.clone().multiplyScalar(PR_R), mid, b.clone().multiplyScalar(PR_R)).getPoints(60);
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(pts.map((_, k) => k / (pts.length - 1))), 1));
      g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(pts.length).fill(r()), 1));
      planet.add(new THREE.Line(g, arcMat));
    }
  }
  // small satellites on inclined orbits
  const sats = [];
  {
    const r = rng(51), satMat = new THREE.MeshBasicMaterial({ color: 0xcfe8ff });
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(B(0.5, 0.18, 0.18), satMat); pScene.add(m);
      sats.push({ m, rad: PR_R * (1.2 + r() * 0.5), inc: (r() - 0.5) * 1.6, node: r() * Math.PI * 2, sp: 0.05 + r() * 0.12, ph: r() * Math.PI * 2 });
    }
  }
  // approach path for Who I work with → landing: a fixed line toward the sunlit side, a little above the rings
  const PLANET_NEAR = 34;
  const _approach = new THREE.Vector3(0.3, 0.26, 0.92).normalize();
  const planetApproachDir = () => _approach;
  const _look = new THREE.Vector3();
  const lerp0 = (a, b, t) => a + (b - a) * t;
  function updatePlanet() {
    planet.rotation.y += dt * 0.012; planetMat.uniforms.uTime.value = time; arcMat.uniforms.uTime.value = time;
    for (const s of sats) {
      const a = s.ph + time * s.sp, v = new THREE.Vector3(Math.cos(a) * s.rad, 0, Math.sin(a) * s.rad);
      v.applyAxisAngle(new THREE.Vector3(1, 0, 0), s.inc).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.node); s.m.position.copy(v); s.m.lookAt(0, 0, 0);
    }
  }

  /* =========================================================
     STAGE scene 3 — comms relay on a moon, beaming signals (Contact)
     ========================================================= */
  const mScene = new THREE.Scene(); mScene.background = new THREE.Color(0x02040a);
  mScene.fog = new THREE.Fog(0x0b1a2c, 40, 260);
  const mCam = new THREE.PerspectiveCamera(50, 1, 0.1, 9000);
  mScene.add(new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vD; void main(){ float t = smoothstep(-0.02, 0.45, vD.y); vec3 c = mix(vec3(0.05, 0.16, 0.24), vec3(0.008, 0.015, 0.04), t); gl_FragColor = vec4(c, 1.0); }`,
    side: THREE.BackSide, depthWrite: false,
  })));
  mScene.add(starPoints(2500, 1200, 8, 0.02));
  mScene.add(new THREE.HemisphereLight(0x8fb4ff, 0x0c0f14, 0.55));
  { const sun = new THREE.DirectionalLight(0xcfe0ff, 1.5); sun.position.set(-40, 55, 90); mScene.add(sun); }
  // we landed on the ringed planet: its rings arch across the sky from horizon to horizon
  {
    const R0 = 2400, R1 = 4300;
    const skyRing = new THREE.Mesh(new THREE.RingGeometry(R0, R1, 384, 1), new THREE.ShaderMaterial({
      uniforms: { uR0: { value: R0 }, uR1: { value: R1 } },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vP; uniform float uR0, uR1; void main(){ float r = length(vP.xy); float t = (r - uR0) / (uR1 - uR0);
        float a = (0.45 + 0.25 * sin(t * 40.0) + 0.18 * sin(t * 113.0) + 0.12 * sin(t * 271.0)) * smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.9, t);
        a *= 1.0 - 0.75 * smoothstep(0.52, 0.56, t) * smoothstep(0.62, 0.58, t);      // a darker gap, like a real ring division
        gl_FragColor = vec4(vec3(0.86, 0.82, 0.74) * a * 0.75, 1.0); }`,
      side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    // ring plane tilted toward us and centred far below/behind, so we see a broad arc over the base
    skyRing.position.set(-300, -1500, -1200);
    skyRing.rotation.set(-Math.PI / 2 + 0.62, 0.0, 0.22);
    mScene.add(skyRing);
    // a small moon of the ringed planet
    const moon = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.MeshStandardMaterial({ color: 0xb8b2a8, roughness: 1, fog: false }));
    moon.position.set(-420, 380, -1500); mScene.add(moon);
  }
  // cratered ground
  const groundH = (x, z) => {
    let h = Math.sin(x * 0.03) * 2.2 + Math.cos(z * 0.025 + 1.3) * 2.0 + Math.sin((x + z) * 0.07) * 0.7;
    for (const [cx, cz, cr, cd] of CRATERS) { const d = Math.hypot(x - cx, z - cz) / cr; h += -cd * Math.exp(-d * d * 2.2) + cd * 0.45 * Math.exp(-Math.pow((d - 1) * 3.2, 2)); }
    return h;
  };
  const CRATERS = (() => { const r = rng(77); return Array.from({ length: 22 }, () => [(r() - 0.5) * 360, -r() * 360 + 40, 6 + r() * 22, 2 + r() * 5]); })();
  {
    const g = new THREE.PlaneGeometry(700, 700, 180, 180); g.rotateX(-Math.PI / 2);
    const a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, groundH(a.getX(i), a.getZ(i)));
    g.computeVertexNormals();
    mScene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5d6673, roughness: 1, flatShading: true })));
  }
  // relay dish
  const DISH = new THREE.Vector3(26, 0, -70); DISH.y = groundH(DISH.x, DISH.z);
  const dishDir = new THREE.Vector3(-0.35, 0.82, 0.45).normalize();
  const pulses = [];
  let beacon;
  {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.8 });
    const g = new THREE.Group(); g.position.copy(DISH); mScene.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.5, 4, 8), dark); base.position.y = 2; g.add(base);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 12, 10), metal); mast.position.y = 10; g.add(mast);
    const head = new THREE.Group(); head.position.y = 16; g.add(head);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dishDir);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(14, 48, 16, 0, Math.PI * 2, 0, 0.62), metal);
    dish.rotation.x = Math.PI; dish.position.y = 14; head.add(dish);          // bowl opening along +Y of head
    const focusY = 9.5;
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; const rim = new THREE.Vector3(Math.cos(a) * 8, 3.2, Math.sin(a) * 8), f = new THREE.Vector3(0, focusY, 0);
      const len = rim.distanceTo(f), strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, len, 6), metal);
      strut.position.copy(rim).add(f).multiplyScalar(0.5); strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), f.clone().sub(rim).normalize()); head.add(strut); }
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 1.6, 10), dark); feed.position.y = focusY; head.add(feed);
    beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3344 })); beacon.position.y = focusY + 1.1; head.add(beacon);
    // outgoing signal rings
    const focusWorld = new THREE.Vector3(0, focusY, 0); head.updateWorldMatrix(true, false); head.localToWorld(focusWorld);
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 64), new THREE.MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dishDir); mScene.add(ring);
      pulses.push({ ring, ph: i / 6, origin: focusWorld.clone() });
    }
    // habitat modules with lit windows
    const hab = new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.7 }), win = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    [[-6, -54, 0.2], [-14, -62, -0.4], [8, -48, 0.6]].forEach(([x, z, ry]) => {
      const y = groundH(x, z), m = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 9, 14), hab);
      m.rotation.set(0, ry, Math.PI / 2); m.position.set(x, y + 2.6, z); mScene.add(m);
      for (let k = -1; k <= 1; k++) { const w = new THREE.Mesh(B(1.1, 0.5, 0.1), win); w.position.set(x + Math.cos(ry) * k * 2.4, y + 3.2, z + 2.62 - Math.sin(ry) * k * 2.4); w.rotation.y = ry; mScene.add(w); }
    });
    // runway marker lights
    for (let k = 0; k < 14; k++) { const x = -30 + k * 4.2, z = -36 - k * 1.4; const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), new THREE.MeshBasicMaterial({ color: k % 2 ? 0x6fe8ff : 0xffffff })); l.position.set(x, groundH(x, z) + 0.3, z); mScene.add(l); }
  }
  function updateMoon() {
    for (const p of pulses) {
      const t = (time * 0.32 + p.ph) % 1;
      p.ring.position.copy(p.origin).addScaledVector(dishDir, 4 + t * 80);
      p.ring.scale.setScalar(5 + t * 26);
      p.ring.material.opacity = Math.pow(1 - t, 1.6) * 0.8;
    }
    beacon.visible = (time % 1.4) < 0.18;
  }

  /* ---------- Stage display planes in the main scene ---------- */
  // Stage shows rtA (outgoing scene) and rtC (incoming scene). uMix sweeps a pixel-block dissolve bottom-up,
  // with a soft glowing frontier; the outgoing scene pushes in while the incoming one settles from a zoom.
  const stagePlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { tA: { value: rtA.texture }, tB: { value: rtC.texture }, uMix: { value: 0 }, uHaze: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tA, tB; uniform float uMix, uHaze; uniform vec2 uRes; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 grid = vec2(uRes.x / uRes.y * 16.0, 16.0);
        vec2 blk = floor(vUv * grid);
        float f = vUv.y * 0.6 + h(blk) * 0.4;                 // bottom-up, ragged block edge
        float m = uMix * 1.25 - 0.1;
        float inB = step(f, m);
        float edge = (1.0 - smoothstep(0.0, 0.08, abs(f - m))) * step(0.001, uMix) * step(uMix, 0.999);
        vec2 px = (floor(vUv * grid * 3.0) + 0.5) / (grid * 3.0);   // chunky pixels near the frontier
        vec2 uv = mix(vUv, px, edge);
        vec2 ua = 0.5 + (uv - 0.5) * (1.0 - uMix * 0.12);
        vec2 ub = 0.5 + (uv - 0.5) * (1.0 + (1.0 - uMix) * 0.12);
        vec3 c = mix(texture2D(tA, ua).rgb, texture2D(tB, ub).rgb, inB);
        c += edge * vec3(0.55, 0.75, 0.95) * 0.3;
        // cloud layer during the landing: soft drifting puffs over a pale atmospheric blue
        if (uHaze > 0.0) {
          vec2 q = vUv * vec2(uRes.x / uRes.y, 1.0);
          float n = 0.5 + 0.25 * sin(q.x * 5.0 + uHaze * 6.0) * sin(q.y * 4.0 - uHaze * 5.0) + 0.25 * sin(q.x * 11.0 - q.y * 7.0 + uHaze * 9.0);
          vec3 cloud = mix(vec3(0.55, 0.72, 0.88), vec3(0.93, 0.96, 1.0), n);
          c = mix(c, cloud, smoothstep(0.0, 1.0, uHaze * (0.85 + 0.3 * n)));
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
  stagePlane.renderOrder = 0; scene.add(stagePlane);
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { map: { value: rtB.texture }, uCrop: { value: new THREE.Vector2(1, 1) }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: cardVert,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform vec2 uCrop; uniform float uK, uTime; varying vec2 vUv;
      void main(){
        vec2 c = vUv - 0.5; float r = length(c) * 2.0; if (r > 1.0) discard;
        float ang = (1.0 - uK) * 0.9 * (1.0 - r) * (1.0 - r);   // swirl that unwinds as it opens
        float s = sin(ang), co = cos(ang); vec2 rc = mat2(co, -s, s, co) * c;
        vec3 col = texture2D(map, 0.5 + rc * uCrop).rgb;
        float rim = smoothstep(0.86, 1.0, r);
        col = mix(col, vec3(0.45, 0.85, 1.0), rim * (1.0 - uK * 0.85));
        col += vec3(0.25, 0.55, 1.0) * smoothstep(0.55, 1.0, r) * 0.35 * (1.0 - uK);
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
  portal.renderOrder = 1; scene.add(portal);

  /* =========================================================
     Post pass: fisheye + RGB split + tearing/smear + water + CRT
     ========================================================= */
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tDiff: { value: rtMain.texture }, uTime: { value: 0 }, uGlitch: { value: 0 }, uBarrel: { value: 0.3 }, uAberr: { value: 0.002 }, uRes: { value: new THREE.Vector2() }, uVel: { value: 0 }, uWater: { value: -1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiff; uniform float uTime, uGlitch, uBarrel, uAberr, uVel, uWater; uniform vec2 uRes;
      varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 barrel(vec2 uv, float k){
        vec2 c = uv - 0.5; float a = uRes.x / uRes.y; c.x *= a;
        c *= (1.0 + k * dot(c, c)) / (1.0 + k * 0.25);
        c.x /= a; return c + 0.5;
      }
      void main(){
        vec2 uv = vUv; float t = floor(uTime * 18.0), g = uGlitch;
        float rows = mix(10.0, 60.0, h(vec2(t, 1.7))), row = floor(uv.y * rows);
        float tear = step(1.0 - g * 0.28, h(vec2(row, t)));
        uv.x += tear * (h(vec2(row, t + 3.0)) - 0.5) * 0.09 * g;
        float sy = h(vec2(t, 9.1)), sh = 0.015 + 0.07 * h(vec2(t, 4.2));
        if (g > 0.45 && uv.y > sy && uv.y < sy + sh && h(vec2(t, 5.5)) < g * 0.6) uv.y = sy;
        vec2 blk = floor(uv * vec2(12.0, 8.0));
        uv += step(1.0 - g * 0.06, h(blk + t)) * (vec2(h(blk + t + 1.0), h(blk + t + 2.0)) - 0.5) * 0.05;
        uv.x += sin(uv.y * 700.0 + uTime * 40.0) * 0.00008 * (1.0 + g * 2.0);

        // water: everything below the line is a rippled, mirrored reflection
        float wet = 0.0;
        if (uWater > 0.0 && uv.y < uWater) {
          float dy = uWater - uv.y;
          float squeeze = min(0.9, (1.0 - uWater) / max(uWater, 0.01));   // keep the reflection on-screen
          uv.y = uWater + dy * squeeze + sin(uv.x * 30.0 + uTime * 2.0) * 0.004 * (dy * 8.0 + 0.3);
          uv.x += sin(dy * 120.0 - uTime * 5.0) * 0.006 * (0.3 + dy * 3.0);
          wet = 1.0;
        }

        vec2 bu = barrel(uv, uBarrel);
        vec2 dir = (bu - 0.5) * uAberr * 6.0 + vec2(uAberr * (1.0 + g * 3.0), 0.0);
        vec3 col = vec3(texture2D(tDiff, bu + dir).r, texture2D(tDiff, bu).g, texture2D(tDiff, bu - dir).b);
        col = mix(col, col * vec3(0.62, 0.74, 0.86), wet * 0.65);
        col += wet * smoothstep(0.004, 0.0, abs(vUv.y - uWater)) * 0.25;
        vec2 q = abs(bu - 0.5) * 2.0;
        col *= smoothstep(1.0, 0.985, max(q.x, q.y));
        col *= 0.9 + 0.1 * sin(vUv.y * uRes.y * 1.6);
        col += (h(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.035;
        col *= 0.975 + 0.025 * smoothstep(0.0, 0.06, abs(fract(vUv.y + uTime * 0.05) - 0.5));
        vec2 c = vUv - 0.5; col *= 1.0 - dot(c, c) * 1.1;
        col += tear * g * 0.03;
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
  const postScene = new THREE.Scene(); postScene.add(post);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.position.z = (h / 2) / Math.tan(THREE.MathUtils.degToRad(20)); camera.updateProjectionMatrix();
    rtMain.setSize(w * PR, h * PR);
    rtA.setSize(w * PR * 0.8, h * PR * 0.8); rtC.setSize(w * PR * 0.8, h * PR * 0.8); rtB.setSize(w * PR * 0.6, h * PR * 0.6);
    stagePlane.material.uniforms.uRes.value.set(w, h);
    for (const c of [hCam, pCam, mCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    post.material.uniforms.uRes.value.set(w * PR, h * PR);
  }
  on(window, 'resize', resize); resize();

  /* ---------- Loader -> intro ---------- */
  let introStart = -1;
  (() => {
    const ld = $('#ld'), pct = $('#pct'); let p = 0, fontsOk = false;
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => fontsOk = true);
    const iv = trackInterval(() => {
      p = Math.min(fontsOk ? 100 : 90, p + Math.random() * 12);
      ld.style.left = (3 + p / 100 * 105) + 'px'; pct.textContent = String(Math.floor(p)).padStart(3, '0') + '%';
      if (p >= 100) { clearInterval(iv); setTimeout(() => {
        $('#loader').classList.add('done'); introStart = performance.now(); kick(1.0);
        root.querySelectorAll('#hero [data-scramble]').forEach((el, i) => setTimeout(() => scramble(el, 26), 300 + i * 150));
      }, 250); }
    }, 90);
  })();

  /* =========================================================
     Frame loop
     ========================================================= */
  const hero = $('#hero'), work = $('#work'), about = $('#about'), stage = $('#stage');
  const heroL = $('.hero-l'), heroR = $('.hero-r'), hint = $('.hint');
  const stAbout = $('#stAbout'), stWho = $('#stWho'), stContact = $('#stContact');
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;   // OS "reduce motion" turns effects off
  let last = performance.now(), time = 0, lastScroll = scrollY, vel = 0, spike = 0, nextSpike = 3, gridTimer = 0, glitchSm = 0, dt = 0.016;
  const lerp = (a, b, t) => a + (b - a) * (1 - Math.pow(1 - t, dt * 60));
  // stage timeline (0..1 over the sticky section)
  const T = { aboutEnd: 0.3, swap: 0.345, waterEnd: 0.39, whoEnd: 0.68, portalStart: 0.7, portalEnd: 0.86 };
  function showPanel(el, a, b, p, fade = 0.025) {
    const o = smooth(a - fade, a, p) * (1 - smooth(b, b + fade, p));
    el.style.opacity = o.toFixed(3);
    el.classList.toggle('on', o > 0.5);
    if (o > 0.5 && !el._shown) { el._shown = true; el.querySelectorAll('[data-scramble]').forEach(s => scramble(s)); typeBlock(el); kick(0.15); }
    return o;
  }

  function frame(now) {
    if (dead) return;
    rafId = requestAnimationFrame(frame);
    dt = Math.min((now - last) / 1000, 0.1); last = now; time += dt;
    // detail view covers the page: only keep its live previews running
    if (D.open >= 0) { drawCard(cards[D.open]); drawDetail(); return; }
    if (lenis) lenis.raf(now);
    const sv = lenis ? lenis.velocity : (scrollY - lastScroll); lastScroll = scrollY;
    vel = lerp(vel, Math.abs(sv), 0.15);
    nextSpike -= dt; if (nextSpike < 0) { spike = CALM ? 0 : 0.1 + Math.random() * 0.15; nextSpike = 10 + Math.random() * 8; }
    spike *= Math.pow(0.88, dt * 60); glitchKick *= Math.pow(0.92, dt * 60);
    const passing = Math.min(1, vel / 10 + 0.08);
    let burst = 0;
    for (const el of [hero, work]) { const b = el.getBoundingClientRect().bottom, d = (b - innerHeight / 2) / (innerHeight * 0.3); burst += Math.exp(-d * d) * passing; }

    /* ---- hero ---- */
    const hr = sync(heroGrid, hero);
    heroGrid.scale.set(hr.width * 1.04, hr.height * 1.04, 1);
    heroGrid.visible = onScreen(hr);
    gridTimer -= dt; if (gridTimer < 0) { heroGrid.userData.reroll(); gridTimer = 0.18 + Math.random() * 0.4; }
    const heroOut = clamp01(-hr.top / hr.height);
    if (innerWidth < 760) {
      // phones: text is already full-width, so only lift it — sideways slides would push past the screen edge
      heroL.style.transform = heroR.style.transform = `translateY(${-heroOut * 60}px)`;
    } else {
      heroL.style.transform = `translate(${-heroOut * 120}px, calc(-50% + ${heroOut * 60}px))`;
      heroR.style.transform = `translate(${heroOut * 120}px, calc(-55% + ${heroOut * 60}px))`;
    }
    heroL.style.opacity = heroR.style.opacity = hint.style.opacity = String(1 - heroOut * 1.6);

    const intro = introStart < 0 ? 0 : Math.min(1, (now - introStart) / 2400);
    const idle = mouse.has ? 0 : 1;
    const ty = mouse.x * 0.62 + Math.sin(time * 0.45) * 0.12 * (0.4 + idle);
    const tx = mouse.y * 0.26 + Math.sin(time * 0.31) * 0.05;
    if (freeze > 0) { freeze -= dt; if (freeze <= 0) catchUp = 0.18; }
    else {
      const f = catchUp > 0 ? 0.35 : 0.028;
      rot.y = lerp(rot.y, ty, f); rot.x = lerp(rot.x, tx, f); catchUp -= dt;
      if (Math.random() < dt * 0.25 && Math.abs(ty - rot.y) > 0.1) freeze = 0.1 + Math.random() * 0.2;
    }
    lead.y = lerp(lead.y, ty, 0.14); lead.x = lerp(lead.x, tx, 0.14);
    trail.y = lerp(trail.y, rot.y, 0.05); trail.x = lerp(trail.x, rot.x, 0.05);
    const lag = Math.hypot(ty - rot.y, tx - rot.x), lagG = Math.max(0, lag - 0.06);
    const mouseSpeed = Math.hypot(mouse.vx, mouse.vy); const md = Math.pow(0.8, dt * 60); mouse.vx *= md; mouse.vy *= md;
    bustGlitch = lerp(bustGlitch, Math.min(0.6, lagG * 0.9 + mouseSpeed * 2 + (catchUp > 0 ? 0.45 : 0) + (freeze > 0 ? 0.1 : 0)), 0.2);
    const bs = Math.min(innerHeight * 0.33, innerWidth * (innerWidth < 760 ? 0.36 : 0.26));
    const bx = hr.left + hr.width / 2 - innerWidth / 2, by = -(hr.top + hr.height * 0.53 - innerHeight / 2);
    const setBust = (m, r, ox) => { m.position.set(bx + ox, by, 0); m.scale.setScalar(bs * (1 + heroOut * 0.15)); m.rotation.set(r.x, r.y, 0); m.visible = heroGrid.visible; };
    setBust(bustMain, rot, 0); setBust(ghostA, lead, 6 * bustGlitch); setBust(ghostB, trail, -6 * bustGlitch);
    const gOp = Math.min(0.25, lagG * 0.7 + bustGlitch * 0.15);
    for (const m of [bustMain, ghostA, ghostB]) { const u = m.material.uniforms; u.uTime.value = time; u.uIntro.value = intro; u.uGlitch.value = bustGlitch + spike * 0.2 + heroOut * 0.3 + (1 - intro) * 0.6; u.uClipY.value = -(hr.bottom - innerHeight / 2); u.uSize.value = camera.position.z * PR; }
    ghostAMat.uniforms.uOpacity.value = gOp; ghostBMat.uniforms.uOpacity.value = gOp * 0.9;

    /* ---- work ---- */
    const wr = sync(workBg, work);
    workBg.scale.set(wr.width, wr.height, 1);
    workBg.material.uniforms.uRep.value.set(wr.width / 1024, wr.height / 1024);
    workBg.material.uniforms.uOff.value = time * 0.01;
    workBg.visible = onScreen(wr);
    let best = -1, bestK = 9;
    cards.forEach((cd, i) => {
      const r = sync(cd.mesh, cd.el);
      const vis = onScreen(r); cd.mesh.visible = cd.shadow.visible = vis; if (!vis) return;
      const k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      if (Math.abs(k) < bestK) { bestK = Math.abs(k); best = i; }
      cd.hover = lerp(cd.hover, cd.hoverT, 0.12);
      const sc = 1 + cd.hover * 0.025;
      cd.mesh.scale.set(r.width * sc, r.height * sc, 1);
      cd.mesh.material.uniforms.uSize.value.set(r.width, r.height);
      cd.mesh.material.uniforms.uHover.value = cd.hover;
      // calm in the middle, swings + recedes as it leaves
      const kk = Math.sign(k) * Math.pow(Math.abs(k), 1.3);
      cd.mesh.rotation.set(-kk * 0.2, cd.dir * kk * 0.08, cd.dir * kk * 0.01);
      cd.mesh.position.z = -Math.abs(kk) * 120;
      cd.shadow.position.set(cd.mesh.position.x, cd.mesh.position.y - 26, cd.mesh.position.z - 1);
      cd.shadow.rotation.copy(cd.mesh.rotation);
      cd.shadow.scale.set(r.width + 120, r.height + 120, 1);
      cd.shadow.material.uniforms.uSize.value.set(r.width + 120, r.height + 120);
      drawCard(cd);
    });
    pickCard();
    const hudOn = wr.top < innerHeight * 0.35 && wr.bottom > innerHeight * 0.65 && best >= 0;
    hud.classList.toggle('on', hudOn);
    if (hudOn && best !== hudActive) {
      hudActive = best; const cd = cards[best];
      hudIdx.textContent = `[${String(best + 1).padStart(2, '0')}/${String(cards.length).padStart(2, '0')}]`;
      hudName.dataset.final = cd.name.toUpperCase(); scramble(hudName, 14);
      hudRole.dataset.final = 'Role: ' + cd.role; scramble(hudRole, 14);
      hudDots.querySelectorAll('b').forEach((b, j) => b.classList.toggle('on', j === best));
    }

    /* ---- stage (About → Who → Contact) ---- */
    const sr = sync(stagePlane, stage);
    stagePlane.scale.set(sr.width, sr.height, 1);
    const sVis = onScreen(sr); stagePlane.visible = sVis; portal.visible = false;
    const ar = about.getBoundingClientRect();
    const p = clamp01(-ar.top / (ar.height - innerHeight));
    let water = -1, stageG = 0;
    if (sVis) {
      // glitch spikes at each scene change
      for (const c of [T.swap]) { const d = (p - c) / 0.015; stageG += Math.exp(-d * d) * (0.12 + passing * 0.3); }   // the landing stays clean

      const mixK = smooth(T.aboutEnd, T.waterEnd, p);              // About -> Who dissolve
      const sm = stagePlane.material.uniforms;
      // Contact camera; `land` 0 → high above the surface looking down, 1 → standing on the ground
      const moonCam = (land = 1) => {
        const e = 1 - Math.pow(1 - land, 3);                         // decelerate into touchdown
        const gy = groundH(-4, 20) + 4.5;
        mCam.position.set(-4 + Math.sin(time * 0.05) * 1.5 * e, gy + (1 - e) * 140, 20 + (1 - e) * 30);
        _look.set(lerp0(-2, 6, e), lerp0(gy - 40, 22, e), lerp0(-30, -90, e));
        mCam.lookAt(_look);
      };
      sm.uHaze.value = 0;
      if (p >= T.portalStart && p < T.portalEnd) {
        // LANDING: dive into the planet's atmosphere, through the clouds, then descend onto the surface
        const k = smooth(T.portalStart, T.portalEnd, p);
        sm.uHaze.value = k < 0.5 ? smooth(0.06, 0.42, k) : 1 - smooth(0.5, 0.9, k);
        sm.uMix.value = 1;
        if (k < 0.5) {
          updatePlanet();
          planet.children.forEach((c, i) => c.visible = i === 0);   // network nodes/arcs off while we dive
          const dv = k / 0.5;                                          // 0 → 1 across the dive
          const dir = planetApproachDir();
          const rad = lerp0(PLANET_NEAR, PR_R * 1.012, 1 - Math.pow(1 - dv, 2));
          pCam.position.copy(dir).multiplyScalar(rad);
          pCam.lookAt(_look.copy(dir).multiplyScalar(PR_R * dv * 0.97));   // turn from the planet's centre to the ground below
          pCam.clearViewOffset();
          renderer.setRenderTarget(rtC); renderer.render(pScene, pCam);
        } else {
          updateMoon(); moonCam((k - 0.5) / 0.5);
          renderer.setRenderTarget(rtC); renderer.render(mScene, mCam);
        }
      } else if (p < T.portalEnd) {
        if (mixK < 1) {
          // hologram: the site assembles as you scroll; camera drifts slightly closer
          const q = clamp01(p / T.aboutEnd);
          updateHolo(0.12 + 0.95 * smooth(0.0, T.aboutEnd * 0.85, p));
          if (innerWidth / innerHeight < 0.9) {
            // portrait: hologram centred in the upper part of the screen, text sits below it
            hCam.position.set(HOLO_POS.x - 0.8 + Math.sin(time * 0.1) * 0.06, 2.4, 19 - q * 2.5 - mixK * 1.5);
            hCam.lookAt(HOLO_POS.x - 0.4, 0.4, 0);
          } else {
            hCam.position.set(-0.6 + q * 0.6 + Math.sin(time * 0.1) * 0.06, 3.0 + Math.sin(time * 0.13) * 0.04, 13 - q * 2.2 - mixK * 1.5);
            hCam.lookAt(2.2, 2.3, 0);
          }
          renderer.setRenderTarget(rtA); renderer.render(hScene, hCam);
        }
        if (mixK > 0) {
          // planet: keeps growing as we fly toward it, drifting from the right of the text to the centre
          updatePlanet();
          planet.children.forEach(c => c.visible = true);
          const q = clamp01((p - T.aboutEnd) / (T.portalStart - T.aboutEnd)), e = q * q * (3 - 2 * q);
          const dir = planetApproachDir();
          pCam.position.copy(dir).multiplyScalar(lerp0(120, PLANET_NEAR, e));
          pCam.lookAt(0, 0, 0);
          const off = innerWidth / innerHeight >= 0.9 ? -innerWidth * 0.16 * (1 - smooth(0.7, 1, q)) : 0;
          pCam.setViewOffset(innerWidth, innerHeight, off, 0, innerWidth, innerHeight);
          renderer.setRenderTarget(rtC); renderer.render(pScene, pCam);
        }
        sm.uMix.value = mixK;
      } else {
        updateMoon(); moonCam();
        renderer.setRenderTarget(rtC); renderer.render(mScene, mCam);
        sm.uMix.value = 1;
      }
    }
    // overlays: About text rises from the bottom like the original
    // panels sit still in one slot; they only slide a few px while fading
    const oA = showPanel(stAbout, 0.02, T.aboutEnd, p), oW = showPanel(stWho, T.waterEnd + 0.01, T.whoEnd, p);
    const base = innerWidth / innerHeight < 0.9 ? '0px' : '-50%';   // matches the max-aspect-ratio:9/10 CSS rule
    stAbout.style.transform = `translateY(calc(${base} + ${((1 - oA) * 24).toFixed(1)}px))`;
    stWho.style.transform = `translateY(calc(${base} + ${((1 - oW) * 24).toFixed(1)}px))`;
    showPanel(stContact, T.portalEnd + 0.02, 2, p, 0.03);
    if (!sVis) { stAbout.style.opacity = stWho.style.opacity = stContact.style.opacity = 0; }

    /* ---- compose ---- */
    const g = CALM ? 0 : Math.min(0.6, spike * 0.3 + glitchKick * 0.6 + burst * 0.25 + stageG * 0.6 + (heroGrid.visible ? bustGlitch * 0.05 : 0));
    glitchSm = lerp(glitchSm, g, 0.3);
    const u = post.material.uniforms;
    u.uTime.value = time; u.uGlitch.value = glitchSm; u.uVel.value = Math.min(1, vel / 60);
    u.uBarrel.value = CALM ? 0.06 : 0.14;              // fixed, gentle curve — no swelling while scrolling
    u.uAberr.value = 0.0006 + glitchSm * 0.002;
    u.uWater.value = water;
    document.body.classList.toggle('glitching', glitchSm > 0.8);

    renderer.setRenderTarget(rtMain); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  }
  rafId = requestAnimationFrame(frame);

  // deep link: #project/<slug> opens that project's detail
  const deep = location.hash.match(/^#project\/(.+)$/);
  if (deep) { const i = DETAILS.findIndex(d => d.slug === deep[1]); if (i >= 0) setTimeout(() => openDetail(i), 1200); }

  return () => {
    dead = true;
    cancelAnimationFrame(rafId);
    listeners.forEach(([t, type, fn, opts]) => t.removeEventListener(type, fn, opts));
    intervals.forEach(clearInterval);
    lenis.destroy();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    document.body.classList.remove('glitching', 'detail-open');
    document.body.style.cursor = '';
  };
}

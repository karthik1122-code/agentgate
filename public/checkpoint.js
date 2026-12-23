// The checkpoint: one truck is one tool call. It only shows what the policy engine answered; it decides nothing.
import * as T from '/three.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LAMP = { allow: 0x35d682, approved: 0x35d682, hold: 0xffd21f, deny: 0xff5443 };
const ease = t => 1 - (1 - t) ** 3, inOut = t => t * t * (3 - 2 * t);

const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: .85, ...o });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b; };
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
const stripes = (w, h, step) => canvasTex(w, h, (g) => { g.fillStyle = '#ffd21f'; g.fillRect(0, 0, w, h); g.fillStyle = '#14120a'; for (let x = -h; x < w + h; x += step * 2) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + step, h); g.lineTo(x + step + h, 0); g.lineTo(x + h, 0); g.fill(); } });

function truck(tool, arg) {
  const g = new T.Group(), body = mat(0xf2efe4), dark = mat(0x1a1914), trim = mat(0xffd21f);
  const label = canvasTex(1536, 512, (c, w, h) => {
    c.fillStyle = '#f2efe4'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd21f'; c.fillRect(0, h - 46, w, 46);
    c.fillStyle = '#14120a'; let s = 236; const font = () => { c.font = `900 ${s}px "Big Shoulders Display", Impact, sans-serif`; };
    const t = tool.replaceAll('_', ' ').toUpperCase(); font(); while (c.measureText(t).width > w - 120 && s > 60) { s -= 6; font(); }
    c.textBaseline = 'middle'; c.fillText(t, 60, 176);
    c.font = '500 78px "IBM Plex Mono", monospace'; let a = arg; while (c.measureText(a).width > w - 120 && a.length > 4) a = `${a.slice(0, -2).replace(/…$/, '')}…`; c.fillText(a, 64, 372);
  });
  const side = new T.MeshStandardMaterial({ map: label, roughness: .7 });
  const trailer = new T.Mesh(new T.BoxGeometry(6.6, 2.5, 2.3), [body, body, body, dark, side, body]); trailer.position.set(-1.6, 2.05, 0); trailer.castShadow = trailer.receiveShadow = true;
  g.add(trailer, box(9, .3, 2, dark, -.6, .68, 0), box(1.7, 2.1, 2.2, trim, 2.9, 1.85, 0), box(.5, .75, 1.9, mat(0x0b0f12, { roughness: .2, metalness: .5 }), 3.56, 2.3, 0), box(.3, .5, 2.2, dark, 3.8, .95, 0));
  for (const x of [-4, -2.9, 2.9]) for (const z of [-1, 1]) { const w = new T.Mesh(new T.CylinderGeometry(.52, .52, .42, 20), dark); w.rotation.x = Math.PI / 2; w.position.set(x, .52, z); w.castShadow = true; g.add(w); }
  const lit = new T.MeshBasicMaterial({ color: 0xfff3c4 }); for (const z of [-.75, .75]) { const l = new T.Mesh(new T.BoxGeometry(.06, .26, .36), lit); l.position.set(3.98, 1.05, z); g.add(l); }
  const beam = new T.Mesh(new T.ConeGeometry(1.7, 8, 24, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying float v;void main(){v=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;void main(){gl_FragColor=vec4(1.,.9,.6,.16*v*v);}' }));
  beam.rotation.z = Math.PI / 2; beam.position.set(8, 1, 0); g.add(beam);
  g.userData.free = () => { label.dispose(); g.traverse(o => { o.geometry?.dispose(); }); };
  return g;
}

export async function createCheckpoint(canvas) {
  let gl; try { gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { return null; }
  await Promise.allSettled([document.fonts.load('900 100px "Big Shoulders Display"'), document.fonts.load('500 40px "IBM Plex Mono"')]);
  gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.25;
  const s = new T.Scene(), night = 0x0d0d09; s.background = new T.Color(night); s.fog = new T.Fog(0x17150c, 28, 90);
  const cam = new T.PerspectiveCamera(30, 1, .1, 200);
  s.add(new T.HemisphereLight(0x8d8f7a, 0x1c1b10, .75));
  const key = new T.SpotLight(0xffe6a6, 900, 46, .62, .7, 1.7); key.position.set(-1, 15, 9); key.target.position.set(-1.5, 0, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; s.add(key, key.target);
  const glow = new T.PointLight(0xffd21f, 0, 26, 1.6); glow.position.set(1.4, 5.6, 2.6); s.add(glow);

  // Road, stop line and lane marks
  const ground = new T.Mesh(new T.PlaneGeometry(260, 160), mat(0x2a2819)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
  const road = new T.Mesh(new T.PlaneGeometry(260, 9), mat(0x24231c, { roughness: .6 })); road.rotation.x = -Math.PI / 2; road.position.y = .02; road.receiveShadow = true; s.add(road);
  const paint = new T.MeshStandardMaterial({ color: 0xd8d2ba, roughness: .8 });
  const flat = (w, d, x, z, m = paint) => { const p = new T.Mesh(new T.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, .035, z); p.receiveShadow = true; s.add(p); };
  flat(260, .14, 0, 4.2); flat(260, .14, 0, -4.2); for (let x = -90; x < 90; x += 6) flat(2.6, .14, x, 2.1);
  flat(1.1, 8.2, -.9, 0, new T.MeshStandardMaterial({ map: stripes(512, 1024, 64), roughness: .8 }));
  // Fence posts and lamps give the road its depth
  const post = mat(0x3a382c); for (let x = -80; x <= 80; x += 5) s.add(box(.16, 1.5, .16, post, x, .75, -6.4)); s.add(box(170, .08, .08, post, 0, 1.4, -6.4), box(170, .08, .08, post, 0, .8, -6.4));
  const bulb = new T.MeshBasicMaterial({ color: 0xffe3a0 }); for (const x of [-56, -36, 20, 38, 56]) { s.add(box(.2, 8, .2, post, x, 4, -7.6), box(.2, .2, 2.4, post, x, 8, -6.5)); const b = new T.Mesh(new T.BoxGeometry(.5, .12, 1), bulb); b.position.set(x, 7.86, -5.6); s.add(b); }
  // Last light behind the hills
  const sky = new T.Mesh(new T.PlaneGeometry(420, 90), new T.ShaderMaterial({ depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){float h=u.y*90.;float d=u.x-.46;float g=exp(-h*.075)*exp(-d*d*16.);gl_FragColor=vec4(mix(vec3(.05,.05,.034),vec3(.74,.46,.06),g*.8),1.);}' })); sky.position.set(0, 45, -92); s.add(sky);
  for (const [x, z, r, h] of [[-46, -62, 34, 13], [4, -74, 46, 11], [52, -64, 36, 16]]) { const m = new T.Mesh(new T.SphereGeometry(1, 40, 20), new T.MeshBasicMaterial({ color: 0x12110b, fog: false })); m.scale.set(r, h, 14); m.position.set(x, 0, z); s.add(m); }
  // Booth, signal and boom
  const booth = new T.Group(); booth.position.set(1.6, 0, -5.4); booth.add(box(3, 3.4, 2.2, mat(0x2c2a20), 0, 1.7, 0), box(3.6, .24, 2.8, mat(0xffd21f), 0, 3.5, 0)); const win = new T.Mesh(new T.PlaneGeometry(2.2, 1.1), new T.MeshBasicMaterial({ color: 0xffe9b0 })); win.position.set(0, 2.1, 1.12); booth.add(win); s.add(booth);
  const mast = new T.Group(); mast.position.set(1.4, 0, -4.7); mast.add(box(.3, 7.2, .3, mat(0x191812), 0, 3.6, 0), box(1.15, 3.1, .7, mat(0x11100b), 0, 6.6, .35)); const bulbs = {};
  [['deny', 7.55], ['hold', 6.6], ['allow', 5.65]].forEach(([k, y]) => { const m = new T.MeshBasicMaterial({ color: 0x2c2a22 }); const b = new T.Mesh(new T.CircleGeometry(.36, 32), m); b.position.set(0, y, .72); mast.add(b); bulbs[k] = m; }); s.add(mast);
  const boom = new T.Group(); boom.position.set(.5, 1.35, -4.4); const arm = box(.2, .34, 8.6, new T.MeshStandardMaterial({ map: (() => { const t = stripes(1024, 64, 64); return t; })(), roughness: .6, emissive: 0x332a05 }), 0, 0, 4.3); boom.add(arm); s.add(boom, box(.7, 1.5, .7, mat(0xffd21f), .5, .75, -4.4));

  let W = 0, H = 0, state = 'idle', t0 = 0, now = 0, raf = 0, seen = true, lift = 0, from = 0, active = null, leaving = [], due = null;
  const fit = () => {
    const r = canvas.getBoundingClientRect(); if (!r.width || (r.width === W && r.height === H)) return; W = r.width; H = r.height; gl.setSize(W, H, false);
    const tall = W / H < 1; cam.aspect = W / H; cam.fov = tall ? 34 : 30; cam.position.set(tall ? 3 : 7, tall ? 5.6 : 5, tall ? 25 : 24); cam.lookAt(tall ? -2.4 : -7.2 + Math.max(0, 1.6 - W / H) * 6, tall ? 2.9 : 3.1, 0); cam.updateProjectionMatrix(); wake();
  };
  const colour = () => { for (const k in bulbs) bulbs[k].color.set(0x2c2a22); const k = state === 'approved' ? 'allow' : state; const on = LAMP[state] && !(state === 'hold' && !still && Math.floor((now - t0) / 550) % 2); if (LAMP[state]) bulbs[k].color.set(LAMP[state]).multiplyScalar(on ? 1 : .45); glow.color.set(LAMP[state] || 0xffd21f); glow.intensity = LAMP[state] ? (on ? 150 : 60) : 0; };
  // Where a truck is, from its phase and how long it has been in it.
  const STOP = -5.2;
  function place(tr) {
    const t = (now - tr.at) / 1000;
    if (tr.phase === 'in') { const k = Math.min(1, t / 1.5); tr.g.position.set(-46 + (STOP + 46) * ease(k), 0, 0); if (k === 1 && !tr.there) { tr.there = true; if (due) { const d = due; due = null; set(d); } } return k < 1; }
    if (tr.phase === 'pass') { const k = Math.min(1, Math.max(0, t - .35) / 2.2); tr.g.position.x = tr.x + 62 * k * k; return k < 1; }
    const k = Math.min(1, Math.max(0, t - .5) / 2.6), e = inOut(k); // turned away: back off, then leave by the side road
    tr.g.position.set(tr.x - 15 * e, 0, 17 * e * e * e); tr.g.rotation.y = e * 1.15; return k < 1;
  }
  const drop = tr => { s.remove(tr.g); tr.g.userData.free(); };
  function set(next) {
    state = next; t0 = now = performance.now(); from = lift;
    if (active && (next === 'allow' || next === 'approved')) { Object.assign(active, { phase: 'pass', at: now, x: active.g.position.x }); leaving.push(active); active = null; }
    if (active && next === 'deny') { Object.assign(active, { phase: 'back', at: now, x: active.g.position.x }); leaving.push(active); active = null; }
    if (still) { leaving.forEach(drop); leaving = []; }
    wake();
  }
  function draw() {
    raf = 0; if (!seen) return; now = performance.now(); let busy = state === 'hold' && !still;
    if (active) busy = place(active) || busy; leaving = leaving.filter(tr => { if (place(tr)) { busy = true; return true; } drop(tr); return false; });
    const goal = state === 'allow' || state === 'approved' ? 1 : 0, k = still ? 1 : Math.min(1, (now - t0) / 600); lift = from + (goal - from) * inOut(k); if (k < 1 || leaving.length) busy = true;
    boom.rotation.x = -lift * 1.32; colour(); gl.render(s, cam); if (busy) raf = requestAnimationFrame(draw);
  }
  const wake = () => { if (!raf && seen) raf = requestAnimationFrame(draw); };
  new ResizeObserver(fit).observe(canvas); new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas); fit();

  return {
    /** A call drives up. Its answer waits until it has stopped at the line. */
    arrive(tool, arg) {
      due = null; if (active) { Object.assign(active, { phase: 'back', at: performance.now(), x: active.g.position.x }); leaving.push(active); if (still) { leaving.forEach(drop); leaving = []; } }
      active = { g: truck(tool, arg), phase: 'in', at: still ? -1e6 : performance.now(), there: false }; s.add(active.g); set('checking');
      if (still) { active.g.position.x = STOP; active.there = true; }
    },
    answer(next) { if (active && !active.there) due = next; else set(next); },
  };
}

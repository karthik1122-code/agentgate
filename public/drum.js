// The 56 hand-written cases, on a drum. The list and the verdicts come from public/attacks.json, which the test suite writes.
import { still } from '/reveal.js';
const $ = id => document.getElementById(id), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const COL = { deny: 0, approve: 1, allow: 2 }, SAY = { deny: 'Refused', approve: 'Needs you', allow: 'Allowed' };

export async function drum() {
  const sec = $('attacks'), box = $('drum'), key = $('bigkey'); if (!sec) return;
  let rows; try { rows = await fetch('/attacks.json').then(r => r.json()); } catch { sec.classList.add('flat'); $('d-why').textContent = 'The list did not load. Reload the page to try again.'; return; }
  // Normal calls sit between the attacks, the way they would on a real day.
  const bad = rows.filter(r => r.attack), good = rows.filter(r => !r.attack), list = []; bad.forEach((r, i) => { list.push(r); if (i % 4 === 2 && good.length) list.push(good.shift()); }); list.push(...good);
  const N = list.length, lines = list.map(r => { const li = el('li', `v-${r.verdict}`), sp = r.call.indexOf(' '), t = el('span', 'tl', sp < 0 ? r.call : r.call.slice(0, sp)); li.append(t, el('span', 'ar', sp < 0 ? '' : r.call.slice(sp + 1))); box.append(li); return li; });
  const total = list.map(() => ({})), run = { deny: 0, approve: 0, allow: 0 }; list.forEach((r, i) => { run[r.verdict]++; total[i] = { ...run }; });
  let at = -1, frame = -1, on = false, cur = 0;
  const show = i => { if (i === at) return; at = i; const r = list[i]; $('d-trick').textContent = r.trick[0].toUpperCase() + r.trick.slice(1); $('d-why').textContent = r.why[0].toUpperCase() + r.why.slice(1).replace(/\.?$/, '.'); for (const k of ['deny', 'approve', 'allow']) $(`n-${k}`).textContent = total[i][k]; key.setAttribute('aria-label', `${r.call}. ${SAY[r.verdict]}.`); sec.dataset.v = r.verdict; };
  const draw = f => {
    const i = Math.min(N - 1, Math.floor(f)), t = f - i, step = clamp((t - .18) / .5), e = step * step * (3 - 2 * step), pos = i + e, small = innerWidth < 1000, R = small ? 190 : 340, gap = small ? 13 : 12;
    lines.forEach((li, k) => { const d = (k - pos) * gap; if (Math.abs(d) > 74) { li.style.visibility = 'hidden'; return; } li.style.visibility = 'visible'; li.style.transform = `translateY(-50%) rotateX(${-d}deg) translateZ(${R}px) scale(${1500 / (1500 + 0) * (1 - R / 1500)})`; li.style.opacity = String(clamp(1.12 - Math.abs(d) / 56)); li.classList.toggle('past', k < pos - .4); li.classList.toggle('here', Math.abs(k - pos) < .5); });
    const now = step >= .5 ? Math.min(N - 1, i + 1) : i, press = step < .5 ? step * 2 : t < .68 ? 1 : clamp(1 - (t - .68) / .2), fr = Math.round(press * 4), id = COL[list[now].verdict] * 5 + fr;
    if (id !== frame) { frame = id; key.style.backgroundPosition = `${COL[list[now].verdict] * 50}% ${fr * 25}%`; }
    show(now);
  };
  const go = () => { if (!on) return; const r = sec.getBoundingClientRect(), p = clamp(-r.top / Math.max(1, r.height - innerHeight)), want = p * (N - 1); cur += (want - cur) * (still ? 1 : .22); if (Math.abs(want - cur) < .002) cur = want; draw(cur); requestAnimationFrame(go); };
  if (still) { sec.classList.add('flat'); lines.forEach(li => { li.classList.add('past'); }); show(N - 1); return; }
  draw(0); new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) requestAnimationFrame(go); }).observe(sec);
}

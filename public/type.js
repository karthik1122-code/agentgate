// Headlines. Every section moves its words a different way, and each way comes from what the section is about.
import { animate, stagger } from '/motion.js';
const EASE = [.22, 1, .36, 1], wait = ms => new Promise(r => setTimeout(r, ms));
const HEX = '0123456789abcdef';

/** Splits the text into words or letters, keeping the markup, and gives back a way to undo it. */
function cut(el, by) {
  const saved = [...el.childNodes].map(n => n.cloneNode(true)), parts = [];
  el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim()); if (!/^H\d$/.test(el.tagName)) el.setAttribute('role', 'text');
  const walk = node => [...node.childNodes].forEach(n => {
    if (n.nodeType === 1 && n.tagName !== 'BR') { walk(n); return; }
    if (n.nodeType !== 3) return;
    const f = document.createDocumentFragment();
    n.data.split(/(\s+)/).forEach(t => {
      if (!t.trim()) { if (t) f.append(' '); return; }
      const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
      if (by === 'word') { w.textContent = t; parts.push(w); } else for (const ch of t) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; w.append(s); parts.push(s); }
      f.append(w);
    });
    n.replaceWith(f);
  });
  walk(el);
  return { parts, done: () => { el.replaceChildren(...saved); } };
}
const all = list => Promise.all(list.map(a => a.finished ?? a));

const WAYS = {
  // First screen: words go down like keys and spring back.
  async press(el) { const { parts, done } = cut(el, 'word'); await all(parts.map((w, i) => { w.style.transformOrigin = '50% 100%'; animate(w, { opacity: [0, 1] }, { duration: .12, delay: i * .1 }); return animate(w, { y: ['-.55em', '.09em', 0], scaleY: [1.12, .8, 1] }, { duration: .62, delay: i * .1, times: [0, .42, 1], ease: ['easeIn', EASE] }); })); done(); },
  // Forty-four attacks: each word is stamped, and the line jumps when it lands.
  async stamp(el) { const { parts, done } = cut(el, 'word'); parts.forEach(w => { w.style.opacity = 0; }); for (const [i, w] of parts.entries()) { w.style.opacity = 1; animate(w, { scale: [2.7, 1], rotate: [i % 2 ? 5 : -5, 0], opacity: [0, 1] }, { duration: .17, ease: 'easeIn' }).finished.then(() => animate(el, { y: [0, 7, -2, 0] }, { duration: .24 })); await wait(150); } await wait(420); done(); },
  // Write your own: somebody types it.
  async typed(el) { const { parts, done } = cut(el, 'char'); parts.forEach(c => { c.style.opacity = 0; }); for (const c of parts) { parts.forEach(x => x.classList.remove('caret')); c.style.opacity = 1; c.classList.add('caret'); await wait(26 + Math.random() * 40); } await wait(900); done(); },
  // The log: every letter hangs from the one before it.
  async link(el) { const { parts, done } = cut(el, 'char'); parts.forEach(c => { c.style.transformOrigin = '0% 12%'; }); await all(parts.map((c, i) => { animate(c, { opacity: [0, 1] }, { duration: .08, delay: i * .024 }); return animate(c, { rotate: [96, 0] }, { type: 'spring', stiffness: 210, damping: 9, mass: .6, delay: i * .024 }); })); done(); },
  // The rules: it starts as a row of keys, and each one is pressed.
  async keys(el) { const { parts, done } = cut(el, 'char'); el.classList.add('as-keys'); await animate(parts, { opacity: [0, 1] }, { duration: .2, delay: stagger(.008) }).finished; await wait(260); parts.forEach((c, i) => setTimeout(() => c.classList.add('down'), i * 34)); await wait(parts.length * 34 + 620); el.classList.remove('as-keys'); done(); },
  // Six promises: a fingerprint that settles into words.
  async decode(el) { const { parts, done } = cut(el, 'char'), real = parts.map(c => c.textContent), t0 = performance.now(), end = parts.map((_, i) => 260 + i * 34 + Math.random() * 260); parts.forEach(c => { c.style.width = `${c.getBoundingClientRect().width}px`; c.classList.add('hex'); }); await new Promise(ok => { const go = t => { const s = t - t0; let left = 0; parts.forEach((c, i) => { if (s > end[i]) { if (c.textContent !== real[i] || c.classList.contains('hex')) { c.textContent = real[i]; c.classList.remove('hex'); } } else { left++; if ((s / 45 | 0) % 2 === i % 2) c.textContent = HEX[Math.random() * 16 | 0]; } }); if (left) requestAnimationFrame(go); else ok(); }; requestAnimationFrame(go); }); done(); },
  // What it doesn't do: the words run into a wall.
  async wall(el) { const { parts, done } = cut(el, 'word'); await all(parts.map((w, i) => { w.style.transformOrigin = '0% 100%'; animate(w, { opacity: [0, 1] }, { duration: .1, delay: i * .12 }); return animate(w, { x: ['5em', 0, '.34em', 0, '.08em', 0], scaleX: [1.25, .74, 1.04, .95, 1.01, 1] }, { duration: .95, delay: i * .12, times: [0, .32, .52, .7, .84, 1], ease: ['easeIn', 'easeOut', 'easeIn', 'easeOut', 'easeIn'] }); })); done(); },
  // Run it yourself: written in one go, with the line under it.
  async sign(el) { el.classList.add('signed'); await animate(el, { clipPath: ['inset(-10% 100% -20% 0%)', 'inset(-10% -4% -20% 0%)'] }, { duration: 1.1, ease: [.6, .05, .3, 1] }).finished; el.style.clipPath = ''; el.classList.add('lined'); },
  // The last line: held back in a blur until it's cleared.
  async clear(el) { const { parts, done } = cut(el, 'word'); await all(parts.map((w, i) => animate(w, { filter: ['blur(.32em)', 'blur(0em)'], opacity: [.25, 1], x: ['-.18em', 0] }, { duration: .8, delay: .5 + i * .16, ease: EASE }))); done(); },
};
/** Plays the headline's own movement. Anything without one gets the press. */
export const headline = el => { el.style.opacity = 1; return (WAYS[el.dataset.ty] || WAYS.press)(el); };

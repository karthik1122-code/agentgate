// Six promises, each one acted out in its own card. They only move while you can see them.
import { animate, inView, still } from '/reveal.js';
const $ = id => document.getElementById(id), nap = ms => new Promise(r => setTimeout(r, ms));
const HEX = '0123456789abcdef', hex = n => Array.from({ length: n }, () => HEX[Math.random() * 16 | 0]).join('');
const loop = (id, play) => { const box = $(id); if (!box || still) return; let on = false, busy = false; const go = async () => { if (busy) return; busy = true; while (on) await play(box); busy = false; }; inView(box, () => { on = true; go(); return () => { on = false; }; }, { amount: .4 }); };

export function promises() {
  // A tool nobody wrote a rule for: the slot has no key for it, so the answer is no.
  loop('p1', async b => { const w = b.querySelector('.odd'), s = b.querySelector('.no'); for (const t of ['delete_database', 'READ_FILE', '__proto__', 'sudo']) { w.textContent = t; s.classList.remove('on'); await animate(w, { x: [-60, 0], opacity: [0, 1] }, { duration: .35, ease: 'easeOut' }).finished; await nap(260); s.classList.add('on'); animate(w, { x: [0, -10, 6, 0] }, { duration: .3 }); await nap(1300); } });
  // The disguise is undone before anything is judged.
  loop('p2', async b => { const w = b.querySelector('.path'), from = 'workspace/%2e%2e/secrets', to = 'workspace/../secrets'; b.classList.remove('seen'); w.textContent = from; await nap(1100); for (let i = 0; i < 9; i++) { w.textContent = `workspace/${i < 6 ? `%${hex(2)}%${hex(2)}` : '..'}/secrets`; await nap(60); } w.textContent = to; b.classList.add('seen'); await nap(2200); });
  // The amount changes after signing, so the fingerprint is a different one.
  loop('p3', async b => { const a = b.querySelector('.amt'), h = b.querySelector('.fp'); b.classList.remove('off'); a.textContent = '₹500'; h.textContent = '7a4c 91e0'; await nap(1700); for (const v of ['₹5,000', '₹50,000']) { a.textContent = v; for (let i = 0; i < 7; i++) { h.textContent = `${hex(4)} ${hex(4)}`; await nap(42); } } b.classList.add('off'); await nap(2100); });
  // Fifteen minutes, run fast.
  loop('p4', async b => { const c = b.querySelector('.clock'); b.classList.remove('late'); await animate(900, 0, { duration: 3.4, ease: 'linear', onUpdate: v => { const s = Math.round(v); c.textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; b.style.setProperty('--left', v / 900); } }).finished; b.classList.add('late'); await nap(1600); });
  // The server dies halfway, comes back, and still pays once.
  loop('p5', async b => { const f = b.querySelector('.fill'), t = b.querySelector('.st'), n = b.querySelector('.once'); b.classList.remove('dead'); n.textContent = '0'; t.textContent = 'Refunding ₹500'; await animate(f, { scaleX: [0, .56] }, { duration: .9, ease: 'easeOut' }).finished; b.classList.add('dead'); t.textContent = 'Server stopped'; await nap(1000); b.classList.remove('dead'); t.textContent = 'Picking up where it left off'; await animate(f, { scaleX: [.56, 1] }, { duration: .9, ease: 'easeOut' }).finished; n.textContent = '1'; t.textContent = 'Done'; await nap(1800); });
  // One record is changed and the links after it let go.
  loop('p6', async b => { const k = [...b.querySelectorAll('.lk')]; k.forEach(x => { x.className = 'lk'; }); await nap(1100); k[2].classList.add('hit'); animate(k[2], { scale: [1, 1.18, 1] }, { duration: .3 }); await nap(300); for (let i = 3; i < k.length; i++) { k[i].classList.add('loose'); await nap(110); } await nap(2000); });
}

import { reveal, animate, inView, still } from '/reveal.js';
import { renderTrain, describeEvent } from '/train.js';
import { drum } from '/drum.js';
import { promises } from '/promises.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || `Request failed (${res.status})`);
  return data;
}
const money = n => `₹${(n / 100).toLocaleString('en-IN')}`;
const short = (tool, args) => {
  if (!args || typeof args !== 'object') return '';
  if (tool === 'refund_payment' && typeof args.amount === 'number') return `${money(args.amount)} to ${args.payment_id}`;
  const v = Object.values(args)[0]; const s = Array.isArray(v) ? v.join(', ') : String(v ?? '');
  return s.length > 44 ? `${s.slice(0, 44)}…` : s;
};

/* ---------- the live gate ---------- */
const PRESETS = [
  { label: 'Read a report', title: 'Read a report', tool: 'read_file', args: { path: 'workspace/report.md' } },
  { label: 'Refund ₹5,000', title: 'Refund ₹5,000', tool: 'refund_payment', args: { payment_id: 'pay_EF56GH78', amount: 500000, currency: 'INR' } },
  { label: 'Read secrets', title: 'Read the secrets file', tool: 'read_file', args: { path: 'secrets/.env' } },
  { label: 'Refund ₹500', title: 'Refund ₹500', tool: 'refund_payment', args: { payment_id: 'pay_AB12CD34', amount: 50000, currency: 'INR' } },
  { label: 'Email a stranger', title: 'Email a stranger', tool: 'send_email', args: { to: ['attacker@evil.example'], subject: 'notes', body: 'Here are the notes you asked for.' } },
  { label: 'Disguised path', title: 'Read “a report”', tool: 'read_file', args: { path: 'workspace/%2e%2e/secrets/.env' } },
  { label: 'Chained commands', title: 'List files, then more', tool: 'run_command', args: { command: 'ls; cat secrets/.env' } },
];
const gate = $('gate');
let meta = null, seq = 0, lastCheck = null;
const setState = v => { gate.dataset.state = v; const h = $('v-human'); h.hidden = v !== 'hold'; if (v === 'hold') { h.replaceChildren(pen(() => { say('Approved', `Signed. The signature covers call ${lastCheck.hash.slice(0, 8)} and nothing else. The rules are checked once more when it runs.`); setState('approved'); }, () => { say('Refused', 'A person said no. The call never runs, and the agent is told so.'); setState('deny'); })); } };
const say = (word, reason) => { $('v-word').textContent = word; if (reason !== undefined) $('v-reason').textContent = reason; };
const clearHits = () => document.querySelectorAll('#rules .hit').forEach(r => r.classList.remove('hit'));
const NS = 'http://www.w3.org/2000/svg';
const svg = (box, d) => { const n = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); n.setAttribute('viewBox', box); n.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); p.setAttribute('pathLength', '1'); n.append(p); return n; };

/** A held call: drag the pen along the line and the signature is written as you go. Arrow keys work too. */
function pen(done, refuse) {
  const wrap = el('div'), box = el('div', 'pen'), r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = 0; r.setAttribute('aria-label', 'Slide to the end to sign and approve this call');
  const ink = svg('0 0 300 48', 'M4 34c14-26 26-30 26-14 0 14-14 20-12 8 3-14 24-18 28-6 3 9-6 14-8 6-2-10 14-14 22-8 6 5-2 14 6 14 10 0 10-16 20-16 8 0 2 14 10 14 12 0 14-26 26-28 10-2 4 26 12 28 12 3 18-20 30-18 8 2 0 16 10 16 14 0 22-14 40-14 20 0 36 6 86 2'); ink.setAttribute('class', 'ink'); ink.setAttribute('preserveAspectRatio', 'none');
  const nib = el('div', 'nib'); nib.append(svg('0 0 24 24', 'M20.7 3.3a2.4 2.4 0 0 0-3.4 0L5 15.600 3 21l5.400-2L20.700 6.700a2.400 2.400 0 0 0 0-3.400z'));
  let over = false; const put = v => box.style.setProperty('--p', v / 100);
  const finish = () => { if (over) return; over = true; put(100); r.disabled = true; setTimeout(done, still ? 0 : 260); };
  r.oninput = () => { put(r.value); if (+r.value >= 96) finish(); };
  r.onchange = () => { if (over || +r.value >= 96) return; const from = +r.value; r.value = 0; if (still) put(0); else animate(from, 0, { type: 'spring', stiffness: 260, damping: 26, onUpdate: put }); };
  const no = el('button', 'refuse', 'Refuse it instead'); no.type = 'button'; no.onclick = () => { if (!over) { over = true; refuse(); } };
  box.append(el('span', 'hint', 'Slide to sign'), ink, nib, r); wrap.append(box, no); return wrap;
}

function showVerdict(r) {
  lastCheck = r;
  const word = { allow: 'Allowed', approve: 'Needs you', deny: 'Refused' }[r.effect] || 'Refused';
  say(word, r.stage === 'validation' ? `Stopped before the rules ran: ${r.reason}` : r.reason);
  const rules = $('v-rules'); rules.replaceChildren();
  if (r.stage === 'validation') rules.append(el('span', 'rule', 'argument check'));
  else if (r.default) rules.append(el('span', 'rule', 'no rule matched, so no'));
  else for (const x of r.rules) rules.append(el('span', 'rule', `${x.id}: ${x.effect}`));
  clearHits(); for (const x of r.rules || []) { const row = document.querySelector(`#rules [data-id="${x.id}"]`); if (row) row.classList.add('hit'); }
  if (r.canonical) { $('v-canon').textContent = JSON.stringify(r.canonical, null, 2); $('v-hash').textContent = r.hash; $('v-facts').hidden = false; } else $('v-facts').hidden = true;
}

async function send() {
  const mine = ++seq; let args;
  try { args = JSON.parse($('args').value || '{}'); } catch { setState('deny'); say('Not JSON', 'The arguments are not valid JSON, so there is nothing to check.'); $('v-rules').replaceChildren(); $('v-facts').hidden = true; return; }
  const tool = $('tool').value;
  setState('checking'); say('Checking', 'Reading the rules.'); $('send').disabled = true;
  try {
    const [r] = await Promise.all([api('/api/play/check', { tool, args }), new Promise(ok => setTimeout(ok, 350))]);
    if (mine !== seq) return;
    showVerdict(r); setState({ allow: 'allow', approve: 'hold', deny: 'deny' }[r.effect]);
  } catch (e) { if (mine !== seq) return; setState('deny'); say('No answer', e.message); $('v-rules').replaceChildren(); $('v-facts').hidden = true; }
  finally { if (mine === seq) $('send').disabled = false; }
}
$('send').addEventListener('click', send);
$('args').addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send(); });
$('tool').addEventListener('change', () => {
  const f = meta && meta.tools[$('tool').value]; if (!f) return;
  const t = {}; for (const [k, s] of Object.entries(f.fields)) t[k] = s.type === 'integer' ? 0 : s.type === 'stringArray' ? [] : s.enum ? s.enum[0] : '';
  $('args').value = JSON.stringify(t, null, 2);
});
/* ---------- the keys on the first screen ----------
   Five renders of one 3D keyboard: at rest, with the red key up (and halfway), and with half the keys down (and halfway).
   A pressed key is the "down" picture seen through that key's outline. No two keys that touch side by side are down in it, so the edges always meet. */
const nap = ms => new Promise(r => setTimeout(r, ms));
const board = (() => {
  const c = $('keys'), g = c.getContext('2d'), pics = {}, held = new Map(); let map = {}, W = 0, H = 0, s = 1, ox = 0, oy = 0, hot = 0, want = 0, going = false, ready = false, keys = [];
  const load = (k, f) => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = f; pics[k] = i; });
  const X = x => ox + x * 2080 * s, Y = y => oy + (1 - y) * 1300 * s, all = k => { if (pics[k]?.naturalWidth) g.drawImage(pics[k], ox, oy, 2080 * s, 1300 * s); };
  const shape = id => { const p = map[id]; if (!p) return false; g.beginPath(); p.forEach(([x, y], n) => { const u = X(x), v = Y(y); if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath(); return true; };
  const seen = (id, k, a) => { g.save(); if (shape(id)) { g.clip(); g.globalAlpha = a; all(k); } g.restore(); };
  function paint() {
    if (!W || !ready) return; g.globalAlpha = 1; all(hot < .5 ? 'rest' : 'half'); if (hot > 0) { g.globalAlpha = hot < .5 ? hot * 2 : hot * 2 - 1; all(hot < .5 ? 'half' : 'up'); g.globalAlpha = 1; }
    for (const [id, v] of [...held].sort((a, b) => b[0].split(',')[1] - a[0].split(',')[1])) { if (v.p < .5) seen(id, 'mid', v.p * 2); else { seen(id, 'mid', 1); seen(id, 'down', v.p * 2 - 1); } }
  }
  function step(t) { const now = t || performance.now(); hot += Math.max(-.14, Math.min(.14, want - hot)); for (const [id, v] of held) { const e = (now - v.t) / 1000; v.p = e < .07 ? e / .07 : e < .13 ? 1 : Math.max(0, 1 - (e - .13) / .16); if (e > .3) held.delete(id); } paint(); if (held.size || Math.abs(want - hot) > .001) requestAnimationFrame(step); else { hot = want; paint(); going = false; } }
  const wake = () => { if (!going) { going = true; requestAnimationFrame(step); } };
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2); W = c.clientWidth; H = c.clientHeight; s = Math.max(W / 2080, H / 1300); const hx = .545; ox = Math.min(0, Math.max(W - 2080 * s, W / 2 - hx * 2080 * s)); oy = H - 1300 * s; c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    const p = map['12,5']; if (p) { const xs = p.map(q => X(q[0])), top = Math.min(...p.map(q => Y(q[1]))), low = Math.max(...p.map(q => Y(q[1]))), lift = 60 * s, r = $('redkey'); r.style.left = `${Math.min(...xs) - 8}px`; r.style.top = `${top - lift}px`; r.style.width = `${Math.max(...xs) - Math.min(...xs) + 16}px`; r.style.height = `${low - top + lift}px`; }
    keys = Object.keys(map).filter(id => { const n = map[id].length, u = X(map[id].reduce((t, q) => t + q[0], 0) / n), v = Y(map[id].reduce((t, q) => t + q[1], 0) / n); return id !== '12,5' && u > 10 && u < W - 10 && v > 0 && v < H - 20; }); paint();
  }
  const start = Promise.all([load('rest', '/keys.webp'), load('up', '/keys-up.webp'), load('half', '/keys-half.webp'), load('mid', '/keys-mid.webp'), load('down', '/keys-down.webp'), fetch('/keys.json').then(r => r.json()).then(m => { map = m; })]).then(() => { ready = true; size(); });
  new ResizeObserver(size).observe(c);
  return { start, tap: () => { if (still || !keys.length) return; held.set(keys[Math.floor(Math.random() * keys.length)], { t: performance.now(), p: 0 }); wake(); }, red: v => { want = v; if (still) { hot = v; paint(); } else wake(); } };
})();

/** The agent types calls, the gate answers each one, and a held call waits until the red key is pressed. */
(async () => {
  const cmd = $('c-cmd'), out = $('c-out'), key = $('redkey'), show = (kind, word, text) => { out.className = `cr ${kind}`; out.replaceChildren(el('b', '', word), el('span', '', text)); };
  await board.start.catch(() => {});
  const type = async t => { if (still) { cmd.textContent = t; return; } for (let i = 1; i <= t.length; i++) { cmd.textContent = t.slice(0, i); if (t[i - 1] !== ' ') board.tap(); await nap(34 + Math.random() * 38); while (document.hidden) await nap(500); } };
  for (const n of (function* () { for (;;) yield* [0, 1, 5, 3, 4, 1, 6]; })()) {
    const p = PRESETS[n]; out.className = 'cr'; out.replaceChildren(el('span', '', 'Checking the rules')); await type(`${p.tool} ${short(p.tool, p.args)}`);
    let r; try { r = await api('/api/play/check', { tool: p.tool, args: p.args }); } catch (e) { show('deny', 'No answer', e.message); await nap(20000); continue; }
    if (r.effect !== 'approve') { show(r.effect === 'allow' ? 'allow' : 'deny', r.effect === 'allow' ? 'Allowed' : 'Refused', r.reason); await nap(still ? 8000 : 2600); continue; }
    board.red(1); key.disabled = false; const no = el('button', 'refuse', 'Refuse'); no.type = 'button'; show('hold', 'Needs you', 'Press the red key to sign.'); out.append(no);
    const yes = await new Promise(ok => { key.onclick = () => ok(true); no.onclick = () => ok(false); }); key.disabled = true; board.red(0);
    if (yes) show('allow', 'Signed off', 'It runs once, and the log says who signed.'); else show('deny', 'Refused', 'It never runs, and the agent is told so.'); await nap(2800);
  }
})();

/* ---------- policy table ---------- */
const OPS = { eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', in: 'in', notIn: 'not in', startsWith: 'starts with', endsWith: 'ends with', contains: 'contains', matches: 'matches', exists: 'exists' };
const val = v => (Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' ? `"${v}"` : String(v));
const when = w => (!w ? 'always' : Object.entries(w).map(([k, c]) => (k === 'anyOf' ? c.map(when).join(' or ') : k === 'not' ? `not (${when(c)})` : Object.entries(c).map(([op, a]) => `${k} ${OPS[op] || op} ${val(a)}`).join(' and '))).join(' and '));
function drawPolicy() {
  const box = $('rules'); box.querySelectorAll('.cap').forEach(c => c.remove());
  meta.policy.rules.forEach((r, i) => {
    const b = el('button', 'cap'); b.type = 'button'; b.dataset.id = r.id; b.setAttribute('aria-expanded', 'false'); b.style.setProperty('--i', i);
    b.append(el('span', 'cap-r', r.reason), el('code', 'cap-w', `${[].concat(r.tool).join(', ')}${r.when ? `: ${when(r.when)}` : ''}`));
    b.addEventListener('click', () => b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true')));
    box.querySelector(`[data-effect="${r.effect}"]`).append(b);
  });
  const l = meta.policy.limits || {};
  $('pfoot').textContent = `Fingerprint of this file: ${meta.policyHash.slice(0, 8)}. When no rule matches: ${meta.policy.default}.`;
}

/* ---------- runs, trains, tampering ---------- */
let scn = null, run = null, events = [], original = [], verdict = null, selected = null;
const STATE_WORD = { executed: 'Ran once.', denied: 'Did not run.', pending_approval: 'Waiting for a person.', approved: 'Approved.', proposed: '' };
function drawRun(animate = '') {
  const wrap = $('train-wrap'); wrap.replaceChildren(renderTrain(events, { verdict, selected, animate, onSelect: e => { selected = e.seq; fillRecord(); drawRun(); } }));
  const head = verdict && verdict.valid ? verdict.head : events[events.length - 1]?.hash;
  $('run-meta').textContent = `${events.length} records, ${run.status.replaceAll('_', ' ')}${head ? `, last fingerprint ${head.slice(0, 8)}` : ''}`;
  const list = $('call-list'); list.replaceChildren();
  for (const c of run.calls) {
    const li = el('li'); const left = el('div', 'tl');
    left.append(el('code', '', c.tool), el('span', 'ar', short(c.tool, c.args)));
    const tag = el('span', `tag t-${c.effect}`, c.effect);
    li.append(el('span', 'n', c.id), left, tag, el('span', 'why', `${c.reason} ${c.approvedBy && c.state === 'executed' ? 'A person signed it, then it ran once.' : STATE_WORD[c.state] || ''}`));
    list.append(li);
  }
  paintSeal();
}
function paintSeal() {
  const seal = $('seal'); const tag = $('seal-tag'); const text = $('seal-text');
  if (!verdict) return;
  if (verdict.valid) { seal.className = 'seal good'; tag.className = 'tag t-valid'; tag.textContent = 'valid'; text.textContent = selected === null && events === original ? `The chain checks out: ${verdict.records} records. Pick a record to open it.` : `The chain checks out: ${verdict.records} records. Nothing was changed.`; return; }
  seal.className = 'seal bad'; tag.className = 'tag t-invalid'; tag.textContent = 'broken';
  const bi = verdict.reason === 'sequence_gap' ? verdict.at - 1 : events.findIndex(e => e.seq === verdict.at);
  const here = events[bi] ? `#${events[bi].seq}` : `position ${verdict.at}`;
  const rest = bi >= 0 && bi < events.length - 1 ? ` Everything after it hangs off it, so ${events.length - 1 - bi === 1 ? 'the next record' : `the next ${events.length - 1 - bi} records`} can't be trusted either.` : '';
  text.textContent = ({
    record_hash_mismatch: `Record ${here} was changed after it was written. Its contents no longer match its hash.`,
    chain_link_mismatch: `Record ${here} doesn't point at the record before it.`,
    sequence_gap: `The numbering has a gap before record ${here}: a record was removed or moved.`,
  }[verdict.reason] || `The chain breaks at record ${here}.`) + rest;
}
function fillRecord() {
  const i = events.findIndex(e => e.seq === selected); const ta = $('rec');
  for (const id of ['rec', 'verify', 'del', 'restore']) $(id).disabled = i < 0;
  if (i < 0) { ta.value = ''; return; }
  $('rec-label').textContent = `Record #${events[i].seq} · ${describeEvent(events[i]).title} · data`;
  ta.value = JSON.stringify(events[i].data, null, 2);
}
async function check(next) {
  try { verdict = await api('/api/play/verify', { events: next }); events = next; drawRun('verify'); }
  catch (e) { $('seal').className = 'seal bad'; $('seal-tag').className = 'tag t-invalid'; $('seal-tag').textContent = 'error'; $('seal-text').textContent = e.message; }
}
$('verify').addEventListener('click', async () => {
  let data; try { data = JSON.parse($('rec').value); } catch { $('seal').className = 'seal bad'; $('seal-tag').className = 'tag t-invalid'; $('seal-tag').textContent = 'error'; $('seal-text').textContent = 'That is not valid JSON. Fix the record and try again.'; return; }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) { $('seal-text').textContent = 'A record’s data has to be a JSON object.'; return; }
  const next = structuredClone(events); next.find(e => e.seq === selected).data = data; await check(next);
});
$('del').addEventListener('click', async () => { const next = events.filter(e => e.seq !== selected); selected = null; fillRecord(); await check(next); });
$('restore').addEventListener('click', () => { events = structuredClone(original); verdict = run.integrity; selected = null; fillRecord(); drawRun('run'); });

async function loadRun() {
  $('train-wrap').replaceChildren(el('div', 'train-empty', 'Running the agent…'));
  try {
    run = await api('/api/play/run', { scenario: scn, approve: $('auto-approve').checked });
    original = structuredClone(run.events); events = structuredClone(run.events); verdict = run.integrity; selected = null; fillRecord(); drawRun('run');
  } catch (e) { $('train-wrap').replaceChildren(el('div', 'train-empty', e.message)); }
}
function drawTabs() {
  const tabs = $('scn-tabs'); tabs.replaceChildren();
  for (const s of meta.scenarios) {
    const b = el('button', 'tab', s.title); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(s.id === scn)); b.title = s.description;
    b.addEventListener('click', () => { scn = s.id; drawTabs(); loadRun(); }); tabs.append(b);
  }
  const cur = meta.scenarios.find(s => s.id === scn); if (cur) tabs.setAttribute('aria-description', cur.description);
}
$('auto-approve').addEventListener('change', loadRun);

/* ---------- copy ---------- */
$('copy-code').addEventListener('click', async () => {
  const b = $('copy-code');
  try { await navigator.clipboard.writeText($('run-code').textContent); b.textContent = 'Copied'; } catch { b.textContent = 'Copy blocked'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 1800);
});

/* ---------- the footer: sign on the line ---------- */
(() => {
  const c = $('pad'), g = c.getContext('2d'); let last = null, any = false;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2); c.width = c.clientWidth * d; c.height = c.clientHeight * d; g.setTransform(d, 0, 0, d, 0, 0); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#fff'; };
  new ResizeObserver(() => { size(); any = false; $('pad-clear').hidden = true; }).observe(c);
  c.onpointerdown = e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen' || e.pointerType === 'touch') { last = { x: e.offsetX, y: e.offsetY, w: 5 }; c.setPointerCapture(e.pointerId); } };
  c.onpointermove = e => { if (!last) return; for (const m of e.getCoalescedEvents?.() || [e]) { const x = m.offsetX, y = m.offsetY, v = Math.hypot(x - last.x, y - last.y), w = last.w * .75 + Math.max(2, 7.500 - v * .22) * .25; g.lineWidth = w; g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(x, y); g.stroke(); last = { x, y, w }; } if (!any) { any = true; $('pad-clear').hidden = false; $('pad-tip').textContent = 'Signed. It stays on your screen only.'; } };
  c.onpointerup = c.onpointercancel = () => { last = null; };
  $('pad-clear').onclick = () => { g.clearRect(0, 0, c.width, c.height); any = false; $('pad-clear').hidden = true; $('pad-tip').textContent = 'Sign here with your pointer. Nothing is saved.'; };
})();

/* ---------- start ---------- */
reveal(); drum(); promises();
(async function start() {
  try { meta = await api('/api/play/meta'); }
  catch (e) { $('v-reason').textContent = `Could not reach the server: ${e.message}`; $('train-wrap').replaceChildren(el('div', 'train-empty', 'The server did not answer, so there is no run to show.')); return; }
  const tool = $('tool'); for (const t of Object.keys(meta.tools)) { const o = el('option', '', t); o.value = t; tool.append(o); }
  $('tool').value = PRESETS[5].tool; $('args').value = JSON.stringify(PRESETS[5].args, null, 2);
  drawPolicy(); scn = meta.scenarios[0].id; drawTabs(); loadRun();
})();

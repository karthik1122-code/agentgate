import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { addressOf, createLimiter, createQueue, createShared, databaseDown } from '../src/steady.mjs';
import { createAuth, createMemoryAuthStore } from '../src/auth.mjs';

/** Asks the system for a port nobody is using. */
const freePort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const start = async (env = {}) => {
  const port = await freePort(), child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, DATABASE_URL: '', PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { const late = setTimeout(() => no(new Error('server did not start')), 20_000); child.stdout.on('data', d => { if (String(d).includes('ready')) { clearTimeout(late); ok(); } }); child.on('exit', c => { clearTimeout(late); no(new Error(`server stopped with ${c}`)); }); });
  return { port, child, base: `http://127.0.0.1:${port}`, stop: async () => { if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await once(child, 'exit'); } } };
};
/** Sends bytes as they are, which fetch would tidy up first. */
const raw = (port, text) => new Promise((ok, no) => { let out = ''; const s = net.connect(port, '127.0.0.1', () => s.write(text)); s.on('data', d => { out += d; }); s.on('close', () => ok(out.split('\r\n')[0])); s.on('error', no); });

test('an odd address never throws', () => {
  for (const url of ['//', '/', '', undefined, '*', 'http://x/y', '/%', '//evil.example/x', '/\\..', '/a b']) assert.ok(addressOf({ url }) instanceof URL, String(url));
});

test('one strange request does not stop the server', async () => {
  const s = await start();
  try {
    for (const line of ['GET // HTTP/1.1', 'GET //api/health HTTP/1.1', 'OPTIONS * HTTP/1.1', 'GET /% HTTP/1.1', 'GET http://other/ HTTP/1.1']) assert.match(await raw(s.port, `${line}\r\nHost: a b\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 [234]/, line);
    for (const body of ['null', '1', '[]', '"x"', '{']) assert.equal((await fetch(`${s.base}/api/auth/login`, { method: 'POST', headers: { 'x-ag-csrf': '1' }, body })).status, 400, body);
    assert.equal((await fetch(`${s.base}/api/health`)).status, 200);
  } finally { await s.stop(); }
});

test('only one person can become the first administrator', async () => {
  const s = await start();
  try {
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => fetch(`${s.base}/api/auth/setup`, { method: 'POST', headers: { 'x-ag-csrf': '1' }, body: JSON.stringify({ name: 'A' + i, email: `a${i}@example.com`, password: 'correct-horse-' + i }) })));
    assert.equal(all.filter(r => r.status === 201).length, 1);
    assert.equal(all.filter(r => r.status === 409).length, 11);
  } finally { await s.stop(); }
});

test('two administrators cannot remove each other at the same moment', async () => {
  const auth = createAuth({ db: createMemoryAuthStore() }), who = n => ({ name: n, email: `${n}@example.com`, password: 'correct-horse-battery' });
  const a = await auth.setup(who('a')), b = await auth.createUser({ ...who('b'), role: 'admin' });
  const both = await Promise.allSettled([auth.deleteUser(a.id, b.id), auth.deleteUser(b.id, a.id)]);
  assert.equal(both.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await auth.listUsers()).length, 1);
});

test('guessing one password from many addresses is stopped too', async () => {
  const auth = createAuth({ db: createMemoryAuthStore() }); await auth.setup({ name: 'a', email: 'a@example.com', password: 'correct-horse-battery' });
  let code; for (let i = 0; i < 51; i++) code = await auth.login('a@example.com', 'wrong', `10.0.0.${i}`).catch(e => e.code);
  assert.equal(code, 'locked');
});

test('the limiter counts per minute and forgets quiet addresses', () => {
  let t = 0; const over = createLimiter(3, { now: () => t, keep: 10 });
  assert.deepEqual([1, 2, 3, 4].map(() => over('a')), [false, false, false, true]);
  t = 60_000; assert.equal(over('a'), false);
  for (let i = 0; i < 500; i++) { t += 1000; over('ip' + i); }
  assert.equal(over('a'), false);
});

test('a shared list is made once for everyone, again after a change, and never kept after a failure', async () => {
  let t = 0, made = 0; const s = createShared(1000, { now: () => t }), make = async () => ++made;
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => s.get('a', make))), [1, 1, 1]);
  s.clear(); assert.equal(await s.get('a', make), 2);
  t = 1000; assert.equal(await s.get('a', make), 3);
  await assert.rejects(s.get('b', async () => { throw new Error('no'); })); assert.equal(await s.get('b', make), 4);
  let done; const late = s.get('c', () => new Promise(r => { done = r; })); s.clear(); done('old'); await late; assert.equal(await s.get('c', async () => 'new'), 'new');
});

test('a decision shows in the lists straight away', async () => {
  const s = await start({ AUTH: 'off' }), get = async p => (await fetch(s.base + p)).json(), post = (p, b) => fetch(s.base + p, { method: 'POST', headers: { 'x-ag-csrf': '1' }, body: JSON.stringify(b) });
  try {
    await get('/api/approvals'); await post('/api/runs', { scenario: 'support-refund' });
    const [w] = await get('/api/approvals'); assert.ok(w, 'the new call is waiting');
    await post(`/api/runs/${w.runId}/calls/${w.call.id}/decision`, { by: 'human:a', decision: 'approve', hash: w.call.hash });
    assert.ok(!(await get('/api/approvals')).some(x => x.runId === w.runId && x.call.id === w.call.id));
    assert.equal((await get('/api/stats')).runs, 1);
  } finally { await s.stop(); }
});

test('queued jobs run one at a time, and one failure does not block the rest', async () => {
  const run = createQueue(); let busy = 0, most = 0; const job = async () => { most = Math.max(most, ++busy); await new Promise(r => setTimeout(r, 2)); busy--; };
  await Promise.allSettled([run(job), run(async () => { throw new Error('no'); }), run(job), run(job)]);
  assert.equal(most, 1);
});

test('a restart finishes the request in progress', { skip: process.platform === 'win32' }, async () => {
  const s = await start();
  const slow = fetch(`${s.base}/api/auth/setup`, { method: 'POST', headers: { 'x-ag-csrf': '1' }, body: JSON.stringify({ name: 'A', email: 'a@example.com', password: 'correct-horse-battery' }) });
  await new Promise(r => setTimeout(r, 25)); s.child.kill('SIGTERM');
  assert.equal((await slow).status, 201);
  if (s.child.exitCode === null) await once(s.child, 'exit');
  assert.equal(s.child.exitCode, 0);
});

const url = process.env.TEST_DATABASE_URL;
test('losing every database connection does not stop the server', { skip: !url && 'TEST_DATABASE_URL not set' }, async () => {
  const { default: pg } = await import('pg'); const db = new pg.Client({ connectionString: url }); await db.connect(); const s = await start({ DATABASE_URL: url });
  try {
    await fetch(`${s.base}/api/auth/me`);
    await db.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()');
    await new Promise(r => setTimeout(r, 300));
    assert.equal((await fetch(`${s.base}/api/auth/me`)).status, 200);
  } finally { await s.stop(); await db.end(); }
});

test('only the database being away counts as the database being away', () => {
  for (const e of [{ code: '57P01' }, { code: '08006' }, { code: 'ECONNREFUSED' }, { message: 'Connection terminated unexpectedly' }]) assert.equal(databaseDown(e), true);
  for (const e of [{ code: '23505' }, new TypeError('x'), null]) assert.equal(databaseDown(e), false);
});

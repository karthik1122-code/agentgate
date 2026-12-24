import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuth, createMemoryAuthStore, createPostgresAuthStore, hashPassword, verifyPassword, AuthError } from '../src/auth.mjs';

const mk = (opts = {}) => { let t = 1_000_000; const clock = { now: () => t, advance: ms => { t += ms; } }; return { auth: createAuth({ db: createMemoryAuthStore(), now: clock.now, ...opts }), clock }; };
const good = { email: 'Ada@Example.com', name: 'Ada', password: 'correct horse battery' };

test('password hashes are salted and verify in constant time', async () => {
  const a = await hashPassword('hunter2-hunter2'); const b = await hashPassword('hunter2-hunter2');
  assert.notEqual(a, b);
  assert.ok(await verifyPassword('hunter2-hunter2', a));
  assert.equal(await verifyPassword('wrong', a), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
});

test('first account becomes admin, setup is refused afterwards', async () => {
  const { auth } = mk();
  assert.equal(await auth.needsSetup(), true);
  const u = await auth.setup(good);
  assert.equal(u.role, 'admin'); assert.equal(u.email, 'ada@example.com');
  assert.equal(await auth.needsSetup(), false);
  await assert.rejects(auth.setup({ ...good, email: 'b@example.com' }), e => e.code === 'already_set_up');
});

test('validation rejects bad email, short password, unknown role', async () => {
  const { auth } = mk(); await auth.setup(good);
  await assert.rejects(auth.createUser({ ...good, email: 'nope', role: 'viewer' }), e => e.code === 'invalid_email');
  await assert.rejects(auth.createUser({ ...good, email: 'c@example.com', password: 'short', role: 'viewer' }), e => e.code === 'weak_password');
  await assert.rejects(auth.createUser({ ...good, email: 'c@example.com', role: 'root' }), e => e.code === 'invalid_role');
  await assert.rejects(auth.createUser({ ...good, role: 'viewer' }), e => e.code === 'email_taken');
});

test('login creates a session, wrong password does not, logout ends it', async () => {
  const { auth } = mk(); await auth.setup(good);
  const s = await auth.login('ada@example.com', good.password);
  assert.equal((await auth.userFromToken(s.token)).email, 'ada@example.com');
  await assert.rejects(auth.login('ada@example.com', 'wrong-password'), e => e.code === 'bad_credentials');
  await assert.rejects(auth.login('nobody@example.com', 'whatever-whatever'), e => e.code === 'bad_credentials');
  await auth.logout(s.token);
  assert.equal(await auth.userFromToken(s.token), null);
});

test('sessions expire', async () => {
  const { auth, clock } = mk({ sessionHours: 1 }); await auth.setup(good);
  const s = await auth.login('ada@example.com', good.password);
  clock.advance(59 * 60_000); assert.ok(await auth.userFromToken(s.token));
  clock.advance(2 * 60_000); assert.equal(await auth.userFromToken(s.token), null);
});

test('five failures lock that email and address, success elsewhere is unaffected, lock lifts', async () => {
  const { auth, clock } = mk(); await auth.setup(good);
  for (let i = 0; i < 5; i++) await assert.rejects(auth.login('ada@example.com', 'wrong-password', '1.1.1.1'));
  await assert.rejects(auth.login('ada@example.com', good.password, '1.1.1.1'), e => e.code === 'locked');
  assert.ok(await auth.login('ada@example.com', good.password, '2.2.2.2'), 'a different address is not locked');
  clock.advance(16 * 60_000);
  assert.ok(await auth.login('ada@example.com', good.password, '1.1.1.1'));
});

test('roles are ordered and the last admin cannot be removed', async () => {
  const { auth } = mk(); const admin = await auth.setup(good);
  const v = await auth.createUser({ email: 'v@example.com', name: 'V', password: 'viewer-password-1', role: 'viewer' });
  assert.ok(auth.can(admin, 'approver')); assert.ok(auth.can(v, 'viewer'));
  assert.equal(auth.can(v, 'approver'), false); assert.equal(auth.can(null, 'viewer'), false);
  await assert.rejects(auth.deleteUser(admin.id, v.id), e => e.code === 'last_admin');
  await assert.rejects(auth.deleteUser(admin.id, admin.id), e => e.code === 'self_delete');
  await auth.deleteUser(v.id, admin.id);
  assert.equal((await auth.listUsers()).length, 1);
});

const url = process.env.TEST_DATABASE_URL;
if (!url) test('postgres auth store skipped (TEST_DATABASE_URL not set)', { skip: true }, () => {});
else test('postgres auth store: setup, login, session expiry, duplicate email, delete cascades sessions', async () => {
  const { default: pg } = await import('pg'); const { createPostgresAuthStore } = await import('../src/auth.mjs');
  const pool = new pg.Pool({ connectionString: url });
  try {
    await createPostgresAuthStore(pool); await pool.query('TRUNCATE sessions, users CASCADE');
    let t = 5_000_000; const auth = createAuth({ db: await createPostgresAuthStore(pool), now: () => t, sessionHours: 1 });
    const admin = await auth.setup(good);
    const s = await auth.login('ada@example.com', good.password);
    assert.equal((await auth.userFromToken(s.token)).id, admin.id);
    await assert.rejects(auth.createUser({ ...good, role: 'viewer' }), e => e.code === 'email_taken');
    const v = await auth.createUser({ email: 'v@example.com', name: 'V', password: 'viewer-password-1', role: 'viewer' });
    const vs = await auth.login('v@example.com', 'viewer-password-1');
    await auth.deleteUser(v.id, admin.id);
    assert.equal(await auth.userFromToken(vs.token), null);
    await auth.changePassword(admin.id, good.password, 'a brand new password', s.token); assert.ok(await auth.userFromToken(s.token));
    assert.equal((await auth.login('ada@example.com', 'a brand new password')).user.id, admin.id);
    t += 2 * 3600_000; assert.equal(await auth.userFromToken(s.token), null);
  } finally { await pool.end(); }
});

test('sign-up: refused before setup, always a viewer, duplicates and floods refused', async () => {
  const { auth } = mk({ signupsPerHour: 2 });
  await assert.rejects(auth.signup(good, '1.1.1.1'), e => e.code === 'needs_setup');
  await auth.setup(good);
  const u = await auth.signup({ email: 'new@example.com', name: 'New', password: 'a long enough password', role: 'admin' }, '1.1.1.1');
  assert.equal(u.role, 'viewer', 'a role in the request is ignored');
  await assert.rejects(auth.signup({ email: 'new@example.com', name: 'New', password: 'a long enough password' }, '2.2.2.2'), e => e.code === 'email_taken');
  await auth.signup({ email: 'two@example.com', name: 'Two', password: 'a long enough password' }, '1.1.1.1');
  await assert.rejects(auth.signup({ email: 'three@example.com', name: 'Three', password: 'a long enough password' }, '1.1.1.1'), e => e.code === 'signup_limited');
  const s = await auth.login('new@example.com', 'a long enough password', '1.1.1.1');
  assert.equal(s.user.role, 'viewer');
});

test('setRole: admin can promote, not self, not the last admin', async () => {
  const { auth } = mk();
  const admin = await auth.setup(good);
  const v = await auth.signup({ email: 'v@example.com', name: 'V', password: 'a long enough password' });
  assert.equal((await auth.setRole(v.id, 'approver', admin.id)).role, 'approver');
  await assert.rejects(auth.setRole(v.id, 'root', admin.id), e => e.code === 'invalid_role');
  await assert.rejects(auth.setRole(admin.id, 'viewer', admin.id), e => e.code === 'self_role');
  const second = await auth.setRole(v.id, 'admin', admin.id);
  assert.equal(second.role, 'admin');
  await auth.setRole(admin.id, 'viewer', v.id);
  await assert.rejects(auth.setRole(v.id, 'viewer', admin.id), e => e.code === 'self_role' || e.code === 'last_admin');
});

test('changing a password needs the old one, signs out other devices and counts wrong tries', async () => {
  const auth = createAuth({ db: createMemoryAuthStore() });
  await auth.setup({ email: 'a@example.com', name: 'A', password: 'first password' });
  const one = await auth.login('a@example.com', 'first password'), two = await auth.login('a@example.com', 'first password');
  await assert.rejects(auth.changePassword(one.user.id, 'nope', 'second password', one.token), { code: 'wrong_password' });
  await assert.rejects(auth.changePassword(one.user.id, 'first password', 'short', one.token), { code: 'weak_password' });
  await auth.changePassword(one.user.id, 'first password', 'second password', one.token);
  assert.ok(await auth.userFromToken(one.token)); assert.equal(await auth.userFromToken(two.token), null);
  await assert.rejects(auth.login('a@example.com', 'first password'), { code: 'bad_credentials' }); assert.ok(await auth.login('a@example.com', 'second password'));
  for (let i = 0; i < 5; i++) await assert.rejects(auth.changePassword(one.user.id, 'nope', 'third password', one.token));
  await assert.rejects(auth.changePassword(one.user.id, 'second password', 'third password', one.token), { code: 'locked' });
});

test('a reset link sets a password once, for an hour, and signs out every device', async () => {
  const { auth, clock } = mk({ maxFailures: 3 }); await auth.setup(good); const bo = await auth.createUser({ email: 'bo@example.com', name: 'Bo', password: 'first-password-1', role: 'viewer' });
  const phone = await auth.login('bo@example.com', 'first-password-1'); for (let i = 0; i < 3; i++) await assert.rejects(auth.login('bo@example.com', 'forgotten-it', '1.1.1.1'));
  const old = await auth.startReset(bo.id), { token, minutes } = await auth.startReset(bo.id); assert.equal(minutes, 60);
  await assert.rejects(auth.finishReset(old.token, 'second-password-2'), e => e.code === 'bad_link', 'a newer link replaces the older one');
  await assert.rejects(auth.finishReset(token, 'short'), e => e.code === 'weak_password');
  assert.equal((await auth.finishReset(token, 'second-password-2')).email, 'bo@example.com', 'a short password did not use the link up');
  await assert.rejects(auth.finishReset(token, 'third-password-3'), e => e.code === 'bad_link');
  assert.equal(await auth.userFromToken(phone.token), null); await assert.rejects(auth.login('bo@example.com', 'first-password-1'), e => e.code === 'bad_credentials');
  assert.ok((await auth.login('bo@example.com', 'second-password-2', '1.1.1.1')).token, 'the lock from the wrong tries is lifted');
  const late = await auth.startReset(bo.id); clock.advance(61 * 60_000); await assert.rejects(auth.finishReset(late.token, 'fourth-password-4'), e => e.code === 'bad_link');
  for (const bad of [undefined, null, 7, {}, '', 'x'.repeat(5000)]) await assert.rejects(auth.finishReset(bad, 'a-good-password-1'), e => e.code === 'bad_link');
  await assert.rejects(auth.startReset('u_nobody'), e => e.code === 'not_found');
});
if (url) test('postgres: twenty people opening one reset link at once, one gets through', async () => {
  const { default: pg } = await import('pg'); const pool = new pg.Pool({ connectionString: url }); const db = await createPostgresAuthStore(pool), auth = createAuth({ db }); const email = `reset-${Date.now()}@example.com`;
  const id = `u_reset${Date.now()}`; await db.createUser({ id, email, name: 'Rae', role: 'viewer', password_hash: await hashPassword('first-password-1') });
  const { token } = await auth.startReset(id), all = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => auth.finishReset(token, `new-password-${i}-long`)));
  assert.equal(all.filter(r => r.status === 'fulfilled').length, 1); const stored = JSON.stringify((await pool.query('SELECT * FROM password_resets')).rows); assert.ok(!stored.includes(token));
  await auth.startReset(id); await db.deleteUser(id); assert.equal((await pool.query('SELECT 1 FROM password_resets WHERE user_id = $1', [id])).rowCount, 0); await pool.end();
});

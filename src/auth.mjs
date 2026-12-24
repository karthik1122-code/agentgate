import { scrypt, randomBytes, randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { createQueue } from './steady.mjs';

const scryptAsync = promisify(scrypt);
export const ROLES = ['viewer', 'approver', 'admin'];
const RANK = { viewer: 1, approver: 2, admin: 3 };
export class AuthError extends Error { constructor(code, message) { super(message); this.code = code; } }

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const normaliseEmail = e => String(e ?? '').trim().toLowerCase();

/** scrypt, random 16-byte salt, stored as "scrypt$N$salt$hash". Constant-time verification. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [alg, n, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const got = await scryptAsync(password, Buffer.from(salt, 'hex'), expected.length, { N: Number(n), r: 8, p: 1 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}
const sha = t => createHash('sha256').update(t).digest('hex');
const publicUser = u => (u ? { id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.created_at } : null);

export function createMemoryAuthStore() {
  const users = new Map(); const sessions = new Map(); const resets = new Map();
  return {
    /** Jobs that must not overlap, such as creating the first administrator. */
    alone: createQueue(),
    async countUsers() { return users.size; },
    async createUser(u) { for (const x of users.values()) if (x.email === u.email) throw new AuthError('email_taken', 'that email already has an account'); const row = { ...u, created_at: new Date().toISOString() }; users.set(u.id, row); return { ...row }; },
    async getUserByEmail(email) { for (const x of users.values()) if (x.email === email) return { ...x }; return null; },
    async getUser(id) { const x = users.get(id); return x ? { ...x } : null; },
    async listUsers() { return [...users.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(x => ({ ...x })); },
    async deleteUser(id) { users.delete(id); resets.delete(id); for (const [k, s] of sessions) if (s.user_id === id) sessions.delete(k); },
    async setRole(id, role) { const x = users.get(id); if (x) x.role = role; },
    async setPassword(id, hash, keep) { const x = users.get(id); if (x) x.password_hash = hash; for (const [k, s] of sessions) if (s.user_id === id && k !== keep) sessions.delete(k); },
    async addReset(r) { resets.set(r.user_id, { ...r }); },
    async takeReset(tokenHash) { for (const [k, r] of resets) if (r.token_hash === tokenHash) { resets.delete(k); return { ...r }; } return null; },
    async createSession(s) { sessions.set(s.token_hash, { ...s }); },
    async getSession(tokenHash) { const s = sessions.get(tokenHash); return s ? { ...s } : null; },
    async deleteSession(tokenHash) { sessions.delete(tokenHash); },
    async deleteExpiredSessions(now) { for (const [k, s] of sessions) if (s.expires_at <= now) sessions.delete(k); },
  };
}

export async function createPostgresAuthStore(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, role text NOT NULL, password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS sessions (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at bigint NOT NULL);
    CREATE TABLE IF NOT EXISTS password_resets (user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, expires_at bigint NOT NULL);`);
  const toUser = r => r && ({ id: r.id, email: r.email, name: r.name, role: r.role, password_hash: r.password_hash, created_at: new Date(r.created_at).toISOString() });
  const lock = async fn => { const c = await pool.connect(); try { await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(727002)'); const v = await fn(); await c.query('COMMIT'); return v; } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); } };
  return {
    /** Jobs that must not overlap, here or on another server, such as creating the first administrator. */
    alone: createQueue(lock),
    async countUsers() { return Number((await pool.query('SELECT count(*) FROM users')).rows[0].count); },
    async createUser(u) {
      try { return toUser((await pool.query('INSERT INTO users (id,email,name,role,password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING *', [u.id, u.email, u.name, u.role, u.password_hash])).rows[0]); }
      catch (e) { if (e.code === '23505') throw new AuthError('email_taken', 'that email already has an account'); throw e; }
    },
    async getUserByEmail(email) { return toUser((await pool.query('SELECT * FROM users WHERE email = $1', [email])).rows[0]) || null; },
    async getUser(id) { return toUser((await pool.query('SELECT * FROM users WHERE id = $1', [id])).rows[0]) || null; },
    async listUsers() { return (await pool.query('SELECT * FROM users ORDER BY created_at')).rows.map(toUser); },
    async deleteUser(id) { await pool.query('DELETE FROM users WHERE id = $1', [id]); },
    async setRole(id, role) { await pool.query('UPDATE users SET role = $2 WHERE id = $1', [id, role]); },
    async setPassword(id, hash, keep) { await pool.query('WITH u AS (UPDATE users SET password_hash = $2 WHERE id = $1) DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $3', [id, hash, keep]); },
    /** One live link for each person: a new one replaces the last. */
    async addReset(r) { await pool.query('INSERT INTO password_resets (user_id,token_hash,expires_at) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET token_hash = $2, expires_at = $3', [r.user_id, r.token_hash, r.expires_at]); },
    /** Reads and deletes in one step, so two people opening the same link can't both use it. */
    async takeReset(h) { const r = (await pool.query('DELETE FROM password_resets WHERE token_hash = $1 RETURNING *', [h])).rows[0]; return r ? { ...r, expires_at: Number(r.expires_at) } : null; },
    async createSession(s) { await pool.query('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)', [s.token_hash, s.user_id, s.expires_at]); },
    async getSession(h) { const r = (await pool.query('SELECT * FROM sessions WHERE token_hash = $1', [h])).rows[0]; return r ? { token_hash: r.token_hash, user_id: r.user_id, expires_at: Number(r.expires_at) } : null; },
    async deleteSession(h) { await pool.query('DELETE FROM sessions WHERE token_hash = $1', [h]); },
    async deleteExpiredSessions(now) { await pool.query('DELETE FROM sessions WHERE expires_at <= $1', [now]); },
  };
}

/**
 * Accounts, sessions and roles. Sessions are random 32-byte tokens; only their SHA-256 is stored, so a database leak
 * does not hand out live sessions. Failed logins are throttled per email and per address.
 */
export function createAuth({ db, now = () => Date.now(), sessionHours = 12, maxFailures = 5, lockMinutes = 15, resetMinutes = 60, signupsPerHour = 5 } = {}) {
  const failures = new Map();
  const signups = new Map();
  const key = (email, ip) => `${email}|${ip}`;
  // Two counts: one for this email from this address, and a higher one for the email from anywhere, because addresses can be faked.
  const over = (k, most) => { const f = failures.get(k); return !!f && f.count >= most && now() - f.last < lockMinutes * 60_000; };
  const locked = k => over(k, maxFailures) || over(k.slice(0, k.lastIndexOf('|')), maxFailures * 10);
  const add = k => { const f = failures.get(k); const fresh = !f || now() - f.last >= lockMinutes * 60_000; failures.set(k, { count: fresh ? 1 : f.count + 1, last: now() }); };
  const fail = k => { if (failures.size > 10_000) for (const [x, f] of failures) if (now() - f.last >= lockMinutes * 60_000) failures.delete(x); add(k); add(k.slice(0, k.lastIndexOf('|'))); };

  function validate({ email, name, password, role }) {
    const e = normaliseEmail(email);
    if (!EMAIL.test(e)) throw new AuthError('invalid_email', 'enter a valid email address');
    const n = String(name ?? '').trim();
    if (n.length < 1 || n.length > 80) throw new AuthError('invalid_name', 'name must be 1 to 80 characters');
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new AuthError('weak_password', 'password must be 10 to 200 characters');
    if (!ROLES.includes(role)) throw new AuthError('invalid_role', `role must be one of ${ROLES.join(', ')}`);
    return { email: e, name: n };
  }
  async function create(input) {
    const { email, name } = validate(input);
    return publicUser(await db.createUser({ id: `u_${randomUUID().slice(0, 12)}`, email, name, role: input.role, password_hash: await hashPassword(input.password) }));
  }
  return {
    ROLES,
    async needsSetup() { return (await db.countUsers()) === 0; },
    /** The first account becomes the admin. Refused once any user exists. */
    setup(input) { return db.alone(async () => { if ((await db.countUsers()) > 0) throw new AuthError('already_set_up', 'an administrator already exists'); return create({ ...input, role: 'admin' }); }); },
    createUser: create,
    /** Self-service sign-up. Always a viewer: it can read, never decide. An administrator can raise the role later. */
    async signup(input, ip = 'unknown') {
      if ((await db.countUsers()) === 0) throw new AuthError('needs_setup', 'create the administrator first');
      const recent = (signups.get(ip) || []).filter(t => now() - t < 3600_000);
      if (recent.length >= signupsPerHour) throw new AuthError('signup_limited', 'too many sign-ups from this address; try again in an hour');
      const user = await create({ ...input, role: 'viewer' });
      if (signups.size > 5000) for (const [k, v] of signups) if (now() - v.at(-1) >= 3600_000) signups.delete(k);
      recent.push(now()); signups.set(ip, recent);
      return user;
    },
    async setRole(id, role, byId) {
      if (!ROLES.includes(role)) throw new AuthError('invalid_role', `role must be one of ${ROLES.join(', ')}`);
      if (id === byId) throw new AuthError('self_role', 'you cannot change your own role');
      return db.alone(async () => {
        const target = await db.getUser(id); if (!target) throw new AuthError('not_found', 'user not found');
        if (target.role === 'admin' && role !== 'admin' && (await db.listUsers()).filter(u => u.role === 'admin').length < 2) throw new AuthError('last_admin', 'there must be at least one administrator');
        await db.setRole(id, role);
        return publicUser(await db.getUser(id));
      });
    },
    async login(email, password, ip = 'unknown') {
      const e = normaliseEmail(email); const k = key(e, ip);
      if (locked(k)) throw new AuthError('locked', `too many failed attempts; try again in ${lockMinutes} minutes`);
      const user = await db.getUserByEmail(e);
      // Verify against a dummy hash when the user is unknown so timing does not reveal which emails exist.
      const ok = await verifyPassword(String(password ?? ''), user ? user.password_hash : DUMMY);
      if (!user || !ok) { fail(k); throw new AuthError('bad_credentials', 'email or password is wrong'); }
      failures.delete(k);
      const token = randomBytes(32).toString('base64url');
      await db.createSession({ token_hash: sha(token), user_id: user.id, expires_at: now() + sessionHours * 3600_000 });
      return { token, user: publicUser(user), maxAge: sessionHours * 3600 };
    },
    async userFromToken(token) {
      if (!token) return null;
      const s = await db.getSession(sha(token));
      if (!s) return null;
      if (s.expires_at <= now()) { await db.deleteSession(s.token_hash); return null; }
      return publicUser(await db.getUser(s.user_id));
    },
    /** Needs the current password, and wrong tries count towards the same lock as signing in. Every other device is signed out. */
    async changePassword(id, current, next, token, ip = 'unknown') {
      const user = await db.getUser(id); if (!user) throw new AuthError('not_found', 'user not found');
      const k = key(user.email, ip);
      if (locked(k)) throw new AuthError('locked', `too many failed attempts; try again in ${lockMinutes} minutes`);
      if (!(await verifyPassword(String(current ?? ''), user.password_hash))) { fail(k); throw new AuthError('wrong_password', 'your current password is wrong'); }
      if (typeof next !== 'string' || next.length < 10 || next.length > 200) throw new AuthError('weak_password', 'password must be 10 to 200 characters');
      failures.delete(k);
      await db.setPassword(id, await hashPassword(next), sha(token));
    },
    /** A one-time link for someone who forgot their password. An administrator passes it on, so no email service is needed. Only its SHA-256 is stored. */
    async startReset(id) {
      const user = await db.getUser(id); if (!user) throw new AuthError('not_found', 'user not found');
      const token = randomBytes(32).toString('base64url');
      await db.addReset({ user_id: id, token_hash: sha(token), expires_at: now() + resetMinutes * 60_000 });
      return { token, minutes: resetMinutes, email: user.email };
    },
    /** Uses the link up, sets the password and signs out every device. A password that is too short doesn't cost the link. */
    async finishReset(token, next) {
      if (typeof next !== 'string' || next.length < 10 || next.length > 200) throw new AuthError('weak_password', 'password must be 10 to 200 characters');
      const r = typeof token === 'string' && token.length < 100 ? await db.takeReset(sha(token)) : null, user = r && r.expires_at > now() ? await db.getUser(r.user_id) : null;
      if (!user) throw new AuthError('bad_link', 'this link has been used or has expired; ask your administrator for a new one');
      await db.setPassword(user.id, await hashPassword(next), '');
      for (const k of failures.keys()) if (k === user.email || k.startsWith(`${user.email}|`)) failures.delete(k);
      return publicUser(user);
    },
    async logout(token) { if (token) await db.deleteSession(sha(token)); },
    async listUsers() { return (await db.listUsers()).map(publicUser); },
    async deleteUser(id, byId) {
      if (id === byId) throw new AuthError('self_delete', 'you cannot delete your own account');
      await db.alone(async () => {
        const target = await db.getUser(id); if (!target) throw new AuthError('not_found', 'user not found');
        if (target.role === 'admin' && (await db.listUsers()).filter(u => u.role === 'admin').length < 2) throw new AuthError('last_admin', 'there must be at least one administrator');
        await db.deleteUser(id);
      });
    },
    can(user, role) { return !!user && RANK[user.role] >= RANK[role]; },
    sweep() { return db.deleteExpiredSessions(now()); },
  };
}
const DUMMY = 'scrypt$16384$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';

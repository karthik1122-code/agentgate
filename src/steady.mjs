/** The parts that keep the server standing: odd requests, floods, a database that goes away, and restarts. */

/** The path and query of a request. Never throws: "//" or a missing path must not be able to stop the server. */
export const addressOf = req => new URL('http://local' + (String(req.url).startsWith('/') ? req.url : '/'));

/** At most `perMinute` calls per key in any one-minute window. Forgets quiet keys, so a flood of addresses can't fill the memory. */
export function createLimiter(perMinute, { now = Date.now, keep = 5000 } = {}) {
  const seen = new Map();
  return key => {
    const t = now();
    if (seen.size > keep) for (const [k, v] of seen) if (t - v.since >= 60_000) seen.delete(k);
    if (seen.size > keep * 4) seen.clear();
    const row = seen.get(key);
    if (!row || t - row.since >= 60_000) { seen.set(key, { n: 1, since: t }); return perMinute < 1; }
    row.n += 1; return row.n > perMinute;
  };
}

/** Postgres pool with time limits. Losing an idle connection is reported and replaced; without a listener it would end the process. */
export async function openPool(connectionString, { max = 10, tries = 5, pause = 1000 } = {}) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000, query_timeout: 15_000 });
  pool.on('error', e => console.error('database connection lost:', e.message));
  // A free database can be asleep when the server starts, so give it a moment before giving up.
  for (let i = 1; ; i++) try { await pool.query('SELECT 1'); return pool; } catch (e) { if (i >= tries) { await pool.end(); throw e; } await new Promise(r => setTimeout(r, pause * i)); }
}

/** True when the database, not the request, was the problem. The visitor can simply try again. */
export const databaseDown = e => /^(08|53|57P)/.test(e?.code ?? '') || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EPIPE'].includes(e?.code) || /connection terminated|timeout exceeded when trying to connect/i.test(e?.message ?? '');

/** Everyone looking at the same list within `ms` shares one answer, so fifty open dashboards cost the same as one. `clear` after a change. */
export function createShared(ms, { now = Date.now } = {}) {
  const kept = new Map(); let age = 0;
  return {
    get(key, make) { const k = kept.get(key); if (k && now() - k.at < ms) return k.value; const value = make(), at = age; kept.set(key, { value, at: now() }); value.then(() => { if (at !== age) kept.delete(key); }, () => kept.delete(key)); return value; },
    clear() { age += 1; kept.clear(); },
  };
}

/** On a restart or a new release: stop taking requests, finish the ones in progress, close the database, leave. */
export function closeWell(server, end = async () => {}, { signals = ['SIGTERM', 'SIGINT'], limit = 10_000, exit = process.exit } = {}) {
  let going = false;
  const leave = () => { if (going) return; going = true; setTimeout(() => exit(1), limit).unref(); server.close(async () => { try { await end(); } finally { exit(0); } }); server.closeIdleConnections?.(); };
  for (const s of signals) process.on(s, leave);
  return leave;
}

/** Runs jobs one at a time in this process, and with `lock` across every server that shares the database. */
export function createQueue(lock = fn => fn()) {
  let last = Promise.resolve();
  return fn => { const turn = last.then(() => lock(fn)); last = turn.catch(() => {}); return turn; };
}

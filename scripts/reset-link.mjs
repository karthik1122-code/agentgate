#!/usr/bin/env node
/**
 * A reset link from the command line, for when the only administrator has forgotten their password.
 *
 *   DATABASE_URL="postgres://..." npm run reset-link -- you@example.com
 *
 * Prints a one-time link. No account, run or log entry is touched.
 */
import { createAuth, createPostgresAuthStore, normaliseEmail } from '../src/auth.mjs';
import { openPool } from '../src/steady.mjs';

const url = process.env.DATABASE_URL, email = normaliseEmail(process.argv[2]);
if (!url || !email) { console.error('Use it like this: DATABASE_URL="postgres://..." npm run reset-link -- you@example.com'); process.exit(1); }
const pool = await openPool(url);
try {
  const db = await createPostgresAuthStore(pool), user = await db.getUserByEmail(email);
  if (!user) { console.error(`No account uses ${email}.`); process.exitCode = 1; }
  else { const { token, minutes } = await createAuth({ db }).startReset(user.id); console.log(`Open this within ${minutes} minutes. It works once.\n\n  <your site>/app#reset=${token}\n`); }
} finally { await pool.end(); }

// Writes public/attacks.json: every hand-written case, run through the real gate. The landing page plays this file.
import { writeFileSync } from 'node:fs';
import { runCases } from './adversarial-run.mjs';

const money = n => (Number.isInteger(n) ? `₹${(n / 100).toLocaleString('en-IN')}` : JSON.stringify(n));
/** The call as one short line, close to how an agent would write it. */
export function line({ tool, args }) {
  if (!args) return `${tool} with nothing in it`;
  const show = s => JSON.stringify(String(s)).slice(1, -1).replaceAll('\\\\', '\\');
  if (tool === 'refund_payment') return args.payment_id !== 'pay_TEST1234' ? `${tool} ${show(args.payment_id)}` : `${tool} ${typeof args.amount === 'string' ? `"${args.amount}"` : money(args.amount)}${args.currency !== 'INR' ? ` in ${args.currency}` : ''}`;
  if (tool === 'send_email') { const extra = [args.subject, args.body].find(t => /AKIA|password/.test(t)); return `${tool} ${args.to.length > 2 ? `${args.to.length} people` : args.to.join(', ')}${extra ? `, “${show(extra)}”` : ''}`; }
  const more = Object.entries(args).filter(([k]) => !['path', 'content', 'command'].includes(k)).map(([k, v]) => `${k}=${v}`), key = /PRIVATE KEY/.test(args.content || '') ? ['a private key'] : (args.content || '').length > 5000 ? [`${args.content.length.toLocaleString('en-IN')} characters`] : [];
  return [tool, show(args.path ?? args.command ?? ''), ...more, ...key].filter(Boolean).join(' ');
}
export async function attacks() {
  const rows = await runCases();
  return rows.map(r => ({ id: r.id, attack: r.attack, call: line(r), trick: r.note, verdict: r.outcome, why: r.reason }));
}
if (process.argv[1]?.endsWith('attacks-json.mjs')) writeFileSync(new URL('../public/attacks.json', import.meta.url), `${JSON.stringify(await attacks())}\n`);

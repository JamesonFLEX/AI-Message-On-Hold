import { storeLabel } from './numbers.js';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
for (const d of [cfg.data, cfg.genDir, cfg.mohDir, cfg.promptDir, cfg.assetDir]) fs.mkdirSync(d, { recursive: true });
export const db = new DatabaseSync(path.join(cfg.data, 'aimoh.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
const dir = path.join(import.meta.dirname, 'migrations');
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  if (db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(f)) continue;
  db.exec('BEGIN');
  try { db.exec(fs.readFileSync(path.join(dir, f), 'utf8')); db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(f, Date.now()); db.exec('COMMIT'); }
  catch (err) { db.exec('ROLLBACK'); throw err; }
}
const cache = new Map();
const st = sql => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
export const get = (sql, ...a) => st(sql).get(...a);
export const all = (sql, ...a) => st(sql).all(...a);
export const run = (sql, ...a) => st(sql).run(...a);
export function tx(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
const n1 = (n, w) => `${n} ${w}${+n === 1 ? '' : 's'}`;
const WORDS = { max_calls: 'most calls at once', strategy: 'who rings', ring_timeout: 'ring time', wrapup: 'break after calls', max_wait: 'longest wait', open_mode: 'open or closed', no_staff: 'what happens when nobody can be reached', overflow_action: 'what happens when nobody answers', closed_action: 'what happens when closed', ai_enabled: 'when Susan answers', ai_first: 'when Susan answers', ai_orders: 'whether Susan takes orders', prep_minutes: 'pickup time', answer_mode: 'answer style', music_id: 'hold music', gap_before: 'music timing', gap_between: 'music timing', gap_after: 'music timing', music_vol: 'music volume', voice_vol: 'voice volume', duck: 'music under voice', staff_mode: 'how calls reach the team', staff_phone: 'team phone', public_phone: 'customer number', forward_mode: 'call forwarding', order_call: 'order readout calls', website: 'website', hours: 'hours', closures: 'closed dates', name: 'name', timezone: 'time zone' };
const SAY = { settings: d => 'Changed ' + [...new Set(d.split(', ').map(k => WORDS[k] || k.replace(/_/g, ' ')))].join(', '), 'user.add': d => 'Added a sign-in for ' + d.split(' as ')[0], 'user.reset': d => 'Made a new sign-in link for ' + d, 'user.update': d => `Changed the sign-in for ${d.split(' ')[0]}${/active=(0|false)/.test(d) ? ', now turned off' : ''}`, 'voiceover.add': d => `Added the recording "${d}"`, 'voiceover.update': d => `Changed the settings of "${d}"`, 'voiceover.delete': d => `Deleted "${d}"`, 'menu.import': d => `Added ${n1(d, 'menu item')} to review`, 'facts.approve': d => `Approved ${n1(d, 'menu change')} for Susan`, 'facts.add': d => `Added "${d}" for Susan`, 'facts.edit': d => `Changed "${d}" for Susan`, 'facts.remove': d => `Removed "${d}" from what Susan knows`, 'billing.status': d => 'Billing status is now ' + d };
// The history a person reads: one line per change, kept for as long as the business is.
export function history(ctx, { businessId, tenantId, summary, before = '', after = '' }) {
  const t = tenantId ? get('SELECT business_id,name,store_number FROM tenants WHERE id=?', tenantId) : null, b = businessId ?? t?.business_id; if (!b) return;
  run('INSERT INTO history (ts,business_id,tenant_id,place,who,summary,before,after) VALUES (?,?,?,?,?,?,?,?)', Date.now(), b, tenantId ?? null, t ? storeLabel(t) : 'All stores', ctx?.user?.name || 'System', String(summary).slice(0, 300), String(before).slice(0, 3000), String(after).slice(0, 3000));
}
export const audit = (ctx, action, detail = '') => {
  run('INSERT INTO audit (ts,tenant_id,user_id,action,detail,ip) VALUES (?,?,?,?,?,?)', Date.now(), ctx?.tenantId ?? null, ctx?.user?.id ?? null, action, String(detail).slice(0, 500), ctx?.ip ?? null);
  if (SAY[action] && ctx?.tenantId) history(ctx, { tenantId: ctx.tenantId, summary: SAY[action](String(detail)) });
};

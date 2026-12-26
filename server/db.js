import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
for (const d of [cfg.data, cfg.genDir, cfg.mohDir, cfg.promptDir, cfg.vmDir, cfg.assetDir]) fs.mkdirSync(d, { recursive: true });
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
export const audit = (ctx, action, detail = '') => run('INSERT INTO audit (ts,tenant_id,user_id,action,detail,ip) VALUES (?,?,?,?,?,?)',
  Date.now(), ctx?.tenantId ?? null, ctx?.user?.id ?? null, action, String(detail).slice(0, 500), ctx?.ip ?? null);

// The order record behind the portal: history, search and what sells.
import { all, get } from './db.js';
import { storeLabel } from './numbers.js';
import { show } from './brain.js';
import { parts, insights } from './insights.js';
// Midnight of a local calendar day, as a real moment in time. Checked twice so clock changes come out right.
export function dayStart(tz, day) { const want = Date.parse(day + 'T00:00:00Z'); let t = want; for (let i = 0; i < 2; i++) { const p = parts(tz, t); t += want - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second); } return t; }
export const nextDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
export function history(t, { from, to, q = '', status = '', limit = 50, offset = 0, first = false }) {
  const w = ['tenant_id=?', "status NOT IN ('draft','abandoned')"], v = [t.id]; if (from) { w.push('placed_at>=?'); v.push(dayStart(t.timezone, from)); } if (to) { w.push('placed_at<?'); v.push(dayStart(t.timezone, nextDay(to))); } if (status) { w.push('status=?'); v.push(status); }
  if (q) { const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%', d = q.replace(/\D/g, ''); w.push(`(customer LIKE ? ESCAPE '\\' OR lines LIKE ? ESCAPE '\\' OR number=?${d.length >= 4 ? ' OR caller LIKE ?' : ''})`); v.push(like, like, /^\d+$/.test(q) ? +q : -1, ...(d.length >= 4 ? ['%' + d + '%'] : [])); }
  const s = w.join(' AND '), sum = get(`SELECT COUNT(*) total, COALESCE(SUM(CASE WHEN status!='canceled' THEN subtotal_cents END),0) cents FROM orders WHERE ${s}`, ...v);
  return { timezone: t.timezone, total: sum.total, cents: sum.cents, rows: all(`SELECT * FROM orders WHERE ${s} ORDER BY placed_at ${first ? 'ASC, id ASC' : 'DESC, id DESC'} LIMIT ? OFFSET ?`, ...v, limit, offset).map(show) };
}
// How many orders each day of a month had, on the store's own clock.
export function month(t, m) {
  const p = parts(t.timezone, Date.now()), today = `${p.year}-${p.month}-${p.day}`, edge = [], days = {}; m ||= today.slice(0, 7); for (let d = m + '-01'; d.startsWith(m); d = nextDay(d)) edge.push([d, dayStart(t.timezone, d), dayStart(t.timezone, nextDay(d))]);
  let i = 0; for (const o of all("SELECT placed_at,status,subtotal_cents c FROM orders WHERE tenant_id=? AND status NOT IN ('draft','abandoned') AND placed_at>=? AND placed_at<? ORDER BY placed_at", t.id, edge[0][1], edge.at(-1)[2])) { while (o.placed_at >= edge[i][2]) i++; const x = days[edge[i][0]] ||= { orders: 0, cents: 0 }; x.orders++; if (o.status !== 'canceled') x.cents += o.c; }
  const f = get("SELECT MIN(placed_at) t FROM orders WHERE tenant_id=? AND status NOT IN ('draft','abandoned')", t.id).t, fp = f && parts(t.timezone, f); return { month: m, today, first: f ? `${fp.year}-${fp.month}` : m, days };
}
export const since = n => Date.now() - n * 864e5;
export const forTenant = (t, days) => insights(all("SELECT * FROM orders WHERE tenant_id=? AND placed_at>? AND status NOT IN ('draft','abandoned')", t.id, since(days)), t.timezone);
export function everywhere(days) {
  const rows = all("SELECT o.*, t.timezone, t.name store_name, t.store_number FROM orders o JOIN tenants t ON t.id=o.tenant_id WHERE o.placed_at>? AND o.status NOT IN ('draft','abandoned')", since(days)), r = insights(rows), s = new Map();
  for (const o of rows) { if (o.status === 'canceled') continue; const x = s.get(o.tenant_id) || { id: o.tenant_id, name: storeLabel({ name: o.store_name, store_number: o.store_number }), orders: 0, cents: 0 }; x.orders++; x.cents += o.subtotal_cents; s.set(o.tenant_id, x); } return { ...r, stores: [...s.values()].sort((a, b) => b.orders - a.orders) };
}

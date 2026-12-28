// The store's regular phone: reads new orders aloud and asks for a 1, so nobody needs an app open to hear them.
// Our server only ever calls the one US number saved for that restaurant.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { cfg } from './config.js';
import { all, get, run, audit } from './db.js';
import { ami, bus } from './callstate.js';
import { dialable } from './numbers.js';
import { readout, remind } from './audio.js';
const dir = path.join(cfg.promptDir, 'orders'), E = process.env, WAIT = (E.ORDER_CALL_WAITS || '2,45,90').split(',').map(n => +n * 1000), DAILY = +(E.STORE_CALLS_PER_DAY || 400);
fs.mkdirSync(dir, { recursive: true });
export const fileFor = uniqueid => path.join(dir, 'o-' + String(uniqueid).replace(/[^\d.]/g, ''));
const spoken = c => { const d = Math.floor(c / 100), k = c % 100; return `${d} dollar${d === 1 ? '' : 's'}${k ? ` and ${k} cents` : ''}`; };
export function script(o) {
  const items = JSON.parse(o.lines).map(l => `${l.quantity} ${l.size ? l.size + ' ' : ''}${l.name}${l.notes ? ', ' + l.notes : ''}`).join('. ');
  return `Order ${o.number}, for ${o.customer || 'a customer'}. ${items}. ${o.notes ? o.notes + '. ' : ''}Total ${spoken(o.subtotal_cents)} before tax. ${o.pay === 'transfer' ? 'Paying now.' : 'Paying at pickup.'}`;
}
const PROMPTS = { 'customer-call': 'Customer call.', 'press-take': 'Press 1 to take the call.', 'customer-held': 'The customer is on hold. Press 1 to go back to them.', 'press-order': 'Press 1 to confirm this order. Press 2 to hear it again.', 'order-intro': 'Hello. This is your phone assistant with a new pickup order.', 'order-thanks': 'Thank you. Goodbye.', 'test-call': 'This is a test of your order line. If you can hear this, new orders will be read to you on this phone.' };
export async function installPrompts() { for (const [k, t] of Object.entries(PROMPTS)) { const f = path.join(cfg.promptDir, k + '.wav'); if (!fs.existsSync(f)) { await readout(t, f); if (k === 'customer-held') await remind(f); } } }
const made = new Map();
const makeFile = o => { const f = fileFor(o.uniqueid) + '.wav'; let p = made.get(o.id); if (!p) { p = fs.existsSync(f) ? Promise.resolve() : readout(script(o), f); made.set(o.id, p); p.catch(() => made.delete(o.id)); setTimeout(() => made.delete(o.id), 36e5).unref(); } return p; };
const tenant = id => get("SELECT * FROM tenants WHERE id=? AND status='active'", id), usable = t => t && t.staff_mode !== 'app' && t.order_call && dialable(t.staff_phone) && t.did;
const count = new Map(); function allowed(t) { const k = t.id + ':' + new Date().toISOString().slice(0, 10), n = (count.get(k) || 0) + 1; count.set(k, n); if (count.size > 5000) count.clear(); return n <= DAILY; }
const dial = (t, vars) => ami.send({ Action: 'Originate', Channel: `PJSIP/${t.staff_phone}@carrier`, Context: 'order-readout', Exten: 's', Priority: 1, CallerID: t.did, Timeout: 25000, Async: 'true', Variable: Object.entries(vars).map(([k, v]) => `${k}=${v}`).join(',') });
// No answer, busy or refused comes back as an event, matched to the call by its action number.
const missed = new Map(); ami.on('event', e => { if (e.Event === 'OriginateResponse' && e.Response === 'Failure') { missed.set(e.ActionID, Date.now()); for (const [k, t] of missed) if (t < Date.now() - 6e4) missed.delete(k); bus.emit('order-missed', e.ActionID); } });
const chain = new Map(), waits = new Map();
// One readout at a time per store, so two orders never fight over one phone line.
function call(id) {
  const o = get('SELECT * FROM orders WHERE id=?', id), t = o && tenant(o.tenant_id); if (!usable(t) || o.status !== 'placed' || o.read_state === 'heard') return;
  const run1 = async () => {
    const now = get('SELECT * FROM orders WHERE id=?', id); if (now.status !== 'placed' || now.read_state === 'heard') return; if (!allowed(t)) { console.error('daily store call limit reached', t.id); return fail(id); }
    await makeFile(now); run("UPDATE orders SET read_state='calling', read_tries=read_tries+1 WHERE id=?", id); bus.emit('change', t.id);
    let over; const ended = new Promise(k => over = k), w = setTimeout(over, 12e4); waits.set(id, over); const { ActionID } = await dial(t, { OID: id, OFILE: fileFor(now.uniqueid) }), miss = a => a === ActionID && over(); bus.on('order-missed', miss); if (missed.has(ActionID)) over();
    await ended; clearTimeout(w); waits.delete(id); bus.off('order-missed', miss);
  };
  const p = (chain.get(t.id) || Promise.resolve()).then(run1).catch(e => console.error('order call', id, e.message)).then(() => after(id)); chain.set(t.id, p); return p;
}
const timers = new Set(), later = (ms, id) => { const x = setTimeout(() => { timers.delete(x); call(id); }, ms); timers.add(x); };
function after(id) { const o = get('SELECT * FROM orders WHERE id=?', id); if (!o || o.status !== 'placed' || o.read_state === 'heard') return; if (o.read_tries >= WAIT.length) return fail(id); if (!usable(tenant(o.tenant_id))) return; run("UPDATE orders SET read_state='retry' WHERE id=?", id); bus.emit('change', o.tenant_id); later(WAIT[Math.max(1, o.read_tries)], id); }
function fail(id) { const o = get('SELECT * FROM orders WHERE id=?', id); run("UPDATE orders SET read_state='failed' WHERE id=?", id); audit({ tenantId: o.tenant_id }, 'order.unheard', '#' + o.number); bus.emit('change', o.tenant_id); bus.emit('order-unheard', o.tenant_id); }
export function heard(id) { const o = get('SELECT * FROM orders WHERE id=?', id); if (!o) return; run("UPDATE orders SET read_state='heard' WHERE id=?", id); if (o.status === 'placed') { run("UPDATE orders SET status='accepted', accepted_at=? WHERE id=?", Date.now(), id); audit({ tenantId: o.tenant_id }, 'order.accepted', `#${o.number} on the store phone`); } bus.emit('change', o.tenant_id); }
bus.on('order', (tenantId, id) => { const t = tenant(tenantId), o = get('SELECT * FROM orders WHERE id=?', id); if (!o || !t || t.staff_mode === 'app' || !dialable(t.staff_phone)) return; makeFile(o).catch(e => console.error('readout', e.message)); if (o.pay === 'pickup') later(WAIT[0], id); });
// A caller who chose to pay now but never reached a person still has an order in the kitchen. Read that one out too.
bus.on('call-end', uid => { const o = get("SELECT * FROM orders WHERE uniqueid=? AND status='placed' AND pay='transfer' AND read_state=''", uid); if (o) later(1000, o.id); });
bus.on('order-call', e => { const id = +e.Order; if (e.Result === 'heard') heard(id); if (e.Result === 'ended') waits.get(id)?.(); });
bus.on('phone-taken', uid => { const o = get("SELECT id FROM orders WHERE uniqueid=? AND status='placed'", uid); if (o) heard(o.id); });
export const testCall = async t => { await installPrompts(); await dial(t, { OID: 0, OFILE: path.join(cfg.promptDir, 'test-call') }); };
// After a restart, pick up any order that was still waiting to be heard.
ami.on('up', () => { for (const o of all("SELECT id FROM orders WHERE status='placed' AND read_state IN ('calling','retry') AND placed_at>?", Date.now() - 9e5)) if (!waits.has(o.id)) later(3000, o.id); });
export async function cleanup() { for (const f of await fsp.readdir(dir).catch(() => [])) { const p = path.join(dir, f), s = await fsp.stat(p).catch(() => null); if (s && s.mtimeMs < Date.now() - 2 * 864e5) await fsp.rm(p, { force: true }); } }

import { EventEmitter } from 'node:events';
import { cfg } from './config.js';
import { all, get, run } from './db.js';
import { Ami } from './ami.js';
import { sipUser } from './auth.js';
import { writeConfig, touchQueues } from './pbxconfig.js';
export const bus = new EventEmitter(); // 'change' tenantId, 'unreachable' tenantId, 'fault' text
export const ami = new Ami(cfg.ami);
const calls = new Map();   // caller uniqueid -> live call
const members = new Map(); // user id -> { online, status }
export const pbx = { up: false, trunk: 'Unknown', since: Date.now() };
// -1 is the store's regular phone, which is a queue member but not a person with a sign-in.
const uid = ev => /^phone\d+$/.test(ev.MemberName || '') ? -1 : +(/^u(\d+)$/.exec(ev.MemberName || '')?.[1] || 0);
const tidOfQueue = q => +(/^t(\d+)$/.exec(q || '')?.[1] || 0);
const pending = new Set();
function changed(t) { if (!t || pending.has(t)) return; pending.add(t); setTimeout(() => { pending.delete(t); bus.emit('change', t); }, 40); }
const save = (c, sets, ...v) => run(`UPDATE calls SET ${sets} WHERE uniqueid=?`, ...v, c.id);
const endAi = c => { if (c.ai) { c.ai = null; save(c, 'ai_ended=?', Date.now()); } };
export const liveCall = id => calls.get(id);
function finish(c, disposition) {
  endAi(c); bus.emit('call-end', c.id);
  calls.delete(c.id); const now = Date.now();
  save(c, 'ended_at=?, disposition=COALESCE(disposition,?)', now, disposition); changed(c.tenant);
}
function memberState(m) { return !m?.online ? 'offline' : m.status === 2 || m.status === 3 || m.status === 7 || m.status === 8 ? 'on call' : m.status === 6 ? 'ringing' : 'ready'; }
export const extra = { orders: () => [], drafts: () => [] };
export function snapshot(tenantId) {
  const cs = [...calls.values()].filter(c => c.tenant === tenantId).sort((a, b) => a.started - b.started)
    .map(({ id, caller, name, state, started, queued, answered, user, holds }) => ({ id, caller, name, state, started, queued, answered, user, holds }));
  const team = all('SELECT id,name,role,available FROM users WHERE tenant_id=? AND active=1 AND pass_hash IS NOT NULL ORDER BY name', tenantId)
    .map(u => ({ ...u, available: !!u.available, state: memberState(members.get(u.id)) }));
  return { now: Date.now(), phoneServer: pbx.up, loop: (get('SELECT loop_at FROM tenants WHERE id=?', tenantId)?.loop_at || 0) > Date.now() - 864e5, calls: cs, team, orders: extra.orders(tenantId), drafts: extra.drafts(cs.map(c => c.id)) };
}
export const liveCount = t => [...calls.values()].filter(c => c.tenant === t).length;
export const totalCalls = () => calls.size;
export const isOnline = id => !!members.get(id)?.online;
function onEvent(e) {
  const c = calls.get(e.Uniqueid) || calls.get(e.Linkedid);
  switch (e.Event) {
    case 'UserEvent': {
      if (e.UserEvent === 'AimohVoicemail') {
        run('INSERT OR IGNORE INTO voicemails (tenant_id,uniqueid,caller,created_at) VALUES (?,?,?,?)', +e.Tenant, e.Uniqueid, e.CallerIDNum || '', Date.now());
        bus.emit('voicemail', { tenant: +e.Tenant, id: e.Uniqueid }); return;
      }
      if (e.UserEvent === 'AimohOrder') return void bus.emit('order-call', e);
      if (e.UserEvent === 'AimohPhone') return void bus.emit('phone-taken', e.CallUid);
      if (e.UserEvent === 'AimohLoop') { run('UPDATE tenants SET loop_at=? WHERE id=?', Date.now(), +e.Tenant); bus.emit('fault', `Calls are looping at restaurant ${+e.Tenant}. Its staff number forwards back to us.`); return changed(+e.Tenant); }
      if (e.UserEvent !== 'AimohCall') return;
      const t = +e.Tenant;
      if (e.Stage === 'inbound') {
        const num = (e.CallerIDNum || '').replace(/[^\d+*#]/g, '').slice(0, 20), clean = s => s && s !== '<unknown>' ? s.replace(/[^\p{L}\p{N} .,'&-]/gu, '').slice(0, 40) : '';
        const n = { id: e.Uniqueid, tenant: t, caller: num || 'Unknown', name: clean(e.CallerIDName), state: 'arriving', started: Date.now(), holds: 0, offers: new Set() };
        calls.set(n.id, n);
        run('INSERT OR IGNORE INTO calls (tenant_id,uniqueid,caller,caller_name,started_at) VALUES (?,?,?,?,?)', t, n.id, n.caller, n.name, n.started);
      } else if (c) {
        if (e.Stage === 'ai') { c.state = 'ai'; c.ai = Date.now(); save(c, "ai_started=COALESCE(ai_started,?), disposition='ai'", c.ai); }
        if (e.Stage === 'aifail') { endAi(c); save(c, 'disposition=NULL'); }
        if (e.Stage === 'message') c.state = 'message';
        if (e.Stage === 'full') save(c, "disposition='full'");
        if (e.Stage === 'closed') { c.state = 'closed'; save(c, "disposition='closed'"); }
        if (e.Stage === 'overflow') { c.state = 'overflow'; save(c, 'disposition=?', e.Reason === 'JOINEMPTY' ? 'no staff' : 'overflow'); if (e.Reason === 'JOINEMPTY') bus.emit('unreachable', t); }
        if (e.Stage === 'requeue') { c.fromAi = !!c.ai || c.fromAi; endAi(c); Object.assign(c, { state: 'waiting', user: null, answered: null }); save(c, 'requeues=requeues+1, answered_at=NULL, user_id=NULL, disposition=NULL'); }
      }
      changed(t); return;
    }
    case 'QueueCallerJoin': if (!c) return; c.state = 'waiting'; c.offers.clear(); if (!c.queued) { c.queued = Date.now(); save(c, 'queued_at=?', c.queued); }
      bus.emit('waiting', c.tenant); break;
    case 'AgentCalled': if (!c) return; c.offers.add(uid(e)); if (c.state === 'waiting') c.state = 'ringing'; c.user = uid(e); break;
    case 'AgentRingNoAnswer': if (!c) return; c.offers.delete(uid(e)); save(c, 'missed_offers=missed_offers+1'); if (!c.offers.size && c.state === 'ringing') { c.state = 'waiting'; c.user = null; } break;
    case 'AgentConnect': if (!c) return; Object.assign(c, { state: 'talking', user: uid(e), answered: Date.now() }); save(c, "answered_at=?, user_id=?, by_phone=?, disposition='answered'", c.answered, c.user > 0 ? c.user : null, c.user === -1 ? 1 : 0); break;
    case 'Hold': if (!c || c.state !== 'talking') return; c.state = 'held'; c.holds++; save(c, 'holds=holds+1'); break;
    case 'Unhold': if (!c || c.state !== 'held') return; c.state = 'talking'; break;
    case 'AgentComplete': if (!c) return; c.state = 'ending'; break;
    case 'QueueCallerAbandon': if (!c) return; save(c, "disposition='abandoned'"); break;
    case 'Hangup': if (!calls.has(e.Uniqueid)) return; finish(c, 'abandoned'); return;
    case 'QueueMemberStatus': case 'QueueMember': {
      if (/^phone/.test(e.MemberName || e.Name || '')) return; const id = uid(e) || +(/^u(\d+)$/.exec(e.Name || '')?.[1] || 0), s = +e.Status; if (!id) return;
      members.set(id, { status: s, online: s !== 5 && s !== 4 && s !== 0 }); changed(tidOfQueue(e.Queue)); return;
    }
    case 'ContactStatusDetail': case 'ContactStatus': if ((e.EndpointName || e.AOR) === 'carrier') { pbx.trunk = e.ContactStatus || e.Status; if (pbx.trunk === 'Unreachable') bus.emit('fault', 'Carrier trunk is unreachable'); } return;
    default: return;
  }
  changed(c.tenant);
}
ami.on('event', e => { try { onEvent(e); } catch (err) { console.error('event', e.Event, err); } });
export async function setAvailable(user, on) {
  run('UPDATE users SET available=? WHERE id=?', on ? 1 : 0, user.id);
  changed(user.tenant_id);
  if (ami.up) await ami.send({ Action: 'QueuePause', Interface: `PJSIP/${sipUser(user)}`, Queue: `t${user.tenant_id}`, Paused: on ? 'false' : 'true' }).catch(e => { if (!/not found/i.test(e.message)) throw e; });
}
async function applyPauses() {
  for (const u of all("SELECT u.* FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE t.status='active' AND u.active=1 AND u.pass_hash IS NOT NULL"))
    await ami.send({ Action: 'QueuePause', Interface: `PJSIP/${sipUser(u)}`, Queue: `t${u.tenant_id}`, Paused: u.available ? 'false' : 'true' }).catch(() => {});
}
let chain = Promise.resolve();
// Serialized so two saves cannot interleave their reloads.
export const applyConfig = (extra = []) => chain = chain.catch(() => {}).then(async () => {
  const mods = new Set([...writeConfig(), ...extra]); if (!ami.up || !mods.size) return;
  // The dialplan goes first. A queue checks that the store phone's route exists at the moment it loads.
  if (mods.has('pbx_config.so')) { mods.add('app_queue.so'); touchQueues(); }
  for (const m of [...mods].sort((a, b) => (b === 'pbx_config.so') - (a === 'pbx_config.so'))) { await ami.send({ Action: 'Reload', Module: m }); if (m === 'pbx_config.so') await new Promise(k => setTimeout(k, 150)); }
  if (mods.has('app_queue.so')) { await applyPauses(); for (const ev of await ami.send({ Action: 'QueueStatus' }, true)) onEvent(ev); }
});
async function resync() {
  const chans = new Set((await ami.send({ Action: 'CoreShowChannels' }, true)).map(c => c.Uniqueid));
  for (const c of [...calls.values()]) if (!chans.has(c.id)) finish(c, 'unknown');
  for (const r of all('SELECT uniqueid,tenant_id,caller,caller_name,started_at,queued_at,answered_at,user_id,by_phone,holds FROM calls WHERE ended_at IS NULL')) {
    if (calls.has(r.uniqueid)) continue;
    if (!chans.has(r.uniqueid)) run("UPDATE calls SET ended_at=?, disposition=COALESCE(disposition,'unknown') WHERE uniqueid=?", r.answered_at || r.queued_at || r.started_at, r.uniqueid);
    else calls.set(r.uniqueid, { id: r.uniqueid, tenant: r.tenant_id, caller: r.caller, name: r.caller_name, state: r.answered_at ? 'talking' : 'waiting', started: r.started_at, queued: r.queued_at, answered: r.answered_at, user: r.by_phone ? -1 : r.user_id, holds: r.holds, offers: new Set() });
  }
}
ami.on('up', async () => {
  try { pbx.up = true; pbx.since = Date.now(); await applyConfig(['res_pjsip.so', 'app_queue.so', 'res_musiconhold.so', 'pbx_config.so']); await resync(); }
  catch (e) { console.error('phone server sync failed', e.message); }
  for (const t of all('SELECT id FROM tenants')) changed(t.id);
});
ami.on('down', () => { pbx.up = false; pbx.since = Date.now(); members.clear(); bus.emit('fault', 'Phone server connection lost'); for (const t of all('SELECT id FROM tenants')) changed(t.id); });
ami.on('fault', e => console.error('AMI login failed:', e.message));

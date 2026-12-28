import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cfg } from './config.js';
import { all, get, run, tx, audit, history } from './db.js';
import * as A from './auth.js';
import * as P from './callstate.js';
import * as Au from './audio.js';
import * as B from './billing.js';
import { pushReady } from './push.js';
import * as K from './brain.js';
import * as O from './orders.js';
import { dialable, storeLabel, storeShort } from './numbers.js';
import { testCall, fileFor } from './storephone.js';
import { clock, hoursText } from './hours.js';
import { siteUrl, pdfText, menuFromLines, clean, norm } from './site.js';
P.extra.orders = K.openOrders; P.extra.drafts = ids => ids.map(i => get("SELECT * FROM orders WHERE uniqueid=?", i)).filter(Boolean).map(K.show);
// Quickbase drops field values into a JSON template and does not document escaping. A name with a quote mark or an address
// with a line break would make invalid JSON, so when normal parsing fails, read each known field by its position instead.
const err = (status, msg) => Object.assign(Error(msg), { status });
const need = (ok, msg = 'Please check that and try again.', s = 400) => { if (!ok) throw err(s, msg); };
const str = (v, max = 200, min = 0) => { v = typeof v === 'string' ? v.trim() : ''; need(v.length >= min, 'A required field is empty.'); return v.slice(0, max); };
const pick = (v, list) => { need(list.includes(v), 'That choice is not available.'); return v; };
const num = (v, lo, hi) => { v = +v; need(Number.isFinite(v) && v >= lo && v <= hi, `Enter a number from ${lo} to ${hi}.`); return v; };
const int = (v, lo, hi) => Math.round(num(v, lo, hi));
const day = v => { if (!v) return null; need(/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)), 'Use a valid date.'); return v; };
const email = v => { v = str(v, 200, 3).toLowerCase(); need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.'); return v; };
export const did = v => { const d = String(v || '').replace(/\D/g, ''); if (!d) return null; need(d.length === 10 || (d.length === 11 && d[0] === '1'), 'Enter a 10-digit US phone number.'); return '+' + (d.length === 10 ? '1' + d : d); };
const zone = v => { try { new Intl.DateTimeFormat('en', { timeZone: v }); } catch { throw err(400, 'Unknown time zone.'); } need(/^[\w/+-]{3,40}$/.test(v)); return v; };
const routes = [];
// role: lowest role allowed. tenant: route needs a restaurant context.
const R = (method, url, role, fn, o = {}) => routes.push({ method, re: new RegExp('^' + url.replace(/:(\w+)/g, '(?<$1>[\\w.-]+)') + '$'), role, fn, ...o });
const T = { tenant: true };
const mine = (table, c, id) => { const r = get(`SELECT * FROM ${table} WHERE id=? AND tenant_id=?`, +id, c.tenantId); need(r, 'Not found.', 404); return r; };
const pubUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active, ready: !!u.pass_hash, available: !!u.available });
const pubAsset = (a, today) => ({ id: a.id, kind: a.kind, name: a.name, seconds: a.seconds, source: a.source, script: a.script, play_on: a.play_on, live: !!a.live, starts_on: a.starts_on, ends_on: a.ends_on, price: a.price_cents == null ? '' : (a.price_cents / 100).toFixed(2), batch: a.batch, can_undo: !!get('SELECT 1 FROM audio_versions WHERE asset_id=?', a.id), changed_at: get('SELECT MAX(replaced_at) t FROM audio_versions WHERE asset_id=?', a.id).t, shared: a.change_id ? get('SELECT COUNT(*) n FROM audio_assets WHERE change_id=?', a.change_id).n : 1, rights_note: a.rights_note, created_at: a.created_at,
  state: !a.live ? 'off' : a.starts_on && a.starts_on > today ? 'scheduled' : a.ends_on && a.ends_on < today ? 'ended' : 'live' });

// ---- Sign-in
R('POST', '/api/login', null, async c => {
  const e = str(c.body.email, 200).toLowerCase(), pw = String(c.body.password || '').slice(0, 200);
  need(!A.limited('ip:' + c.ip, 40, 9e5) && !A.limited(`acct:${e}:${c.ip}`, 6, 9e5) && !A.limited('acct:' + e, 30, 36e5), 'Too many attempts. Wait 15 minutes and try again.', 429);
  const u = get('SELECT u.*, t.status ts FROM users u LEFT JOIN tenants t ON t.id=u.tenant_id WHERE u.email=? AND u.active=1', e);
  if (!await A.checkPassword(pw, u?.pass_hash) || !u?.pass_hash) { audit({ ip: c.ip, tenantId: u?.tenant_id }, 'login.failed', e); throw err(401, 'That email and password do not match.'); }
  need(u.ts !== 'suspended', 'This restaurant account is paused. Contact support.', 403);
  c.cookie = A.startSession(u, c.ip, c.req.headers['user-agent']); audit({ user: u, tenantId: u.tenant_id, ip: c.ip }, 'login');
  return { ok: true };
});
R('POST', '/api/invite', null, async c => {
  need(!A.limited('invite:' + c.ip, 15, 9e5), 'Too many attempts. Try again later.', 429);
  const pw = String(c.body.password || ''); need(pw.length >= 12 && pw.length <= 200, 'Use at least 12 characters.');
  const u = await A.acceptInvite(c.body.token, pw); need(u, 'This link has expired or was already used. Ask for a new one.');
  if (u.tenant_id) await P.applyConfig(); c.cookie = A.startSession(u, c.ip, c.req.headers['user-agent']); return { ok: true };
});
R('POST', '/api/logout', 'employee', async c => { A.endSession(c.session.hash); c.cookie = A.clearCookie(); P.bus.emit('session-end', c.session.hash); if (c.user.tenant_id) await P.setAvailable(c.user, false).catch(() => {}); return { ok: true }; });
R('GET', '/api/me', 'employee', c => ({ user: pubUser(c.user), tenant: c.tenantId ? pubTenant(get('SELECT * FROM tenants WHERE id=?', c.tenantId)) : null, vapid: pushReady ? cfg.vapid.pub : null, tts: Au.ttsMode(), aiReady: !!cfg.aiSipUri, billing: B.stripeReady() }));
R('GET', '/api/phone', 'employee', c => { need(c.user.tenant_id, 'Platform admins do not take calls.', 403); return { user: A.sipUser(c.user), password: A.sipPassword(c.user), domain: cfg.sipHost, ice: A.turnServers(c.user) }; });
R('POST', '/api/available', 'employee', async c => { need(c.user.tenant_id, 'Not available.', 403); await P.setAvailable(c.user, !!c.body.on); return { ok: true }; });
R('POST', '/api/push', 'employee', c => { const s = c.body.sub; need(s?.endpoint?.startsWith('https://') && s.keys?.p256dh && s.keys?.auth); run('INSERT INTO push_subs VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, sub=excluded.sub', s.endpoint, c.user.id, JSON.stringify(s)); return { ok: true }; });

// ---- Restaurant
const SETTINGS = ['id', 'name', 'store_number', 'did', 'timezone', 'status', 'max_calls', 'strategy', 'ring_timeout', 'wrapup', 'max_wait', 'open_mode', 'no_staff', 'overflow_action', 'closed_action', 'ai_enabled', 'answer_mode', 'music_id', 'gap_before', 'gap_between', 'gap_after', 'music_vol', 'voice_vol', 'duck', 'audio_at', 'audio_seconds', 'audio_error', 'group_tag', 'website', 'ai_first', 'ai_orders', 'ai_minutes_cap', 'prep_minutes', 'staff_mode', 'staff_phone', 'public_phone', 'forward_mode', 'order_call', 'loop_at', 'site_read_at', 'site_note', 'price_cents', 'included_minutes', 'billing_status'];
const pubTenant = t => t && ({ ...Object.fromEntries(SETTINGS.map(k => [k, t[k]])), label: storeLabel(t), short: storeShort(t), business_id: t.business_id });
R('GET', '/api/settings', 'manager', c => ({ tenant: pubTenant(get('SELECT * FROM tenants WHERE id=?', c.tenantId)), hours: all('SELECT dow,open,close FROM hours WHERE tenant_id=? ORDER BY dow,open', c.tenantId), closures: all('SELECT day,label FROM closures WHERE tenant_id=? ORDER BY day', c.tenantId), faqs: all('SELECT id,question,answer FROM faqs WHERE tenant_id=?', c.tenantId) }), T);
const usPhone = v => { const d = did(v) || ''; need(!d || dialable(d), 'Use a regular US phone number.'); return d; };
const LINE = { staff_mode: v => pick(v, ['app', 'phone', 'both']), staff_phone: usPhone, public_phone: usPhone, forward_mode: v => pick(v, ['all', 'missed', 'moved']), order_call: v => v ? 1 : 0 };
// Stops the one setup mistake that would send a transferred caller around in circles.
function checkLine(t, b) { const n = { ...t, ...Object.fromEntries(Object.keys(LINE).filter(k => k in b).map(k => [k, LINE[k](b[k])])) }, d = 'did' in b ? did(b.did) : t.did; if (!Object.keys(LINE).some(k => k in b) && !('did' in b)) return; need(n.staff_mode === 'app' || n.staff_phone, 'Add the phone number your team answers.'); need(!n.staff_phone || n.staff_phone !== d, 'That is the number Susan answers. Use a phone your team picks up.'); need(!(n.forward_mode === 'all' && n.staff_mode !== 'app' && n.staff_phone && n.staff_phone === n.public_phone), 'Every call to that number is forwarded to Susan, so she cannot ring your team there. Use a second line or a cell phone.'); }
const RULES = { ...LINE, timezone: zone, strategy: v => pick(v, ['rrmemory', 'leastrecent', 'fewestcalls', 'ringall']), ring_timeout: v => int(v, 10, 60), wrapup: v => int(v, 0, 120), max_wait: v => int(v, 20, 1800), open_mode: v => pick(v, ['auto', 'open', 'closed']), no_staff: v => pick(v, ['overflow', 'wait']), overflow_action: v => pick(v, ['message', 'ai']), closed_action: v => pick(v, ['message', 'ai']), ai_enabled: v => v ? 1 : 0, ai_first: v => v ? 1 : 0, ai_orders: v => v ? 1 : 0, prep_minutes: v => int(v, 5, 180), website: v => siteUrl(v), answer_mode: v => pick(v, ['message_first', 'busy_only']),
  gap_before: v => num(v, 0, 60), gap_between: v => num(v, 0, 120), gap_after: v => num(v, 0, 60), music_vol: v => num(v, 0, 1.5), voice_vol: v => num(v, 0.2, 2), duck: v => num(v, 0, 1) };
function patch(id, body, rules) {
  const keys = Object.keys(body).filter(k => k in rules); if (!keys.length) return;
  const vals = keys.map(k => rules[k](body[k])); run(`UPDATE tenants SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`, ...vals, id); return keys;
}
const hoursOf = id => ({ hours: all('SELECT dow,open,close FROM hours WHERE tenant_id=? ORDER BY dow,open', id), closures: all('SELECT day,label FROM closures WHERE tenant_id=? ORDER BY day', id) }), clockOf = t => clock({ ...hoursOf(t.id), hours_ok: t.hours_ok, open_mode: t.open_mode, timezone: t.timezone });
function setHours(id, b) {
  if (Array.isArray(b.hours)) { need(b.hours.length <= 28); run('DELETE FROM hours WHERE tenant_id=?', id); for (const h of b.hours) { const ok = /^([01]\d|2[0-3]):[0-5]\d$/; need(ok.test(h.open) && ok.test(h.close), 'Use times like 11:00.'); run('INSERT INTO hours (tenant_id,dow,open,close) VALUES (?,?,?,?)', id, int(h.dow, 0, 6), h.open, h.close); } run('UPDATE tenants SET hours_ok=1 WHERE id=?', id); }
  if (Array.isArray(b.closures)) { need(b.closures.length <= 60, 'Up to 60 holiday dates.'); run('DELETE FROM closures WHERE tenant_id=?', id); for (const h of b.closures) run('INSERT OR IGNORE INTO closures VALUES (?,?,?)', id, day(h.day) || need(false, 'Choose a date for each holiday.'), str(h.label, 60)); }
}
// Hours and holidays for one store, or for every store in the business.
R('GET', '/api/hours', 'manager', c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId); return { ...hoursOf(t.id), set: !!t.hours_ok, timezone: t.timezone, clock: clockOf(t) }; }, T);
R('PUT', '/api/hours', 'manager', async c => {
  const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId), every = !!c.body.all; need(Array.isArray(c.body.hours) && Array.isArray(c.body.closures)); if (every) need(c.user.role === 'admin' && t.business_id, 'Your role cannot change other stores.', 403);
  const was = hoursOf(t.id), before = t.hours_ok ? hoursText(was.hours, was.closures) : '', l = every ? all('SELECT id FROM tenants WHERE business_id=?', t.business_id) : [t]; tx(() => { for (const s of l) setHours(s.id, c.body); const now = hoursOf(t.id); history(c, { ...(every ? { businessId: t.business_id } : { tenantId: t.id }), summary: `Set the hours and holidays${every ? ` at all ${l.length} stores` : ''}`, before, after: hoursText(now.hours, now.closures) }); });
  audit(c, 'hours'); await P.applyConfig(); return { sent: l.length, clock: clockOf(get('SELECT * FROM tenants WHERE id=?', t.id)) };
}, T);
R('PATCH', '/api/settings', 'manager', async c => {
  if (c.body.ai_enabled) need(get("SELECT 1 FROM facts WHERE tenant_id=? AND kind='menu' AND status='approved'", c.tenantId), 'Approve the menu first, so Susan has something true to say.');
  checkLine(get('SELECT * FROM tenants WHERE id=?', c.tenantId), c.body); if (c.body.staff_phone) run('UPDATE tenants SET loop_at=NULL WHERE id=?', c.tenantId);
  const keys = patch(c.tenantId, c.body, RULES) || [];
  if ('music_id' in c.body) { if (c.body.music_id) need(mine('audio_assets', c, c.body.music_id).kind === 'music'); run('UPDATE tenants SET music_id=? WHERE id=?', c.body.music_id || null, c.tenantId); }
  tx(() => {
    if (Array.isArray(c.body.hours) || Array.isArray(c.body.closures)) setHours(c.tenantId, c.body);
  });
  audit(c, 'settings', Object.keys(c.body).join(', ')); await P.applyConfig(); await Au.syncAudio(c.tenantId); return { ok: true };
}, T);
R('GET', '/api/live', 'employee', c => P.snapshot(c.tenantId), T);
const CALLS = "SELECT c.id,c.caller,c.caller_name,c.started_at,c.queued_at,c.answered_at,c.ended_at,c.disposition,c.missed_offers,c.holds,c.requeues,CASE WHEN c.by_phone THEN 'Store phone' ELSE u.name END staff,t.id tenant_id,t.name store_name,t.store_number FROM calls c JOIN tenants t ON t.id=c.tenant_id LEFT JOIN users u ON u.id=c.user_id";
const callRow = ({ store_name, store_number, ...r }) => ({ ...r, store: storeLabel({ name: store_name, store_number }) });
const RESULT = { answered: ['answered'], ai: ['ai'], missed: ['abandoned', 'overflow', 'no staff', 'full'], closed: ['closed'] };
// One log for every store. Search takes a company, a store number, or part of a customer's phone number.
R('GET', '/api/admin/calls', 'admin', c => {
  const q = str(c.query.get('q') || '', 60).toLowerCase(), days = int(c.query.get('days') || 7, 1, 366), res = c.query.get('result') ? pick(c.query.get('result'), Object.keys(RESULT)) : '', limit = int(c.query.get('limit') || 50, 1, 5000), offset = int(c.query.get('offset') || 0, 0, 1e7), w = ['c.started_at>?'], v = [Date.now() - days * 864e5], d = q.replace(/\D/g, '');
  if (res) { w.push(`c.disposition IN (${RESULT[res].map(() => '?')})`); v.push(...RESULT[res]); }
  if (q) { const ids = all('SELECT id,name,store_number FROM tenants').filter(t => { const l = storeLabel(t).toLowerCase(), n = t.store_number.toLowerCase(), words = q.replace(/#/g, ' ').split(/\s+/).filter(Boolean); return l.includes(q) || words.every(x => /^\d+$/.test(x) ? n === x || t.name.split(/\s+/).includes(x) : l.includes(x)); }).map(t => t.id); w.push(`(c.tenant_id IN (SELECT value FROM json_each(?))${d.length >= 4 ? ' OR c.caller LIKE ?' : ''})`); v.push(JSON.stringify(ids), ...(d.length >= 4 ? ['%' + d + '%'] : [])); }
  const s = w.join(' AND '); return { total: get(`SELECT COUNT(*) n FROM calls c WHERE ${s}`, ...v).n, rows: all(`${CALLS} WHERE ${s} ORDER BY c.started_at DESC, c.id DESC LIMIT ? OFFSET ?`, ...v, limit, offset).map(callRow) };
});
R('GET', '/api/calls', 'employee', c => {
  const manager = A.RANK[c.user.role] >= 2;
  return all(`${CALLS} WHERE c.tenant_id=? ${manager ? '' : 'AND c.user_id=?'} ORDER BY c.id DESC LIMIT 200`, ...(manager ? [c.tenantId] : [c.tenantId, c.user.id])).map(callRow);
}, T);
R('GET', '/api/stats', 'manager', c => {
  const days = int(c.query.get('days') || 7, 1, 90), from = Date.now() - days * 864e5;
  const s = get(`SELECT COUNT(*) total, SUM(answered_at IS NOT NULL) answered, SUM(disposition='abandoned') abandoned, SUM(disposition IN ('overflow','no staff','full')) overflow, SUM(disposition='closed') closed,
    AVG(CASE WHEN answered_at IS NOT NULL AND queued_at IS NOT NULL THEN (answered_at-queued_at)/1000.0 END) avg_wait, MAX(CASE WHEN answered_at IS NOT NULL AND queued_at IS NOT NULL THEN (answered_at-queued_at)/1000.0 END) max_wait,
    AVG(CASE WHEN answered_at IS NOT NULL AND ended_at IS NOT NULL THEN (ended_at-answered_at)/1000.0 END) avg_talk FROM calls WHERE tenant_id=? AND started_at>?`, c.tenantId, from);
  return { days, ...s, staff: all(`SELECT u.name, COUNT(*) calls, AVG((c.ended_at-c.answered_at)/1000.0) avg_talk FROM calls c JOIN users u ON u.id=c.user_id WHERE c.tenant_id=? AND c.started_at>? AND c.answered_at IS NOT NULL GROUP BY u.id ORDER BY calls DESC`, c.tenantId, from) };
}, T);
R('PUT', '/api/faqs', 'manager', c => { need(Array.isArray(c.body.faqs) && c.body.faqs.length <= 50); tx(() => { run('DELETE FROM faqs WHERE tenant_id=?', c.tenantId); for (const f of c.body.faqs) run('INSERT INTO faqs (tenant_id,question,answer) VALUES (?,?,?)', c.tenantId, str(f.question, 300, 1), str(f.answer, 1000, 1)); }); audit(c, 'faqs'); return { ok: true }; }, T);

// ---- Team
R('GET', '/api/team', 'manager', c => all('SELECT * FROM users WHERE tenant_id=? ORDER BY active DESC, name', c.tenantId).map(pubUser), T);
const canManage = (c, role) => A.RANK[c.user.role] > A.RANK[role] || c.user.role === 'owner';
R('POST', '/api/team', 'manager', async c => {
  const role = pick(c.body.role, ['employee', 'manager', 'owner']); need(canManage(c, role), 'Your role cannot add that role.', 403);
  const e = email(c.body.email); need(!get('SELECT 1 FROM users WHERE email=?', e), 'That email is already in use.', 409);
  need(get('SELECT COUNT(*) n FROM users WHERE tenant_id=?', c.tenantId).n < 200, 'Team limit reached.');
  const id = Number(run('INSERT INTO users (tenant_id,role,name,email,created_at) VALUES (?,?,?,?,?)', c.tenantId, role, str(c.body.name, 80, 1), e, Date.now()).lastInsertRowid);
  audit(c, 'user.add', `${e} as ${role}`); return { id, invite: A.createInvite(id) };
}, T);
R('POST', '/api/team/:id/invite', 'manager', c => { const u = mine('users', c, c.p.id); need(canManage(c, u.role), 'Not allowed.', 403); audit(c, 'user.reset', u.email); return { invite: A.createInvite(u.id) }; }, T);
R('POST', '/api/team/:id/available', 'manager', async c => { const u = mine('users', c, c.p.id); await P.setAvailable(u, !!c.body.on); audit(c, 'user.available', `${u.email} ${!!c.body.on}`); return { ok: true }; }, T);
R('PATCH', '/api/team/:id', 'manager', async c => {
  const u = mine('users', c, c.p.id); need(canManage(c, u.role) && u.id !== c.user.id, 'You cannot change that person.', 403);
  const role = c.body.role ? pick(c.body.role, ['employee', 'manager', 'owner']) : u.role; need(canManage(c, role), 'Not allowed.', 403);
  const active = 'active' in c.body ? (c.body.active ? 1 : 0) : u.active;
  run('UPDATE users SET role=?, active=?, name=?, sip_version=sip_version+? WHERE id=?', role, active, c.body.name ? str(c.body.name, 80, 1) : u.name, active ? 0 : 1, u.id);
  if (!active) { A.endAllSessions(u.id); P.bus.emit('user-end', u.id); await P.setAvailable(u, false).catch(() => {}); }
  audit(c, 'user.update', `${u.email} ${role} active=${active}`); await P.applyConfig(); return { ok: true };
}, T);
R('GET', '/api/audit', 'owner', c => all('SELECT a.ts,a.action,a.detail,a.ip,u.name who FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE a.tenant_id=? ORDER BY a.id DESC LIMIT 200', c.tenantId), T);
R('GET', '/api/billing', 'owner', c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId), m = new Date(), prev = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() - 1, 1)); return { ready: B.stripeReady(), current: B.statement(t, m.toISOString().slice(0, 7)), previous: B.statement(t, prev.toISOString().slice(0, 7)) }; }, T);
R('POST', '/api/billing/checkout', 'owner', async c => { need(B.stripeReady(), 'Card billing is not connected yet.', 409); return { url: await B.checkout(get('SELECT * FROM tenants WHERE id=?', c.tenantId)) }; }, T);

// ---- Voiceovers for one restaurant
const voiceMeta = q => { const kind = pick(q.kind || 'special', ['music', 'special', 'greeting', 'closed', 'overflow', 'holiday']); const s = day(q.starts_on), e = day(q.ends_on); need(!s || !e || s <= e, 'The end date is before the start date.'); return { kind, name: str(q.name, 80) || 'Untitled', play_on: pick(q.play_on || 'both', ['answer', 'hold', 'both']), starts_on: s, ends_on: e, price_cents: ['special', 'greeting'].includes(kind) && q.price ? K.parsePrices(q.price)[0].cents : 'price' in q ? null : q.price_cents ?? null }; };
function addAsset(tenantId, m, a, extra) {
  return Number(run('INSERT INTO audio_assets (tenant_id,kind,name,file,seconds,source,script,play_on,starts_on,ends_on,batch,rights_note,rights_user,created_at,price_cents) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', tenantId, m.kind, m.name, a.file, a.seconds, extra.source, extra.script || '', m.play_on, m.starts_on, m.ends_on, extra.batch || null, extra.rights, extra.user, Date.now(), m.price_cents).lastInsertRowid);
}
const RIGHTS = { music: 'Confirmed: licensed for telephone hold use', voice: 'Confirmed: permission to use this recording' };
async function makeAsset(c, meta, tenantForTts) {
  if (c.raw) { need(c.query.get('rights') === '1', meta.kind === 'music' ? 'Confirm this music is licensed for telephone hold use.' : 'Confirm you have permission to use this recording.'); need(c.raw.length > 100, 'The file is empty.'); return [await Au.ingest(c.raw, meta.kind), { source: c.query.get('source') === 'recording' ? 'recording' : 'upload', script: str(c.query.get('script') || '', 3000), rights: RIGHTS[meta.kind === 'music' ? 'music' : 'voice'], user: c.user.id }]; }
  need(meta.kind !== 'music', 'Upload a music file.'); const text = str(c.body.script, 1500, 3);
  return [await Au.ingest(await Au.speak(text, tenantForTts), meta.kind), { source: Au.ttsMode() === 'elevenlabs' ? 'ai voice' : 'draft voice', script: text, rights: 'Generated in app from script', user: c.user.id }];
}
const metaOf = c => voiceMeta(c.raw ? Object.fromEntries(c.query) : c.body);
R('GET', '/api/audio', 'manager', c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId), today = Au.localDay(t.timezone); return { today, clock: clockOf(t), tenant: pubTenant(t), items: all('SELECT * FROM audio_assets WHERE tenant_id=? ORDER BY sort,id', c.tenantId).map(a => pubAsset(a, today)) }; }, T);
R('POST', '/api/audio', 'manager', async c => { const m = metaOf(c), [a, x] = await makeAsset(c, m, c.tenantId), id = addAsset(c.tenantId, m, a, x); audit(c, 'voiceover.add', m.name); await Au.syncAudio(c.tenantId); return { id }; }, { tenant: true, upload: true });
R('PATCH', '/api/audio/:id', 'manager', async c => {
  const a = mine('audio_assets', c, c.p.id), m = voiceMeta({ ...a, ...c.body, kind: a.kind });
  run('UPDATE audio_assets SET name=?,play_on=?,starts_on=?,ends_on=?,price_cents=?,script=?,live=?,sort=? WHERE id=?', m.name, m.play_on, m.starts_on, m.ends_on, m.price_cents, 'script' in c.body ? str(c.body.script, 3000) : a.script, 'live' in c.body ? (c.body.live ? 1 : 0) : a.live, 'sort' in c.body ? int(c.body.sort, -1000, 1000) : a.sort, a.id);
  audit(c, 'voiceover.update', m.name); await Au.syncAudio(c.tenantId); return { ok: true };
}, T);
// ---- Change the words, and the phones change. Used for one store, or for everything sent together from the hub.
const dollars = t => [...String(t).matchAll(/\$\s?(\d[\d,]*)(\.\d\d)?(?!\d)/g)].map(m => Math.round(+(m[1].replace(/,/g, '') + (m[2] || '')) * 100)), money = n => '$' + (n / 100).toFixed(2);
const oldFiles = ids => all(`SELECT file FROM audio_versions WHERE asset_id IN (${ids.map(() => '?')})`, ...ids).map(v => v.file);
const kindOf = { special: 'hold message', greeting: 'greeting', closed: 'after hours message', holiday: 'holiday message', overflow: 'busy message' };
const called = m => kindOf[m.kind] + (m.name.toLowerCase() === kindOf[m.kind] ? '' : ` "${m.name}"`);
const keep = (x, c) => run('INSERT INTO audio_versions (asset_id,name,script,file,seconds,source,price_cents,rights_note,rights_user,replaced_at,replaced_by,change_id,live,play_on,starts_on,ends_on) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', x.id, x.name, x.script, x.file, x.seconds, x.source, x.price_cents, x.rights_note, x.rights_user, Date.now(), c.user.id, x.change_id, x.live, x.play_on, x.starts_on, x.ends_on);
// The message at another store that this one replaces: sent together before, same name, or the only one it has.
const twin = (storeId, a) => { const l = all('SELECT * FROM audio_assets WHERE tenant_id=? AND kind=? ORDER BY live DESC, sort, id', storeId, a.kind); return (a.batch && l.find(x => x.batch === a.batch)) || l.find(x => x.name.toLowerCase() === a.name.toLowerCase()) || (l.length === 1 ? l[0] : null); };
// The four scripts every store has.
const SECTION = { greeting: { kind: 'greeting', play_on: 'answer', name: 'Greeting' }, hold: { kind: 'special', play_on: 'hold', name: 'Hold message' }, closed: { kind: 'closed', play_on: 'answer', name: 'After hours message' }, holiday: { kind: 'holiday', play_on: 'answer', name: 'Holiday message' } };
async function saveScript(c, t, a, { all: every }) {
  const sec = SECTION[a ? 'hold' : pick(c.body.section || 'hold', Object.keys(SECTION))];
  const text = str(c.body.script, 1500, 3), said = dollars(text), before = a?.script || ''; need(a?.kind !== 'music', 'Music has no script.');
  const b = { ...('name' in c.body ? { name: c.body.name } : {}), ...('price' in c.body ? { price: c.body.price } : {}) }, m = voiceMeta({ ...(a || sec), ...b, kind: a?.kind || sec.kind });
  // A plain price change in the words also changes what Susan charges, so nobody has to fix it twice.
  const was = [...new Set(dollars(before))], now = [...new Set(said)];
  if (was.length === 1 && now.length === 1 && was[0] !== now[0]) { if (!('price' in b) && m.price_cents === was[0]) m.price_cents = now[0]; if (!('name' in b) && dollars(m.name).includes(was[0])) m.name = m.name.replace(/\$\s?\d[\d,]*(\.\d\d)?/g, x => dollars(x)[0] === was[0] ? money(now[0]) : x).slice(0, 80); }
  if (said.length && m.price_cents != null) need(said.includes(m.price_cents), `The script says ${said.map(money).join(' and ')}, but Susan would still charge ${money(m.price_cents)}. Change the price under Message options too.`);
  if (every) need(c.user.role === 'admin' && t.business_id, 'Your role cannot change other stores.', 403);
  const same = a && text === a.script && m.name === a.name && m.price_cents === a.price_cents; if (same && !every) return { same: true, sent: 0, failed: [] };
  const reuse = a && text === a.script, n = reuse ? a : await Au.ingest(await Au.speak(text, t.id), m.kind), x = reuse ? { source: a.source, rights: a.rights_note } : { source: Au.ttsMode() === 'elevenlabs' ? 'ai voice' : 'draft voice', rights: 'Generated in app from script' };
  const change = crypto.randomUUID(), batch = every ? change : null, stores = every ? all('SELECT * FROM tenants WHERE business_id=? ORDER BY id=? DESC, id', t.business_id, t.id) : [t], drop = []; let id = a?.id;
  tx(() => { for (const s of stores) { const old = s.id === t.id ? a && get('SELECT * FROM audio_assets WHERE id=?', a.id) : twin(s.id, { ...m, batch: a?.batch, name: a?.name || m.name });
    if (!old) { const k = addAsset(s.id, m, n, { ...x, script: text, batch, user: c.user.id }); run('UPDATE audio_assets SET change_id=? WHERE id=?', change, k); if (s.id === t.id) id = k; continue; }
    keep(old, c); run('UPDATE audio_assets SET name=?,price_cents=?,script=?,file=?,seconds=?,source=?,rights_note=?,rights_user=?,batch=?,change_id=? WHERE id=?', m.name, m.price_cents, text, n.file, n.seconds, x.source, x.rights, c.user.id, batch, change, old.id);
    if (every) run('UPDATE audio_assets SET live=?,play_on=?,starts_on=?,ends_on=? WHERE id=?', a?.live ?? 1, m.play_on, m.starts_on, m.ends_on, old.id);
    for (const v of all('SELECT id,file FROM audio_versions WHERE asset_id=? ORDER BY id DESC LIMIT -1 OFFSET 5', old.id)) { run('DELETE FROM audio_versions WHERE id=?', v.id); drop.push(v.file); } }
    history(c, every ? { businessId: t.business_id, summary: `${a ? 'Changed' : 'Added'} the ${called(m)} at all ${stores.length} stores`, before, after: text } : { tenantId: t.id, summary: `${a ? 'Changed' : 'Added'} the ${called(m)}`, before, after: text }); });
  drop.forEach(Au.dropFile); audit({ ...c, tenantId: t.id }, every ? 'script.all' : 'script.change', m.name);
  if (!every) { await Au.syncAudio(t.id); return { id, sent: 1, failed: [] }; }
  const bad = await Au.syncMany(stores.map(s => s.id)); return { id, sent: stores.length - bad.length, failed: bad.map(i => storeShort(stores.find(s => s.id === i))) };
}
R('POST', '/api/scripts', 'manager', c => saveScript(c, get('SELECT * FROM tenants WHERE id=?', c.tenantId), null, c.body), T);
R('PUT', '/api/audio/:id/script', 'manager', c => { const a = mine('audio_assets', c, c.p.id); return saveScript(c, get('SELECT * FROM tenants WHERE id=?', c.tenantId), a, c.body); }, T);
R('POST', '/api/audio/:id/undo', 'manager', async c => {
  const a = mine('audio_assets', c, c.p.id), t = get('SELECT * FROM tenants WHERE id=?', c.tenantId), every = !!c.body.all; if (every) need(c.user.role === 'admin', 'Your role cannot change other stores.', 403);
  const l = every ? all('SELECT a.* FROM audio_assets a JOIN tenants t ON t.id=a.tenant_id WHERE a.change_id=? AND t.business_id=?', a.change_id, t.business_id) : [a], last = id => get('SELECT * FROM audio_versions WHERE asset_id=? ORDER BY id DESC LIMIT 1', id); need(last(a.id) || every && a.change_id && l.length > 1, 'There is nothing to undo.');
  const files = [], v0 = last(a.id); tx(() => { for (const x of l) { const v = last(x.id); files.push(x.file); if (!v) { run('DELETE FROM audio_assets WHERE id=?', x.id); continue; }
    run('UPDATE audio_assets SET name=?,price_cents=?,script=?,file=?,seconds=?,source=?,rights_note=?,rights_user=?,batch=NULL,change_id=?,live=?,play_on=?,starts_on=?,ends_on=? WHERE id=?', v.name, v.price_cents, v.script, v.file, v.seconds, v.source, v.rights_note, v.rights_user, v.change_id, v.live, v.play_on, v.starts_on, v.ends_on, x.id); run('DELETE FROM audio_versions WHERE id=?', v.id); }
    history(c, { ...(every ? { businessId: t.business_id } : { tenantId: t.id }), summary: `Undid the last change to the ${called(a)}${every ? ` at all ${l.length} stores` : ''}`, before: a.script, after: v0?.script || '' }); });
  files.forEach(Au.dropFile); audit(c, every ? 'script.undo.all' : 'script.undo', a.name); const bad = await Au.syncMany(l.map(x => x.tenant_id)); return { sent: l.length - bad.length, failed: bad };
}, T);
R('DELETE', '/api/audio/:id', 'manager', async c => { const a = mine('audio_assets', c, c.p.id), old = oldFiles([a.id]); run('DELETE FROM audio_assets WHERE id=?', a.id); run('UPDATE tenants SET music_id=NULL WHERE id=? AND music_id=?', c.tenantId, a.id); [a.file, ...old].forEach(Au.dropFile); audit(c, 'voiceover.delete', a.name); await Au.syncAudio(c.tenantId); return { ok: true }; }, T);
R('GET', '/api/audio/:id/file', 'manager', c => ({ sendFile: Au.assetPath(mine('audio_assets', c, c.p.id).file) }), T);
R('GET', '/api/onair/:which', 'manager', c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId), w = pick(c.p.which, ['hold', 'answer', 'closed', 'holiday', 'overflow']); return { sendFile: w === 'hold' ? path.join(cfg.mohDir, `t${t.id}`, `hold-${t.audio_sig}.wav`) : path.join(cfg.promptDir, `t${t.id}`, w + '.wav') }; }, T);

// ---- What Susan knows
const fact = f => ({ id: f.id, kind: f.kind, title: f.title, body: f.body, category: f.category, prices: K.showPrices(JSON.parse(f.prices)), source_url: f.source_url, origin: f.origin, status: f.status, gone: !!f.gone, next: f.next ? { ...JSON.parse(f.next), prices: K.showPrices(JSON.parse(JSON.parse(f.next).prices)) } : null });
R('GET', '/api/brain', 'manager', c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId); return { tenant: pubTenant(t), ready: !!cfg.aiSipUri, minutes: Math.ceil(K.aiSeconds(t.id) / 60), greeting: K.greeting(t), knowledge: K.knowledge(t), facts: all("SELECT * FROM facts WHERE tenant_id=? AND status!='rejected' ORDER BY kind, category, id", t.id).map(fact) }; }, T);
R('POST', '/api/brain/read', 'manager', async c => { need(!A.limited('read:' + c.tenantId, 6, 36e5), 'Read this site again in an hour.', 429); audit(c, 'website.read.request'); return K.readSite(c.tenantId); }, T);
R('POST', '/api/brain/menu', 'manager', async c => { const txt = c.raw ? await pdfText(c.raw) : str(c.body.text, 60000, 10), found = menuFromLines(txt.split('\n').map(t => ({ t: clean(t.replace(/\.{3,}/g, ' '), 400), head: 0 })).filter(l => l.t), '').map(f => ({ ...f, fkey: norm(f.title) })); need(found.length, 'No prices were found in that. Put each item on its own line, like: Garlic knots 6.99'); audit(c, 'menu.import', found.length); return { ...K.merge(c.tenantId, found, false), found: found.length }; }, { tenant: true, upload: true });
R('POST', '/api/brain/approve', 'manager', async c => { need(Array.isArray(c.body.ids) && c.body.ids.length <= 1000); K.approve(c.tenantId, c.body.ids.map(Number)); audit(c, 'facts.approve', c.body.ids.length); await P.applyConfig(); return { ok: true }; }, T);
const factBody = b => ({ title: str(b.title, 200, 1), body: str(b.body, 600), category: str(b.category, 50), prices: JSON.stringify(K.parsePrices(b.prices)) });
R('POST', '/api/brain/facts', 'manager', c => { const kind = pick(c.body.kind, ['menu', 'faq', 'note', 'contact']), f = factBody(c.body), k = norm(f.title); need(k); run("INSERT INTO facts (tenant_id,kind,fkey,title,body,category,prices,origin,status,updated_at) VALUES (?,?,?,?,?,?,?,'manual','approved',?) ON CONFLICT(tenant_id,kind,fkey) DO UPDATE SET title=excluded.title,body=excluded.body,category=excluded.category,prices=excluded.prices,origin='manual',status='approved',next=NULL,gone=0", c.tenantId, kind, k, f.title, f.body, f.category, f.prices, Date.now()); audit(c, 'facts.add', f.title); return { ok: true }; }, T);
R('PATCH', '/api/brain/facts/:id', 'manager', c => { const o = mine('facts', c, c.p.id); need(o.kind !== 'hours', 'Change hours in Settings.'); const f = factBody(c.body); run("UPDATE facts SET title=?,body=?,category=?,prices=?,origin='manual',status='approved',next=NULL,gone=0,updated_at=? WHERE id=?", f.title, f.body, f.category, f.prices, Date.now(), o.id); audit(c, 'facts.edit', f.title); return { ok: true }; }, T);
R('DELETE', '/api/brain/facts/:id', 'manager', c => { const o = mine('facts', c, c.p.id); if (o.origin === 'manual') run('DELETE FROM facts WHERE id=?', o.id); else run("UPDATE facts SET status='rejected',next=NULL WHERE id=?", o.id); audit(c, 'facts.remove', o.title); return { ok: true }; }, T);
R('POST', '/api/storephone/test', 'manager', async c => { const t = get('SELECT * FROM tenants WHERE id=?', c.tenantId); need(dialable(t.staff_phone) && t.staff_mode !== 'app', 'Save the store phone number first.'); need(t.did && t.status === 'active', 'Turn on this phone line first.'); need(!A.limited('ring:' + t.id, 5, 36e5), 'Five test calls an hour is the limit.', 429); need(P.pbx.up, 'The phone server is reconnecting. Try again in a minute.', 503); await testCall(t); audit(c, 'storephone.test'); return { ok: true }; }, T);
// ---- Orders: live on any screen, then kept as the store's sales record
const page = c => ({ from: day(c.query.get('from')), to: day(c.query.get('to')), q: str(c.query.get('q') || '', 60), status: c.query.get('status') ? pick(c.query.get('status'), ['placed', 'accepted', 'ready', 'done', 'canceled']) : '', limit: int(c.query.get('limit') || 50, 1, 5000), offset: int(c.query.get('offset') || 0, 0, 1e6), first: c.query.get('sort') === 'first' });
R('GET', '/api/orders/month', 'manager', c => { const m = c.query.get('month') || ''; need(!m || /^20\d\d-(0[1-9]|1[0-2])$/.test(m), 'Choose a month.'); return O.month(get('SELECT * FROM tenants WHERE id=?', c.tenantId), m); }, T);
R('GET', '/api/orders/history', 'manager', c => O.history(get('SELECT * FROM tenants WHERE id=?', c.tenantId), page(c)), T);
R('GET', '/api/orders/insights', 'manager', c => O.forTenant(get('SELECT * FROM tenants WHERE id=?', c.tenantId), int(c.query.get('days') || 30, 1, 366)), T);
R('GET', '/api/admin/insights', 'admin', c => O.everywhere(int(c.query.get('days') || 30, 1, 366)));
R('GET', '/api/orders', 'employee', c => all("SELECT * FROM orders WHERE tenant_id=? AND status!='draft' ORDER BY id DESC LIMIT 100", c.tenantId).map(K.show), T);
const STEP = { accepted: ['placed'], ready: ['accepted', 'placed'], done: ['ready', 'accepted'], canceled: ['placed', 'accepted', 'ready'] };
R('POST', '/api/orders/:id', 'employee', c => { const o = mine('orders', c, c.p.id), s = pick(c.body.status, Object.keys(STEP)); need(STEP[s].includes(o.status), 'Someone already updated that order.', 409); run('UPDATE orders SET status=?, user_id=?, accepted_at=COALESCE(accepted_at,?), ready_at=CASE WHEN ?=\'ready\' THEN ? ELSE ready_at END, done_at=CASE WHEN ? IN (\'done\',\'canceled\') THEN ? ELSE done_at END WHERE id=?', s, c.user.id, Date.now(), s, Date.now(), s, Date.now(), o.id); audit(c, 'order.' + s, '#' + o.number); P.bus.emit('change', c.tenantId); return { ok: true }; }, T);

// ---- Central Command (platform admin only)
const tile = t => { const today = Au.localDay(t.timezone), l = Au.liveAudio(t, today), live = [...new Map([...l.answer, ...l.hold].map(a => [a.id, a])).values()];
  return { ...pubTenant(t), review: get("SELECT COUNT(*) n FROM facts WHERE tenant_id=? AND status!='rejected' AND (status='pending' OR next IS NOT NULL OR (gone=1 AND status='approved'))", t.id).n, menu_items: get("SELECT COUNT(*) n FROM facts WHERE tenant_id=? AND kind='menu' AND status='approved'", t.id).n, orders_open: K.openOrders(t.id).length, contact_name: t.contact_name, contact_phone: t.contact_phone, contact_email: t.contact_email, address: t.address, notes: t.notes, external_id: t.external_id, live: live.map(a => ({ id: a.id, name: a.name, ends_on: a.ends_on })), calls_now: P.liveCount(t.id), staff_online: P.snapshot(t.id).team.filter(u => u.available && u.state !== 'offline').length, by_phone: t.staff_mode !== 'app' && !!t.staff_phone,
    calls_today: get('SELECT COUNT(*) n FROM calls WHERE tenant_id=? AND started_at>?', t.id, Date.now() - 864e5).n }; };
R('GET', '/api/admin/restaurants', 'admin', () => all('SELECT * FROM tenants ORDER BY name COLLATE NOCASE').map(tile));
const DETAILS = { store_number: v => str(String(v ?? ''), 60).replace(/^(store|number|no\.?|#|\s)+/i, '').slice(0, 40), public_phone: usPhone, staff_phone: usPhone, website: v => siteUrl(v), group_tag: v => str(v, 40), contact_name: v => str(v, 80), contact_phone: v => str(v, 30), contact_email: v => v ? email(v) : '', address: v => str(v, 200), notes: v => str(v, 2000) };
const ADMIN = { ...DETAILS, timezone: zone, did, status: v => pick(v, ['setup', 'active', 'suspended']), max_calls: v => int(v, 1, 500), price_cents: v => int(v, 0, 1e6), included_minutes: v => int(v, 0, 1e6), ai_minutes_cap: v => int(v, 0, 1e6), answer_mode: RULES.answer_mode };
const didFree = (d, id) => { if (d) need(!get('SELECT 1 FROM tenants WHERE did=? AND id!=?', did(d), id), 'That phone number is already assigned.', 409); };
const BIZ = { name: v => str(v, 80, 1), website: v => siteUrl(v), contact_name: v => str(v, 80), contact_phone: v => str(v, 30), contact_email: v => v ? email(v) : '', notes: v => str(v, 5000), voice: v => v ? pick(v, Object.keys(cfg.eleven.voices)) : '' };
const FIELD = { name: 'name', store_number: 'store number', website: 'website', contact_name: 'contact name', contact_phone: 'contact phone', contact_email: 'contact email', address: 'address', notes: 'notes', did: "Susan's number", public_phone: 'customer number', staff_phone: 'team phone', timezone: 'time zone', voice: 'voice', max_calls: 'most calls at once', included_minutes: 'included minutes', ai_minutes_cap: 'Susan minutes', price_cents: 'monthly price', group_tag: 'group' };
const changes = (a, b) => Object.keys(FIELD).filter(k => k in b && String(a[k] ?? '') !== String(b[k] ?? '')).map(k => [FIELD[k], a[k], b[k]]);
const logChanges = (c, at, l) => { if (l.length) history(c, { ...at, summary: 'Changed ' + l.map(x => x[0]).join(', '), before: l.map(x => `${x[0]}: ${x[1] || 'empty'}`).join('\n'), after: l.map(x => `${x[0]}: ${x[2] || 'empty'}`).join('\n') }); };
function addBusiness(b, src) {
  const v = Object.fromEntries(Object.keys(BIZ).map(k => [k, k === 'voice' ? '' : BIZ[k](b[k] ?? '')])); need(!get('SELECT 1 FROM businesses WHERE name=?', v.name), `${v.name} is already here.`, 409);
  const id = Number(run('INSERT INTO businesses (name,website,contact_name,contact_phone,contact_email,notes,created_at) VALUES (?,?,?,?,?,?,?)', v.name, v.website, v.contact_name, v.contact_phone, v.contact_email, v.notes, Date.now()).lastInsertRowid); history(src, { businessId: id, summary: 'Added this business' }); return get('SELECT * FROM businesses WHERE id=?', id);
}
const bizOf = c => { const b = get('SELECT * FROM businesses WHERE id=?', +c.p.id); need(b, 'Not found.', 404); return b; };
const byNumber = (a, b) => a.store_number.localeCompare(b.store_number, 'en', { numeric: true, sensitivity: 'base' });
R('GET', '/api/admin/businesses', 'admin', () => all("SELECT b.*, COUNT(t.id) stores, COALESCE(SUM(t.status='setup'),0) setup FROM businesses b LEFT JOIN tenants t ON t.business_id=b.id GROUP BY b.id ORDER BY b.name COLLATE NOCASE"));
R('POST', '/api/admin/businesses', 'admin', c => { need(c.body.website, 'A website is required. Susan learns the menu from it.'); const b = tx(() => addBusiness(c.body, c)); audit(c, 'business.add', b.name); return { id: b.id }; });
R('GET', '/api/admin/businesses/:id', 'admin', c => { const b = bizOf(c); return { ...b, voices: Object.keys(cfg.eleven.voices), list: all('SELECT * FROM tenants WHERE business_id=?', b.id).sort(byNumber).map(t => ({ id: t.id, label: storeLabel(t), short: storeShort(t), address: t.address, status: t.status, did: t.did, script: all("SELECT kind||script s FROM audio_assets WHERE tenant_id=? AND kind!='music' AND live=1 ORDER BY kind,sort,id", t.id).map(a => a.s).join('\n'), hours: !!t.hours_ok, orders: K.openOrders(t.id).length })) }; });
R('PATCH', '/api/admin/businesses/:id', 'admin', async c => {
  const b = bizOf(c), v = Object.fromEntries(Object.keys(BIZ).filter(k => k in c.body).map(k => [k, BIZ[k](c.body[k])])); if (!Object.keys(v).length) return { ok: true }; need(!v.name || !get('SELECT 1 FROM businesses WHERE name=? AND id!=?', v.name, b.id), 'Another business already has that name.', 409);
  tx(() => { run(`UPDATE businesses SET ${Object.keys(v).map(k => k + '=?').join(',')} WHERE id=?`, ...Object.values(v), b.id); if (v.name) run('UPDATE tenants SET name=?, group_tag=? WHERE business_id=?', v.name, v.name.slice(0, 40), b.id); if ('website' in v) run('UPDATE tenants SET website=? WHERE business_id=? AND website=?', v.website, b.id, b.website); logChanges(c, { businessId: b.id }, changes(b, v)); });
  audit(c, 'business.update', b.name); return { ok: true };
});
R('GET', '/api/admin/businesses/:id/history', 'admin', c => { const b = bizOf(c), w = ['business_id=?'], v = [b.id], q = str(c.query.get('q') || '', 80), limit = int(c.query.get('limit') || 50, 1, 5000), offset = int(c.query.get('offset') || 0, 0, 1e7); if (c.query.get('store')) { w.push('(tenant_id=? OR tenant_id IS NULL)'); v.push(+c.query.get('store')); }
  if (q) { const l = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'; w.push("(summary LIKE ? ESCAPE '\\' OR place LIKE ? ESCAPE '\\' OR who LIKE ? ESCAPE '\\' OR before LIKE ? ESCAPE '\\' OR after LIKE ? ESCAPE '\\')"); v.push(l, l, l, l, l); } const s = w.join(' AND '); return { total: get(`SELECT COUNT(*) n FROM history WHERE ${s}`, ...v).n, rows: all(`SELECT id,ts,tenant_id,place,who,summary,before,after FROM history WHERE ${s} ORDER BY id DESC LIMIT ? OFFSET ?`, ...v, limit, offset) }; });
// Deleting is typed out by name, because it cannot be undone.
async function wipeStores(l) {
  for (const t of l) need(!P.liveCount(t.id), `${storeLabel(t)} has a caller on the line. Try again in a minute.`, 409);
  const ids = l.map(t => t.id), files = ids.flatMap(i => [...all('SELECT file FROM audio_assets WHERE tenant_id=?', i).map(a => a.file), ...oldFiles(all('SELECT id FROM audio_assets WHERE tenant_id=?', i).map(a => a.id))]), calls = ids.flatMap(i => all('SELECT uniqueid u FROM orders WHERE tenant_id=?', i).map(o => o.u));
  for (const i of ids) P.bus.emit('tenant-end', i); tx(() => { for (const i of ids) { for (const x of ['tts_usage', 'billing_events', 'audit']) run(`DELETE FROM ${x} WHERE tenant_id=?`, i); run('DELETE FROM tenants WHERE id=?', i); } });
  files.forEach(Au.dropFile); for (const u of calls) fs.rmSync(fileFor(u) + '.wav', { force: true }); await P.applyConfig(); for (const i of ids) for (const d of [cfg.mohDir, cfg.promptDir]) fs.rmSync(path.join(d, 't' + i), { recursive: true, force: true });
}
const typed = (c, name) => need(str(c.body.confirm || '', 120).toLowerCase() === name.toLowerCase(), `Type ${name} to confirm.`);
R('DELETE', '/api/admin/businesses/:id', 'admin', async c => { const b = bizOf(c); typed(c, b.name); await wipeStores(all('SELECT * FROM tenants WHERE business_id=?', b.id)); run('DELETE FROM businesses WHERE id=?', b.id); audit(c, 'business.delete', b.name); return { ok: true }; });
R('DELETE', '/api/admin/restaurants/:id', 'admin', async c => { const t = get('SELECT * FROM tenants WHERE id=?', +c.p.id); need(t, 'Not found.', 404); typed(c, storeShort(t)); await wipeStores([t]); history(c, { businessId: t.business_id, summary: `Deleted ${storeShort(t)} and its data` }); audit(c, 'store.delete', storeLabel(t)); return { ok: true }; });
// A customer who asks to be forgotten: their number and name leave every call and order. The sales totals stay.
R('POST', '/api/admin/erase-caller', 'admin', c => { const n = did(c.body.phone); need(n, 'Enter the phone number.'); for (const o of all('SELECT uniqueid u FROM orders WHERE caller=?', n)) fs.rmSync(fileFor(o.u) + '.wav', { force: true }); const a = run("UPDATE calls SET caller='',caller_name='' WHERE caller=?", n).changes, o = run("UPDATE orders SET caller='',customer='',notes='' WHERE caller=?", n).changes; audit(c, 'caller.erase', `${a} calls, ${o} orders`); return { calls: Number(a), orders: Number(o) }; });
function createTenant(b, src) {
  let biz = b.business_id ? get('SELECT * FROM businesses WHERE id=?', +b.business_id) : get('SELECT * FROM businesses WHERE name=?', str(b.name, 80, 1)); need(biz || !b.business_id, 'That business was not found.', 404);
  const website = b.website || biz?.website; need(website, 'A website is required. Susan learns the menu from it.'); if (!biz) biz = addBusiness({ ...b, notes: '' }, src);
  b = { ...b, name: biz.name, website, group_tag: b.group_tag || biz.name.slice(0, 40) }; const name = biz.name, num = DETAILS.store_number(b.store_number); didFree(b.did, 0);
  const others = all('SELECT store_number FROM tenants WHERE business_id=?', biz.id); need(num || !others.length, `Give this store a number or name. ${name} already has a store.`); need(!others.some(o => o.store_number.toLowerCase() === num.toLowerCase()), `${storeLabel({ name, store_number: num })} is already here.`, 409);
  const id = Number(run('INSERT INTO tenants (business_id,name,status,overflow_action,external_id,created_at) VALUES (?,?,?,?,?,?)', biz.id, name, 'setup', 'message', b.external_id ? str(String(b.external_id), 100) : null, Date.now()).lastInsertRowid);
  patch(id, Object.fromEntries(Object.entries(b).filter(([k, v]) => k in ADMIN && k !== 'status' && v !== '' && v != null)), ADMIN);
  if (b.staff_phone) { const t = get('SELECT * FROM tenants WHERE id=?', id); checkLine({ ...t, staff_mode: 'phone' }, { staff_phone: b.staff_phone, public_phone: b.public_phone || '' }); run("UPDATE tenants SET staff_mode='phone' WHERE id=?", id); }
  audit({ ...src, tenantId: id }, 'restaurant.add', name); history(src, { tenantId: id, summary: 'Added this store' }); return id;
}
R('POST', '/api/admin/restaurants', 'admin', async c => { const id = tx(() => createTenant(c.body, c)); await Au.syncAudio(id); K.readSite(id).catch(() => {}); return { id }; });
R('PATCH', '/api/admin/restaurants/:id', 'admin', async c => {
  const t = get('SELECT * FROM tenants WHERE id=?', +c.p.id); need(t, 'Not found.', 404); didFree(c.body.did, t.id); checkLine(t, c.body); if (c.body.staff_phone && !t.staff_phone && t.staff_mode === 'app') run("UPDATE tenants SET staff_mode='phone' WHERE id=?", t.id);
  if (c.body.status === 'active') need(('did' in c.body ? c.body.did : t.did), 'Assign a phone number before turning this restaurant on.'); if (c.body.status === 'active') need('website' in c.body ? c.body.website : t.website, 'Add the website before turning this restaurant on.');
  delete c.body.name; if ('store_number' in c.body) { const n = DETAILS.store_number(c.body.store_number); need(!get('SELECT 1 FROM tenants WHERE business_id=? AND id!=? AND store_number=? COLLATE NOCASE', t.business_id, t.id, n), 'Another store already has that number.', 409); }
  patch(t.id, c.body, ADMIN); audit({ ...c, tenantId: t.id }, 'restaurant.update', Object.keys(c.body).join(', ')); logChanges(c, { tenantId: t.id }, changes(t, get('SELECT * FROM tenants WHERE id=?', t.id))); if (c.body.status && c.body.status !== t.status) history(c, { tenantId: t.id, summary: c.body.status === 'active' ? 'Turned on the phone line' : 'Paused the phone line' });
  if (c.body.status === 'suspended') P.bus.emit('tenant-end', t.id);
  await Au.syncAudio(t.id); await P.applyConfig(); return { ok: true };
});
// Bring an old list over. Headings from most spreadsheets work, and running it twice updates instead of doubling.
const HEAD = { name: 'business company customer restaurant restaurant_name business_name company_name brand', store_number: 'store store_no store_num store_name location unit location_number', website: 'site url web_site domain', address: 'store_address street_address location_address', contact_name: 'contact manager owner', contact_phone: 'phone phone_number', contact_email: 'email email_address', public_phone: 'store_phone customer_number', staff_phone: 'team_phone', did: 'susan_number ai_number', notes: 'note comments', script: 'message hold_message on_hold_message message_script current_script on_hold hold', greeting: 'greeting_script greeting_message greeting_with_specials specials', closed: 'after_hours after_hours_message after_hours_script closed_message', holiday: 'holiday_message holiday_script' };
const tidy = r => { const o = {}; for (const [k, v] of Object.entries(r)) { const x = k.toLowerCase().replace(/#/g, ' no ').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), f = x in HEAD ? x : Object.keys(HEAD).find(h => HEAD[h].split(' ').includes(x)); if (f && v != null && String(v).trim()) o[f] ??= String(v).trim(); } return o; };
R('POST', '/api/admin/import', 'admin', async c => {
  need(Array.isArray(c.body.rows) && c.body.rows.length <= 100, 'Send up to 100 rows at a time.'); const done = [], sync = new Set(), voices = new Map();
  for (const raw of c.body.rows) { const r = tidy(raw); try {
    need(r.name, 'No business name in this row.'); const biz = get('SELECT * FROM businesses WHERE name=?', r.name.slice(0, 80)), num = DETAILS.store_number(r.store_number), old = biz && get('SELECT * FROM tenants WHERE business_id=? AND store_number=? COLLATE NOCASE', biz.id, num); let id = old?.id;
    if (old) { const v = Object.fromEntries(['address', 'contact_name', 'contact_phone', 'contact_email', 'public_phone', 'staff_phone', 'notes'].filter(k => r[k]).map(k => [k, r[k]])); checkLine(old, v); patch(id, v, DETAILS); logChanges(c, { tenantId: id }, changes(old, get('SELECT * FROM tenants WHERE id=?', id))); }
    else id = tx(() => createTenant({ ...r, store_number: num }, c));
    for (const [f, x] of Object.entries({ greeting: SECTION.greeting, script: SECTION.hold, closed: SECTION.closed, holiday: SECTION.holiday })) if (r[f] && !get('SELECT 1 FROM audio_assets WHERE tenant_id=? AND kind=?', id, x.kind)) { const text = str(r[f], 1500, 3), key = (biz?.id || get('SELECT business_id b FROM tenants WHERE id=?', id).b) + text; if (!voices.has(key)) voices.set(key, get("SELECT a.file,a.seconds FROM audio_assets a JOIN tenants t ON t.id=a.tenant_id WHERE t.business_id=(SELECT business_id FROM tenants WHERE id=?) AND a.script=? AND a.source LIKE '%voice' LIMIT 1", id, text) || await Au.ingest(await Au.speak(text, id), x.kind)); addAsset(id, voiceMeta(x), voices.get(key), { source: Au.ttsMode() === 'elevenlabs' ? 'ai voice' : 'draft voice', script: text, rights: 'Generated in app from script', user: c.user.id }); history(c, { tenantId: id, summary: `Added the ${kindOf[x.kind]} from an imported list`, after: text }); }
    sync.add(id); done.push({ id, updated: !!old });
  } catch (e) { done.push({ name: [r.name, r.store_number].filter(Boolean).join(' ') || 'Row', error: e.status ? e.message : 'Could not be added.' }); } }
  await Au.syncMany([...sync]); await P.applyConfig(); return done;
});
// One upload, many restaurants. The audio file is stored once and shared.
R('POST', '/api/admin/hub', 'admin', async c => {
  const ids = [...new Set((c.raw ? (c.query.get('to') || '').split(',') : c.body.to || []).map(Number))].filter(i => get('SELECT 1 FROM tenants WHERE id=?', i)); need(ids.length, 'Choose at least one restaurant.');
  const m = metaOf(c), [a, x] = await makeAsset(c, m, 0), batch = crypto.randomUUID();
  tx(() => ids.forEach(id => { addAsset(id, m, a, { ...x, batch }); audit({ ...c, tenantId: id }, 'voiceover.hub', m.name); }));
  for (const b of all(`SELECT business_id b, COUNT(*) n FROM tenants WHERE id IN (${ids.map(() => '?')}) GROUP BY business_id`, ...ids)) history(c, { businessId: b.b, summary: `Added the recording "${m.name}" at ${b.n} store${b.n === 1 ? '' : 's'}`, after: x.script || '' });
  const failed = (await Au.syncMany(ids)).map(i => storeLabel(get('SELECT name,store_number FROM tenants WHERE id=?', i)));
  return { batch, sent: ids.length - failed.length, failed };
}, { upload: true });
R('GET', '/api/admin/hub', 'admin', () => all(`SELECT batch, MIN(id) id, name, kind, seconds, source, script, starts_on, ends_on, play_on, MAX(live) live, MAX(price_cents) price_cents, COUNT(*) n, GROUP_CONCAT(tenant_id) ids, created_at FROM audio_assets WHERE batch IS NOT NULL GROUP BY batch ORDER BY created_at DESC LIMIT 100`).map(b => ({ ...b, live: !!b.live, ids: b.ids.split(',').map(Number) })));
R('GET', '/api/admin/hub/:batch/file', 'admin', c => { const a = get('SELECT file FROM audio_assets WHERE batch=?', c.p.batch); need(a, 'Not found.', 404); return { sendFile: Au.assetPath(a.file) }; });
R('PATCH', '/api/admin/hub/:batch', 'admin', async c => {
  const rows = all('SELECT * FROM audio_assets WHERE batch=?', c.p.batch); need(rows.length, 'Not found.', 404); const m = voiceMeta({ ...rows[0], ...c.body, kind: rows[0].kind });
  run('UPDATE audio_assets SET name=?,play_on=?,starts_on=?,ends_on=?,live=? WHERE batch=?', m.name, m.play_on, m.starts_on, m.ends_on, 'live' in c.body ? (c.body.live ? 1 : 0) : rows[0].live, c.p.batch);
  for (const r of rows) { audit({ ...c, tenantId: r.tenant_id }, 'voiceover.hub.update', m.name); await Au.syncAudio(r.tenant_id); } return { ok: true };
});
R('DELETE', '/api/admin/hub/:batch', 'admin', async c => { const rows = all('SELECT * FROM audio_assets WHERE batch=?', c.p.batch); need(rows.length, 'Not found.', 404); const old = oldFiles(rows.map(r => r.id)); run('DELETE FROM audio_assets WHERE batch=?', c.p.batch); [rows[0].file, ...old].forEach(Au.dropFile); for (const r of rows) { audit({ ...c, tenantId: r.tenant_id }, 'voiceover.hub.delete', r.name); await Au.syncAudio(r.tenant_id); } return { ok: true }; });
R('GET', '/api/admin/system', 'admin', () => ({ phoneServer: P.pbx.up, trunk: P.pbx.trunk, since: P.pbx.since, calls: P.totalCalls(), tts: Au.ttsMode(), push: pushReady, billing: B.stripeReady(), voices: Object.keys(cfg.eleven.voices), ai: !!cfg.aiSipUri }));

// ---- Machine-to-machine
const sameSecret = (a, b) => a && b && crypto.timingSafeEqual(Buffer.from(A.sha(a)), Buffer.from(A.sha(b)));
// The voice provider calls these during a live call. It must know our key AND name a call that is live right now.
const aiAuth = c => { need(!A.limited('ai:' + c.ip, 3000, 6e4), 'Too many requests.', 429); need(K.keyOk(c.req.headers.authorization), 'Invalid key.', 401); };
R('POST', '/api/ai/start', null, c => { aiAuth(c); const s = K.start(c.body.call_sid || c.body.call_id); need(s, 'No live call with that ID.', 404); return { type: 'conversation_initiation_client_data', dynamic_variables: s }; });
R('POST', '/api/ai/order', null, c => { aiAuth(c); const s = K.order(c.body.call_id, c.body); need(s, 'No live call with that ID.', 404); return s; });
R('POST', '/api/stripe/webhook', null, c => { need(B.webhook(c.rawText, c.req.headers['stripe-signature']), 'Bad signature.', 400); return { ok: true }; }, { rawText: true });

export async function handle(req, url, ip, readBody) {
  const hits = routes.filter(r => r.re.test(url.pathname)), r = hits.find(r => r.method === req.method);
  if (!r) throw err(hits.length ? 405 : 404, 'Not found.');
  const c = { req, ip, query: url.searchParams, p: r.re.exec(url.pathname).groups || {}, body: {} };
  const machine = url.pathname === '/api/stripe/webhook' || url.pathname.startsWith('/api/ai/');
  if (req.method !== 'GET' && !machine) need(req.headers.origin === cfg.origin, 'Request blocked.', 403); // CSRF: same-origin only
  if (r.role) {
    c.session = A.sessionOf(req); need(c.session, 'Please sign in.', 401); c.user = c.session.user;
    need(A.RANK[c.user.role] >= A.RANK[r.role], 'Your role does not allow that.', 403);
    // The restaurant always comes from the signed-in account. Only the platform admin may choose one.
    c.tenantId = c.user.role === 'admin' ? (+(req.headers['x-restaurant'] || url.searchParams.get('restaurant')) || null) : c.user.tenant_id;
    if (r.tenant) need(c.tenantId && get('SELECT 1 FROM tenants WHERE id=?', c.tenantId), 'Choose a restaurant first.');
  }
  if (req.method !== 'GET') {
    const type = req.headers['content-type'] || '';
    if (r.upload && type === 'application/octet-stream') { need(!A.limited('up:' + c.user.id, 60, 36e5), 'Upload limit reached. Try again in an hour.', 429); c.raw = await readBody(40 << 20); }
    else { const t = (await readBody(1 << 20)).toString('utf8'); if (r.rawText) c.rawText = t; else { need(!t || type.startsWith('application/json'), 'Send JSON.', 415); try { c.body = t ? JSON.parse(t) : {}; } catch { throw err(400, 'Invalid JSON.'); } need(c.body && typeof c.body === 'object' && !Array.isArray(c.body)); } }
  }
  return { result: await r.fn(c), cookie: c.cookie };
}

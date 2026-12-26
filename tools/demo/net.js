// DEMO ONLY. Replaces web/net.js with an in-browser simulation. No phone system, server or account is involved.
export const DEMO = true, deviceId = 'demo';
const now = Date.now(), day = n => new Date(now + n * 864e5).toISOString().slice(0, 10), store = (() => { try { return sessionStorage; } catch { return {}; } })();
const err = (m, status = 400) => Object.assign(Error(m), { status }), wait = ms => new Promise(r => setTimeout(r, ms)), copy = x => JSON.parse(JSON.stringify(x));
const base = { timezone: 'America/Los_Angeles', status: 'active', max_calls: 50, strategy: 'rrmemory', ring_timeout: 20, wrapup: 5, max_wait: 180, open_mode: 'auto', no_staff: 'overflow', overflow_action: 'voicemail', closed_action: 'message', ai_enabled: 0, answer_mode: 'message_first', music_id: null, gap_before: 5, gap_between: 12, gap_after: 5, music_vol: .5, voice_vol: 1, duck: .65, audio_at: now - 72e5, audio_seconds: 30, audio_error: null, group_tag: '', price_cents: 4900, included_minutes: 2000, billing_status: 'pilot', contact_name: '', contact_phone: '', contact_email: '', address: '', notes: '', external_id: null };
let seq = 100; const id = () => ++seq;
const R = [['Demo Pizza', 'Pizza', '+19165550100'], ['Sample Slice Eastside', 'Pizza', '+19165550101'], ['Example Tacos', 'Tacos', '+19165550102'], ['Test Kitchen Grill', '', '+19165550103'], ['Placeholder Noodles', '', null]].map(([name, group_tag, did], i) => ({ ...base, id: i + 1, name, group_tag, did, status: did ? 'active' : 'setup' }));
const sound = 'audio/demo-promotion.wav', items = []; const add = (tenant, o) => { const a = { id: id(), tenant, kind: 'special', name: 'Untitled', seconds: 8, source: 'upload', script: '', play_on: 'both', live: true, starts_on: null, ends_on: null, batch: null, created_at: Date.now(), src: sound, ...o }; items.push(a); return a; };
for (const r of [1, 2]) add(r, { name: 'Daily specials', script: 'Thank you for calling. Ask our team about our daily specials.', batch: 'b1' }); add(1, { name: 'New Year party trays', starts_on: day(3), ends_on: day(7) }); add(3, { name: 'Taco Tuesday' });
const team = { 1: [{ id: 1, name: 'You', role: 'employee', email: 'you@example.com', available: false }, { id: 2, name: 'Ben', role: 'employee', email: 'ben@example.com', available: true }, { id: 3, name: 'Ana', role: 'manager', email: 'ana@example.com', available: true }] };
let calls = [], log = [], hours = [0, 1, 2, 3, 4, 5, 6].map(dow => ({ dow, open: '11:00', close: '21:00' })), closures = [], faqs = []; const subs = new Set(); const role = () => store.demoRole || 'admin';
for (const [m, d, s] of [[4, 'answered', 'Ben'], [19, 'answered', 'Ana'], [33, 'abandoned'], [58, 'answered', 'Ben'], [95, 'overflow']]) { const t = now - m * 6e4; log.push({ id: id(), caller: '+1916555' + (1100 + m), caller_name: '', started_at: t, queued_at: t + 9e3, answered_at: d === 'answered' ? t + 21e3 : null, ended_at: t + 14e4, disposition: d, staff: s }); }
try { const s = JSON.parse(store.demo || 'null'); if (s) { R.splice(0, 99, ...s.R); items.splice(0, 999, ...s.items); seq = s.seq; } } catch {} const save = () => { try { store.demo = JSON.stringify({ R, items: items.map(a => a.src.startsWith('blob:') ? { ...a, src: sound } : a), seq }); } catch {} };
const state = a => !a.live ? 'off' : a.starts_on && a.starts_on > day(0) ? 'scheduled' : a.ends_on && a.ends_on < day(0) ? 'ended' : 'live';
const snap = r => ({ now: Date.now(), phoneServer: true, calls: r === 1 ? copy(calls) : [], team: (team[r] || []).map(u => ({ ...u, state: calls.some(c => c.user === u.id && c.state !== 'waiting') ? calls.find(c => c.user === u.id).state === 'ringing' ? 'ringing' : 'on call' : 'ready' })) });
const push = () => subs.forEach(s => s.f(snap(s.r)));
const secs = f => new Promise(ok => { const a = new Audio(URL.createObjectURL(f)); a.onloadedmetadata = () => ok(isFinite(a.duration) ? a.duration : 8); a.onerror = () => ok(0); setTimeout(() => ok(8), 1500); });
export async function req(method, url, body, rid) {
  await wait(120); const u = new URL(url, location.href), p = u.pathname.replace(/^.*\/api/, ''), q = body instanceof Blob ? Object.fromEntries(u.searchParams) : body || {}, r = R.find(x => x.id === (+rid || 1)), mine = items.filter(a => a.tenant === r?.id), num = +p.split('/')[2]; let m;
  const touch = t => { t.audio_at = Date.now(); save(); };
  const make = async () => { const src = body instanceof Blob ? URL.createObjectURL(body) : sound, s = body instanceof Blob ? await secs(body) : 8; if (!s) throw err('That file is not audio we can read. Use MP3, WAV, M4A, OGG or FLAC.'); return { kind: q.kind, name: q.name || 'Untitled', play_on: q.play_on, starts_on: q.starts_on || null, ends_on: q.ends_on || null, script: q.script || '', source: body instanceof Blob ? q.source : 'ai voice', src, seconds: s }; };
  if (p === '/me') return { user: { id: role() === 'admin' ? 99 : 1, name: role() === 'admin' ? 'Demo admin' : 'You', role: role() === 'admin' ? 'admin' : 'owner', available: team[1][0].available }, tenant: role() === 'admin' ? null : r, tts: 'elevenlabs', aiReady: false, vapid: null, billing: false };
  if (p === '/logout') { store.demoRole = role() === 'admin' ? 'staff' : 'admin'; return {}; }
  if (p === '/available') { team[1][0].available = body.on; push(); return {}; }
  if (p === '/calls') return r.id === 1 ? log.slice().sort((a, b) => b.started_at - a.started_at) : [];
  if (p === '/stats') { const l = r.id === 1 ? log : []; return { total: l.length, answered: l.filter(c => c.disposition === 'answered').length, abandoned: l.filter(c => c.disposition === 'abandoned').length, overflow: l.filter(c => c.disposition === 'overflow').length, avg_wait: 12, avg_talk: 119, staff: l.length ? [{ name: 'Ben', calls: 2, avg_talk: 119 }] : [] }; }
  if (p === '/voicemails') return [];
  if (p === '/team') { const l = team[r.id] ||= []; if (method === 'GET') return l.map(x => ({ ...x, active: x.active !== false, ready: x.ready !== false })); l.push({ id: id(), name: q.name, email: q.email, role: q.role, available: false, ready: false }); return { invite: 'https://example.com/#invite=demo-link' }; }
  if (/^\/team\/\d+\/invite/.test(p)) return { invite: 'https://example.com/#invite=demo-link' }; if (/^\/team\/\d+/.test(p)) { Object.assign(team[r.id].find(x => x.id === num), q); return {}; }
  if (p === '/settings') { if (method === 'GET') return copy({ tenant: r, hours, closures, faqs }); const { hours: h, closures: c, ...rest } = q; if (h) hours = h; if (c) closures = c; Object.assign(r, rest); touch(r); return {}; } if (p === '/faqs') { faqs = q.faqs; return {}; }
  if (p === '/billing') return { ready: false, current: { minutes: 412, included: 2000, calls: 167, over: 0, overage_cents: 0 } }; if (p === '/audit') return [{ ts: now, action: 'demo', who: 'You', detail: 'Activity shows here' }];
  if (p === '/audio' && method === 'GET') return { today: day(0), tenant: copy(r), items: mine.map(a => ({ ...a, state: state(a) })) }; if (p === '/audio') { add(r.id, await make()); touch(r); return {}; }
  if ((m = /^\/audio\/(\d+)$/.exec(p))) { const i = items.findIndex(a => a.id === +m[1]); if (method === 'DELETE') items.splice(i, 1); else Object.assign(items[i], q); touch(r); return {}; }
  if (p === '/admin/system') return { phoneServer: true, trunk: 'Reachable', calls: calls.length, crm: true }; if (p === '/admin/restaurants' && method === 'GET') return R.map(t => ({ ...t, live: items.filter(a => a.tenant === t.id && a.kind === 'special' && state(a) === 'live'), calls_now: t.id === 1 ? calls.length : 0, staff_online: (team[t.id] || []).filter(x => x.available).length, calls_today: t.id === 1 ? log.length : 0 }));
  if (p === '/admin/restaurants/import') { const o = q.rows.map(x => x.name ? (R.push({ ...base, id: id(), did: null, status: 'setup', ...x }), { name: x.name, id: seq }) : { error: 'A name is required.' }); save(); return o; }
  if (p === '/admin/restaurants') { if (!q.name) throw err('A required field is empty.'); R.push({ ...base, id: id(), did: null, ...q, status: 'setup' }); save(); return {}; }
  if ((m = /^\/admin\/restaurants\/(\d+)$/.exec(p))) { const t = R.find(x => x.id === +m[1]); if (q.status === 'active' && !(q.did || t.did)) throw err('Assign a phone number before turning this restaurant on.'); Object.assign(t, q); save(); return {}; }
  if (p === '/admin/hub' && method === 'GET') { const g = {}; for (const a of items) if (a.batch) (g[a.batch] ||= { ...a, ids: [], n: 0 }).ids.push(a.tenant), g[a.batch].n++; return Object.values(g).reverse(); }
  if (p === '/admin/hub') { const a = await make(), ids = (typeof q.to === 'string' ? q.to.split(',') : q.to).map(Number), batch = 'b' + id(); for (const t of ids) { add(t, { ...a, batch }); touch(R.find(x => x.id === t)); } return { sent: ids.length, failed: [] }; }
  if ((m = /^\/admin\/hub\/(\w+)$/.exec(p))) { if (method === 'DELETE') for (let i = items.length; i--;) { if (items[i].batch === m[1]) items.splice(i, 1); } else for (const a of items) if (a.batch === m[1]) Object.assign(a, q); save(); return {}; }
  throw err('This part is only available in the live system.');
}
export const mediaUrl = url => { let m; if ((m = /\/api\/audio\/(\d+)\/file/.exec(url))) return items.find(a => a.id === +m[1]).src; return url.includes('onair/answer') ? sound : 'audio/hold-loop.wav'; };
export function live(r, f, up) { const s = { r: +r || 1, f }; subs.add(s); up(true); setTimeout(() => f(snap(s.r))); return () => subs.delete(s); }
let phone, n = 0;
function route() { // the same rule the live queue uses: next free employee, oldest caller first
  for (const c of calls.filter(c => c.state === 'waiting')) { const free = team[1].filter(u => u.available && !calls.some(x => x.user === u.id)).sort((a, b) => (a.last || 0) - (b.last || 0))[0]; if (!free) break; c.user = free.id; c.state = 'ringing'; free.last = Date.now();
    if (free.id === 1 && phone?.on) phone.incoming(c); else setTimeout(() => { if (c.state === 'ringing') { c.state = 'talking'; c.answered = Date.now(); push(); setTimeout(() => finish(c), 9000 + Math.random() * 8000); } }, 2500); }
  push();
}
function finish(c) { if (!calls.includes(c)) return; calls = calls.filter(x => x !== c); log.push({ id: c.id, caller: c.caller, caller_name: '', started_at: c.started, queued_at: c.queued, answered_at: c.answered, ended_at: Date.now(), disposition: c.answered ? 'answered' : 'abandoned', staff: team[1].find(u => u.id === c.user)?.name }); setTimeout(route, 600); push(); }
export function simulate() { window.track?.('demo_call'); const c = { id: id(), caller: '+1916555' + (1200 + n++), name: '', state: 'message', started: Date.now(), user: null, holds: 0 }; calls.push(c); push(); setTimeout(() => { c.state = 'waiting'; c.queued = Date.now(); route(); }, 1800); }
export class Phone {
  constructor(a, f) { Object.assign(this, { f, link: 'off', call: null }); phone = this; }
  start() { this.on = true; this.link = 'ready'; this.f(this); route(); } async stop() { this.on = false; } poke() {}
  incoming(c) { this.c = c; this.call = { state: 'ringing', caller: c.caller, name: '', held: false, muted: false }; this.f(this); this.t = setTimeout(() => this.decline(), 20000); }
  answer() { clearTimeout(this.t); Object.assign(this.call, { state: 'talking', since: Date.now() }); Object.assign(this.c, { state: 'talking', answered: Date.now() }); this.f(this); push(); }
  decline() { clearTimeout(this.t); if (!this.c) return; const c = this.c; c.state = 'waiting'; c.user = null; this.c = this.call = null; this.f(this); push(); setTimeout(route, 1500); }
  mute() { this.call.muted = !this.call.muted; this.f(this); } hold() { this.call.held = !this.call.held; this.c.state = this.call.held ? 'held' : 'talking'; this.f(this); push(); }
  end() { const c = this.c; this.c = this.call = null; this.f(this); finish(c); }
}

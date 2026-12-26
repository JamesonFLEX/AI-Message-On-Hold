// Fast checks that need no phone server: security rules, hours, billing math, CRM, uploads.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { env, work, ORIGIN, Client, cli, startApp, stop, until } from '../telephony/lab.js';
Object.assign(process.env, env, { DATA_DIR: work + '/unit', PBX_GEN_DIR: work + '/unit/pbx' });
let admin, owner, mgr, emp, t1, t2;
before(async () => {
  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true }); await startApp(); await until(async () => (await fetch(ORIGIN + '/healthz')).status, 10000);
  admin = await Client.invited(cli('admin', 'A', 'a@x.test').match(/http\S+/)[0]);
  t1 = (await admin.ok('POST', '/api/admin/restaurants', { name: 'One', did: '9165550100' })).id; t2 = (await admin.ok('POST', '/api/admin/restaurants', { name: 'Two' })).id; admin.restaurant = t1;
  const add = async (n, role) => Client.invited((await admin.ok('POST', '/api/team', { name: n, email: n + '@x.test', role })).invite); owner = await add('own', 'owner'); mgr = await add('mgr', 'manager'); emp = await add('emp', 'employee');
});
after(stop);
const status = async (c, ...a) => (await c.req(...a)).status;
test('hours rules: normal, past midnight, 24 hours', async () => {
  const { hourRules } = await import('../../server/pbxconfig.js'), z = 'America/Los_Angeles';
  assert.deepEqual(hourRules([{ dow: 1, open: '11:00', close: '22:00' }], z), [`11:00-21:59,mon,*,*,${z}`]);
  assert.deepEqual(hourRules([{ dow: 6, open: '17:00', close: '02:00' }], z), [`17:00-23:59,sat,*,*,${z}`, `00:00-01:59,sun,*,*,${z}`]);
  assert.deepEqual(hourRules([{ dow: 0, open: '17:00', close: '00:00' }], z), [`17:00-23:59,sun,*,*,${z}`]);
  assert.deepEqual(hourRules([{ dow: 2, open: '00:00', close: '00:00' }], z), [`00:00-23:59,tue,*,*,${z}`]);
});
test('hidden browser addresses are made usable for the phone server', async () => { const { fixCandidates } = await import('../../web/net.js'); assert.equal(fixCandidates('c=IN IP4 0.0.0.0\r\na=candidate:1 1 udp 211 ab-c.local 3400 typ host\r\na=candidate:2 1 udp 9 198.51.100.2 5 typ srflx\r\n'), 'c=IN IP4 203.0.113.1\r\na=candidate:1 1 udp 211 203.0.113.1 3400 typ host\r\na=candidate:2 1 udp 9 198.51.100.2 5 typ srflx\r\n'); });
test('signed-out visitors get nothing', async () => { const c = new Client(); for (const u of ['/api/me', '/api/live', '/api/phone', '/api/calls', '/api/admin/restaurants', '/api/audio']) assert.equal(await status(c, 'GET', u), 401, u); });
test('cross-site requests are blocked', async () => { assert.equal(await status(owner, 'PATCH', '/api/settings', { max_wait: 60 }, { origin: 'https://evil.example' }), 403); });
test('role limits', async () => {
  for (const [m, u, b] of [['GET', '/api/settings'], ['GET', '/api/audio'], ['GET', '/api/team'], ['PATCH', '/api/settings', {}]]) assert.equal(await status(emp, m, u, b), 403, u);
  assert.equal(await status(mgr, 'GET', '/api/billing'), 403); assert.equal(await status(mgr, 'POST', '/api/team', { name: 'x', email: 'x@x.test', role: 'owner' }), 403); assert.equal(await status(mgr, 'POST', '/api/team', { name: 'x', email: 'x2@x.test', role: 'admin' }), 400); assert.equal(await status(owner, 'POST', '/api/team', { name: 'x', email: 'x3@x.test', role: 'admin' }), 400);
  const boss = (await mgr.ok('GET', '/api/team')).find(u => u.role === 'owner'); assert.equal(await status(mgr, 'PATCH', '/api/team/' + boss.id, { active: false }), 403); assert.equal(await status(mgr, 'POST', `/api/team/${boss.id}/invite`, {}), 403, 'a manager must not be able to reset an owner');
});
test('price, limits and phone number cannot be changed by a restaurant', async () => { await owner.ok('PATCH', '/api/settings', { price_cents: 1, included_minutes: 999999, did: '+19165559999', max_calls: 500, status: 'active' }); const t = (await owner.ok('GET', '/api/settings')).tenant; assert.deepEqual([t.price_cents, t.included_minutes, t.did, t.max_calls, t.status], [4900, 2000, '+19165550100', 50, 'setup']); });
test('invite links work once; sign-in is rate limited; wrong password is refused', async () => {
  const link = cli('admin', 'A2', 'a2@x.test').match(/http\S+/)[0]; await Client.invited(link); await assert.rejects(Client.invited(link)); const c = new Client(); assert.equal(await status(c, 'POST', '/api/login', { email: 'own@x.test', password: 'nope' }), 401); let s; for (let i = 0; i < 8; i++) s = await status(c, 'POST', '/api/login', { email: 'own@x.test', password: 'nope' }); assert.equal(s, 429);
});
test('session cookie flags and stored secrets', async () => { const c = new Client(), r = await c.req('POST', '/api/login', { email: 'mgr@x.test', password: 'lab-password-123' }); assert.match(r.cookie, /HttpOnly; SameSite=Strict/); const raw = fs.readFileSync(work + '/data/aimoh.db').toString('latin1') + fs.readFileSync(work + '/data/aimoh.db-wal').toString('latin1'); assert.ok(!raw.includes('lab-password-123')); assert.ok(!raw.includes(c.cookie.split('=')[1])); const p = await mgr.ok('GET', '/api/phone'); assert.ok(!raw.includes(p.password)); });
test('names can never reach phone configuration', async () => { await admin.ok('PATCH', '/api/admin/restaurants/' + t1, { status: 'active', name: 'Evil]\nexten => _X.,1,System(id)' }); const all = fs.readdirSync(work + '/data/pbx').map(f => fs.readFileSync(work + '/data/pbx/' + f, 'utf8')).join(''); assert.ok(all.includes('Goto(t' + t1)); assert.ok(!/Evil|System\(/.test(all)); assert.equal(await status(owner, 'PATCH', '/api/settings', { timezone: 'x?closed)\nexten' }), 400); assert.equal(await status(owner, 'PATCH', '/api/settings', { hours: [{ dow: 1, open: '11:00,*', close: '12:00' }] }), 400); });
test('CRM: wrong key refused, new restaurant appears once, repeats update, protected fields ignored', async () => {
  const c = new Client(), b = { external_id: 'crm-77', name: 'Three', contact_name: 'Lee', did: '9165550777', price_cents: 1 }, H = { authorization: 'Bearer ' + env.CRM_KEY }; assert.equal(await status(c, 'POST', '/api/crm/restaurants', b, { authorization: 'Bearer wrong' }), 401); const a = await c.ok('POST', '/api/crm/restaurants', b, H), z = await c.ok('POST', '/api/crm/restaurants', { ...b, name: 'Three Rivers' }, H); assert.deepEqual([a.created, z.created, z.id], [true, false, a.id]);
  const r = (await admin.ok('GET', '/api/admin/restaurants')).filter(x => x.external_id === 'crm-77'); assert.equal(r.length, 1); assert.deepEqual([r[0].name, r[0].contact_name, r[0].did, r[0].price_cents, r[0].status], ['Three Rivers', 'Lee', null, 4900, 'setup']);
});
test('Quickbase: quotes and line breaks in a record still arrive intact', async () => {
  const { crmBody } = await import('../../server/api.js'); assert.deepEqual(crmBody('{\n "external_id": "42",\n "name": "Joe\'s "Best" Pizza",\n "address": "1 Main St\nRoseville, CA",\n "notes": ""\n}'), { external_id: '42', name: 'Joe\'s "Best" Pizza', address: '1 Main St Roseville, CA', notes: '' });
  const r = await fetch(ORIGIN + '/api/crm/restaurants', { method: 'POST', headers: { authorization: 'Bearer ' + env.CRM_KEY, 'content-type': 'application/json' }, body: '{"external_id":"qb-42","name":"Joe "Best" Pizza","address":"9 Oak"}' }); assert.equal(r.status, 200); const t = (await admin.ok('GET', '/api/admin/restaurants')).find(x => x.external_id === 'qb-42'); assert.equal(t.name, 'Joe "Best" Pizza');
});
test('duplicate phone numbers are refused; CSV import reports bad rows', async () => { assert.equal(await status(admin, 'POST', '/api/admin/restaurants', { name: 'Dup', did: '(916) 555-0100' }), 409); const r = await admin.ok('POST', '/api/admin/restaurants/import', { rows: [{ name: 'Four', group_tag: 'G' }, { name: '' }, { name: 'Five', did: '12' }] }); assert.ok(r[0].id && r[1].error && r[2].error); });
test('uploads: fake audio, playlists and missing permission are refused; real audio is accepted', async () => {
  const q = '/api/audio?name=x&kind=special&rights=1'; assert.equal(await status(owner, 'POST', q, Buffer.alloc(5000, 'a')), 400); assert.equal(await status(owner, 'POST', q, Buffer.from('#EXTM3U\n#EXT-X-TARGETDURATION:9\n#EXTINF:9,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n'.padEnd(300, ' '))), 400);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=3', work + '/a.mp3']); const b = fs.readFileSync(work + '/a.mp3'); assert.equal(await status(owner, 'POST', q.replace('&rights=1', ''), b), 400); assert.ok((await owner.ok('POST', q, b)).id); assert.equal(await status(owner, 'POST', q + '&starts_on=2027-02-02&ends_on=2027-01-01', b), 400);
});
test('scheduled specials turn on and off by date', async () => {
  const { liveAudio } = await import('../../server/audio.js'), { run, get } = await import('../../server/db.js'); run("INSERT INTO tenants (id,name,created_at) VALUES (900,'S',0)"); run("INSERT INTO audio_assets (tenant_id,kind,name,file,seconds,source,rights_note,created_at,starts_on,ends_on) VALUES (900,'special','S','f',1,'upload','',0,'2027-01-05','2027-01-07')"); const t = get('SELECT * FROM tenants WHERE id=900'); assert.deepEqual(['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-08'].map(d => liveAudio(t, d).hold.length), [0, 1, 1, 0]);
});
test('billing: overage math and webhook signatures', async () => {
  const B = await import('../../server/billing.js'), { run, get } = await import('../../server/db.js'); run("INSERT INTO tenants (id,name,created_at) VALUES (901,'B',0)"); const at = Date.parse('2027-03-10T00:00:00Z'); run("INSERT INTO calls (tenant_id,uniqueid,started_at,ended_at) VALUES (901,'b1',?,?)", at, at + 2100 * 6e4); const s = B.statement(get('SELECT * FROM tenants WHERE id=901'), '2027-03'); assert.deepEqual([s.minutes, s.over, s.overage_cents, s.total_cents], [2100, 100, 200, 5100]);
  const raw = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { client_reference_id: String(t2), customer: 'c', subscription: 's' } } }), ts = Math.floor(Date.now() / 1000), sig = (r, t = ts) => `t=${t},v1=${crypto.createHmac('sha256', 'whsec_lab').update(`${t}.${r}`).digest('hex')}`, post = (h) => fetch(ORIGIN + '/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': h }, body: raw }).then(r => r.status);
  assert.equal(await post('t=1,v1=00'), 400); assert.equal(await post(sig(raw, ts - 4000)), 400); assert.equal(await post(sig(raw)), 200); assert.equal(await post(sig(raw)), 200); assert.equal((await admin.ok('GET', '/api/admin/restaurants')).find(r => r.id === t2).billing_status, 'active');
});
test('path tricks and unknown routes', async () => { for (const u of ['/../server/config.js', '/%2e%2e/.env', '/..%2f.env', '/api/nope']) assert.equal((await fetch(ORIGIN + u)).status, 404, u); });

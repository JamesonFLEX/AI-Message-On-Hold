// End-to-end phone tests: real Asterisk, real SIP callers, real browsers using WebRTC. No carrier and no real phones.
// Run: AST_PREFIX=/usr npm run test:telephony      (needs asterisk 22, ffmpeg, espeak-ng, playwright chromium)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as L from './lab.js';
import { Caller, FakeAgent, tone, match, wav, live } from './caller.js';
import { serve } from '../fixtures/site.js';
const web = await serve(), agent = await new FakeAgent().start();
const ai = (u, b) => fetch(L.ORIGIN + '/api/ai/' + u, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + L.env.AI_WEBHOOK_KEY }, body: JSON.stringify(b) }).then(r => r.json());
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const results = [], only = process.argv[2]; let t0;
const ok = (c, m) => { if (!c) throw Error(m); };
async function test(name, fn) {
  if (only && !name.includes(only) && !name.startsWith('Setup')) return; t0 = Date.now(); let note = '';
  try { note = await fn() || ''; results.push({ name, pass: true, note }); } catch (e) { results.push({ name, pass: false, note: e.message.split('\n')[0] }); }
  for (const c of [...live]) c.hangup(); for (const b of phones) if (!b.dead) await b.reset(); await L.until(async () => !(await admin?.ok('GET', '/api/admin/system'))?.calls, 12000, 'lines clear').catch(() => {});
  const r = results.at(-1); console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}${r.note ? '  [' + r.note + ']' : ''}  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
const phones = []; let admin, r1, r2;
class Device {
  // Each device is its own browser with its own microphone tone.
  static async open(label, freq, invite) {
    const d = new Device(), f = `${L.work}/mic-${freq}.wav`; Object.assign(d, { label, freq, invite, f });
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=f=${freq}:d=20`, '-af', "volume='if(lt(mod(t,0.5),0.33),0.6,0)':eval=frame", '-ar', '48000', '-ac', '1', f]);
    await d.launch(); await d.p.goto(invite); await d.p.fill('#password', 'lab-password-123'); await d.p.click('button[type=submit]'); await d.ready(); phones.push(d); return d;
  }
  async launch() { this.b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + this.f, '--autoplay-policy=no-user-gesture-required'] }); this.cx = await this.b.newContext({ viewport: { width: 390, height: 844 } }); this.p = await this.cx.newPage(); this.p.on('dialog', x => x.accept()); this.dead = false; }
  async ready() { await this.p.waitForSelector('#avail'); if (!(await this.p.textContent('#avail')).includes('You are available')) await this.p.click('#avail'); await this.p.waitForFunction(() => document.body.innerText.includes('Your phone is connected'), null, { timeout: 25000 }); }
  ringing(ms = 20000) { return this.p.waitForSelector('#answer:not([disabled])', { timeout: ms }); }
  async answer(ms) { await this.ringing(ms); await this.p.click('#answer'); await this.p.waitForSelector('#end', { timeout: 8000 }); }
  has(s) { return this.p.locator(s).count().then(n => n > 0); }
  text() { return this.p.innerText('#callcard'); }
  async reset() { if (await this.has('#end')) await this.p.click('#end').catch(() => {}); else if (await this.has('#decline')) await this.p.click('#decline').catch(() => {}); }
  // Loudest frequency coming out of the employee's speaker.
  hears() { return this.p.evaluate(async () => { const c = window.__c ||= new AudioContext(), s = c.createMediaStreamSource(document.querySelector('#remote').srcObject), a = c.createAnalyser(); a.fftSize = 8192; s.connect(a); const d = new Float32Array(a.frequencyBinCount); let best = [-999, 0]; for (let i = 0; i < 16; i++) { await new Promise(r => setTimeout(r, 90)); a.getFloatFrequencyData(d); d.forEach((v, k) => { if (v > best[0]) best = [v, k]; }); } s.disconnect(); return best[0] < -70 ? 0 : best[1] * c.sampleRate / a.fftSize; }); }
}
const near = (a, b) => Math.abs(a - b) < 25;
const holdFile = t => { const d = `${L.work}/data/moh/t${t}`; return wav(fs.readFileSync(d + '/' + fs.readdirSync(d)[0])); }, prompt = (t, k) => wav(fs.readFileSync(`${L.work}/data/prompts/t${t}/${k}.wav`));
const call = async (o = {}) => { const c = await new Caller(o).dial(); return c; };
const lastCall = async (from, t = r1) => { admin.restaurant = t; return (await admin.ok('GET', '/api/calls')).find(c => c.caller === from); };
const set = (b, t = r1) => { admin.restaurant = t; return admin.ok('PATCH', '/api/settings', b); };
const speech = (text) => { const f = `${L.work}/say.wav`; execFileSync('espeak-ng', ['-w', f, text]); return fs.readFileSync(f); };
let A, B, C, ownerB;
try {
  await test('Setup: Asterisk, app, two restaurants, three employee devices', async () => {
    await L.start(); admin = await L.Client.invited(L.cli('admin', 'Lab Admin', 'admin@lab.test').match(/http\S+/)[0]);
    r1 = (await admin.ok('POST', '/api/admin/restaurants', { name: 'Demo Pizza', website: 'http://127.0.0.1:3199/', did: '9165550100', group_tag: 'Pizza' })).id; r2 = (await admin.ok('POST', '/api/admin/restaurants', { name: 'Taco Lab', website: 'http://127.0.0.1:3199/none', did: '9165550200', group_tag: 'Tacos' })).id;
    for (const r of [r1, r2]) { await admin.ok('PATCH', '/api/admin/restaurants/' + r, { status: 'active' }); await set({ open_mode: 'open', wrapup: 0, max_wait: 60 }, r); }
    const add = async (t, name, role = 'employee') => { admin.restaurant = t; return (await admin.ok('POST', '/api/team', { name, email: name.toLowerCase() + '@lab.test', role })).invite; };
    A = await Device.open('Ana', 1200, await add(r1, 'Ana')); B = await Device.open('Ben', 1500, await add(r1, 'Ben')); C = await Device.open('Cruz', 1800, await add(r2, 'Cruz')); ownerB = await L.Client.invited(await add(r2, 'Olga', 'owner')); return 'Asterisk ' + L.rx('core show version').split(' ')[1];
  });
  await test('Three simultaneous callers, one number: two go to separate devices, third waits on hold audio', async () => {
    const cs = await Promise.all([call({ from: '+19165551001', tone: 500 }), call({ from: '+19165551002', tone: 620 }), call({ from: '+19165551003', tone: 740 })]);
    await L.until(() => cs.every(c => c.answeredAt), 8000, 'all three picked up'); const spread = Math.max(...cs.map(c => c.answeredAt)) - Math.min(...cs.map(c => c.answeredAt));
    await Promise.all([A.ringing(), B.ringing()]); await Promise.all([A.answer(), B.answer()]); await L.sleep(2500);
    const on = f => cs.filter(c => tone(c.tail(1.5), f) > .9), [ca] = on(1200), [cb] = on(1500); ok(ca && cb && ca !== cb && on(1200).length === 1 && on(1500).length === 1, 'each employee should reach exactly one caller');
    ok(near(await A.hears(), ca.tone) && near(await B.hears(), cb.tone), 'employees must hear only their own caller');
    ok(tone(ca.tail(1.5), 1500) < .05 && tone(cb.tail(1.5), 1200) < .05, 'audio crossed between calls');
    const w = cs.find(c => c !== ca && c !== cb); await L.sleep(500); const m = match(w.tail(1.2), holdFile(r1)); ok(m > .95, 'waiting caller should hear hold audio, match ' + m.toFixed(3));
    admin.restaurant = r1; const s = await admin.ok('GET', '/api/live'); ok(s.calls.filter(c => c.state === 'talking').length === 2 && s.calls.filter(c => c.state === 'waiting').length === 1, 'dashboard state');
    ok((await A.p.innerText('#n-waiting')) === '1' && (await B.p.innerText('#n-talking')) === '2', 'both devices show the same live state');
    await A.p.click('#end'); await ca.done; await A.answer(10000); await L.sleep(2000); ok(tone(w.tail(1.2), 1200) > .9, 'third caller should reach the first free employee');
    ok(cb.answeredAt && !cb.ended, 'other call must be unaffected'); return `picked up within ${spread} ms of each other, hold audio match ${(m * 100).toFixed(1)}%`;
  });
  await test('Hold, resume and mute', async () => {
    const c = await call({ tone: 520 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); await d.answer(); const ta = Date.now(); await L.until(() => tone(c.tail(.3), d.freq) > .9, 5000, 'audio after answer'); const lat = Date.now() - ta; await L.sleep(1800); ok(tone(c.tail(1), d.freq) > .9, 'connected');
    await d.p.click('#hold'); await d.p.waitForFunction(() => document.querySelector('#hold')?.textContent === 'Resume'); await L.sleep(2300); const m = match(c.tail(1.2), holdFile(r1)); ok(m > .95, 'held caller hears specials, match ' + m.toFixed(3)); ok(await d.hears() === 0, 'employee should not hear the held caller');
    admin.restaurant = r1; ok((await admin.ok('GET', '/api/live')).calls[0].state === 'held', 'dashboard shows held');
    await d.p.click('#hold'); await d.p.waitForFunction(() => document.querySelector('#hold')?.textContent === 'Hold'); await L.sleep(2000); ok(tone(c.tail(1), d.freq) > .9 && near(await d.hears(), 520), 'resumed both ways');
    await d.p.click('#mute'); await L.sleep(1500); ok(tone(c.tail(1), d.freq) < .05, 'muted'); await d.p.click('#mute'); await L.sleep(1300); ok(tone(c.tail(.8), d.freq) > .9, 'unmuted'); await d.p.click('#end'); await c.done; ok(c.remoteBye, 'employee hangup ends the call'); return `sound within ${lat} ms of answering, hold audio match ${(m * 100).toFixed(1)}%`;
  });
  await test('Answer speed over 12 calls', async () => {
    const lat = []; for (let i = 0; i < 12; i++) { const c = await call({ tone: 520 }); await L.until(() => c.answeredAt); await L.sleep(500); c.dtmf('1'); const d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); const t = Date.now(); await d.p.click('#answer'); await L.until(() => tone(c.tail(.3), d.freq) > .8, 6000, 'sound after answer, call ' + (i + 1)); lat.push(Date.now() - t); await d.p.click('#end'); await c.done; await d.p.waitForFunction(() => !document.querySelector('#end')); await L.sleep(300); }
    lat.sort((a, b) => a - b); ok(lat.at(-1) < 2500, 'slowest ' + lat.join(',')); return `sound in ${lat[6]} ms typical, ${lat.at(-1)} ms slowest`;
  });
  await test('Pass sends the call to the next employee', async () => {
    const c = await call({ from: '+19165551010', tone: 530 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]), o = d === A ? B : A; await d.p.click('#decline'); await o.answer(8000); await L.sleep(1500); ok(tone(c.tail(1), o.freq) > .9, 'other employee connected'); c.hangup(); await c.done; await o.p.waitForFunction(() => !document.querySelector('#end')); const r = await lastCall('+19165551010'); ok(r.missed_offers >= 1 && r.disposition === 'answered', JSON.stringify(r));
  });
  await test('Caller hangs up while waiting: logged as abandoned, phone stops ringing', async () => {
    const c = await call({ from: '+19165551020' }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); c.hangup(); await c.done; await L.until(async () => !await d.has('#answer'), 4000, 'ringing stops'); const r = await L.until(async () => { const x = await lastCall('+19165551020'); return x.ended_at && x; }); ok(r.disposition === 'abandoned', r.disposition);
  });
  await test('Pressing a key skips the opening message', async () => {
    const c = await call({}); await L.until(() => c.answeredAt); await L.sleep(1200); const t = Date.now(); c.dtmf('1'); await Promise.race([A.ringing(5000), B.ringing(5000)]); const ms = Date.now() - t; ok(ms < 2500, 'rang after ' + ms); return `rang ${ms} ms after the key`;
  });
  await test('Paused employee is never rung', async () => {
    await A.p.click('#avail'); await L.sleep(600); try { const c = await call({}); await B.ringing(); ok(!await A.has('#answer'), 'paused device rang'); await B.p.click('#decline'); await L.sleep(1500); ok(!await A.has('#answer'), 'paused device rang after pass'); c.hangup(); } finally { await A.ready(); }
  });
  await test('Nobody answers in time: busy message, then voicemail is recorded and playable', async () => {
    await set({ max_wait: 20, ring_timeout: 10, overflow_action: 'voicemail' }); const c = await call({ from: '+19165551030', tone: 880 }); await L.until(() => c.answeredAt); await L.sleep(8000); const heardOver = async () => match(c.tail(1.2), prompt(r1, 'overflow')) > .9; await L.until(heardOver, 30000, 'overflow message'); await L.sleep(16000); c.hangup(); await c.done;
    const vm = await L.until(async () => (admin.restaurant = r1, await admin.ok('GET', '/api/voicemails')).find(v => v.caller === '+19165551030'), 6000, 'voicemail listed'); const a = wav(await admin.ok('GET', `/api/voicemails/${vm.id}/audio`)); ok(tone(a, 880) > .8, 'recording contains the caller'); ok(a.length > 24000, 'recording too short: ' + a.length / 8000); const r = await lastCall('+19165551030'); ok(r.disposition === 'overflow', r.disposition); await set({ max_wait: 60, ring_timeout: 20 }); return `${(a.length / 8000).toFixed(1)} sec recorded`;
  });
  await test('No employee signed in: caller goes straight to the busy message', async () => {
    await A.p.click('#avail'); await B.p.click('#avail'); await L.sleep(700); try { const c = await call({ from: '+19165551040' }); await L.until(() => match(c.tail(1.2), prompt(r1, 'overflow')) > .9, 20000, 'overflow message'); c.hangup(); await c.done; ok((await lastCall('+19165551040')).disposition === 'no staff', 'disposition'); } finally { await A.ready(); await B.ready(); }
  });
  await test('Closed hours: closed message plays, nobody is rung', async () => {
    await set({ open_mode: 'closed' }); const c = await call({ from: '+19165551050' }); await L.until(() => match(c.tail(1.2), prompt(r1, 'closed')) > .9, 9000, 'closed message'); ok(!await A.has('#answer') && !await B.has('#answer'), 'phone rang while closed'); await c.done; ok((await lastCall('+19165551050')).disposition === 'closed'); await set({ open_mode: 'open' });
  });
  await test('Business hours follow the restaurant clock and time zone', async () => {
    const tz = 'America/New_York', p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])), dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), m = +p.hour * 60 + +p.minute, f = x => { x = (x + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
    const day = m < 5 ? (dow + 6) % 7 : dow; await set({ open_mode: 'auto', timezone: tz, hours: [{ dow: day, open: f(m - 5), close: f(m + 20) }] }); let c = await call({}); await Promise.race([A.ringing(), B.ringing()]); c.hangup(); await c.done; await L.sleep(800);
    await set({ hours: [{ dow: (dow + 3) % 7, open: '01:00', close: '01:30' }] }); c = await call({}); await L.until(() => match(c.tail(1.2), prompt(r1, 'closed')) > .9, 9000, 'closed message'); await set({ open_mode: 'open', timezone: 'America/Los_Angeles' });
  });
  await test('Staff-first mode: staff ring before pickup, AI voice only when everyone is busy', async () => {
    await set({ answer_mode: 'busy_only' }); const c1 = await call({ tone: 510 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]), o = d === A ? B : A; ok(!c1.answeredAt && c1.status >= 180, 'caller should hear normal ringing, status ' + c1.status); await d.answer(); await L.until(() => c1.answeredAt, 3000); await L.sleep(1500); ok(tone(c1.tail(1), d.freq) > .9, 'connected without a message');
    const c2 = await call({ tone: 610 }); await o.answer(8000); const c3 = await call({ tone: 710 }); await L.until(() => c3.answeredAt, 5000, 'busy caller is picked up by the message'); await L.until(() => match(c3.tail(1.2), prompt(r1, 'answer')) > .9, 9000, 'specials message'); await set({ answer_mode: 'message_first' });
  });
  let special;
  await test('Hub: one upload goes live on two restaurants, at answer and on hold', async () => {
    const buf = speech('Tonight only. Two large pizzas for nineteen ninety nine. Ask our team about it.'); const r = await admin.ok('POST', `/api/admin/hub?name=Two+Larges&kind=special&play_on=both&rights=1&to=${r1},${r2}`, buf); ok(r.sent === 2 && !r.failed.length, JSON.stringify(r)); special = r.batch;
    for (const [t, n] of [[r1, '+19165550100'], [r2, '+19165550200']]) { admin.restaurant = t; const it = (await admin.ok('GET', '/api/audio')).items.find(i => i.batch === special); ok(it.state === 'live'); const c = await call({ number: n }); await L.until(() => c.answeredAt); const ref = prompt(t, 'answer'), mid = ref.length / 8000 - 2; await L.sleep((mid + .9) * 1000); const m = match(c.tail(1.2), ref); ok(m > .9, `restaurant ${t} heard ${m.toFixed(3)}`); c.hangup(); await c.done; }
    const h = holdFile(r1); ok(h.length / 8000 < 25, 'hold loop rebuilt around the special'); return `hold loop ${(h.length / 8000).toFixed(1)} sec`;
  });
  await test('Ending the special in the hub removes it everywhere', async () => { const before = holdFile(r2).length; await admin.ok('PATCH', '/api/admin/hub/' + special, { live: false }); ok(holdFile(r2).length !== before, 'r2 loop unchanged'); admin.restaurant = r1; ok((await admin.ok('GET', '/api/audio')).items.find(i => i.batch === special).state === 'off'); });
  await test('Changing audio while a caller is on hold does not drop or silence the caller', async () => {
    await A.p.click('#avail'); await B.p.click('#avail'); await set({ no_staff: 'wait' }); try { const c = await call({}); await L.until(() => match(c.tail(1.2), holdFile(r1)) > .9, 20000, 'on hold'); const old = holdFile(r1); await admin.ok('PATCH', '/api/admin/hub/' + special, { live: true }); await L.sleep(2500); ok(!c.ended, 'call dropped'); const m = Math.max(match(c.tail(1.2), old), match(c.tail(1.2), holdFile(r1))); ok(m > .9, 'caller hears ' + m.toFixed(2)); } finally { await set({ no_staff: 'overflow' }); await A.ready(); await B.ready(); }
  });
  await test('Restaurants are isolated: calls, live state, API and SIP logins', async () => {
    const c = await call({ number: '+19165550200', from: '+19165552001', tone: 560 }); await C.ringing(); ok(!await A.has('#answer') && !await B.has('#answer'), 'other restaurant rang'); ok(!(await A.p.innerText('body')).includes('555-2001'), 'caller visible to other restaurant'); await C.answer(); await L.sleep(1500); ok(tone(c.tail(1), 1800) > .9); c.hangup(); await c.done;
    ownerB.restaurant = r1; ok((await ownerB.ok('GET', '/api/live')).team.every(u => ['Cruz', 'Olga'].includes(u.name)), 'header must not switch restaurant'); admin.restaurant = r1; const a1 = (await admin.ok('GET', '/api/audio')).items[0].id, v1 = (await admin.ok('GET', '/api/voicemails'))[0]?.id, u1 = (await admin.ok('GET', '/api/team'))[0].id;
    for (const [m, u, b] of [['GET', `/api/audio/${a1}/file`], ['PATCH', `/api/audio/${a1}`, { live: false }], ['DELETE', `/api/audio/${a1}`], v1 && ['GET', `/api/voicemails/${v1}/audio`], ['PATCH', `/api/team/${u1}`, { active: false }], ['POST', `/api/team/${u1}/invite`, {}]].filter(Boolean)) { const r = await ownerB.req(m, u, b); ok(r.status === 404, `${m} ${u} gave ${r.status}`); }
    for (const u of ['/api/admin/restaurants', '/api/admin/hub', '/api/admin/system']) ok((await ownerB.req('GET', u)).status === 403, u);
  });
  await test('Unknown numbers and outbound calls are refused', async () => {
    const c = await call({ number: '+19165559999' }); await c.done; ok(c.status === 404 && !c.answeredAt, 'status ' + c.status); const x = await call({ ip: '127.0.0.3' }); await L.sleep(1500); ok(!x.answeredAt && (x.status === 401 || x.status === 0 || x.status === 403), 'non-carrier address got ' + x.status); x.finish();
    const r = await A.p.evaluate(async () => { const S = await import('/vendor/sip.js'), c = await (await fetch('/api/phone')).json(); const ua = new S.UserAgent({ uri: S.UserAgent.makeURI(`sip:${c.user}@${c.domain}`), authorizationUsername: c.user, authorizationPassword: c.password, logLevel: 'error', transportOptions: { server: location.origin.replace('http', 'ws') + '/sip?device=' + sessionStorage.device } }); await ua.start(); const i = new S.Inviter(ua, S.UserAgent.makeURI(`sip:+19005550123@${c.domain}`), { sessionDescriptionHandlerOptions: { constraints: { audio: true, video: false } } }); return new Promise(async res => { await i.invite({ requestDelegate: { onReject: r => res(r.message.statusCode), onAccept: () => res('CONNECTED') } }); setTimeout(() => res('timeout'), 6000); }).finally(() => ua.stop()); }); ok(r !== 'CONNECTED' && r !== 'timeout', 'outbound result ' + r); return `outbound refused with ${r}`;
  });
  await test('Line limit: extra caller gets a busy signal instead of being billed', async () => { await admin.ok('PATCH', '/api/admin/restaurants/' + r2, { max_calls: 2 }); const n = '+19165550200', a = await call({ number: n }), b = await call({ number: n }); await L.until(() => a.answeredAt && b.answeredAt); const c = await call({ number: n }); await c.done; ok(c.status === 486, 'status ' + c.status); await admin.ok('PATCH', '/api/admin/restaurants/' + r2, { max_calls: 50 }); });
  await test('Employee signaling drops mid-call: audio continues, phone reconnects, hang up still works', async () => {
    const c = await call({ tone: 540 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); await d.answer(); await L.sleep(1200); await L.stopApp(); await L.sleep(2500); ok(!c.ended && tone(c.tail(1), d.freq) > .9, 'audio must survive an app restart'); await L.startApp(); await L.healthy(); await d.p.waitForFunction(() => document.body.innerText.includes('Your phone is connected'), null, { timeout: 25000 }); ok(tone(c.tail(1), d.freq) > .9, 'audio after reconnect'); admin.restaurant = r1; const s = await L.until(async () => { const x = await admin.ok('GET', '/api/live'); return x.calls[0]?.state === 'talking' && x; }, 6000, 'call restored on dashboard'); await d.p.click('#end'); await c.done; return 'survived a full web app restart';
  });
  await test('Employee phone dies mid-call: caller returns to the front and reaches someone else', async () => {
    const c = await call({ from: '+19165551060', tone: 550 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]), o = d === A ? B : A; await d.answer(); await L.sleep(1200); d.dead = true; const t = Date.now(); execFileSync('pkill', ['-9', '-f', d.f]); await o.answer(30000); const s = ((Date.now() - t) / 1000).toFixed(1); await L.until(() => c.ended || tone(c.tail(1), o.freq) > .9, 6000).catch(() => {}); ok(!c.ended && tone(c.tail(1), o.freq) > .9, 'caller should be talking to the other employee, ended=' + c.ended + ' tone=' + tone(c.tail(1), o.freq).toFixed(2) + ' hold=' + match(c.tail(1.2), holdFile(r1)).toFixed(2) + ' card=' + (await o.text()).replace(/\n/g, '/')); await o.p.click('#end'); await c.done; ok((await lastCall('+19165551060')).requeues === 1);
    await d.launch(); await d.p.goto(L.ORIGIN); await d.p.fill('#email', d.label.toLowerCase() + '@lab.test'); await d.p.fill('#password', 'lab-password-123'); await d.p.click('button[type=submit]'); await d.ready(); return `reached a coworker after ${s} sec`;
  });
  await test('Second device takes over the same employee', async () => {
    const cx = await B.b.newContext(); await cx.addCookies(await B.cx.cookies()); const p = await cx.newPage(); await p.goto(L.ORIGIN); await p.waitForFunction(() => document.body.innerText.includes('Your phone is connected'), null, { timeout: 15000 }); await B.p.waitForFunction(() => document.body.innerText.includes('active on another device'), null, { timeout: 8000 }); await A.p.click('#avail'); const c = await call({}); await p.waitForSelector('#answer', { timeout: 20000 }); ok(!await B.has('#answer'), 'old device rang'); c.hangup(); await cx.close(); await B.p.click('text=Use this device instead'); await B.ready(); await A.ready();
  });
  await test('Turning off an employee cuts access and their phone at once', async () => {
    admin.restaurant = r1; const inv = (await admin.ok('POST', '/api/team', { name: 'Temp', email: 'temp@lab.test', role: 'employee' })), D = await Device.open('Temp', 2000, inv.invite); await admin.ok('PATCH', '/api/team/' + inv.id, { active: false }); await D.p.waitForSelector('#email', { timeout: 8000 }); D.dead = true; await D.b.close(); phones.splice(phones.indexOf(D), 1); ok(!L.rx('queue show t' + r1).includes('u' + inv.id + ' '), 'still in queue');
  });
  await test('Phone server crash: app reports it, devices reconnect, next call works', async () => {
    await L.stopAsterisk(); await L.until(async () => (await fetch(L.ORIGIN + '/healthz')).status === 503, 5000, 'health reports failure'); await L.sleep(1000); await L.startAsterisk(); const t = Date.now(); await L.healthy(); for (const d of [A, B]) await d.p.waitForFunction(() => document.body.innerText.includes('Your phone is connected'), null, { timeout: 40000 }); const s = ((Date.now() - t) / 1000).toFixed(1); await L.sleep(1500); const c = await call({ tone: 570 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); await d.answer(); await L.sleep(1500); ok(tone(c.tail(1), d.freq) > .9); return `phones back ${s} sec after restart`;
  });
  const susanOn = async () => { admin.restaurant = r1; if (!(await admin.ok('GET', '/api/brain')).knowledge.includes('Pepperoni')) { await admin.ok('POST', '/api/brain/read').catch(() => {}); await admin.ok('POST', '/api/brain/approve', { ids: (await admin.ok('GET', '/api/brain')).facts.filter(f => f.kind !== 'hours').map(f => f.id) }); } await set({ ai_enabled: true, ai_first: true, open_mode: 'open' }); }, picked = async (n, ms = 5000) => L.until(() => agent.calls[n], ms, 'Susan picks up');
  await test('Susan answers first, knows the right restaurant, takes a full order to pay at pickup', async () => {
    await susanOn(); const n = agent.calls.length, c = await call({ from: '+19165553001', tone: 640 }), t = Date.now(), s = await picked(n); await L.until(() => c.answeredAt, 4000, 'caller connected'); const ms = Date.now() - t; await L.sleep(1500); ok(tone(c.tail(1), 2300) > .9 && tone(s.tail(1), 640) > .9, 'two-way audio with Susan'); ok(!await A.has('#answer') && !await B.has('#answer'), 'staff should not ring');
    const st = (await ai('start', { call_sid: s.callId })).dynamic_variables; ok(st.restaurant === 'Demo Pizza' && /Pepperoni Pizza/.test(st.knowledge) && /virtual assistant/.test(st.greeting), JSON.stringify(st).slice(0, 200));
    let o = await ai('order', { call_id: s.callId, items: [{ name: 'large pepperoni pizza', quantity: 2 }, { name: 'pizza' }] }); ok(!o.ok && o.problems.length === 1, 'unclear item must be questioned'); o = await ai('order', { call_id: s.callId, items: [{ name: 'large pepperoni pizza', quantity: 2, notes: 'half mushrooms' }, { name: 'garlic knots', quantity: 1 }] }); ok(o.ok && o.subtotal_before_tax === '$50.97', JSON.stringify(o)); ok(!(await admin.ok('GET', '/api/live')).orders.length, 'nothing reaches the store before the caller confirms');
    const done = { call_id: s.callId, confirmed: true, customer_name: 'Dana', payment: 'pickup', items: [{ name: 'large pepperoni pizza', quantity: 2, notes: 'half mushrooms' }, { name: 'garlic knots', quantity: 1 }] }; o = await ai('order', done); ok(o.ok && o.order_number, JSON.stringify(o)); const again = await ai('order', done); ok(again.already_placed && again.order_number === o.order_number, 'repeat must not duplicate');
    for (const d of [A, B]) await d.p.waitForSelector('.order.placed', { timeout: 5000 }); const txt = await A.p.innerText('.order.placed'); ok(/Dana/.test(txt) && /2 x Large Pepperoni Pizza/.test(txt) && /half mushrooms/.test(txt) && /50\.97/.test(txt) && /Pay at pickup/i.test(txt), txt); agent.bye(s); await c.done; ok(c.remoteBye);
    await A.p.click('.order.placed .step'); await B.p.waitForSelector('.order.accepted', { timeout: 5000 }); ok((await lastCall('+19165553001')).disposition === 'ai', 'call log'); return `Susan connected in ${ms} ms, order on both screens`;
  });
  await test('Susan hands the caller to a team member to pay, with the order on their screen', async () => {
    await susanOn(); const n = agent.calls.length, c = await call({ from: '+19165553002', tone: 660 }), s = await picked(n); await L.sleep(800); const o = await ai('order', { call_id: s.callId, confirmed: true, customer_name: 'Lee', payment: 'transfer', items: [{ name: 'margherita' }] }); ok(o.ok && /transfer/.test(o.message)); agent.refer(s, 'staff');
    const d = await Promise.race([A.ringing(9000).then(() => A), B.ringing(9000).then(() => B)]); await d.p.waitForSelector('#callorder', { timeout: 4000 }); ok(/Margherita/.test(await d.p.innerText('#callorder')) && /14\.50/.test(await d.p.innerText('#callorder')), 'order on call screen'); await d.answer(); await L.until(() => tone(c.tail(.5), d.freq) > .9, 5000, 'staff audio'); ok(near(await d.hears(), 660), 'employee hears the caller'); ok(tone(c.tail(.5), 2300) < .1, 'Susan is gone'); await d.p.click('#end'); await c.done; ok((await lastCall('+19165553002')).disposition === 'answered');
  });
  await test('Susan busy, silent, or lost mid-call: the caller always lands with the specials and the team', async () => {
    await susanOn(); for (const mode of ['busy', 'silent']) { agent.mode = mode; const c = await call({ from: '+19165553003' }); await L.until(() => c.answeredAt, 16000, mode + ' fallback'); await L.until(() => match(c.tail(1.2), prompt(r1, 'answer')) > .9, 9000, mode + ' specials message'); c.hangup(); await c.done; await L.sleep(500); } agent.mode = 'answer';
    const n = agent.calls.length, c = await call({ from: '+19165553004' }), s = await picked(n); await L.sleep(500); agent.vanish(s); const t = Date.now(); await L.until(() => match(c.tail(1.2), prompt(r1, 'answer')) > .9, 26000, 'message after Susan vanished'); ok(!c.ended); return `recovered ${((Date.now() - t) / 1000).toFixed(0)} sec after Susan vanished`;
  });
  await test('More callers than AI lines: extras go straight to the specials and the team', async () => { await susanOn(); const n = agent.calls.length, a = await call({ from: '+19165553005' }), b = await call({ from: '+19165553006' }); await picked(n + 1); const c = await call({ from: '+19165553007' }); await L.until(() => c.answeredAt, 3000, 'third caller answered at once'); await L.until(() => match(c.tail(1.2), prompt(r1, 'answer')) > .9, 9000, 'specials message'); ok(!a.ended && !b.ended && agent.calls.length === n + 2, 'AI line count'); });
  await test('Caller hangs up mid-order: nothing is sent to the store', async () => { await susanOn(); const n = agent.calls.length, c = await call({ from: '+19165553008' }), s = await picked(n); await L.sleep(500); await ai('order', { call_id: s.callId, items: [{ name: 'margherita' }] }); const before = (await admin.ok('GET', '/api/live')).orders.length; c.hangup(); await c.done; await L.sleep(500); ok((await admin.ok('GET', '/api/live')).orders.length === before); ok((await fetch(L.ORIGIN + '/api/ai/order', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + L.env.AI_WEBHOOK_KEY }, body: JSON.stringify({ call_id: s.callId, confirmed: true, customer_name: 'X', payment: 'pickup', items: [{ name: 'margherita' }] }) })).status === 404, 'late order after hangup must be refused'); });
  await test('AI minute cap turns Susan off instead of running up a bill', async () => { await admin.ok('PATCH', '/api/admin/restaurants/' + r1, { ai_minutes_cap: 0 }); const n = agent.calls.length, c = await call({}); await L.until(() => c.answeredAt, 4000); await L.sleep(1500); ok(agent.calls.length === n, 'Susan was used past the cap'); c.hangup(); await c.done; await admin.ok('PATCH', '/api/admin/restaurants/' + r1, { ai_minutes_cap: 750 }); await set({ ai_first: false, ai_enabled: false }); });
  await test('Usage and billing math match the call log', async () => { admin.restaurant = r1; const b = await admin.ok('GET', '/api/billing'); ok(b.current.base_cents === 4900 && b.current.minutes > 0 && b.current.over === 0 && b.current.total_cents === 4900, JSON.stringify(b.current)); return `${b.current.calls} calls, ${b.current.minutes} min`; });
  if (process.env.LOAD) await test(`Load: ${process.env.LOAD} callers on hold at once while a real conversation continues`, async () => {
    const N = +process.env.LOAD; await admin.ok('PATCH', '/api/admin/restaurants/' + r2, { max_calls: 500 }); await C.p.click('#avail'); await set({ no_staff: 'wait', max_wait: 600 }, r2); const real = await call({ tone: 590 }), d = await Promise.race([A.ringing().then(() => A), B.ringing().then(() => B)]); await d.answer();
    const cs = []; for (let i = 0; i < N; i++) { cs.push(await call({ number: '+19165550200', from: '+1916556' + String(1000 + i), tone: 0 })); cs.at(-1).mute = true; await L.sleep(40); } await L.until(() => cs.every(c => c.answeredAt), 15000, 'all picked up'); await L.sleep(15000); const pid = execFileSync('pgrep', ['-f', 'etc/asterisk.conf -f']).toString().split('\n')[0], cpu = () => { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' '); return +f[13] + +f[14]; }, a = cpu(); await L.sleep(8000); const pct = (cpu() - a) / 8, mem = /VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1] / 1024;
    ok(tone(real.tail(1), d.freq) > .9, 'conversation degraded'); const h = holdFile(r2), shots = cs.map(c => c.tail(1.2)), ended = cs.filter(c => c.ended).length; for (const c of cs) c.hangup(); await L.sleep(500);
    const good = shots.filter(x => match(x, h) > .85).length; ok(!ended && good >= N * .98, `only ${good} of ${N} hear clean hold audio, ${ended} dropped`); await set({ no_staff: 'overflow' }, r2); return `${good}/${N} clean, Asterisk used ${pct.toFixed(0)}% of one CPU core and ${mem.toFixed(0)} MB`;
  });
} finally {
  for (const d of phones) await d.b?.close().catch(() => {}); L.stop(); agent.stop(); web.close(); const f = results.filter(r => !r.pass).length;
  fs.writeFileSync(L.root + '/tests/telephony/last-run.json', JSON.stringify({ at: new Date().toISOString(), passed: results.length - f, failed: f, results }, null, 2)); console.log(`\n${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
}

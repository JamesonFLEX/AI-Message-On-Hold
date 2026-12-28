import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';
import { all, get } from './db.js';
import { dialable } from './numbers.js';
import { sipUser, sipDigest, SIP_REALM } from './auth.js';
// Turns database records into Asterisk configuration. Only numeric IDs, digits and fixed keywords are ever
// written, so restaurant or employee names can never inject configuration.
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const aiMinutes = id => get('SELECT COALESCE(SUM(COALESCE(ai_ended,ai_started)-ai_started),0)/60000 m FROM calls WHERE tenant_id=? AND ai_started>=?', id, Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).m;
export function hourRules(rows, tz) {
  const out = [];
  for (const { dow, open, close } of rows) {
    const o = mins(open), c = mins(close), rule = (a, b, d) => out.push(`${hhmm(a)}-${hhmm(b)},${DOW[d]},*,*,${tz}`);
    if (o === c) rule(0, 1439, dow);                       // same time means open 24 hours
    else if (c > o) rule(o, c - 1, dow);
    else { rule(o, 1439, dow); if (c > 0) rule(0, c - 1, (dow + 1) % 7); } // past midnight
  }
  return out;
}
export function render() {
  const f = { 'agents.conf': [], 'queues.conf': [], 'moh.conf': [], 'dids.conf': [], 'tenants.conf': [], 'features.conf': [] };
  const soon = Date.now() + 300 * 864e5;
  for (const t of all("SELECT * FROM tenants WHERE status='active' ORDER BY id")) {
    const id = `t${t.id}`, users = all('SELECT * FROM users WHERE tenant_id=? AND active=1 AND pass_hash IS NOT NULL ORDER BY id', t.id);
    const phone = t.staff_mode !== 'app' && dialable(t.staff_phone) && t.did ? t.staff_phone : '', app = t.staff_mode !== 'phone' || !phone;
    f['moh.conf'].push(`[${id}]`, 'mode=files', `directory=${path.join(cfg.mohDir, id)}`, 'sort=alpha', '');
    f['queues.conf'].push(`[${id}]`, `strategy=${t.strategy}`, `musicclass=${id}`, 'ringinuse=no', 'autofill=yes', `timeout=${t.ring_timeout + (phone ? 25 : 0)}`, 'retry=1',
      `wrapuptime=${t.wrapup}`, 'maxlen=0', 'announce-position=no', 'announce-holdtime=no', 'setqueuevar=yes',
      `joinempty=${t.no_staff === 'wait' ? 'yes' : 'paused,invalid,unavailable,unknown'}`, 'leavewhenempty=no');
    for (const u of users) {
      const s = sipUser(u);
      if (app) f['queues.conf'].push(`member => PJSIP/${s},0,u${u.id},PJSIP/${s}`);
      f['agents.conf'].push(`[${s}](agent-endpoint)`, `auth=${s}`, `aors=${s}`, `moh_suggest=${id}`,
        `[${s}](agent-auth)`, `username=${s}`, `realm=${SIP_REALM}`, `md5_cred=${sipDigest(u)}`, `[${s}](agent-aor)`, '');
    }
    // The regular phone takes one call at a time. Everyone else hears the specials until it is free.
    if (phone) f['queues.conf'].push(`member => Local/1@${id}-phone/n,0,phone${t.id}`);
    f['queues.conf'].push('');
    if (t.did) { const d = t.did.replace(/\D/g, ''); for (const n of new Set([`+${d}`, d, d.length === 11 && d[0] === '1' ? d.slice(1) : d])) f['dids.conf'].push(`exten => ${n},1,Goto(${id},s,1)`); }
    const action = a => a === 'ai' && !(t.ai_enabled && cfg.aiSipUri && aiMinutes(t.id) < t.ai_minutes_cap) ? 'message' : a;
    const p = k => path.join(cfg.promptDir, id, k), L = (...x) => f['tenants.conf'].push(...x), n = ' same => n';
    L(`[${id}]`,
      `exten => s,1,Set(__TENANT=${t.id})`,
      // Our own calls to the store carry this restaurant's number. If one comes back in, the store phone is forwarding to us.
      ...(t.did ? [`${n},GotoIf($["\${FILTER(0-9,\${CALLERID(num)}):-10}" = "${t.did.replace(/\D/g, '').slice(-10)}"]?loop)`] : []), `${n},Set(__CALLUID=\${UNIQUEID})`, `${n},Set(__CALLERCHAN=\${CHANNEL})`,
      `${n},Set(GROUP(tenant)=${t.id})`, `${n},Set(GROUP(all)=all)`,
      `${n},UserEvent(AimohCall,Tenant: ${t.id},Stage: inbound)`,
      `${n},GotoIf($[\${GROUP_COUNT(${t.id}@tenant)} > ${t.max_calls} | \${GROUP_COUNT(all@all)} > \${MAXCALLS}]?full)`,
      `${n},Set(CHANNEL(musicclass)=${id})`);
    const ai = !!(t.ai_enabled && cfg.aiSipUri && aiMinutes(t.id) < t.ai_minutes_cap);
    if (t.open_mode === 'closed') L(`${n},Goto(closed)`);
    if (t.open_mode === 'auto') {
      for (const c of all('SELECT day FROM closures WHERE tenant_id=?', t.id)) {
        const [y, m, d] = c.day.split('-').map(Number), ts = Date.UTC(y, m - 1, d);
        if (ts > Date.now() - 2 * 864e5 && ts < soon) L(`${n},GotoIfTime(*,*,${d},${MON[m - 1]},${t.timezone}?holiday)`);
      }
      const rules = hourRules(all('SELECT * FROM hours WHERE tenant_id=?', t.id), t.timezone);
      if (rules.length || t.hours_ok) { for (const r of rules) L(`${n},GotoIfTime(${r}?open)`); L(`${n},Goto(closed)`); }
    }
    L(`${n}(open),NoOp(open)`);
    // Susan first. If she is busy, unreachable or drops out, the caller simply continues to the specials and the team.
    if (ai && t.ai_first) L(`${n},Set(AINEXT=${id},s,noai)`, `${n},Goto(act-ai,s,1)`, `${n}(noai),NoOp()`);
    if (t.answer_mode === 'busy_only') {
      // Staff ring first while the caller hears normal ringing. The message is only used when nobody is free.
      L(`${n},GotoIf($[\${QUEUE_MEMBER(${id},ready)} = 0]?message)`, `${n},Set(FIRST=1)`, `${n},Queue(${id},rc,,,${t.ring_timeout},,agent-start)`, `${n},GotoIf($["\${QUEUESTATUS}" = "CONTINUE"]?after)`, `${n},Set(QUEUE_PRIO=5)`);
    }
    L(`${n}(message),Answer()`, `${n},Wait(0.4)`, `${n},UserEvent(AimohCall,Tenant: ${t.id},Stage: message)`,
      `${n},Background(${p('answer')})`,
      `${n}(queue),Queue(${id},c,,,${t.max_wait},,agent-start)`,
      `${n}(after),Wait(0.3)`,
      `${n},GotoIf($["\${QUEUESTATUS}" != "CONTINUE"]?overflow)`,
      // The employee's device vanished mid-call (RTP timeout or dead transport): put the caller back at the front.
      `${n},GotoIf($["\${SHARED(AGENTLOST)}" != "1"]?done)`, `${n},Set(SHARED(AGENTLOST)=0)`, `${n},Set(QUEUE_PRIO=10)`, `${n},UserEvent(AimohCall,Tenant: ${t.id},Stage: requeue)`, `${n},Goto(queue)`,
      `${n}(done),Hangup()`,
      `${n}(overflow),UserEvent(AimohCall,Tenant: ${t.id},Stage: overflow,Reason: \${QUEUESTATUS})`, `${n},Answer()`, `${n},Playback(${p('overflow')})`, `${n},Goto(act-${action(t.overflow_action)},s,1)`,
      `${n}(closed),UserEvent(AimohCall,Tenant: ${t.id},Stage: closed)`, `${n},Answer()`, `${n},Wait(0.4)`, `${n},Playback(${p('closed')})`, `${n},Goto(act-${action(t.closed_action)},s,1)`,
      `${n}(holiday),UserEvent(AimohCall,Tenant: ${t.id},Stage: closed)`, `${n},Answer()`, `${n},Wait(0.4)`, `${n},Playback(${p('holiday')})`, `${n},Goto(act-${action(t.closed_action)},s,1)`,
      `${n}(full),UserEvent(AimohCall,Tenant: ${t.id},Stage: full)`, `${n},Busy(3)`,
      `${n}(loop),UserEvent(AimohLoop,Tenant: ${t.id})`, `${n},Hangup(17)`,
      `${n}(fromai),Set(QUEUE_PRIO=5)`, `${n},Set(CHANNEL(musicclass)=${id})`, `${n},UserEvent(AimohCall,Tenant: ${t.id},Stage: requeue)`, `${n},Goto(queue)`,
      'exten => _[0-9*#],1,Goto(s,queue)',
      '');
  }
  for (const t of all("SELECT * FROM tenants WHERE status='active' AND staff_mode!='app' AND did IS NOT NULL ORDER BY id")) if (dialable(t.staff_phone)) f['tenants.conf'].push(`[t${t.id}-phone]`, `exten => 1,1,Set(CALLERID(num)=${t.did})`, ' same => n,Set(CALLERID(name)=)', ` same => n,Dial(PJSIP/${t.staff_phone}@carrier,${t.ring_timeout},gU(phone-accept^s^1))`, ' same => n,Hangup(17)', ''), f['features.conf'].push(`hold-t${t.id} => **,self,ControlPlayback,"${path.join(cfg.promptDir, 'customer-held')},1,#,*,1",t${t.id}`);
  const out = {};
  for (const [k, v] of Object.entries(f)) out[k] = '; Generated by AI Message On Hold. Do not edit.\n' + v.join('\n') + '\n';
  return out;
}
const RELOAD = { 'agents.conf': 'res_pjsip.so', 'queues.conf': 'app_queue.so', 'moh.conf': 'res_musiconhold.so', 'dids.conf': 'pbx_config.so', 'tenants.conf': 'pbx_config.so', 'features.conf': 'features' };
// A new file time makes the phone server read the queues again even when the text is the same.
export const touchQueues = () => { try { const n = new Date(); fs.utimesSync(path.join(cfg.genDir, 'queues.conf'), n, n); } catch {} };
export function writeConfig() {
  const mods = new Set();
  for (const [name, text] of Object.entries(render())) {
    const file = path.join(cfg.genDir, name); let old = null; try { old = fs.readFileSync(file, 'utf8'); } catch {}
    if (old === text) continue;
    fs.writeFileSync(file + '.tmp', text, { mode: 0o640 }); fs.renameSync(file + '.tmp', file); mods.add(RELOAD[name]);
  }
  return [...mods];
}

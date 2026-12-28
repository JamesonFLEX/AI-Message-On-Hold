// Starts a private Asterisk plus the app in a scratch folder. Nothing here touches a real carrier.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
export const root = path.resolve(import.meta.dirname, '../..');
const pre = process.env.AST_PREFIX || '';
export const work = path.join(import.meta.dirname, '.work');
export const ORIGIN = 'http://localhost:3100';
export const env = {
  ...process.env, NODE_NO_WARNINGS: '1', DATA_DIR: work + '/data', PORT: '3100', PUBLIC_ORIGIN: ORIGIN, SIP_HOST: 'localhost', APP_SECRET: 'lab-secret-lab-secret-lab-secret-0123', CRM_KEY: 'lab-crm-key-0123456789',
  AMI_SECRET: 'lab-ami-secret-0123456789abcdef', AMI_PORT: '5138', AST_WS_PORT: '8188', MAX_CALLS: process.env.LAB_MAX_CALLS || '100', STRIPE_WEBHOOK_SECRET: 'whsec_lab', SITE_TEST: '1', AI_WEBHOOK_KEY: 'lab-ai-key-0123456789abcdef', AI_SIP_URI: 'sip:+19165550999@127.0.0.4:5970', AI_MAX_CALLS: '2', CARRIER_USER: 'labuser', CARRIER_PASS: 'lab;pass-9',  ORDER_CALL_WAITS: '1,3,3',
  PBX_GEN_DIR: work + '/data/pbx', MOH_DIR: work + '/data/moh', PROMPT_DIR: work + '/data/prompts', VOICEMAIL_DIR: work + '/data/voicemail',
  CARRIER_PROTO: 'udp', CARRIER_PORT: '5160', CARRIER_MATCH: '127.0.0.2', CARRIER_CONTACT: 'sip:127.0.0.2:5999', RTP_START: '20000', RTP_END: '22999',
  AST_MODDIR: pre ? pre + '/lib/asterisk/modules' : '/usr/lib/asterisk/modules', AST_VARLIB: work + '/varlib', AST_DATADIR: pre ? pre + '/var/lib/asterisk' : '/usr/share/asterisk', AST_SPOOL: work + '/spool', AST_RUN: work + '/run', AST_LOG: work + '/log',
};
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const procs = []; let ast, app;
export async function until(f, ms = 15000, what = '') { const end = Date.now() + ms; let last; for (;;) { try { last = await f(); if (last) return last; } catch (e) { last = e; } if (Date.now() > end) throw Error('Timed out: ' + (what || f) + ' last=' + JSON.stringify(last?.message ?? last)); await sleep(80); } }
export function cli(...a) { return execFileSync(process.execPath, [root + '/server/cli.js', ...a], { env, encoding: 'utf8' }); }
export const rx = cmd => execFileSync(pre + (pre ? '/sbin/asterisk' : '/usr/sbin/asterisk'), ['-C', work + '/etc/asterisk.conf', '-rx', cmd], { encoding: 'utf8' });
export async function startAsterisk() {
  ast = spawn(pre + (pre ? '/sbin/asterisk' : '/usr/sbin/asterisk'), ['-C', work + '/etc/asterisk.conf', '-f'], { stdio: ['ignore', fs.openSync(work + '/asterisk.log', 'a'), fs.openSync(work + '/asterisk.log', 'a')] }); procs.push(ast);
}
export async function stopAsterisk() { const p = ast; if (p.exitCode === null) { const g = new Promise(r => p.on('exit', r)); p.kill('SIGKILL'); await g; } }
export async function startApp() {
  app = spawn(process.execPath, [root + '/server/index.js'], { env, stdio: ['ignore', fs.openSync(work + '/app.log', 'a'), fs.openSync(work + '/app.log', 'a')] }); procs.push(app);
}
export async function stopApp() { const p = app; const g = new Promise(r => p.on('exit', r)); p.kill('SIGTERM'); await g; }
export const healthy = () => until(async () => (await fetch(ORIGIN + '/healthz')).status === 200, 20000, 'health');
export async function start() {
  fs.rmSync(work, { recursive: true, force: true }); for (const d of ['etc', 'varlib', 'spool', 'run', 'log', 'data/pbx', 'data/voicemail', 'calls']) fs.mkdirSync(work + '/' + d, { recursive: true });
  execFileSync('bash', [root + '/pbx/render.sh', work + '/etc'], { env });
  await startAsterisk(); await startApp(); await healthy();
}
export function stop() { for (const p of procs) if (p.exitCode === null) p.kill('SIGKILL'); }
export class Client {
  constructor() { this.cookie = ''; this.restaurant = null; }
  async req(method, url, body, headers = {}) {
    const raw = Buffer.isBuffer(body);
    const r = await fetch(ORIGIN + url, { method, headers: { origin: ORIGIN, cookie: this.cookie, ...(this.restaurant ? { 'x-restaurant': String(this.restaurant) } : {}), ...(body !== undefined ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || ''; return { status: r.status, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), cookie: sc };
  }
  async ok(...a) { const r = await this.req(...a); if (r.status >= 300) throw Error(`${a[0]} ${a[1]} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; }
  static async invited(link, password = 'lab-password-123') { const c = new Client(); await c.ok('POST', '/api/invite', { token: link.split('invite=')[1], password }); return c; }
}

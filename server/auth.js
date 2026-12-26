import crypto from 'node:crypto';
import { cfg, secure } from './config.js';
import { get, run, audit } from './db.js';
export const RANK = { employee: 1, manager: 2, owner: 3, admin: 4 };
const N = 32768, opts = { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 };
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw.normalize('NFKC'), salt, 32, opts, (e, k) => e ? no(e) : ok(k)));
export const sha = s => crypto.createHash('sha256').update(s).digest('hex');
export const token = () => crypto.randomBytes(32).toString('base64url');
export async function hashPassword(pw) { const salt = crypto.randomBytes(16); return `scrypt$${N}$${salt.toString('base64')}$${(await scrypt(pw, salt)).toString('base64')}`; }
export async function checkPassword(pw, stored) {
  const [, , salt, hash] = (stored || `scrypt$${N}$AAAAAAAAAAAAAAAAAAAAAA==$AAAA`).split('$');
  const got = await scrypt(pw, Buffer.from(salt, 'base64')), want = Buffer.from(hash, 'base64');
  return want.length === got.length && crypto.timingSafeEqual(got, want);
}
// Sliding-window limiter, per process.
const hits = new Map();
export function limited(key, max, windowMs) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.at(-1) > 36e5) hits.delete(k); }, 6e5).unref();
const COOKIE = secure ? '__Host-aimoh' : 'aimoh';
const TTL = 14 * 864e5;
export function startSession(user, ip, agent) {
  const t = token(), now = Date.now();
  run('INSERT INTO sessions VALUES (?,?,?,?,?,?)', sha(t), user.id, now, now + TTL, ip, (agent || '').slice(0, 200));
  return `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL / 1000}${secure ? '; Secure' : ''}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
export function sessionOf(req) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const hash = sha(m.slice(COOKIE.length + 1));
  const user = get(`SELECT u.*, t.status AS tenant_status FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN tenants t ON t.id=u.tenant_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.active=1`, hash, Date.now());
  if (!user || user.tenant_status === 'suspended') return null;
  return { user, hash };
}
export const endSession = hash => run('DELETE FROM sessions WHERE token_hash=?', hash);
export const endAllSessions = userId => run('DELETE FROM sessions WHERE user_id=?', userId);
export function createInvite(userId) { const t = token(); run('DELETE FROM invites WHERE user_id=?', userId); run('INSERT INTO invites VALUES (?,?,?)', sha(t), userId, Date.now() + 3 * 864e5); return `${cfg.origin}/#invite=${t}`; }
export async function acceptInvite(t, password) {
  const inv = get('SELECT * FROM invites WHERE token_hash=? AND expires_at>?', sha(String(t)), Date.now());
  if (!inv) return null;
  const h = await hashPassword(password);
  if (!run('DELETE FROM invites WHERE token_hash=?', inv.token_hash).changes) return null; // single use
  endAllSessions(inv.user_id);
  run('UPDATE users SET pass_hash=?, sip_version=sip_version+1 WHERE id=?', h, inv.user_id);
  const user = get('SELECT * FROM users WHERE id=?', inv.user_id);
  audit({ user, tenantId: user.tenant_id }, 'password.set');
  return user;
}
// SIP credentials are derived, never stored. Asterisk only ever receives the digest hash.
export const sipUser = u => `t${u.tenant_id}u${u.id}`;
export const sipPassword = u => crypto.createHmac('sha256', cfg.secret).update(`sip:${sipUser(u)}:${u.sip_version}`).digest('base64url');
export const SIP_REALM = 'aimoh';
export const sipDigest = u => crypto.createHash('md5').update(`${sipUser(u)}:${SIP_REALM}:${sipPassword(u)}`).digest('hex');
export function turnServers(user) {
  if (!cfg.turn.host) return [];
  const username = `${Math.floor(Date.now() / 1000) + 43200}:u${user.id}`;
  const credential = crypto.createHmac('sha1', cfg.turn.secret).update(username).digest('base64');
  return [{ urls: `stun:${cfg.turn.host}:3478` }, { urls: [`turn:${cfg.turn.host}:3478?transport=udp`, `turn:${cfg.turn.host}:3478?transport=tcp`, `turns:${cfg.turn.host}:5349?transport=tcp`], username, credential }];
}

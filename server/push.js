import * as webpush from 'web-push';
import { cfg } from './config.js';
import { all, run } from './db.js';
import { bus, isOnline } from './callstate.js';
export const pushReady = !!(cfg.vapid.pub && cfg.vapid.priv && cfg.vapid.contact);
if (pushReady) webpush.setVapidDetails(cfg.vapid.contact, cfg.vapid.pub, cfg.vapid.priv);
const last = new Map();
// Wakes employees who marked themselves available but whose phone has put the app to sleep. No caller details in the push.
async function wake(tenant) {
  if (!pushReady || Date.now() - (last.get(tenant) || 0) < 8000) return; last.set(tenant, Date.now());
  for (const s of all('SELECT p.*, u.id uid FROM push_subs p JOIN users u ON u.id=p.user_id WHERE u.tenant_id=? AND u.available=1 AND u.active=1', tenant)) {
    if (isOnline(s.uid)) continue;
    webpush.sendNotification(JSON.parse(s.sub), JSON.stringify({ title: 'Caller waiting', body: 'Tap to open your phone and answer.' }), { TTL: 60, urgency: 'high' })
      .catch(e => { if (e.statusCode === 404 || e.statusCode === 410) run('DELETE FROM push_subs WHERE endpoint=?', s.endpoint); });
  }
}
bus.on('waiting', wake); bus.on('unreachable', wake);

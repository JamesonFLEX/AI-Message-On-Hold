import crypto from 'node:crypto';
import { cfg } from './config.js';
import { get, run, audit } from './db.js';
export function statement(t, month) {
  const from = Date.parse(month + '-01T00:00:00Z'), d = new Date(from); d.setUTCMonth(d.getUTCMonth() + 1);
  const r = get(`SELECT COUNT(*) calls, COALESCE(SUM((COALESCE(ended_at,started_at)-started_at)/1000.0),0) secs FROM calls WHERE tenant_id=? AND started_at>=? AND started_at<?`, t.id, from, d.getTime());
  const minutes = Math.ceil(r.secs / 60), over = Math.max(0, minutes - t.included_minutes);
  return { month, calls: r.calls, minutes, included: t.included_minutes, over, base_cents: t.price_cents, overage_cents: Math.round(over * t.overage_millicents / 1000), total_cents: t.price_cents + Math.round(over * t.overage_millicents / 1000), status: t.billing_status };
}
export const stripeReady = () => !!(cfg.stripe.key && cfg.stripe.webhook && cfg.stripe.price);
export async function checkout(t) {
  const body = new URLSearchParams({ mode: 'subscription', 'line_items[0][price]': cfg.stripe.price, 'line_items[0][quantity]': '1', client_reference_id: String(t.id), 'subscription_data[metadata][tenant]': String(t.id), success_url: cfg.origin + '/#billing', cancel_url: cfg.origin + '/#billing' });
  if (t.stripe_customer) body.set('customer', t.stripe_customer);
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: 'Bearer ' + cfg.stripe.key }, body, signal: AbortSignal.timeout(20000) });
  const j = await r.json(); if (!r.ok) throw Object.assign(Error(j.error?.message || 'Stripe error'), { status: 502 });
  return j.url;
}
export function webhook(raw, header) {
  const parts = (header || '').split(',').map(p => p.split('=')), ts = parts.find(p => p[0] === 't')?.[1];
  const want = crypto.createHmac('sha256', cfg.stripe.webhook || crypto.randomBytes(32)).update(`${ts}.${raw}`).digest();
  const ok = parts.some(([k, v]) => { if (k !== 'v1') return false; const g = Buffer.from(v || '', 'hex'); return g.length === want.length && crypto.timingSafeEqual(g, want); });
  if (!ok || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const ev = JSON.parse(raw), o = ev.data?.object || {};
  if (!run('INSERT OR IGNORE INTO billing_events VALUES (?,?,?,?)', ev.id, ev.type, null, Date.now()).changes) return true; // already processed
  let t = null, status = null;
  if (ev.type === 'checkout.session.completed') { t = get('SELECT * FROM tenants WHERE id=?', +o.client_reference_id); if (t) run('UPDATE tenants SET stripe_customer=?, stripe_subscription=? WHERE id=?', o.customer, o.subscription, t.id); status = 'active'; }
  else if (ev.type.startsWith('customer.subscription.')) { t = get('SELECT * FROM tenants WHERE stripe_subscription=?', o.id); status = ev.type.endsWith('deleted') ? 'canceled' : o.status; }
  // Phone service is never cut off automatically. A failed card shows in Central Command for a person to handle.
  if (t && status) { run('UPDATE tenants SET billing_status=? WHERE id=?', status, t.id); audit({ tenantId: t.id }, 'billing.status', status); }
  return true;
}

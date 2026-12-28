// What Susan knows, and what she is allowed to do. All of it lives here, so the voice provider can be swapped.
import crypto from 'node:crypto';
import { cfg } from './config.js';
import { all, get, run, tx, audit } from './db.js';
import { crawl, extract, aiExtract, siteUrl, norm, clean, cents } from './site.js';
import { liveAudio } from './audio.js';
import { bus, liveCall, applyConfig } from './callstate.js';
const money = c => (c / 100).toFixed(2), J = JSON.stringify;
const FIELDS = ['title', 'body', 'category', 'prices'], face = f => J(FIELDS.map(k => k === 'prices' && typeof f[k] !== 'string' ? J(f[k] || []) : f[k] || ''));
// Merges a fresh reading with what a person already approved. Approved facts stay live until someone accepts the change.
export function merge(tenantId, found, full = true) {
  const now = Date.now(); let added = 0, changed = 0, missing = 0; const seen = new Set();
  tx(() => {
    for (const f of found) {
      const k = f.kind + '|' + f.fkey; if (seen.has(k)) continue; seen.add(k); const o = get('SELECT * FROM facts WHERE tenant_id=? AND kind=? AND fkey=?', tenantId, f.kind, f.fkey), prices = J(f.prices || []);
      if (!o) { run('INSERT INTO facts (tenant_id,kind,fkey,title,body,category,prices,source_url,updated_at) VALUES (?,?,?,?,?,?,?,?,?)', tenantId, f.kind, f.fkey, f.title, f.body || '', f.category || '', prices, f.source_url || '', now); added++; continue; }
      if (o.origin === 'manual') continue; if (o.gone) run('UPDATE facts SET gone=0 WHERE id=?', o.id);
      if (face(o) === face({ ...f, prices })) { if (o.next) run('UPDATE facts SET next=NULL WHERE id=?', o.id); continue; }
      const next = J({ title: f.title, body: f.body || '', category: f.category || '', prices }); if (o.next === next) continue;
      if (o.status === 'pending') run('UPDATE facts SET title=?,body=?,category=?,prices=?,updated_at=? WHERE id=?', f.title, f.body || '', f.category || '', prices, now, o.id); else if (o.status === 'approved') { run('UPDATE facts SET next=?, updated_at=? WHERE id=?', next, now, o.id); changed++; }
    }
    if (full && found.some(f => f.kind === 'menu')) for (const o of all("SELECT id,kind,fkey FROM facts WHERE tenant_id=? AND origin='site' AND gone=0", tenantId)) if (!seen.has(o.kind + '|' + o.fkey)) { run('UPDATE facts SET gone=1 WHERE id=?', o.id); missing++; }
  });
  return { added, changed, missing };
}
const busy = new Set();
export async function readSite(tenantId) {
  if (busy.has(tenantId)) throw Object.assign(Error('Already reading that site. Give it a minute.'), { status: 409 }); const t = get('SELECT * FROM tenants WHERE id=?', tenantId); if (!t.website) throw Object.assign(Error('Add the website first.'), { status: 400 }); busy.add(tenantId);
  try { const { pages } = await crawl(siteUrl(t.website)), found = extract(pages); for (const f of await aiExtract(pages)) if (!found.some(x => x.kind === 'menu' && x.fkey === f.fkey)) found.push(f);
    const r = merge(tenantId, found), menu = found.filter(f => f.kind === 'menu').length, note = menu ? `Read ${pages.length} pages and found ${menu} menu items.` : `Read ${pages.length} pages but found no menu. It may be a picture or load from another service. Paste it or upload a PDF below.`;
    run('UPDATE tenants SET site_read_at=?, site_note=? WHERE id=?', Date.now(), note, tenantId); audit({ tenantId }, 'website.read', `${note} ${J(r)}`); return { ...r, pages: pages.length, menu, note };
  } catch (e) { run('UPDATE tenants SET site_note=? WHERE id=?', e.status ? e.message : 'The site could not be read.', tenantId); throw e.status ? e : Object.assign(Error('The site could not be read. Try again, or paste the menu.'), { status: 502, cause: e }); } finally { busy.delete(tenantId); }
}
export const parsePrices = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 8).map(x => { const m = /^(.*?)\$?\s*(\d{1,4}(?:\.\d{1,2})?)$/.exec(x); if (!m) throw Object.assign(Error('Write prices like: 12.99 or Small 12.99, Large 18.99'), { status: 400 }); return { label: clean(m[1].replace(/[:$-]\s*$/, ''), 24), cents: Math.round(+m[2] * 100) }; });
export const showPrices = p => p.map(x => (x.label ? x.label + ' ' : '') + money(x.cents)).join(', ');
export function approve(tenantId, ids) {
  tx(() => { for (const id of ids) { const f = get('SELECT * FROM facts WHERE id=? AND tenant_id=?', id, tenantId); if (!f) continue; if (f.gone) { run('DELETE FROM facts WHERE id=?', f.id); continue; } const n = f.next ? JSON.parse(f.next) : f; run("UPDATE facts SET title=?,body=?,category=?,prices=?,next=NULL,status='approved',updated_at=? WHERE id=?", n.title, n.body, n.category, n.prices, Date.now(), f.id);
    if (f.kind === 'hours') { run('DELETE FROM hours WHERE tenant_id=?', tenantId); for (const h of JSON.parse(n.body)) run('INSERT INTO hours (tenant_id,dow,open,close) VALUES (?,?,?,?)', tenantId, h.dow, h.open, h.close);  run('UPDATE tenants SET hours_ok=1 WHERE id=?', tenantId); } } });
}
const T12 = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'a.m.' : 'p.m.'}`; }, DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const menuOf = id => all("SELECT * FROM facts WHERE tenant_id=? AND kind='menu' AND status='approved' ORDER BY category,id", id).map(f => ({ id: 'm' + f.id, title: f.title, body: f.body, category: f.category, prices: JSON.parse(f.prices) }));
const dealsOf = t => { const l = liveAudio(t); return [...new Map([...(l.greeting ? [l.greeting] : []), ...l.answer, ...l.hold].map(a => [a.id, a])).values()].map(a => ({ id: 's' + a.id, title: a.name, body: a.script, category: 'Current specials', prices: a.price_cents != null ? [{ label: '', cents: a.price_cents }] : [], special: true })); };
export function knowledge(t) {
  const o = [`Restaurant: ${t.name}`], c = all("SELECT * FROM facts WHERE tenant_id=? AND status='approved' AND kind IN ('contact','faq','note') ORDER BY kind,id", t.id); for (const f of c.filter(f => f.kind === 'contact')) o.push(`${f.title}: ${f.body}`);
  const hs = all('SELECT * FROM hours WHERE tenant_id=? ORDER BY dow,open', t.id); if (hs.length) o.push('Hours: ' + DN.map((d, i) => { const x = hs.filter(h => h.dow === i); return `${d} ${x.length ? x.map(h => h.open === h.close ? 'open 24 hours' : `${T12(h.open)} to ${T12(h.close)}`).join(' and ') : 'closed'}`; }).join('; '));
  const day = all('SELECT day,label FROM closures WHERE tenant_id=? AND day>=? ORDER BY day LIMIT 5', t.id, new Date().toISOString().slice(0, 10)); if (day.length) o.push('Closed dates: ' + day.map(d => `${d.day} ${d.label}`.trim()).join('; '));
  o.push(`Usual pickup time: about ${t.prep_minutes} minutes`); const row = i => `- ${i.title}${i.prices.length ? ' $' + showPrices(i.prices) : ' (price not listed)'}${i.body ? ': ' + i.body : ''}`;
  const d = dealsOf(t); if (d.length) o.push('\nCurrent specials:', ...d.map(row)); let cat = null; const m = menuOf(t.id); if (m.length) { o.push('\nMenu:'); for (const i of m) { if (i.category !== cat) { cat = i.category; if (cat) o.push(`[${cat}]`); } o.push(row(i)); } }
  const q = [...c.filter(f => f.kind !== 'contact').map(f => [f.title, f.body]), ...all('SELECT question,answer FROM faqs WHERE tenant_id=?', t.id).map(f => [f.question, f.answer])]; if (q.length) o.push('\nQuestions and answers:', ...q.map(([a, b]) => `- ${a} ${b}`)); return o.join('\n').slice(0, 40000);
}
export function greeting(t) {
  // The store's own greeting is said word for word. The line about the assistant and the transcript always follows it.
  const g = liveAudio(t).greeting?.script?.trim(); if (g) return `${g}${/[.!?]$/.test(g) ? '' : '.'} This is Susan, the virtual assistant. This call may be transcribed. What can I get for you?`;
  const d = dealsOf(t)[0], s = d && d.body && d.body.length < 160 ? ' ' + d.body.replace(/^(thank you|thanks) for calling[^.!]*[.!]\s*/i, '') : ''; return `Thanks for calling ${t.name}! This is Susan, the virtual assistant. This call may be transcribed.${s} What can I get for you?`; }
// ---- Called by the voice provider when Susan picks up. The call ID proves which restaurant this is.
export function start(callId) {
  const m = /^t(\d+)-([\d.]+)$/.exec(String(callId || '')), c = m && liveCall(m[2]); if (!c || c.tenant !== +m[1]) return null; const t = get("SELECT * FROM tenants WHERE id=? AND status='active'", c.tenant); if (!t) return null;
  return { restaurant: t.name, greeting: greeting(t), knowledge: knowledge(t), ordering: t.ai_orders ? 'You may take pickup orders.' : 'Do not take orders. Offer to connect the caller to a team member.', prep_minutes: t.prep_minutes };
}
// ---- Orders. Susan sends names and quantities. Every price comes from the approved menu, never from the conversation.
const SIZE = { sm: 'small', med: 'medium', lg: 'large', xl: 'extra large' }, words = s => norm(s).split(' ').map(w => (SIZE[w] || w).replace(/(?<=[a-z]{3})s$/, '')).filter(w => w && !['the', 'a', 'an', 'of', 'with', 'and', 'please', 'order'].includes(w));
function find(items, name) {
  const w = words(name); if (!w.length) return []; const k = w.join(' '), exact = items.filter(i => words(i.title).join(' ') === k); if (exact.length) return exact.slice(0, 4);
  const sc = items.map(i => { const t = words(i.title), hit = w.filter(x => t.includes(x)).length; return [hit / w.length * .6 + hit / t.length * .4, i]; }).filter(x => x[0] >= .55).sort((a, b) => b[0] - a[0]); return sc.filter(x => x[0] >= sc[0][0] - .08).map(x => x[1]).slice(0, 4);
}
export function price(t, items) {
  const list = [...dealsOf(t), ...menuOf(t.id)], out = [], problems = []; if (!Array.isArray(items) || !items.length || items.length > 40) return { lines: [], problems: [{ problem: 'No items were given.' }], subtotal: 0 };
  for (const x of items) {
    const name = clean(x?.name, 100), qty = Math.round(+x?.quantity || 1), notes = clean(x?.notes, 200); let size = words(x?.size || '').join(' '); if (!name) continue; if (qty < 1 || qty > 50) { problems.push({ item: name, problem: 'Ask how many they want. Large orders go to a team member.' }); continue; }
    let f = find(list, name); if (!f.length && size) f = find(list, size + ' ' + name); if (!f.length) { const w = words(name), s = w.find(z => ['small', 'medium', 'large', 'half', 'full', 'personal', 'family'].includes(z)); if (s) { f = find(list, w.filter(z => z !== s).join(' ')); size ||= s; } }
    if (!f.length) { problems.push({ item: name, problem: 'Not on the approved menu. Offer something similar or a team member.', similar: find(list, words(name).at(-1) || '').map(i => i.title) }); continue; } if (f.length > 1) { problems.push({ item: name, problem: 'More than one match. Ask which one.', choices: f.map(i => i.title) }); continue; }
    const i = f[0]; let p = i.prices[0]; if (i.prices.length > 1) { size ||= words(name).find(z => i.prices.some(p => words(p.label).join(' ') === z)) || ''; p = i.prices.find(p => words(p.label).join(' ') === size); if (!p) { problems.push({ item: i.title, problem: 'Ask which size.', choices: i.prices.map(p => `${p.label} ${money(p.cents)}`) }); continue; } }
    out.push({ item: i.id, name: i.title, size: p?.label || '', quantity: qty, notes, each: p?.cents ?? null, total: p ? p.cents * qty : null });
  }
  return { lines: out, problems, subtotal: out.reduce((n, l) => n + (l.total || 0), 0) };
}
const reply = r => ({ items: r.lines.map(l => ({ quantity: l.quantity, name: (l.size ? l.size + ' ' : '') + l.name, notes: l.notes, price: l.total == null ? 'confirmed at pickup' : '$' + money(l.total) })), problems: r.problems, subtotal_before_tax: '$' + money(r.subtotal), unpriced_items: r.lines.some(l => l.total == null) });
export function order(callId, body) {
  const m = /^t(\d+)-([\d.]+)$/.exec(String(callId || '')), c = m && liveCall(m[2]); if (!c || c.tenant !== +m[1]) return null; const t = get('SELECT * FROM tenants WHERE id=?', c.tenant); if (!t.ai_orders) return { ok: false, message: 'This restaurant does not take orders this way. Offer a team member.' };
  const old = get('SELECT * FROM orders WHERE uniqueid=?', c.id); if (old && old.status !== 'draft') return { ok: true, already_placed: true, order_number: old.number, message: 'This order was already sent. For changes, connect a team member.' };
  const r = price(t, body.items), now = Date.now(), place = body.confirmed === true || body.confirmed === 'true'; run(`INSERT INTO orders (tenant_id,uniqueid,caller,lines,subtotal_cents,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(uniqueid) DO UPDATE SET lines=excluded.lines, subtotal_cents=excluded.subtotal_cents`, t.id, c.id, c.caller, J(r.lines), r.subtotal, now); bus.emit('change', t.id);
  if (!place) return { ok: !r.problems.length && !!r.lines.length, ...reply(r), message: r.problems.length ? 'Fix the problems with the caller, then check again.' : 'Read the order and subtotal back and ask if it is right.' };
  if (r.problems.length || !r.lines.length) return { ok: false, ...reply(r), message: 'Not sent. Fix the problems first.' }; const who = clean(body.customer_name, 60); if (!who) return { ok: false, message: 'Not sent. Ask for a name for the order.' }; const pay = body.payment === 'transfer' ? 'transfer' : body.payment === 'pickup' ? 'pickup' : ''; if (!pay) return { ok: false, message: 'Not sent. Ask if they would like to pay at pickup or pay now with a team member.' };
  const n = (get('SELECT MAX(number) n FROM orders WHERE tenant_id=? AND placed_at>?', t.id, now - 20 * 36e5).n || 100) + 1; run("UPDATE orders SET status='placed', number=?, customer=?, pay=?, notes=?, placed_at=? WHERE uniqueid=?", n, who, pay, clean(body.notes, 300), now, c.id); audit({ tenantId: t.id }, 'order.placed', `#${n} ${r.lines.length} lines`); bus.emit('change', t.id); bus.emit('order', t.id, get('SELECT id FROM orders WHERE uniqueid=?', c.id).id);
  return { ok: true, order_number: n, ...reply(r), message: pay === 'transfer' ? `Sent to the store as order ${n}. Now transfer the caller to a team member to pay. Their screen already shows the order.` : `Sent to the store as order ${n}. Tell them the number, that it is usually about ${t.prep_minutes} minutes, and that they pay at pickup.` };
}
export const openOrders = id => all("SELECT * FROM orders WHERE tenant_id=? AND status IN ('placed','accepted','ready') AND created_at>? ORDER BY id", id, Date.now() - 24 * 36e5).map(show);
export const show = o => ({ id: o.id, call: o.uniqueid, number: o.number, caller: o.caller, customer: o.customer, lines: JSON.parse(o.lines), subtotal: o.subtotal_cents, notes: o.notes, pay: o.pay, status: o.status, read: o.read_state, tries: o.read_tries, placed_at: o.placed_at, accepted_at: o.accepted_at, ready_at: o.ready_at, done_at: o.done_at, created_at: o.created_at });
bus.on('call-end', id => run("UPDATE orders SET status='abandoned' WHERE uniqueid=? AND status='draft'", id));
export const aiSeconds = (id, since = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)) => get('SELECT COALESCE(SUM(COALESCE(ai_ended,ai_started)-ai_started),0)/1000 s FROM calls WHERE tenant_id=? AND ai_started>=?', id, since).s;
export const aiKey = () => process.env.AI_WEBHOOK_KEY || '';
export const keyOk = h => { const a = aiKey(), b = String(h || '').replace(/^Bearer /, ''), s = x => crypto.createHash('sha256').update(x).digest(); return a.length >= 24 && crypto.timingSafeEqual(s(a), s(b)); };
// Once a week, look for menu changes. They wait for approval; the approved version keeps answering until then.
export async function weekly() { for (const t of all("SELECT id FROM tenants WHERE status='active' AND website!='' AND (site_read_at IS NULL OR site_read_at<?)", Date.now() - 7 * 864e5).slice(0, 5)) await readSite(t.id).catch(e => { run('UPDATE tenants SET site_read_at=? WHERE id=?', Date.now(), t.id); console.error('site', t.id, e.message); }); await applyConfig().catch(() => {}); }

// Sales math, with no database in it, so the live app and the demo page share one copy.
export const parts = (tz, ms) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }).formatToParts(ms).map(p => [p.type, p.value]));
const money = o => o.subtotal_cents ?? o.subtotal;
export function insights(rows, tz) {
  const items = new Map(), hours = Array(24).fill(0), dow = Array(7).fill(0), days = new Map(), callers = new Map(), pay = { pickup: 0, transfer: 0 }, D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], good = rows.filter(o => o.status !== 'canceled'); let cents = 0, waited = 0, w = 0;
  for (const o of good) {
    const p = parts(tz || o.timezone, o.placed_at), d = `${p.year}-${p.month}-${p.day}`, y = days.get(d) || { day: d, orders: 0, cents: 0 }; y.orders++; y.cents += money(o); days.set(d, y); hours[+p.hour]++; dow[D.indexOf(p.weekday)]++; cents += money(o); if (o.pay in pay) pay[o.pay]++; if (o.caller) callers.set(o.caller, (callers.get(o.caller) || 0) + 1); if (o.accepted_at) { waited += o.accepted_at - o.placed_at; w++; }
    for (const l of (typeof o.lines === 'string' ? JSON.parse(o.lines) : o.lines)) { const k = l.name.toLowerCase(), i = items.get(k) || { name: l.name, quantity: 0, cents: 0, orders: 0 }; i.quantity += l.quantity; i.cents += l.total || 0; i.orders++; items.set(k, i); }
  }
  return { orders: good.length, canceled: rows.length - good.length, cents, average: good.length ? Math.round(cents / good.length) : 0, items: [...items.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 25), hours, dow, days: [...days.values()].sort((a, b) => a.day < b.day ? -1 : 1), pay, customers: callers.size, repeat: [...callers.values()].filter(n => n > 1).length, accept_seconds: w ? Math.round(waited / w / 1000) : null };
}

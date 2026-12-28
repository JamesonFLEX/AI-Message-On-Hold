// Is the store open right now, and when does that change? The phone server follows the same rules on every call.
import { parts } from './insights.js?v=6e5338f6';
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; }, two = n => String(n).padStart(2, '0');
const after = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function clock({ hours, closures, hours_ok, open_mode, timezone }, now = Date.now()) {
  const p = parts(timezone, now), today = `${p.year}-${p.month}-${p.day}`, at = +p.hour * 60 + +p.minute, off = Object.fromEntries(closures.map(c => [c.day, c.label || 'Holiday']));
  if (open_mode === 'open' || open_mode === 'closed') return { state: open_mode, forced: true, today }; if (!hours.length && !hours_ok) return { state: closures.length && off[today] ? 'holiday' : 'open', unset: true, label: off[today], today };
  const look = (d, m) => { if (off[d]) return 'holiday'; const w = new Date(d + 'T12:00:00Z').getUTCDay(); for (const h of hours) { const o = mins(h.open), c = mins(h.close); if (h.dow === w && (o === c || (c > o ? m >= o && m < c : m >= o))) return 'open'; if (c < o && h.dow === (w + 6) % 7 && m < c) return 'open'; } return 'closed'; };
  const state = look(today, at); for (let i = 1; i <= 10 * 1440; i++) { const t = at + i, d = after(today, Math.floor(t / 1440)), m = t % 1440, s = look(d, m); if ((s === 'open') !== (state === 'open')) return { state, label: off[today], today, next: { day: d, time: `${two(Math.floor(m / 60))}:${two(m % 60)}` } }; }
  return { state, label: off[today], today };
}
const nice = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${two(m)} ${h < 12 ? 'AM' : 'PM'}`; }, DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const hoursText = (hours, closures) => [...DAY.map((d, i) => { const l = hours.filter(h => h.dow === i); return `${d}: ${l.length ? l.map(h => h.open === h.close ? 'open 24 hours' : `${nice(h.open)} to ${nice(h.close)}`).join(', ') : 'closed'}`; }), ...(closures.length ? ['Holidays: ' + closures.map(c => `${c.day} ${c.label}`.trim()).join(', ')] : [])].join('\n');

import net from 'node:net';
import { EventEmitter } from 'node:events';
// Minimal Asterisk Manager Interface client with automatic reconnection.
export class Ami extends EventEmitter {
  constructor(o) { super(); Object.assign(this, { o, up: false, seq: 0, wait: new Map(), delay: 500 }); }
  start() {
    this.stopped = false; let buf = '';
    const s = this.sock = net.connect(this.o.port, this.o.host);
    s.setEncoding('utf8'); s.setKeepAlive(true, 10000);
    s.on('connect', () => this.send({ Action: 'Login', Username: this.o.user, Secret: this.o.secret, Events: 'on' })
      .then(() => { this.up = true; this.delay = 500; this.emit('up'); }).catch(e => { this.emit('fault', e); s.destroy(); }));
    s.on('data', d => {
      buf += d; if (buf.startsWith('Asterisk Call Manager')) buf = buf.slice(buf.indexOf('\r\n') + 2);
      let i; while ((i = buf.indexOf('\r\n\r\n')) >= 0) { const m = {}; for (const l of buf.slice(0, i).split('\r\n')) { const c = l.indexOf(':'); if (c > 0 && !(l.slice(0, c) in m)) m[l.slice(0, c)] = l.slice(c + 1).trim(); } buf = buf.slice(i + 4); this.msg(m); }
    });
    s.on('error', () => {});
    s.on('close', () => { const was = this.up; this.up = false; for (const w of this.wait.values()) w.no(Error('Phone server disconnected')); this.wait.clear(); if (was) this.emit('down'); if (!this.stopped) setTimeout(() => this.start(), this.delay = Math.min(this.delay * 2, 15000)); });
  }
  stop() { this.stopped = true; this.sock?.destroy(); }
  msg(m) {
    const w = this.wait.get(m.ActionID);
    if (w) {
      if (m.Response) { if (m.Response === 'Error') { this.wait.delete(m.ActionID); w.no(Error(m.Message || 'AMI error')); } else if (!w.list) { this.wait.delete(m.ActionID); w.ok(m); } return; }
      if (w.list) { if (m.EventList === 'Complete') { this.wait.delete(m.ActionID); w.ok(w.list); } else w.list.push(m); return; }
    }
    if (m.Event) this.emit('event', m);
  }
  send(action, list = false) {
    return new Promise((ok, no) => {
      const id = String(++this.seq); if (!this.sock?.writable) return no(Error('Phone server is not connected'));
      this.wait.set(id, { ok, no, list: list ? [] : null });
      setTimeout(() => { if (this.wait.delete(id)) no(Error('Phone server timed out')); }, 8000).unref();
      this.sock.write(Object.entries({ ...action, ActionID: id }).map(([k, v]) => `${k}: ${String(v).replace(/[\r\n]/g, ' ')}\r\n`).join('') + '\r\n');
    });
  }
}

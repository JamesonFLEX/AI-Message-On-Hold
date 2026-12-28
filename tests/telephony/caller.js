// A small SIP phone that behaves like a caller arriving from the carrier: real SIP signaling, real G.711 RTP both ways.
// It sends its own beeping tone and records everything it hears, so tests can prove who is connected to whom.
import dgram from 'node:dgram';
import crypto from 'node:crypto';
const ulaw = s => { let sign = (s >> 8) & 0x80; if (sign) s = -s; s = Math.min(s, 32635) + 132; let e = 7; for (let m = 0x4000; e > 0 && !(s & m); e--, m >>= 1); return ~(sign | (e << 4) | ((s >> (e + 3)) & 15)) & 255; };
const lin = Int16Array.from({ length: 256 }, (_, u) => { u = ~u & 255; const e = (u >> 4) & 7, v = (((u & 15) << 3) + 132 << e) - 132; return u & 128 ? -v : v; });
const bind = (ip) => new Promise((ok, no) => { const s = dgram.createSocket('udp4'); s.on('error', no); s.bind(0, ip, () => ok(s)); });
export const live = new Set();
export class Caller {
  constructor({ number = '+19165550100', from = '+19165551000', name = 'Test Caller', tone = 440, host = '127.0.0.1', port = 5160, ip = '127.0.0.2' } = {}) { Object.assign(this, { number, from, name, tone, host, port, ip, status: 0, ended: false, heard: [], last: 0, id: crypto.randomUUID(), tag: crypto.randomBytes(4).toString('hex'), cseq: 1, seq: 1, ts: 0, mute: false }); }
  async dial() {
    this.sip = await bind(this.ip); this.rtp = await bind(this.ip); live.add(this);
    this.rtp.on('message', m => { if ((m[1] & 127) !== 0) return; const p = m.subarray(12), a = new Int16Array(p.length); for (let i = 0; i < p.length; i++) a[i] = lin[p[i]]; this.heard.push(a); this.last = Date.now(); this.dst ||= null; });
    this.sip.on('message', (m) => this.msg(m.toString()));
    this.sdp = `v=0\r\no=c 1 1 IN IP4 ${this.ip}\r\ns=-\r\nc=IN IP4 ${this.ip}\r\nt=0 0\r\nm=audio ${this.rtp.address().port} RTP/AVP 0 101\r\na=rtpmap:0 PCMU/8000\r\na=rtpmap:101 telephone-event/8000\r\na=sendrecv\r\n`;
    this.branch = 'z9hG4bK' + crypto.randomBytes(6).toString('hex'); this.invite(); this.rt = setInterval(() => this.status ? clearInterval(this.rt) : this.invite(), 500);
    this.done = new Promise(r => this.fin = r); return this;
  }
  hdr(method, uri, branch, seq) { const me = `${this.ip}:${this.sip.address().port}`; return `${method} ${uri} SIP/2.0\r\nVia: SIP/2.0/UDP ${me};branch=${branch};rport\r\nMax-Forwards: 70\r\nFrom: "${this.name}" <sip:${this.from}@${me}>;tag=${this.tag}\r\nTo: <sip:${this.number}@${this.host}>${this.to ? ';tag=' + this.to : ''}\r\nCall-ID: ${this.id}\r\nCSeq: ${seq} ${method}\r\nContact: <sip:c@${me}>\r\n`; }
  tx(s) { this.sip.send(s, this.port, this.host); }
  invite() { this.tx(this.hdr('INVITE', `sip:${this.number}@${this.host}:${this.port}`, this.branch, 1) + `Content-Type: application/sdp\r\nContent-Length: ${this.sdp.length}\r\n\r\n${this.sdp}`); }
  msg(t) {
    const g = k => new RegExp(`^${k}:\\s*(.*)$`, 'mi').exec(t)?.[1]?.trim();
    if (t.startsWith('SIP/2.0')) {
      const code = +t.slice(8, 11), cs = g('CSeq') || ''; if (!cs.endsWith('INVITE')) { if (cs.endsWith('BYE')) this.finish(); return; }
      this.status = code; if (code < 200) return; this.to = /tag=([^;>\s]+)/.exec(g('To'))?.[1]; this.target = /<([^>]+)>/.exec(g('Contact') || '')?.[1] || `sip:${this.host}:${this.port}`;
      this.tx(this.hdr('ACK', code < 300 ? this.target : `sip:${this.number}@${this.host}:${this.port}`, code < 300 ? 'z9hG4bK' + crypto.randomBytes(6).toString('hex') : this.branch, 1) + 'Content-Length: 0\r\n\r\n');
      if (code >= 300) return this.finish(); if (this.answeredAt) return; this.answeredAt = Date.now();
      const port = +/m=audio (\d+)/.exec(t)[1]; this.startRtp(port); return;
    }
    const m = t.split(' ')[0]; if (m === 'ACK') return;
    const body = m === 'INVITE' ? this.sdp : ''; this.tx(`SIP/2.0 200 OK\r\n${t.split('\r\n').filter(l => /^(Via|From|To|Call-ID|CSeq):/i.test(l)).join('\r\n')}\r\nContact: <sip:c@${this.ip}:${this.sip.address().port}>\r\n${body ? 'Content-Type: application/sdp\r\n' : ''}Content-Length: ${body.length}\r\n\r\n${body}`);
    if (m === 'BYE') { this.remoteBye = true; this.finish(); }
  }
  startRtp(port) {
    const ssrc = crypto.randomBytes(4), t0 = Date.now(); let n = 0;
    this.rtpT = setInterval(() => { while (n * 20 <= Date.now() - t0) { const p = Buffer.alloc(172); p[0] = 0x80; p.writeUInt16BE(this.seq++ & 65535, 2); p.writeUInt32BE(this.ts >>> 0, 4); ssrc.copy(p, 8); for (let i = 0; i < 160; i++) { const k = this.ts + i, on = !this.mute && k % 4000 < 2600; p[12 + i] = ulaw(on ? Math.round(9000 * Math.sin(2 * Math.PI * this.tone * k / 8000)) : 0); } this.ts += 160; n++; this.rtp.send(p, port, this.host); } }, 20);
    this.rtpPort = port;
  }
  dtmf(d) { const ev = '0123456789*#'.indexOf(d), ts = this.ts; for (let i = 0; i < 6; i++) setTimeout(() => { const p = Buffer.alloc(16); p[0] = 0x80; p[1] = 101 | (i ? 0 : 128); p.writeUInt16BE(this.seq++ & 65535, 2); p.writeUInt32BE(ts, 4); p.writeUInt32BE(7, 8); p[12] = ev; p[13] = (i > 2 ? 128 : 0) | 10; p.writeUInt16BE(160 * (i + 1), 14); this.rtp.send(p, this.rtpPort, this.host); }, i * 20); }
  // Last n seconds heard, as Int16 samples.
  tail(sec) { const n = Math.ceil(sec * 50), c = this.heard.slice(-n), o = new Int16Array(c.length * 160); c.forEach((a, i) => o.set(a.subarray(0, 160), i * 160)); return o; }
  all() { return this.tail(this.heard.length / 50); }
  hangup() { if (this.ended) return; if (!this.answeredAt) { this.tx(this.hdr('CANCEL', `sip:${this.number}@${this.host}:${this.port}`, this.branch, 1) + 'Content-Length: 0\r\n\r\n'); setTimeout(() => this.finish(), 300); return; } this.tx(this.hdr('BYE', this.target, 'z9hG4bK' + crypto.randomBytes(6).toString('hex'), ++this.cseq) + 'Content-Length: 0\r\n\r\n'); setTimeout(() => this.finish(), 1500); }
  finish() { if (this.ended) return; this.ended = true; this.endedAt = Date.now(); live.delete(this); clearInterval(this.rt); clearInterval(this.rtpT); setTimeout(() => { try { this.sip.close(); this.rtp.close(); } catch {} }, 400); this.fin(); }
}
// Stands in for the voice provider: answers calls from our server, speaks with a tone, and can hand the caller back.
export class FakeAgent {
  constructor({ port = 5970, ip = '127.0.0.4', tone = 2300 } = {}) { Object.assign(this, { port, ip, tone, calls: [], mode: 'answer' }); }
  async start() { this.s = dgram.createSocket('udp4'); this.s.on('message', (m, r) => this.msg(m.toString(), r)); await new Promise(k => this.s.bind(this.port, this.ip, k)); return this; }
  async msg(t, r) {
    const g = k => new RegExp(`^${k}:\\s*(.*)$`, 'mi').exec(t)?.[1]?.trim(), m = t.split(' ')[0], id = g('Call-ID'); let c = this.calls.find(c => c.id === id); if (m.startsWith('SIP/2.0')) { if (c) c.last = +t.slice(8, 11); return; }
    const res = (code, x = '', b = '') => this.s.send(`SIP/2.0 ${code}\r\n${t.split('\r\n').filter(l => /^(Via|From|Call-ID|CSeq|Record-Route):/i.test(l)).join('\r\n')}\r\nTo: ${g('To')}${/tag=/.test(g('To')) ? '' : ';tag=ag' + id.slice(0, 6)}\r\nContact: <sip:susan@${this.ip}:${this.port}>\r\n${x}Content-Length: ${b.length}\r\n\r\n${b}`, r.port, r.address);
    if (m === 'ACK' && !c) return;
    if (m === 'INVITE' && !c) {
      if (this.auth) { // like the real carrier, refuse a call that is not signed
        const a = Object.fromEntries([...(g('Proxy-Authorization') || '').matchAll(/(\w+)="?([^",]+)"?/g)].map(x => [x[1], x[2]])), H = v => crypto.createHash('md5').update(v).digest('hex'), h1 = H(`${this.auth.user}:lab:${this.auth.pass}`), h2 = H(`INVITE:${a.uri}`), want = a.qop ? H([h1, a.nonce, a.nc, a.cnonce, a.qop, h2].join(':')) : H(`${h1}:${a.nonce}:${h2}`);
        if (!a.response || a.response !== want || a.username !== this.auth.user) { this.refused = (this.refused || 0) + 1; return res('407 Proxy Authentication Required', 'Proxy-Authenticate: Digest realm="lab", nonce="abc123", algorithm=MD5, qop="auth"\r\n'); } this.signed = (this.signed || 0) + 1; }
      if (this.mode === 'busy') return res('486 Busy Here'); if (this.mode === 'silent') return; this.rings = (this.rings || 0) + 1; if (this.mode === 'ring') { this.ringing = res; return res('180 Ringing'); } if (this.mode === 'loop') { this.loop?.(g('From')); return res('486 Busy Here'); }
      c = new Caller({ tone: this.tone, ip: this.ip }); Object.assign(c, { id, r, from: g('To'), callId: g('X-CALL-ID'), peer: g('From'), uri: t.split(' ')[1], target: /<([^>]+)>/.exec(g('Contact'))[1] }); c.rtp = await bind(this.ip); c.rtp.on('message', p => { if ((p[1] & 127) === 0) { const a = new Int16Array(p.length - 12); for (let i = 12; i < p.length; i++) a[i - 12] = lin[p[i]]; c.heard.push(a); } }); this.calls.push(c);
      const ip = /c=IN IP4 (\S+)/.exec(t)[1]; c.host = ip; c.startRtp(+/m=audio (\d+)/.exec(t)[1]); res('200 OK', 'Content-Type: application/sdp\r\n', `v=0\r\no=a 1 1 IN IP4 ${this.ip}\r\ns=-\r\nc=IN IP4 ${this.ip}\r\nt=0 0\r\nm=audio ${c.rtp.address().port} RTP/AVP 0 101\r\na=rtpmap:0 PCMU/8000\r\na=rtpmap:101 telephone-event/8000\r\n`); return; }
    if (m === 'CANCEL') { res('200 OK'); this.ringing?.('487 Request Terminated'); return; } if (m === 'INVITE') return; if (m === 'BYE') { res('200 OK'); c?.stop?.(); if (c) { c.ended = true; clearInterval(c.rtpT); } return; } if (m === 'OPTIONS' || m === 'NOTIFY') return res('200 OK');
  }
  req(c, m, x = '') { c.n = (c.n || 0) + 1; this.s.send(`${m} ${c.target} SIP/2.0\r\nVia: SIP/2.0/UDP ${this.ip}:${this.port};branch=z9hG4bK${crypto.randomBytes(6).toString('hex')};rport\r\nMax-Forwards: 70\r\nFrom: ${c.from};tag=ag${c.id.slice(0, 6)}\r\nTo: ${c.peer}\r\nCall-ID: ${c.id}\r\nCSeq: ${c.n} ${m}\r\nContact: <sip:susan@${this.ip}:${this.port}>\r\n${x}Content-Length: 0\r\n\r\n`, c.r.port, c.r.address); }
  refer(c, to) { this.req(c, 'REFER', `Refer-To: <sip:${to}@localhost>\r\n`); } bye(c) { this.req(c, 'BYE'); c.ended = true; clearInterval(c.rtpT); } vanish(c) { c.ended = true; clearInterval(c.rtpT); }
  stop() { this.calls.forEach(c => { clearInterval(c.rtpT); c.rtp.close(); }); this.s.close(); }
}
// How strongly one frequency is present: 0 is none, 1 is a pure tone. Uses the loudest 100 ms windows.
export function tone(s, f) {
  const N = 800, r = []; for (let o = 0; o + N <= s.length; o += N) { let a = 0, b = 0, e = 0; for (let i = 0; i < N; i++) { const v = s[o + i], p = 2 * Math.PI * f * i / 8000; a += v * Math.cos(p); b += v * Math.sin(p); e += v * v; } r.push(e > N * 900 ? 2 * (a * a + b * b) / (N * e) : 0); }
  r.sort((x, y) => y - x); return r.length ? r[Math.floor(r.length / 5)] : 0;
}
export const rms = s => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / (s.length || 1));
// Best normalized correlation of a 1.2 s snippet against a reference recording. 1 is identical audio.
export function match(snip, ref) {
  // Finds the last 1.2 seconds heard inside a recording. A short window finds candidates, the full window confirms them.
  const n = Math.min(9600, snip.length), k = 2000; if (snip.length < 9000) return 0; const x = snip.subarray(snip.length - n), y = x.subarray(n - k); let ex = 0, ey = 0; for (const v of x) ex += v * v; for (const v of y) ey += v * v; if (ex < n * 100 || ey < k * 100) return 0;
  let best = 0, er = 0; for (let i = 0; i < k; i++) er += ref[n - k + i] ** 2;
  for (let o = 0; o + n < ref.length; o++) {
    const q = o + n - k; if (er > k * 25) { let d = 0; for (let i = 0; i < k; i += 5) d += y[i] * ref[q + i];
      if (5 * d > .7 * Math.sqrt(ey * er)) { let f = 0, e = 0; for (let i = 0; i < n; i++) { f += x[i] * ref[o + i]; e += ref[o + i] ** 2; } const c = f / Math.sqrt(ex * e); if (c > best) best = c; if (best > .95) return best; } }
    er += ref[q + k] ** 2 - ref[q] ** 2;
  }
  return best;
}
export const wav = b => { let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4); const n = b.readUInt32LE(o + 4); return new Int16Array(b.buffer.slice(b.byteOffset + o + 8, b.byteOffset + o + 8 + (n - n % 2))); };

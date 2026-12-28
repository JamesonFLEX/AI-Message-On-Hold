import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { cfg, secure } from './config.js';
import { db, all, get, run } from './db.js';
import { sessionOf } from './auth.js';
import { handle } from './api.js';
import { ami, bus, snapshot, pbx, applyConfig } from './callstate.js';
import { installDefaults, syncAll } from './audio.js';
import { weekly } from './brain.js';
import { installPrompts, cleanup } from './storephone.js';
const web = path.join(cfg.root, 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
const HEAD = { 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'" + (secure ? ' wss://' + new URL(cfg.origin).host : ' ws:') + "; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin', ...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };
const ipOf = req => { const a = req.socket.remoteAddress || ''; return /^(::ffff:)?127\.|^::1$/.test(a) && req.headers['x-forwarded-for'] ? req.headers['x-forwarded-for'].split(',').at(-1).trim() : a; };
const reader = req => max => new Promise((ok, no) => { const b = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(Object.assign(Error('That file is too large.'), { status: 413 })); req.resume(); } else b.push(d); }); req.on('end', () => ok(Buffer.concat(b))); req.on('error', no); });
function send(req, res, file) {
  let st; try { st = fs.statSync(file); if (!st.isFile()) throw 0; } catch { res.writeHead(404, HEAD).end('Not found'); return; }
  const h = { ...HEAD, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.startsWith(web) ? 'no-cache' : 'private, no-store', 'Accept-Ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let a = 0, z = st.size - 1, code = 200;
  if (m && (m[1] || m[2])) { a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]); if (m[1] && m[2]) z = Math.min(z, +m[2]); if (a > z) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end(); return; } code = 206; h['Content-Range'] = `bytes ${a}-${z}/${st.size}`; }
  h['Content-Length'] = z - a + 1; res.writeHead(code, h); if (req.method === 'HEAD') return res.end(); fs.createReadStream(file, { start: a, end: z }).on('error', () => res.destroy()).pipe(res);
}
const server = http.createServer(async (req, res) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { return res.writeHead(400).end(); }
  if (url.pathname === '/healthz') { let ok = true; try { get('SELECT 1 AS x'); } catch { ok = false; } const good = ok && pbx.up; return res.writeHead(good ? 200 : 503, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: good, database: ok, phoneServer: pbx.up })); }
  if (url.pathname.startsWith('/api/')) {
    try {
      const { result, cookie } = await handle(req, url, ipOf(req), reader(req));
      if (result?.sendFile) return send(req, res, result.sendFile);
      res.writeHead(200, { ...HEAD, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) }).end(JSON.stringify(result));
    } catch (e) { if (!e.status) console.error(req.method, url.pathname, e); if (!res.headersSent) res.writeHead(e.status || 500, { ...HEAD, 'Content-Type': 'application/json' }).end(JSON.stringify({ error: e.status ? e.message : 'Something went wrong on our side. Try again.' })); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  let p; try { p = path.normalize(decodeURIComponent(url.pathname)); } catch { return res.writeHead(400).end(); }
  const file = path.join(web, p === '/' ? 'index.html' : p); if (!file.startsWith(web + path.sep)) return res.writeHead(404).end(); send(req, res, file);
});
server.requestTimeout = 120000; server.headersTimeout = 15000;
// Two sockets: /live pushes queue state, /sip is a tunnel to Asterisk. Both require a signed-in session.
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 }), live = new Set(), tunnels = new Set();
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {}); const no = c => { sock.end(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); };
  if (req.headers.origin !== cfg.origin) return no('403 Forbidden');
  const s = sessionOf(req); if (!s) return no('401 Unauthorized'); const url = new URL(req.url, 'http://x');
  if (url.pathname === '/live') {
    const t = s.user.role === 'admin' ? +url.searchParams.get('restaurant') || 0 : s.user.tenant_id;
    return wss.handleUpgrade(req, sock, head, ws => { Object.assign(ws, { t, uid: s.user.id, hash: s.hash, alive: true }); live.add(ws); ws.on('pong', () => ws.alive = true); ws.on('message', () => {}); ws.on('close', () => live.delete(ws)); ws.on('error', () => {}); if (t) ws.send(JSON.stringify(snapshot(t))); });
  }
  if (url.pathname === '/sip' && s.user.tenant_id) {
    const up = net.connect(cfg.astWs.port, cfg.astWs.host, () => {
      const h = ['GET /ws HTTP/1.1', `Host: ${cfg.astWs.host}:${cfg.astWs.port}`, 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Protocol: sip'];
      for (const k of ['sec-websocket-key', 'sec-websocket-version']) h.push(`${k}: ${String(req.headers[k]).replace(/[\r\n]/g, '')}`);
      up.write(h.join('\r\n') + '\r\n\r\n'); if (head.length) up.write(head); sock.pipe(up).pipe(sock);
    });
    // One phone per employee: opening the app on a second device takes over and tells the first one.
    const dev = (url.searchParams.get('device') || '').slice(0, 40), tun = { sock, uid: s.user.id, t: s.user.tenant_id, hash: s.hash, dev };
    for (const o of tunnels) if (o.uid === tun.uid && o.dev !== dev) { for (const w of live) if (w.uid === tun.uid) w.send(JSON.stringify({ moved: dev })); o.sock.destroy(); }
    tunnels.add(tun);
    const end = () => { tunnels.delete(tun); sock.destroy(); up.destroy(); }; up.on('error', () => { if (!sock.bytesWritten) no('502 Bad Gateway'); end(); }); up.on('close', end); sock.on('close', end); sock.setKeepAlive(true, 15000); return;
  }
  no('404 Not Found');
});
const kick = f => { for (const w of live) if (f(w)) w.close(4001); for (const t of tunnels) if (f(t)) t.sock.destroy(); };
bus.on('session-end', h => kick(x => x.hash === h)); bus.on('user-end', u => kick(x => x.uid === u)); bus.on('tenant-end', t => kick(x => x.t === t));
bus.on('change', t => { let m; for (const w of live) if (w.t === t && w.readyState === 1) w.send(m ??= JSON.stringify(snapshot(t))); });
setInterval(() => { for (const w of live) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 20000);
let lastAlert = 0;
bus.on('fault', text => { console.error('ALERT', text); if (cfg.alertUrl && Date.now() - lastAlert > 6e4) { lastAlert = Date.now(); fetch(cfg.alertUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'AI Message On Hold: ' + text }), signal: AbortSignal.timeout(10000) }).catch(() => {}); } });
function retention() {
  const now = Date.now();
  for (const v of all('SELECT * FROM voicemails WHERE created_at<?', now - cfg.vmDays * 864e5)) fs.rmSync(path.join(cfg.vmDir, path.basename(v.uniqueid) + '.wav'), { force: true });
  run('DELETE FROM voicemails WHERE created_at<?', now - cfg.vmDays * 864e5);
  run("UPDATE orders SET caller='', customer='' WHERE created_at<? AND customer!=''", now - cfg.callDays * 864e5); run("UPDATE calls SET caller='', caller_name='' WHERE started_at<? AND caller!=''", now - cfg.callDays * 864e5); // keep counts, drop caller identity
  cleanup(); run('DELETE FROM audit WHERE ts<?', now - cfg.auditDays * 864e5); run('DELETE FROM sessions WHERE expires_at<?', now); run('DELETE FROM invites WHERE expires_at<?', now);
}
await installDefaults(); await installPrompts(); await syncAll(); await applyConfig(); ami.start(); retention();
setInterval(syncAll, 60000); setInterval(retention, 6 * 36e5); setInterval(weekly, 36e5);
server.listen(cfg.port, cfg.bind, () => console.log(`AI Message On Hold 0.5.0 on ${cfg.bind}:${cfg.port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { ami.stop(); server.close(); db.close(); process.exit(0); });
process.on('unhandledRejection', e => console.error('unhandled', e));

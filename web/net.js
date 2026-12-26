// Live connection to the server. The public demo swaps this one file for an in-browser simulation.
export const DEMO = false;
export async function req(method, url, body, restaurant) {
  const raw = body instanceof Blob;
  let r; try { r = await fetch(url, { method, headers: { ...(restaurant ? { 'x-restaurant': restaurant } : {}), ...(body !== undefined ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); }
  catch { throw Error('No connection. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(j.error || 'Something went wrong.'), { status: r.status }); return j;
}
export const mediaUrl = (url, restaurant) => url + (restaurant ? `?restaurant=${restaurant}` : '');
export function live(restaurant, onState, onLink) {
  let ws, stop = false, wait = 500, t;
  const go = () => {
    ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/live${restaurant ? '?restaurant=' + restaurant : ''}`);
    ws.onopen = () => { wait = 500; onLink(true); };
    ws.onmessage = e => onState(JSON.parse(e.data));
    ws.onclose = e => { onLink(false); if (stop) return; if (e.code === 4001) return location.reload(); t = setTimeout(go, wait); wait = Math.min(wait * 1.7, 8000); };
  };
  const nudge = () => { if (!stop && ws.readyState > 1) { clearTimeout(t); go(); } };
  addEventListener('online', nudge); go();
  return () => { stop = true; clearTimeout(t); removeEventListener('online', nudge); ws.close(); };
}
export const deviceId = (() => { try { return sessionStorage.device ||= crypto.randomUUID(); } catch { return Math.random().toString(36).slice(2); } })();
// Browsers hide local addresses behind "xyz.local" names that a phone server cannot resolve. With only those listed,
// Asterisk ends connection checks at once and the call has no sound. An unroutable documentation address keeps the
// checks open for the moment it takes the browser's own packets to reveal its real address.
// The same trick lets us answer immediately instead of waiting for address discovery, so callers hear "hello" right away.
export const fixCandidates = sdp => (/^a=candidate:/m.test(sdp) ? sdp : sdp.replace(/^(a=ice-pwd:.*\r\n)/m, (_, l) => l + 'a=candidate:1 1 udp 2113937151 0.local 9 typ host\r\n')).replace(/^(a=candidate:\S+ \d+ udp \d+ )\S+\.local( \d+)/gim, (_, a, b) => a + '203.0.113.1' + b)
  // "0.0.0.0" is the old way of saying "I am on hold". Asterisk would believe it and then ignore the real Hold button.
  .replace(/^c=IN IP4 0\.0\.0\.0/gim, 'c=IN IP4 203.0.113.1');
// The employee's softphone: registers over the signed-in connection, answers, holds, mutes, reconnects.
export class Phone {
  constructor(audio, onChange) { Object.assign(this, { audio, onChange, link: 'off', call: null, retry: 0 }); }
  set(p) { Object.assign(this, p); this.onChange(this); }
  async start() {
    if (this.on) return; this.on = true; this.set({ link: 'connecting', moved: false, error: null });
    try {
      this.SIP ||= await import('./vendor/sip.js'); const S = this.SIP, c = await req('GET', '/api/phone');
      if (!this.on) return;
      const uri = S.UserAgent.makeURI(`sip:${c.user}@${c.domain}`);
      const ua = this.ua = new S.UserAgent({ uri, authorizationUsername: c.user, authorizationPassword: c.password, contactName: c.user, logLevel: 'error', userAgentString: 'AIMOH/0.3',
        transportOptions: { server: `${location.origin.replace(/^http/, 'ws')}/sip?device=${deviceId}`, connectionTimeout: 8, keepAliveInterval: 15 },
        sessionDescriptionHandlerFactory: (session, options) => { const d = S.Web.defaultSessionDescriptionHandlerFactory()(session, options), get = d.getDescription.bind(d); d.getDescription = async (...a) => { const r = await get(...a); r.body = fixCandidates(r.body); return r; }; return d; },
        sessionDescriptionHandlerFactoryOptions: { iceGatheringTimeout: 40, peerConnectionConfiguration: { iceServers: c.ice, bundlePolicy: 'max-bundle' } },
        delegate: { onInvite: i => this.incoming(i), onDisconnect: () => { if (this.ua === ua) this.lost(); } } });
      const reg = this.reg = new S.Registerer(ua, { expires: 120, refreshFrequency: 70 });
      reg.stateChange.addListener(s => { if (this.reg === reg && s === 'Unregistered' && this.link === 'ready') this.lost(); });
      await ua.start(); if (this.ua === ua) await this.register();
    } catch (e) { console.warn('phone', e.message); this.lost(); }
  }
  // Success is taken from the server's reply, not from the library's state, which does not change on a re-registration.
  register() { const reg = this.reg; return reg.register({ requestDelegate: { onAccept: () => { if (this.reg === reg) { this.retry = 0; this.set({ link: 'ready' }); } }, onReject: r => { if (this.reg !== reg) return; this.set({ error: `The phone server refused this sign-in (${r.message.statusCode}).` }); this.lost(); } } }); }
  lost() {
    if (!this.on || this.timer) return; if (!this.call) this.set({ link: 'connecting' }); else this.set({ link: 'reconnecting' });
    const d = Math.min(15000, 600 * 1.6 ** this.retry++) * (0.8 + Math.random() * .4);
    this.timer = setTimeout(async () => {
      this.timer = null; if (!this.on) return;
      // During a call the audio path can outlive the signaling socket, so reconnect it instead of starting over.
      if (this.call && this.ua && this.retry < 8) { try { await this.ua.reconnect(); await this.register(); return; } catch { return this.lost(); } }
      this.dispose(); this.on = false; this.start();
    }, d);
  }
  poke() { if (this.on && this.link !== 'ready' && this.timer) { clearTimeout(this.timer); this.timer = null; this.retry = 0; this.lost(); } }
  dispose() { const { ua, reg } = this; this.ua = this.reg = null; if (this.call) this.over(); reg?.dispose?.().catch(() => {}); ua?.stop().catch(() => {}); }
  async stop(p = {}) { this.on = false; clearTimeout(this.timer); this.timer = null; const r = this.reg; try { if (r?.state === 'Registered') await r.unregister(); } catch {} this.dispose(); this.set({ link: 'off', ...p }); }
  incoming(inv) {
    if (this.call) return void inv.reject({ statusCode: 486 });
    const id = inv.remoteIdentity; this.call = { inv, state: 'ringing', caller: id.uri.user, name: id.displayName, held: false, muted: false };
    inv.stateChange.addListener(s => {
      if (this.call?.inv !== inv) return;
      if (s === 'Established') { const pc = inv.sessionDescriptionHandler.peerConnection, ms = new MediaStream(); pc.getReceivers().forEach(r => r.track && ms.addTrack(r.track)); this.audio.srcObject = ms; this.audio.play().catch(() => this.set({ error: 'Tap the screen once to turn on sound.' })); this.call.state = 'talking'; this.call.since = Date.now(); this.onChange(this); }
      if (s === 'Terminated') this.over();
    }); this.onChange(this);
  }
  over() { this.call = null; this.audio.srcObject = null; this.onChange(this); }
  async answer() { const c = this.call; if (c?.state !== 'ringing') return; c.state = 'answering'; this.onChange(this); try { await c.inv.accept({ sessionDescriptionHandlerOptions: { constraints: { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false } } }); } catch (e) { if (c.inv.state === 'Initial') c.inv.reject().catch(() => {}); this.over(); this.set({ error: e.name === 'NotAllowedError' ? 'Microphone is blocked. Allow it in your browser settings, then try again.' : 'Could not answer: ' + e.message }); } }
  decline() { this.call?.inv.reject({ statusCode: 486 }).catch(() => {}); }
  end() { const c = this.call; if (!c) return; if (c.inv.state === 'Established') c.inv.bye().catch(() => this.over()); else this.decline(); }
  mute() { const c = this.call; if (c?.state !== 'talking') return; c.muted = !c.muted; this.track(); this.onChange(this); }
  track() { const c = this.call; c.inv.sessionDescriptionHandler.peerConnection.getSenders().forEach(s => { if (s.track) s.track.enabled = !c.muted && !c.held; }); }
  hold() {
    const c = this.call; if (c?.state !== 'talking' || c.busy) return Promise.resolve(); const to = !c.held; c.busy = true; this.onChange(this);
    return new Promise(done => {
      const fin = (ok, m) => { c.busy = false; if (ok) { c.held = to; this.track(); } else this.error = m; this.onChange(this); done(ok); };
      c.inv.sessionDescriptionHandlerOptionsReInvite = { hold: to };
      c.inv.invite({ requestDelegate: { onAccept: () => fin(true), onReject: () => fin(false, 'Hold did not go through. Try again.') } }).catch(() => fin(false, 'Hold did not go through. Try again.'));
    });
  }
}

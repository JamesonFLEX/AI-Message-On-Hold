import path from 'node:path';
const e = process.env;
const root = path.resolve(import.meta.dirname, '..');
const data = path.resolve(e.DATA_DIR || path.join(root, 'data'));
export const cfg = {
  root, data,
  port: +(e.PORT || 3000),
  bind: e.BIND || '127.0.0.1',
  origin: (e.PUBLIC_ORIGIN || 'http://localhost:3000').replace(/\/$/, ''),
  sipHost: e.SIP_HOST || new URL(e.PUBLIC_ORIGIN || 'http://localhost').hostname,
  secret: e.APP_SECRET || '',
  ami: { host: e.AMI_HOST || '127.0.0.1', port: +(e.AMI_PORT || 5038), user: e.AMI_USER || 'aimoh', secret: e.AMI_SECRET || '' },
  astWs: { host: e.AST_WS_HOST || '127.0.0.1', port: +(e.AST_WS_PORT || 8088) },
  genDir: e.PBX_GEN_DIR || path.join(data, 'pbx'),
  // Directories exactly as Asterisk sees them. In Docker both containers mount the same paths.
  mohDir: e.MOH_DIR || path.join(data, 'moh'),
  promptDir: e.PROMPT_DIR || path.join(data, 'prompts'),
  assetDir: path.join(data, 'assets'),
  aiSipUri: /^sips?:[\w.+-]+@[\w.:-]+(;transport=(tls|tcp|udp))?$/.test(e.AI_SIP_URI || '') ? e.AI_SIP_URI : '',
  turn: { host: e.TURN_HOST || '', secret: e.TURN_SECRET || '' },
  vapid: { pub: e.VAPID_PUBLIC || '', priv: e.VAPID_PRIVATE || '', contact: e.VAPID_CONTACT || '' },
  eleven: { key: e.ELEVENLABS_API_KEY || '', voice: e.ELEVENLABS_VOICE_ID || '', voices: Object.fromEntries((e.ELEVENLABS_VOICES || '').split(',').map(x => x.split(':').map(y => y.trim())).filter(x => x[0] && x[1])), monthlyChars: +(e.TTS_MONTHLY_CHARS || 5000) },
  stripe: { key: e.STRIPE_SECRET_KEY || '', webhook: e.STRIPE_WEBHOOK_SECRET || '', price: e.STRIPE_PRICE_ID || '' },
  alertUrl: e.ALERT_WEBHOOK_URL || '',
  callDays: +(e.RETAIN_CALL_DAYS || 180), auditDays: +(e.RETAIN_AUDIT_DAYS || 365),
};
if (cfg.secret.length < 32) { console.error('APP_SECRET must be set to at least 32 random characters. See .env.example.'); process.exit(1); }
export const secure = cfg.origin.startsWith('https://');

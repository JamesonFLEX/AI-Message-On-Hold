import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cfg } from './config.js';
import { all, get, run, audit } from './db.js';
import { applyConfig } from './callstate.js';
const ex = promisify(execFile);
const ff = (args, timeout = 120000) => ex('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout, maxBuffer: 1 << 20 });
const FORMATS = /^(wav|mp3|flac|ogg|aac|aiff|mov,mp4|matroska,webm|w64)/;
const SAFE = ['-protocol_whitelist', 'file'];
export const newFile = ext => crypto.randomBytes(12).toString('hex') + ext;
export const assetPath = f => path.join(cfg.assetDir, path.basename(f));
export async function seconds(file) { const { stdout } = await ex('ffprobe', ['-v', 'error', ...SAFE, '-show_entries', 'format=duration,format_name', '-of', 'json', file], { timeout: 20000 }); const f = JSON.parse(stdout).format; return { s: +f.duration || 0, fmt: f.format_name }; }
const bad = m => Object.assign(Error(m), { status: 400 });
// Decode anything we accept to one clean internal format. The uploaded original is never served or kept.
export async function ingest(buf, kind) {
  const tmp = path.join(cfg.assetDir, newFile('.upload')), out = newFile('.wav');
  await fsp.writeFile(tmp, buf, { mode: 0o600 });
  try {
    const probe = await seconds(tmp).catch(() => null);
    if (!probe || !FORMATS.test(probe.fmt)) throw bad('That file is not audio we can read. Use MP3, WAV, M4A, OGG or FLAC.');
    const max = kind === 'music' ? 900 : 180;
    const clean = kind === 'music' ? 'anull' : 'highpass=f=120,silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse';
    // Loudness first, so every voiceover lands at the same level no matter who recorded it.
    await ff([...SAFE, '-i', tmp, '-vn', '-t', String(max), '-af', `aresample=48000,aformat=channel_layouts=mono,${clean},loudnorm=I=${kind === 'music' ? -20 : -17}:TP=-2:LRA=9`, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', assetPath(out)]).catch(() => { throw bad('That audio could not be processed. Try exporting it again as MP3 or WAV.'); });
    const { s } = await seconds(assetPath(out));
    if (!(s > 0.4)) { fs.rmSync(assetPath(out), { force: true }); throw bad('That recording is silent or too short.'); }
    return { file: out, seconds: s };
  } finally { fs.rmSync(tmp, { force: true }); }
}
export const ttsMode = () => cfg.eleven.key && cfg.eleven.voice ? 'elevenlabs' : 'draft';
export async function speak(text, tenantId) {
  if (ttsMode() === 'draft') {
    const tmp = path.join(cfg.assetDir, newFile('.tts.wav'));
    const p = ex('espeak-ng', ['-v', 'en-us', '-s', '155', '-w', tmp, '--stdin'], { timeout: 30000 }); p.child.stdin.end(text); await p;
    try { return await fsp.readFile(tmp); } finally { fs.rmSync(tmp, { force: true }); }
  }
  const month = new Date().toISOString().slice(0, 7), used = get('SELECT chars FROM tts_usage WHERE tenant_id=? AND month=?', tenantId, month)?.chars || 0;
  if (used + text.length > cfg.eleven.monthlyChars) throw bad(`This restaurant has used its ${cfg.eleven.monthlyChars} AI voice characters for the month. Upload or record a voiceover instead.`);
  const pick = get('SELECT b.voice v FROM tenants t JOIN businesses b ON b.id=t.business_id WHERE t.id=?', tenantId)?.v;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.eleven.voices[pick] || cfg.eleven.voice)}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': cfg.eleven.key, 'content-type': 'application/json' }, body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw Object.assign(Error(`The AI voice service returned an error (${r.status}).`), { status: 502 });
  run('INSERT INTO tts_usage VALUES (?,?,?) ON CONFLICT DO UPDATE SET chars=chars+excluded.chars', tenantId, month, text.length);
  return Buffer.from(await r.arrayBuffer());
}
// Short spoken lines for staff, made on this server at no cost. Text goes in through stdin, never as part of a command.
export async function readout(text, out) {
  const tmp = path.join(cfg.assetDir, newFile('.say.wav')); const p = ex('espeak-ng', ['-v', 'en-us', '-s', '145', '-g', '4', '-w', tmp, '--stdin'], { timeout: 30000 }); p.child.stdin.end(String(text).replace(/[<>&]/g, ' ')); await p;
  try { await ff(['-i', tmp, '-af', PHONE, '-ar', '8000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', out + '.new']); await fsp.rename(out + '.new', out); } finally { fs.rmSync(tmp, { force: true }); }
}
const PHONE = 'highpass=f=180,lowpass=f=3400,alimiter=limit=0.8:level=false,aresample=8000';
// Turns one short reminder into ten minutes of it, said every 20 seconds.
export async function remind(f) { await ff(['-i', f, '-af', 'apad,atrim=0:20,aloop=loop=29:size=160000', '-ar', '8000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', f + '.new']); await fsp.rename(f + '.new', f); }
// Music bed that loops under the messages and dips smoothly while each one plays.
export async function mix({ music, voices, before, between, after, musicVol, voiceVol, duck }, out) {
  let t = before; const spots = voices.map(v => { const a = t; t += v.seconds + between; return [a, a + v.seconds]; });
  const total = voices.length ? t - between + after : Math.min(music?.seconds || 60, 300);
  const args = [], f = [];
  if (music) {
    args.push('-stream_loop', '-1', '-i', assetPath(music.file));
    const dip = spots.map(([a, b]) => `clip((t-${(a - .7).toFixed(3)})/0.7,0,1)*clip((${(b + .9).toFixed(3)}-t)/0.9,0,1)`).join('+') || '0';
    f.push(`[0:a]atrim=0:${total},asetpts=N/SR/TB,volume='${musicVol}*(1-${duck}*(${dip}))':eval=frame,afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, total - 1.2)}:d=1.2[m]`);
  } else { args.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=mono`); f.push(`[0:a]atrim=0:${total}[m]`); }
  voices.forEach((v, i) => { args.push('-i', assetPath(v.file)); f.push(`[${i + 1}:a]volume=${voiceVol},adelay=${Math.round(spots[i][0] * 1000)}:all=1[v${i}]`); });
  f.push(`[m]${voices.map((_, i) => `[v${i}]`).join('')}amix=inputs=${voices.length + 1}:duration=first:normalize=0,${PHONE}[o]`);
  await ff([...args, '-filter_complex', f.join(';'), '-map', '[o]', '-t', String(total), '-ar', '8000', '-ac', '1', '-c:a', 'pcm_s16le', out]);
  return total;
}
const DEFAULTS = { greeting: 'default-greeting.wav', closed: 'default-closed.wav', overflow: 'default-overflow.wav', holiday: 'default-closed.wav', music: 'default-music.wav' };
const def = async k => ({ file: DEFAULTS[k], seconds: (await seconds(assetPath(DEFAULTS[k]))).s });
export async function installDefaults() {
  const src = path.join(cfg.root, 'server', 'defaults');
  for (const f of Object.values(DEFAULTS)) if (!fs.existsSync(assetPath(f))) fs.copyFileSync(path.join(src, f), assetPath(f));
  for (const f of ['ai-notice.wav', 'goodbye.wav']) { const to = path.join(cfg.promptDir, f); if (!fs.existsSync(to)) fs.copyFileSync(path.join(src, f), to); }
}
export const localDay = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
export function liveAudio(t, day = localDay(t.timezone)) {
  const rows = all('SELECT * FROM audio_assets WHERE tenant_id=? AND live=1 AND (starts_on IS NULL OR starts_on<=?) AND (ends_on IS NULL OR ends_on>=?) ORDER BY sort, id', t.id, day, day);
  const last = k => rows.filter(r => r.kind === k).at(-1), specials = rows.filter(r => r.kind === 'special');
  return { greeting: last('greeting'), closed: last('closed'), holiday: last('holiday') || last('closed'), overflow: last('overflow'), music: rows.find(r => r.kind === 'music' && r.id === t.music_id) || last('music'),
    answer: specials.filter(s => s.play_on !== 'hold'), hold: specials.filter(s => s.play_on !== 'answer') };
}
const locks = new Map();
// Builds and publishes the audio callers actually hear. Runs after every change and every minute for scheduled dates.
// It does nothing when the right audio is already on the phone line.
export function syncAudio(tenantId, force = false, reload = true) {
  const p = (locks.get(tenantId) || Promise.resolve()).catch(() => {}).then(() => doSync(tenantId, force, reload));
  locks.set(tenantId, p); return p;
}
// Publishes to many stores with one reload at the end. Stores with the same message share the finished mix, so 100 stores take seconds.
export async function syncMany(ids) {
  const failed = []; let any = false; for (const id of ids) await syncAudio(id, false, false).then(x => any ||= x, () => failed.push(id));
  if (any) await applyConfig(['res_musiconhold.so']).catch(e => console.error('hold audio reload', e.message)); return failed;
}
async function doSync(id, force, reload = true) {
  const t = get("SELECT * FROM tenants WHERE id=? AND status!='suspended'", id); if (!t) return false;
  const a = liveAudio(t), key = x => x ? x.file : 'default';
  const sig = crypto.createHash('sha256').update(JSON.stringify([3, ...['greeting', 'closed', 'holiday', 'overflow', 'music'].map(k => key(a[k])), a.answer.map(key), a.hold.map(key), t.answer_mode, t.gap_before, t.gap_between, t.gap_after, t.music_vol, t.voice_vol, t.duck])).digest('hex').slice(0, 16);
  const md = path.join(cfg.mohDir, `t${id}`), pd = path.join(cfg.promptDir, `t${id}`), loop = path.join(md, `hold-${sig}.wav`);
  if (!force && t.audio_sig === sig && fs.existsSync(loop) && fs.existsSync(path.join(pd, 'answer.wav'))) return false;
  await fsp.mkdir(md, { recursive: true }); await fsp.mkdir(pd, { recursive: true });
  try {
    const peer = !force && get("SELECT id,audio_seconds s FROM tenants WHERE audio_sig=? AND id!=? AND status!='suspended' LIMIT 1", sig, id);
    let secs = 0; if (peer) try {
      const pm = path.join(cfg.mohDir, `t${peer.id}`, `hold-${sig}.wav`), pp = path.join(cfg.promptDir, `t${peer.id}`), tmp = '.' + sig;
      await fsp.copyFile(pm, loop + '.new'); for (const k of ['answer', 'closed', 'holiday', 'overflow']) await fsp.copyFile(path.join(pp, k + '.wav'), path.join(pd, k + tmp));
      if (get('SELECT audio_sig s FROM tenants WHERE id=?', peer.id)?.s === sig) { for (const k of ['answer', 'closed', 'holiday', 'overflow']) await fsp.rename(path.join(pd, k + tmp), path.join(pd, k + '.wav')); await fsp.rename(loop + '.new', loop); secs = peer.s; }
      else { await fsp.rm(loop + '.new', { force: true }); for (const k of ['answer', 'closed', 'holiday', 'overflow']) await fsp.rm(path.join(pd, k + tmp), { force: true }); }
    } catch { secs = 0; }
    if (!secs) {
    const mixOpts = { musicVol: t.music_vol, voiceVol: t.voice_vol, duck: t.duck }, music = a.music || await def('music');
    const tmp = path.join(cfg.assetDir, `sync-${id}-`); secs = await mix({ music, voices: a.hold, before: t.gap_before, between: t.gap_between, after: t.gap_after, ...mixOpts }, tmp + 'hold.wav');
    await mix({ music: null, voices: [a.greeting || await def('greeting'), ...a.answer], before: 0.1, between: 0.6, after: 0.3, ...mixOpts }, tmp + 'answer.wav');
    for (const k of ['closed', 'holiday', 'overflow']) await mix({ music: null, voices: [a[k] || await def(k)], before: 0.1, between: 0, after: 0.2, ...mixOpts }, tmp + k + '.wav');
    const put = async (from, to) => { await fsp.copyFile(from, to + '.new'); await fsp.rename(to + '.new', to); await fsp.rm(from); };
    for (const k of ['answer', 'closed', 'holiday', 'overflow']) await put(tmp + k + '.wav', path.join(pd, k + '.wav'));
    await put(tmp + 'hold.wav', loop);
    }
    // Callers already listening keep their open file; new callers get the new one.
    for (const f of await fsp.readdir(md)) if (path.join(md, f) !== loop) await fsp.rm(path.join(md, f), { force: true });
    run('UPDATE tenants SET audio_sig=?, audio_at=?, audio_seconds=?, audio_error=NULL WHERE id=?', sig, Date.now(), secs, id);
    audit({ tenantId: id }, 'audio.live', `${a.hold.length} on hold, ${a.answer.length} at answer`);
  } catch (e) { run('UPDATE tenants SET audio_error=? WHERE id=?', String(e.message).slice(0, 200), id); throw e; }
  if (reload) await applyConfig(['res_musiconhold.so']).catch(e => console.error('hold audio reload', e.message));
  return true;
}
export async function syncAll() { for (const t of all("SELECT id FROM tenants WHERE status!='suspended'")) await syncAudio(t.id).catch(e => console.error('audio', t.id, e.message)); }
export function dropFile(file) { if (!Object.values(DEFAULTS).includes(file) && !get('SELECT 1 FROM audio_assets WHERE file=? UNION ALL SELECT 1 FROM audio_versions WHERE file=? LIMIT 1', file, file)) fs.rmSync(assetPath(file), { force: true }); }

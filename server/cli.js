// Usage: node server/cli.js admin "Name" email@example.com   -> prints a one-time setup link (never a password)
//        node server/cli.js prompts                           -> re-records system prompts with the configured AI voice
//        node server/cli.js vapid                             -> prints push notification keys for .env
import fs from 'node:fs';
import path from 'node:path';
const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'vapid') { const k = (await import('web-push')).generateVAPIDKeys(); console.log(`VAPID_PUBLIC=${k.publicKey}\nVAPID_PRIVATE=${k.privateKey}`); process.exit(0); }
const { get, run, audit } = await import('./db.js'), { createInvite } = await import('./auth.js');
if (cmd === 'admin' && a && b?.includes('@')) {
  let u = get('SELECT * FROM users WHERE email=?', b); if (u && u.role !== 'admin') { console.error('That email belongs to a restaurant account.'); process.exit(1); }
  if (!u) { run("INSERT INTO users (role,name,email,created_at) VALUES ('admin',?,?,?)", a, b.toLowerCase(), Date.now()); u = get('SELECT * FROM users WHERE email=?', b); }
  audit({}, 'admin.invite', b); console.log('Open this one-time link within 3 days to choose a password:\n' + createInvite(u.id)); process.exit(0);
}
if (cmd === 'prompts') {
  const { speak, ingest, assetPath, ttsMode } = await import('./audio.js'), { cfg } = await import('./config.js'), { execFileSync } = await import('node:child_process');
  if (ttsMode() !== 'elevenlabs') { console.error('Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID first.'); process.exit(1); }
  const L = { 'default-greeting': 'Thank you for calling. Please hold for the next available team member. Press any key to skip this message.', 'default-closed': "Thank you for calling. We're currently closed.", 'default-overflow': 'Thank you for your patience. Our team is still helping other guests.', 'leave-message': "Please leave your name and number after the tone, and we'll call you back. Your message will be recorded.", 'ai-notice': "You're about to speak with an automated AI assistant. This call may be transcribed. Ask for a team member at any time.", goodbye: 'Goodbye.' };
  for (const [k, text] of Object.entries(L)) { const f = await ingest(await speak(text, 0), 'greeting'); if (k.startsWith('default')) fs.renameSync(assetPath(f.file), assetPath(k + '.wav')); else { execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', '-i', assetPath(f.file), '-ar', '8000', '-ac', '1', path.join(cfg.promptDir, k + '.wav')]); fs.rmSync(assetPath(f.file)); } console.log('recorded', k); }
  run('UPDATE tenants SET audio_sig=NULL'); console.log('Restaurants pick up the new voice within a minute.'); process.exit(0);
}
console.error('Commands: admin "Name" email | prompts | vapid'); process.exit(1);

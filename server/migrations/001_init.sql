CREATE TABLE tenants (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  did TEXT UNIQUE,
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('setup','active','suspended')),
  max_calls INTEGER NOT NULL DEFAULT 50,
  strategy TEXT NOT NULL DEFAULT 'rrmemory' CHECK (strategy IN ('rrmemory','leastrecent','fewestcalls','ringall')),
  ring_timeout INTEGER NOT NULL DEFAULT 20,
  wrapup INTEGER NOT NULL DEFAULT 5,
  max_wait INTEGER NOT NULL DEFAULT 180,
  open_mode TEXT NOT NULL DEFAULT 'auto' CHECK (open_mode IN ('auto','open','closed')),
  no_staff TEXT NOT NULL DEFAULT 'overflow' CHECK (no_staff IN ('overflow','wait')),
  overflow_action TEXT NOT NULL DEFAULT 'voicemail' CHECK (overflow_action IN ('message','voicemail','ai')),
  closed_action TEXT NOT NULL DEFAULT 'message' CHECK (closed_action IN ('message','voicemail','ai')),
  ai_enabled INTEGER NOT NULL DEFAULT 0,
  answer_mode TEXT NOT NULL DEFAULT 'message_first' CHECK (answer_mode IN ('message_first','busy_only')),
  music_id INTEGER,
  gap_before REAL NOT NULL DEFAULT 5, gap_between REAL NOT NULL DEFAULT 12, gap_after REAL NOT NULL DEFAULT 5,
  music_vol REAL NOT NULL DEFAULT 0.5, voice_vol REAL NOT NULL DEFAULT 1.0, duck REAL NOT NULL DEFAULT 0.65,
  audio_sig TEXT, audio_at INTEGER, audio_seconds REAL, audio_error TEXT,
  external_id TEXT UNIQUE, group_tag TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '', contact_phone TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 4900,
  included_minutes INTEGER NOT NULL DEFAULT 2000,
  overage_millicents INTEGER NOT NULL DEFAULT 2000,
  billing_status TEXT NOT NULL DEFAULT 'pilot',
  stripe_customer TEXT, stripe_subscription TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE hours (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  dow INTEGER NOT NULL CHECK (dow BETWEEN 0 AND 6), open TEXT NOT NULL, close TEXT NOT NULL
);
CREATE TABLE closures (
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  day TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', PRIMARY KEY (tenant_id, day)
);
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin','owner','manager','employee')),
  name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT, active INTEGER NOT NULL DEFAULT 1,
  sip_version INTEGER NOT NULL DEFAULT 1,
  available INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  CHECK ((role = 'admin') = (tenant_id IS NULL))
);
CREATE INDEX users_tenant ON users(tenant_id);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, ip TEXT, agent TEXT
);
CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE calls (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  uniqueid TEXT NOT NULL UNIQUE, caller TEXT, caller_name TEXT,
  started_at INTEGER NOT NULL, queued_at INTEGER, answered_at INTEGER, ended_at INTEGER,
  user_id INTEGER, disposition TEXT, missed_offers INTEGER NOT NULL DEFAULT 0, holds INTEGER NOT NULL DEFAULT 0,
  requeues INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX calls_tenant ON calls(tenant_id, started_at);
CREATE TABLE audio_assets (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('music','special','greeting','closed','overflow')),
  name TEXT NOT NULL, file TEXT NOT NULL, seconds REAL NOT NULL, source TEXT NOT NULL,
  script TEXT NOT NULL DEFAULT '', play_on TEXT NOT NULL DEFAULT 'both' CHECK (play_on IN ('answer','hold','both')),
  live INTEGER NOT NULL DEFAULT 1, starts_on TEXT, ends_on TEXT, sort INTEGER NOT NULL DEFAULT 0,
  batch TEXT, rights_note TEXT NOT NULL, rights_user INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX audio_tenant ON audio_assets(tenant_id, kind);
CREATE INDEX audio_batch ON audio_assets(batch);
CREATE TABLE faqs (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  question TEXT NOT NULL, answer TEXT NOT NULL
);
CREATE TABLE voicemails (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  uniqueid TEXT NOT NULL UNIQUE, caller TEXT, seconds REAL, heard INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, sub TEXT NOT NULL
);
CREATE TABLE tts_usage (tenant_id INTEGER NOT NULL, month TEXT NOT NULL, chars INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tenant_id, month));
CREATE TABLE billing_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, tenant_id INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, tenant_id INTEGER, user_id INTEGER,
  action TEXT NOT NULL, detail TEXT, ip TEXT
);
CREATE INDEX audit_tenant ON audit(tenant_id, ts);

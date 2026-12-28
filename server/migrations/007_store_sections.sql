-- Four scripts per store: greeting, on hold, after hours, holiday. The tables are rebuilt so 'holiday' is an allowed kind.
CREATE TABLE audio_new (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('music','special','greeting','closed','overflow','holiday')),
  name TEXT NOT NULL, file TEXT NOT NULL, seconds REAL NOT NULL, source TEXT NOT NULL,
  script TEXT NOT NULL DEFAULT '', play_on TEXT NOT NULL DEFAULT 'both' CHECK (play_on IN ('answer','hold','both')),
  live INTEGER NOT NULL DEFAULT 1, starts_on TEXT, ends_on TEXT, sort INTEGER NOT NULL DEFAULT 0,
  batch TEXT, rights_note TEXT NOT NULL, rights_user INTEGER, created_at INTEGER NOT NULL, price_cents INTEGER, change_id TEXT
);
INSERT INTO audio_new (id,tenant_id,kind,name,file,seconds,source,script,play_on,live,starts_on,ends_on,sort,batch,rights_note,rights_user,created_at,price_cents,change_id)
  SELECT id,tenant_id,kind,name,file,seconds,source,script,play_on,live,starts_on,ends_on,sort,batch,rights_note,rights_user,created_at,price_cents,change_id FROM audio_assets;
CREATE TABLE versions_copy AS SELECT * FROM audio_versions;
DROP TABLE audio_versions;
DROP TABLE audio_assets;
ALTER TABLE audio_new RENAME TO audio_assets;
CREATE INDEX audio_tenant ON audio_assets(tenant_id, kind);
CREATE INDEX audio_batch ON audio_assets(batch);
CREATE INDEX audio_change ON audio_assets(change_id);
CREATE TABLE audio_versions (
  id INTEGER PRIMARY KEY, asset_id INTEGER NOT NULL REFERENCES audio_assets(id) ON DELETE CASCADE,
  name TEXT NOT NULL, script TEXT NOT NULL, file TEXT NOT NULL, seconds REAL NOT NULL, source TEXT NOT NULL, price_cents INTEGER,
  rights_note TEXT NOT NULL, rights_user INTEGER, replaced_at INTEGER NOT NULL, replaced_by INTEGER, change_id TEXT,
  live INTEGER NOT NULL DEFAULT 1, play_on TEXT NOT NULL DEFAULT 'both', starts_on TEXT, ends_on TEXT
);
INSERT INTO audio_versions (id,asset_id,name,script,file,seconds,source,price_cents,rights_note,rights_user,replaced_at,replaced_by,change_id,live,play_on,starts_on,ends_on)
  SELECT id,asset_id,name,script,file,seconds,source,price_cents,rights_note,rights_user,replaced_at,replaced_by,change_id,live,play_on,starts_on,ends_on FROM versions_copy;
DROP TABLE versions_copy;
CREATE INDEX versions_asset ON audio_versions(asset_id, id);
-- A typed message used to play both when answered and on hold. It is the on hold message now. Uploads are left alone.
UPDATE audio_assets SET play_on='hold' WHERE kind='special' AND play_on='both' AND source LIKE '%voice';
-- Hours count only once someone has entered them.
ALTER TABLE tenants ADD COLUMN hours_ok INTEGER NOT NULL DEFAULT 0;
UPDATE tenants SET hours_ok=1 WHERE id IN (SELECT tenant_id FROM audit WHERE action='settings' AND detail LIKE '%hours%');

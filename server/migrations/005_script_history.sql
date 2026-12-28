-- The last few versions of each script, so a wrong change can be undone in one tap.
CREATE TABLE audio_versions (
  id INTEGER PRIMARY KEY, asset_id INTEGER NOT NULL REFERENCES audio_assets(id) ON DELETE CASCADE,
  name TEXT NOT NULL, script TEXT NOT NULL, file TEXT NOT NULL, seconds REAL NOT NULL, source TEXT NOT NULL, price_cents INTEGER,
  rights_note TEXT NOT NULL, rights_user INTEGER, replaced_at INTEGER NOT NULL, replaced_by INTEGER
);
CREATE INDEX versions_asset ON audio_versions(asset_id, id);

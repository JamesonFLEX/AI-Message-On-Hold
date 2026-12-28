-- Businesses own stores. This replaces the outside CRM.
CREATE TABLE businesses (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, website TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '', contact_phone TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  voice TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
ALTER TABLE tenants ADD COLUMN business_id INTEGER REFERENCES businesses(id);
INSERT INTO businesses (name,website,contact_name,contact_phone,contact_email,created_at)
  SELECT name,MAX(website),MAX(contact_name),MAX(contact_phone),MAX(contact_email),MIN(created_at) FROM tenants GROUP BY name COLLATE NOCASE;
UPDATE tenants SET business_id=(SELECT b.id FROM businesses b WHERE b.name=tenants.name COLLATE NOCASE);
CREATE INDEX tenants_business ON tenants(business_id);
-- What changed, when, and who did it, in plain words.
CREATE TABLE history (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  tenant_id INTEGER, place TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, summary TEXT NOT NULL, before TEXT NOT NULL DEFAULT '', after TEXT NOT NULL DEFAULT ''
);
CREATE INDEX history_business ON history(business_id, id);
-- One save can reach many stores. The change id lets all of it be undone together.
ALTER TABLE audio_assets ADD COLUMN change_id TEXT;
ALTER TABLE audio_versions ADD COLUMN change_id TEXT;
ALTER TABLE audio_versions ADD COLUMN live INTEGER NOT NULL DEFAULT 1;
ALTER TABLE audio_versions ADD COLUMN play_on TEXT NOT NULL DEFAULT 'both';
ALTER TABLE audio_versions ADD COLUMN starts_on TEXT;
ALTER TABLE audio_versions ADD COLUMN ends_on TEXT;
CREATE INDEX audio_change ON audio_assets(change_id);

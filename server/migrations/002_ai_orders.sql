ALTER TABLE tenants ADD COLUMN website TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN ai_first INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenants ADD COLUMN ai_orders INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN ai_minutes_cap INTEGER NOT NULL DEFAULT 750;
ALTER TABLE tenants ADD COLUMN prep_minutes INTEGER NOT NULL DEFAULT 20;
ALTER TABLE tenants ADD COLUMN site_read_at INTEGER;
ALTER TABLE tenants ADD COLUMN site_note TEXT;
ALTER TABLE calls ADD COLUMN ai_started INTEGER;
ALTER TABLE calls ADD COLUMN ai_ended INTEGER;
ALTER TABLE audio_assets ADD COLUMN price_cents INTEGER;
CREATE TABLE facts (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('menu','hours','contact','faq','note')),
  fkey TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  prices TEXT NOT NULL DEFAULT '[]', source_url TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'site' CHECK (origin IN ('site','manual')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  next TEXT, gone INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, UNIQUE (tenant_id, kind, fkey)
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  uniqueid TEXT NOT NULL UNIQUE, number INTEGER, caller TEXT NOT NULL DEFAULT '', customer TEXT NOT NULL DEFAULT '',
  lines TEXT NOT NULL DEFAULT '[]', subtotal_cents INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
  pay TEXT NOT NULL DEFAULT '' CHECK (pay IN ('','pickup','transfer')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','placed','accepted','ready','done','canceled','abandoned')),
  created_at INTEGER NOT NULL, placed_at INTEGER, accepted_at INTEGER, ready_at INTEGER, user_id INTEGER
);
CREATE INDEX orders_tenant ON orders(tenant_id, status, created_at);

-- The store's regular phone. No tablet or app is needed to take transferred calls or hear new orders.
ALTER TABLE tenants ADD COLUMN staff_mode TEXT NOT NULL DEFAULT 'app' CHECK (staff_mode IN ('app','phone','both'));
ALTER TABLE tenants ADD COLUMN staff_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN public_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN forward_mode TEXT NOT NULL DEFAULT 'all' CHECK (forward_mode IN ('all','missed','moved'));
ALTER TABLE tenants ADD COLUMN order_call INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN loop_at INTEGER;
ALTER TABLE calls ADD COLUMN by_phone INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN done_at INTEGER;
ALTER TABLE orders ADD COLUMN read_state TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN read_tries INTEGER NOT NULL DEFAULT 0;
CREATE INDEX orders_placed ON orders(tenant_id, placed_at);

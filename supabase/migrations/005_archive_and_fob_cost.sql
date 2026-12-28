-- Migration 005: product archiving + FOB unit cost per manufacturer SKU
-- Run in Supabase SQL Editor. Safe to re-run.

-- Archiving: archived products also get is_active = false, so every existing
-- sync / report / PO query that filters on is_active ignores them automatically.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- FOB unit cost: what the manufacturer charges per unit. Lives on the
-- product<->manufacturer link so a bottle and its patch each carry their own cost.
ALTER TABLE manufacturer_sku_map
  ADD COLUMN IF NOT EXISTS fob_unit_cost numeric(10,4);

GRANT ALL ON TABLE products             TO anon, authenticated, service_role;
GRANT ALL ON TABLE manufacturer_sku_map TO anon, authenticated, service_role;

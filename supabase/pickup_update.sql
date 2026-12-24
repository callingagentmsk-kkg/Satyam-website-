-- ============================================================
-- SATYAM GOLD - Pickup / Shopkeeper / Area-Route update
-- Run this ONCE in Supabase -> SQL Editor (safe to re-run)
-- ============================================================

-- 1. ROUTES (one pickup vehicle serves one route; several areas can share a route)
CREATE TABLE IF NOT EXISTS pickup_routes (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  vehicle_name TEXT DEFAULT 'Mahindra Pickup',
  capacity INT NOT NULL DEFAULT 50 CHECK (capacity > 0),   -- bags (bora) per pickup
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. AREAS
CREATE TABLE IF NOT EXISTS areas (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  pincode TEXT,
  route_id BIGINT REFERENCES pickup_routes(id) ON DELETE SET NULL,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. SHOPKEEPERS (created by admin; login by mobile number -> no address asked)
CREATE TABLE IF NOT EXISTS shopkeepers (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  shop_name TEXT NOT NULL,
  owner_name TEXT,
  address TEXT,
  pincode TEXT,
  ward TEXT,
  area_id BIGINT REFERENCES areas(id) ON DELETE SET NULL,
  active BOOLEAN DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. ORDERS: extra columns for pickup logic
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_type TEXT DEFAULT 'retail';  -- retail | shopkeeper
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shop_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS area_id BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS area_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS route_id BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS route_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS bags INT DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_no INT;
CREATE INDEX IF NOT EXISTS idx_orders_route_status ON orders(route_id, status);

-- 5. PRODUCTS: how many "bag slots" one qty takes in the pickup (default 1 bora = 1)
ALTER TABLE products ADD COLUMN IF NOT EXISTS load_units NUMERIC(6,2) DEFAULT 1;

-- 6. RLS (same open policy model as the rest of the project)
ALTER TABLE pickup_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE shopkeepers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_all_pickup_routes ON pickup_routes;
DROP POLICY IF EXISTS public_all_areas ON areas;
DROP POLICY IF EXISTS public_all_shopkeepers ON shopkeepers;
CREATE POLICY public_all_pickup_routes ON pickup_routes FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY public_all_areas ON areas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY public_all_shopkeepers ON shopkeepers FOR ALL USING (true) WITH CHECK (true);

-- 7. Starter route + areas (only if no route exists yet) - edit/delete from Admin
INSERT INTO pickup_routes (name, vehicle_name, capacity)
SELECT 'Vidhyadhar Route', 'Mahindra Pickup', 50
WHERE NOT EXISTS (SELECT 1 FROM pickup_routes);

INSERT INTO areas (name, pincode, route_id)
SELECT 'Vidhyadhar', '851204', (SELECT id FROM pickup_routes ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM areas);

-- ============================================================
-- v3.1: area-wise pickup
--   * Area with a route  -> shares that route's pickup with all other areas of the route
--   * Area with NO route -> its own separate pickup (capacity below)
-- ============================================================
ALTER TABLE areas ADD COLUMN IF NOT EXISTS own_capacity INT DEFAULT 50;

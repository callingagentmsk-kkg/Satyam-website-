-- Satyam Gold: new favicon + GSTIN (run once in Supabase -> SQL Editor)
INSERT INTO site_settings (setting_key, setting_value) VALUES
  ('favicon_url', 'https://res.cloudinary.com/diqgc11ir/image/upload/v1797949549/Gemini_Generated_Image_8b08f173ffa8790c_wcwtvc.png'),
  ('gstin', '10DWFPD7233G1Z1')
ON CONFLICT (setting_key) DO UPDATE
  SET setting_value = EXCLUDED.setting_value, updated_at = NOW();

-- Make sure site_settings is readable/writable by the site (idempotent)
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_settings ON site_settings;
DROP POLICY IF EXISTS public_all_settings ON site_settings;
CREATE POLICY public_read_settings ON site_settings FOR SELECT USING (true);
CREATE POLICY public_all_settings ON site_settings FOR ALL USING (true) WITH CHECK (true);
